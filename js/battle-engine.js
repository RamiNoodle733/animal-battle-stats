/* Shared by Astro, Node tests, the API and the browser. No database, randomness or side effects. */
(function exposeBattleEngine(root) {
    'use strict';

    const VERSION = '0.4.1';
    // The fight this models: neutral ground, both sides at full ability and
    // fighting to win. Nobody runs, nobody holds back, and neither side gets
    // its home terrain. A visitor can pick an arena for fun (ARENAS below);
    // every result the site publishes is the neutral one.
    //
    // The model in one line: add up the weighted stat gaps, add body size, add
    // any specialist edge, add numbers, and turn the total ("margin", in
    // points) into a win chance.
    //
    //   margin = sum(stat gap x weight) + 12 x log10(weight ratio)
    //            + specialist points + numbers (+ arena, when one is picked)
    //   chance = 1 / (1 + e^(-margin / 6)), kept between 1% and 99%
    //
    // The weights, the size term and the curve were fitted in December 2026
    // against a reference set of well-known matchups (scripts/audit/reference-matchups.js);
    // docs/ACCURACY_PASS_2026-12.md has the reasoning and the before/after table.
    //
    // Attack and defense carry most of the weight because they decide fights.
    // Agility, stamina, intelligence and special still matter, but a fast,
    // clever, tireless animal does not beat a much stronger one head on.
    // The twelve sub-ratings on an animal's page describe how it fights; they
    // were tested as inputs and did not predict the reference matchups any
    // better than these six, so they are not counted twice here.
    const FACTORS = Object.freeze([
        Object.freeze({ key: 'attack', label: 'Attack', weight: 0.40 }),
        Object.freeze({ key: 'defense', label: 'Defense', weight: 0.34 }),
        Object.freeze({ key: 'agility', label: 'Agility', weight: 0.12 }),
        Object.freeze({ key: 'stamina', label: 'Stamina', weight: 0.05 }),
        Object.freeze({ key: 'intelligence', label: 'Intelligence', weight: 0.05 }),
        Object.freeze({ key: 'special', label: 'Special', weight: 0.04 })
    ]);
    // Body size: an animal ten times heavier gets 12 points on top of whatever
    // its ratings already say. Between animals of a similar build the heavier
    // one usually wins, and the ratings alone understate that.
    const SIZE_WEIGHT = 12;
    // Numbers: 10 x ln(count), about 23 points for ten times the numbers. That
    // is what ten times the body weight is worth for an animal of the same
    // build (12 points of size plus about 11 points of higher attack and
    // defense ratings), so a group counts roughly like one animal of the
    // group's total weight. The same rule applies to both sides at every size.
    const GROUP_WEIGHT = 10;
    // Teamwork: the numbers rule was tuned on animals that fight as a team
    // (wolves, lions, hyenas, people, bees). A group of animals that do not
    // (tigers, bears, sharks) gets in its own way: it loses up to this many
    // points, 4 x (1 - 1 / count), so two loners lose 2 and a crowd loses 4.
    const LONER_PENALTY = 4;
    // Crowd share: an animal the traits table gives a share (people: 0.55)
    // gets that part of the numbers credit, and never loses more than the
    // table's `most` points by it (people: 20). Unarmed people have no claws,
    // teeth or horns, and only a few can reach one animal at once, so a
    // crowd of them counts for less than its numbers: twenty men lose to a
    // gorilla and it takes about sixty to be even. The limit keeps the count
    // from running away against the biggest animals (an elephant takes
    // thousands of men, not hundreds of thousands).
    function crowdShare(value) {
        return typeof value === 'number' && value > 0 && value < 1 ? value : 1;
    }
    function crowdLimit(value) {
        return typeof value === 'number' && value > 0 ? value : Infinity;
    }
    // Points per unit of the logistic curve. 6 points of margin is 73%, 12 is
    // 88%, 18 is 95%, 28 is 99%.
    const SCALE = 6;
    // Game and stored probabilities stay bounded, even when the display reads 0 or 100.
    const MIN_PROBABILITY = 0.01;
    const MAX_PROBABILITY = 0.99;
    // Optional arenas. Each animal has a level for land and for deep water
    // (profile.traits.land / .water): 3 at home, 2 capable, 1 poor, 0 cannot
    // fight there. The penalty is taken off that side's margin; two animals
    // on the same level cancel out. Neutral ground has no penalties at all.
    const ARENAS = Object.freeze({
        neutral: Object.freeze({ key: 'neutral', label: 'Neutral ground', rule: 'Both sides at full ability, each fighting the way it fights best.' }),
        land: Object.freeze({ key: 'land', label: 'On land', rule: 'The fight is on dry land. Animals that live in water are slowed or cannot fight at all.' }),
        water: Object.freeze({ key: 'water', label: 'In deep water', rule: 'The fight is in deep open water. Animals that swim badly are slowed, and those that cannot swim cannot fight.' })
    });
    const GROUND_PENALTY = Object.freeze([100, 15, 6, 0]);
    const GROUND_LEVELS = Object.freeze(['cannot fight here', 'fights poorly here', 'is slowed here', 'is at home here']);

    function score(animal, key) {
        const value = key === 'special' ? (animal.special ?? animal.special_attack) : animal[key];
        return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
    }

    function measurement(value) {
        // Legacy zeros do not distinguish absent, unmeasured and inapplicable facts.
        // Do not rewrite the source or guess which of these applies.
        return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    }

    function chance(margin) {
        return Math.max(MIN_PROBABILITY, Math.min(MAX_PROBABILITY, 1 / (1 + Math.exp(-margin / SCALE))));
    }

    // Round the favourite once so the two sides add to 100 even at a half point.
    function percent(margin) {
        if (margin == null) return null;
        const p = 1 / (1 + Math.exp(-Math.abs(margin) / SCALE));
        const high = p > 0.99 ? 100 : Math.round(p * 100);
        return margin < 0 ? 100 - high : high;
    }

    function winnerOf(probability) {
        return probability === null || Math.abs(probability - 0.5) < 1e-12 ? null : probability > 0.5 ? 'left' : 'right';
    }

    function traitsOf(animal) {
        return animal && animal.traits && typeof animal.traits === 'object' ? animal.traits : null;
    }

    // How well an animal fights in an arena, 0 to 3. An animal with no traits
    // is taken for a land animal that swims poorly.
    function groundLevel(animal, arena) {
        const traits = traitsOf(animal);
        const level = traits ? traits[arena] : undefined;
        if (level === 0 || level === 1 || level === 2 || level === 3) return level;
        return arena === 'water' ? 1 : 3;
    }

    // Specialist edges of `hunter` that apply to `prey`: an edge names its
    // targets by animal name or by kind ("snake", "tarantula").
    function edgesAgainst(hunter, prey) {
        const traits = traitsOf(hunter);
        if (!traits || !Array.isArray(traits.edges)) return [];
        const preyTraits = traitsOf(prey);
        const kinds = preyTraits && Array.isArray(preyTraits.kinds) ? preyTraits.kinds : [];
        return traits.edges.filter((edge) => edge && Number.isFinite(edge.points) && Array.isArray(edge.vs)
            && edge.vs.some((target) => target === prey.name || kinds.includes(target)));
    }

    // Turns the table of data/battle-traits.json into per-animal traits. Returns
    // traitsFor(name): the `traits` object compare() reads, or null for an animal
    // the table does not list; and compact(name): the same in the short form the
    // browser gets (gr = land x 10 + water, tm = 1 for team fighters, cw = crowd
    // share when it is below 1 and cm = the most points it costs, kd = kinds,
    // ed = [[vs, points, why]]). The site,
    // the API, the audit and the tests all
    // build traits here, so they hand the engine the same thing.
    function traitIndex(table) {
        const team = new Set(table.team || []);
        const kindsOf = new Map();
        for (const [kind, names] of Object.entries(table.kinds || {})) {
            for (const name of names) kindsOf.set(name, [...(kindsOf.get(name) || []), kind]);
        }
        const edgesOf = new Map();
        for (const rule of table.specialists || []) {
            const vs = rule.against && rule.against.kind ? [rule.against.kind] : ((rule.against && rule.against.names) || []);
            edgesOf.set(rule.who, [...(edgesOf.get(rule.who) || []), Object.freeze({ vs: Object.freeze([...vs]), points: rule.points, why: rule.why })]);
        }
        function traitsFor(name) {
            const ground = table.ground ? table.ground[name] : null;
            if (!Array.isArray(ground)) return null;
            const traits = { land: ground[0], water: ground[1], team: team.has(name) };
            const crowd = table.crowd && table.crowd[name];
            if (crowd && crowdShare(crowd.share) < 1) {
                traits.crowd = crowd.share;
                if (Number.isFinite(crowdLimit(crowd.most))) traits.crowdMost = crowd.most;
            }
            if (kindsOf.has(name)) traits.kinds = kindsOf.get(name);
            if (edgesOf.has(name)) traits.edges = edgesOf.get(name);
            return Object.freeze(traits);
        }
        function compact(name) {
            const traits = traitsFor(name);
            if (!traits) return {};
            const out = { gr: traits.land * 10 + traits.water };
            if (traits.team) out.tm = 1;
            if (traits.crowd) out.cw = traits.crowd;
            if (traits.crowdMost) out.cm = traits.crowdMost;
            if (traits.kinds) out.kd = traits.kinds;
            if (traits.edges) out.ed = traits.edges.map((edge) => [edge.vs, edge.points, edge.why]);
            return out;
        }
        return { traitsFor, compact };
    }

    function arenaOf(options) {
        const key = options && typeof options === 'object' ? options.arena : undefined;
        return typeof key === 'string' && Object.prototype.hasOwnProperty.call(ARENAS, key) ? key : 'neutral';
    }

    // options.arena: 'neutral' (default), 'land' or 'water'.
    function compare(left, right, options) {
        if (!left || !right || typeof left !== 'object' || typeof right !== 'object') {
            throw new TypeError('Two animal profiles are required');
        }
        const factors = FACTORS.map((factor) => ({ ...factor, left: score(left, factor.key), right: score(right, factor.key) }));
        const usable = factors.filter((factor) => factor.left !== null && factor.right !== null);
        const coverage = usable.reduce((sum, factor) => sum + factor.weight, 0);
        const contributions = usable.map((factor) => ({
            ...factor,
            contribution: (factor.left - factor.right) * factor.weight / coverage
        }));
        const leftWeight = measurement(left.weight_kg);
        const rightWeight = measurement(right.weight_kg);
        const ratings = contributions.reduce((sum, factor) => sum + factor.contribution, 0);
        const size = coverage > 0 && leftWeight && rightWeight ? SIZE_WEIGHT * Math.log10(leftWeight / rightWeight) : 0;

        // Everything on top of ratings and size, as lines a page can show.
        // `points` is what the line is worth to the side it names.
        const adjustments = [];
        let specialist = 0;
        let arena = 0;
        let stranded = false;
        const arenaKey = arenaOf(options);
        if (coverage > 0) {
            for (const edge of edgesAgainst(left, right)) {
                specialist += edge.points;
                adjustments.push({ key: 'specialist', side: 'left', points: edge.points, why: edge.why || '' });
            }
            for (const edge of edgesAgainst(right, left)) {
                specialist -= edge.points;
                adjustments.push({ key: 'specialist', side: 'right', points: edge.points, why: edge.why || '' });
            }
            if (arenaKey !== 'neutral') {
                const leftLevel = groundLevel(left, arenaKey);
                const rightLevel = groundLevel(right, arenaKey);
                arena = GROUND_PENALTY[rightLevel] - GROUND_PENALTY[leftLevel];
                // Neither can fight here: the penalties cancel and the neutral result stands.
                stranded = leftLevel === 0 && rightLevel === 0;
                if (leftLevel < 3) adjustments.push({ key: 'arena', side: 'left', points: -GROUND_PENALTY[leftLevel], level: leftLevel, why: GROUND_LEVELS[leftLevel] });
                if (rightLevel < 3) adjustments.push({ key: 'arena', side: 'right', points: -GROUND_PENALTY[rightLevel], level: rightLevel, why: GROUND_LEVELS[rightLevel] });
            }
        }
        const margin = ratings + size + specialist + arena;
        // An editorial mapping fitted to reference matchups, NOT a measured frequency.
        const probability = coverage > 0 ? chance(margin) : null;
        return {
            modelVersion: VERSION,
            probability,
            winner: winnerOf(probability),
            margin: coverage > 0 ? margin : null,
            ratings,
            size,
            specialist,
            arena,
            arenaKey,
            stranded,
            adjustments,
            factors: contributions.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)),
            missing: factors.filter((factor) => factor.left === null || factor.right === null).map((factor) => factor.label),
            coverage,
            confidence: 'Low',
            confidenceReason: 'Editorial ratings and a formula fitted to well-known matchups, not to measured fight records.',
            simulations: 0,
            scenario: arenaKey === 'neutral'
                ? 'Neutral ground, one against one: both at full ability and fighting to win. Six ratings, body weight and a short list of specialist edges decide it; ambush and behavior are not modeled.'
                : `${ARENAS[arenaKey].label}, one against one: the neutral result, with points taken off any animal that is out of its element.`
        };
    }

    // What a side's numbers are worth: GROUP_WEIGHT x ln(count), cut to the
    // crowd share of an animal that has one (by no more than its limit), less
    // the loner penalty for animals that do not fight as a team.
    function crowd(animal, count) {
        if (count <= 1) return { numbers: 0, teamwork: 0 };
        const traits = traitsOf(animal);
        const full = GROUP_WEIGHT * Math.log(count);
        const share = crowdShare(traits && traits.crowd);
        return {
            numbers: share < 1 ? full - Math.min(crowdLimit(traits.crowdMost), full * (1 - share)) : full,
            teamwork: traits && traits.team ? 0 : -LONER_PENALTY * (1 - 1 / count)
        };
    }

    // Group fights ("100 men vs 1 gorilla", "3 wolves vs 1 bear"): the 1v1 margin
    // shifts by what each side's numbers are worth. One rule for every animal and
    // every count, so adding a fighter always helps its side, the result is the
    // same whichever side is typed first, and N against N of two team animals
    // (or of two loners) is the 1v1 result, unless one side has a crowd share.
    // `options` is the same as compare's;
    // older callers pass two weights there, which are ignored (body size is read
    // from the profiles).
    function compareGroups(left, right, leftCount = 1, rightCount = 1, options) {
        const base = compare(left, right, options);
        const na = Math.max(1, Math.floor(Number(leftCount) || 1));
        const nb = Math.max(1, Math.floor(Number(rightCount) || 1));
        if ((na === 1 && nb === 1) || base.probability === null) return { ...base, leftCount: na, rightCount: nb, numbers: 0, teamwork: 0 };
        const a = crowd(left, na);
        const b = crowd(right, nb);
        const numbers = a.numbers - b.numbers;
        const teamwork = a.teamwork - b.teamwork;
        const adjustments = base.adjustments.slice();
        if (a.teamwork) adjustments.push({ key: 'teamwork', side: 'left', points: a.teamwork, why: 'does not fight as a team' });
        if (b.teamwork) adjustments.push({ key: 'teamwork', side: 'right', points: b.teamwork, why: 'does not fight as a team' });
        const margin = base.margin + numbers + teamwork;
        const probability = chance(margin);
        return {
            ...base,
            probability,
            winner: winnerOf(probability),
            margin,
            numbers,
            teamwork,
            adjustments,
            leftCount: na,
            rightCount: nb,
            scenario: `Group fight${base.arenaKey === 'neutral' ? ' on neutral ground' : `, ${ARENAS[base.arenaKey].label.toLowerCase()}`}: the 1v1 margin shifted by the numbers on each side. Ten times the numbers counts about the same as ten times the body weight, a little less for animals that do not fight as a team, and much less for unarmed people.`
        };
    }

    // How a fight ends. No chance: the side the odds favour always wins, and a
    // matchup the site shows as 50-50 (within half a percent of even, so it
    // rounds to 50% either way round) is a draw. Returns 'left', 'right' or 'draw'.
    function outcome(probability) {
        if (typeof probability !== 'number' || !Number.isFinite(probability)) return 'draw';
        if (Math.abs(probability - 0.5) < 0.005) return 'draw';
        return probability > 0.5 ? 'left' : 'right';
    }

    const api = Object.freeze({
        VERSION, FACTORS, SIZE_WEIGHT, GROUP_WEIGHT, LONER_PENALTY, SCALE, MIN_PROBABILITY, MAX_PROBABILITY,
        ARENAS, GROUND_PENALTY, GROUND_LEVELS,
        compare, compareGroups, groundLevel, traitIndex, measurement, outcome, percent
    });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.ABSBattleEngine = api;
})(globalThis);
