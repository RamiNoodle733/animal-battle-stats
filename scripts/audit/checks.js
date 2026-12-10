'use strict';
// The checks behind `node scripts/audit/battle-audit.js` and test/battle-accuracy.test.js.
// Every function takes the engine and the data as arguments, so the same checks can be
// run on an older engine and roster for the before/after table.

const fs = require('fs');
const path = require('path');
const archetypes = require('./archetypes');
const traits = require('../../lib/battle-traits');
const { ONE_V_ONE, GROUPS, ARENAS } = require('./reference-matchups');

const ROOT = path.resolve(__dirname, '..', '..');
const STATS = ['attack', 'defense', 'agility', 'stamina', 'intelligence', 'special'];

// The Human of the Versus page (astro/src/scripts/human.js is an ES module for the
// browser, so the six ratings and the weight are read from its text).
function loadHuman(source = fs.readFileSync(path.join(ROOT, 'astro', 'src', 'scripts', 'human.js'), 'utf8')) {
    const read = (key) => {
        const match = source.match(new RegExp(`^\\s*${key}:\\s*([0-9.]+),`, 'm'));
        if (!match) throw new Error(`human.js: ${key} not found`);
        return Number(match[1]);
    };
    // gr (land x 10 + water) and tm (fights as a team) came with the second pass, cw (crowd share)
    // with engine 0.4.1: null in older copies.
    const optional = (key) => (new RegExp(`^\\s*${key}:`, 'm').test(source) ? read(key) : null);
    return { name: 'Human', attack: read('atk'), defense: read('def'), agility: read('agi'), stamina: read('sta'), intelligence: read('int'), special: read('spl'), weight_kg: read('w'), powerIndex: read('p'), ground: optional('gr'), team: optional('tm'), crowd: optional('cw'), crowdMost: optional('cm') };
}

// The roster with each animal's battle traits attached (home ground, teamwork,
// specialist edges), the way the site hands animals to the engine.
function equip(roster) {
    return roster.map(traits.withTraits);
}

// Every fighter by name. `equipped: false` leaves the traits off: the site as it was
// before the pass had none.
function fighters(roster, human, equipped = true) {
    const map = new Map((equipped ? equip(roster) : roster).map((animal) => [animal.name, animal]));
    map.set('Human', equipped ? traits.withTraits(human) : human);
    return map;
}

// data/battle-traits.json: every animal placed, no unknown names, every specialist with a reason.
function traitProblems(roster) {
    return traits.problems(roster.map((animal) => animal.name));
}

// ---------------------------------------------------------------- 1. the stats

// Plain data problems: missing or out-of-range ratings, no weight, duplicate names.
function dataProblems(roster) {
    const problems = [];
    const seen = new Set();
    for (const animal of roster) {
        if (seen.has(animal.name)) problems.push(`${animal.name}: listed twice`);
        seen.add(animal.name);
        for (const key of STATS) {
            const value = animal[key];
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) problems.push(`${animal.name}: ${key} is ${value}`);
        }
        if (!(animal.weight_kg > 0)) problems.push(`${animal.name}: weight is ${animal.weight_kg}`);
    }
    return problems;
}

// Attack and defense against what the animal's size and body plan predict
// (scripts/audit/archetypes.js). An animal with no group is a flag too: every
// animal must be placed, so a new one cannot skip the check.
function statFlags(roster) {
    const flags = [];
    for (const animal of roster) {
        const want = archetypes.expected(animal);
        if (!want || !want.group) {
            flags.push({ name: animal.name, problem: 'no body-plan group in scripts/audit/archetypes.js' });
            continue;
        }
        for (const key of ['attack', 'defense']) {
            const gap = animal[key] - want[key];
            if (Math.abs(gap) > archetypes.TOLERANCE) {
                flags.push({ name: animal.name, group: want.group, stat: key, value: animal[key], expected: Math.round(want[key] * 10) / 10, gap: Math.round(gap * 10) / 10, weight_kg: animal.weight_kg });
            }
        }
    }
    return flags;
}

// ---------------------------------------------------------------- 2. one against one

// Every pair of the roster, both ways round.
function pairChecks(engine, roster) {
    const out = { pairs: 0, notFinite: [], outOfRange: [], asymmetric: [], draws: [], atLimit: 0 };
    for (let i = 0; i < roster.length; i += 1) {
        for (let j = i + 1; j < roster.length; j += 1) {
            const a = roster[i];
            const b = roster[j];
            const p = engine.compare(a, b).probability;
            const q = engine.compare(b, a).probability;
            out.pairs += 1;
            if (!Number.isFinite(p) || !Number.isFinite(q)) { out.notFinite.push(`${a.name} / ${b.name}`); continue; }
            if (p < 0 || p > 1) out.outOfRange.push(`${a.name} / ${b.name}`);
            // Both chances are clamped the same way, so they must add up to 100%.
            if (Math.abs(p + q - 1) > 1e-9) out.asymmetric.push(`${a.name} / ${b.name}`);
            if (engine.outcome(p) === 'draw') out.draws.push(`${a.name} / ${b.name}`);
            if (p <= 0.0100001 || p >= 0.9899999) out.atLimit += 1;
        }
    }
    return out;
}

// Upsets that need a reason: the lighter animal is a real favourite (58% or more, where
// the site stops calling a fight a toss-up) although the other is at least `ratio` times
// heavier. Three reasons are accepted, all on purpose:
//   - the lighter animal kills with venom (venomous snakes, stinging bugs, jellyfish
//     and the few listed by name), so size protects less;
//   - the heavier animal is a harmless giant or a grazer with no weapons to speak of;
//   - the lighter animal is a listed specialist against this opponent (data/battle-traits.json).
const VENOM_GROUPS = new Set(['venomsnake', 'venombug', 'jelly']);
const VENOM_NAMES = new Set(['Blue-Ringed Octopus', 'Stonefish', 'Komodo Dragon', 'Gila Monster', 'Lionfish', 'Stingray', 'Platypus', 'Electric Eel', 'Poison Dart Frog', 'Pufferfish']);
const HARMLESS_GROUPS = new Set(['gentlegiant', 'baleen', 'turtle', 'plainherb', 'smallprey', 'armored', 'amphibian', 'smallfish', 'smallbird', 'bigbird']);
function upsets(engine, roster, ratio = 10) {
    const list = [];
    for (let i = 0; i < roster.length; i += 1) {
        for (let j = 0; j < roster.length; j += 1) {
            const light = roster[i];
            const heavy = roster[j];
            if (i === j || !(heavy.weight_kg >= light.weight_kg * ratio)) continue;
            const result = engine.compare(light, heavy);
            const p = result.probability;
            if (!(p >= 0.58)) continue;
            const lightGroup = archetypes.groupOf(light.name);
            const heavyGroup = archetypes.groupOf(heavy.name);
            const reason = result.specialist > 0 ? 'specialist'
                : VENOM_GROUPS.has(lightGroup) || VENOM_NAMES.has(light.name) ? 'venom'
                : HARMLESS_GROUPS.has(heavyGroup) ? 'harmless heavyweight' : null;
            list.push({ light: light.name, heavy: heavy.name, times: Math.round(heavy.weight_kg / light.weight_kg), chance: p, reason });
        }
    }
    return list.sort((x, y) => y.times - x.times);
}

// ---------------------------------------------------------------- 3. groups

// 1, 2, 4 ... 1,048,576: each step doubles the side.
const COUNTS = Array.from({ length: 21 }, (_, power) => 2 ** power);

// The two weights are for the engine as it was before the pass; today's engine
// takes its options (the arena) there instead.
function groupChance(engine, left, right, leftCount, rightCount, options) {
    return engine.compareGroups(left, right, leftCount, rightCount, options || left.weight_kg, right.weight_kg).probability;
}
const fightsAsTeam = (animal) => Boolean(animal.traits && animal.traits.team);
// The share of the numbers credit a group of this animal gets (1 unless the traits table says less).
const crowdShare = (animal) => (animal.traits && animal.traits.crowd) || 1;

// For each pair: adding fighters to a side never lowers its chance, doubling a side
// never moves the chance by more than `maxStep`, the result is
// the same whichever side is listed first, and N against N is the 1 v 1 result
// (when one side fights as a team and the other does not, N against N may only
// move towards the team; when one side has a smaller crowd share, only away from it).
function groupChecks(engine, pairs, maxStep = 0.30) {
    const out = { pairs: pairs.length, notFinite: [], drops: [], jumps: [], asymmetric: [], evenNumbersDiffer: [] };
    for (const [left, right] of pairs) {
        const label = `${left.name} vs ${right.name}`;
        const solo = engine.compare(left, right).probability;
        for (const side of ['left', 'right']) {
            let previous = null;
            for (const count of COUNTS) {
                const p = side === 'left' ? groupChance(engine, left, right, count, 1) : 1 - groupChance(engine, left, right, 1, count);
                if (!Number.isFinite(p)) { out.notFinite.push(`${count} x ${side} in ${label}`); break; }
                if (previous !== null) {
                    if (p < previous.p - 1e-9) out.drops.push(`${label}: ${side} side falls from ${pct(previous.p)} to ${pct(p)} going from ${previous.count} to ${count}`);
                    if (p - previous.p > maxStep) out.jumps.push(`${label}: ${side} side jumps from ${pct(previous.p)} to ${pct(p)} going from ${previous.count} to ${count}`);
                }
                previous = { p, count };
            }
        }
        for (const [na, nb] of [[3, 1], [1, 7], [40, 9], [1000, 1], [5, 5000]]) {
            const there = groupChance(engine, left, right, na, nb);
            const back = groupChance(engine, right, left, nb, na);
            if (Math.abs(there + back - 1) > 1e-9) out.asymmetric.push(`${na} ${left.name} vs ${nb} ${right.name}`);
        }
        for (const n of [2, 10, 1000]) {
            const even = groupChance(engine, left, right, n, n);
            const wrong = crowdShare(left) !== crowdShare(right) ? (crowdShare(left) < crowdShare(right) ? even > solo + 1e-9 : even < solo - 1e-9)
                : fightsAsTeam(left) === fightsAsTeam(right) ? Math.abs(even - solo) > 1e-9
                : fightsAsTeam(left) ? even < solo - 1e-9 : even > solo + 1e-9;
            if (wrong) out.evenNumbersDiffer.push(`${n} v ${n}: ${label}`);
        }
    }
    return out;
}

// A spread of sizes and body plans for the group checks, plus the Human.
const PANEL = ['Mosquito', 'Army Ant', 'Africanized Honey Bee', 'Bullet Ant', 'Black Widow', 'Fancy Rat', 'Piranha', 'House Cat', 'King Cobra',
    'Honey Badger', 'Bald Eagle', 'Chimpanzee', 'Gray Wolf', 'Hyena', 'Kangaroo', 'African Lion', 'Bengal Tiger', 'Gorilla', 'Grizzly Bear',
    'Saltwater Crocodile', 'Cape Buffalo', 'Hippopotamus', 'Great White Shark', 'African Elephant', 'Orca', 'Blue Whale'];
function panelPairs(byName) {
    const names = [...PANEL, 'Human'];
    const pairs = [];
    for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) pairs.push([byName.get(names[i]), byName.get(names[j])]);
    return pairs;
}

// ---------------------------------------------------------------- 4. arenas

// The optional arenas (land, deep water), every pair: a number comes out, both sides add
// up to 100%, two animals equally at home get the neutral result, and the animal that is
// more at home never does worse than on neutral ground.
function arenaChecks(engine, roster) {
    const out = { pairs: 0, notFinite: [], asymmetric: [], sameLevelDiffers: [], homeWorse: [] };
    for (const arena of Object.keys(engine.ARENAS || {})) {
        if (arena === 'neutral') continue;
        for (let i = 0; i < roster.length; i += 1) {
            for (let j = i + 1; j < roster.length; j += 1) {
                const a = roster[i];
                const b = roster[j];
                const label = `${a.name} / ${b.name} (${arena})`;
                const neutral = engine.compare(a, b).probability;
                const p = engine.compare(a, b, { arena }).probability;
                const q = engine.compare(b, a, { arena }).probability;
                out.pairs += 1;
                if (!Number.isFinite(p) || !Number.isFinite(q)) { out.notFinite.push(label); continue; }
                if (Math.abs(p + q - 1) > 1e-9) out.asymmetric.push(label);
                const gap = engine.groundLevel(a, arena) - engine.groundLevel(b, arena);
                if (gap === 0 && Math.abs(p - neutral) > 1e-9) out.sameLevelDiffers.push(label);
                if ((gap > 0 && p < neutral - 1e-9) || (gap < 0 && p > neutral + 1e-9)) out.homeWorse.push(label);
            }
        }
    }
    return out;
}

function arenaAnchors(engine, byName) {
    return ARENAS.map(([left, right, arena, low, high, note]) => {
        const chance = engine.compare(byName.get(left), byName.get(right), { arena }).probability;
        return { left, right, arena, low, high, note, chance, ok: chance >= low - 1e-9 && chance <= high + 1e-9 };
    });
}

// ---------------------------------------------------------------- 5. known matchups

// A reference row counts as a wrong winner when the model favours the other side and
// the reference is not itself close to even.
function referenceResults(engine, byName) {
    const rows = ONE_V_ONE.map(([left, right, target, basis]) => {
        const a = byName.get(left);
        const b = byName.get(right);
        if (!a || !b) throw new Error(`reference matchup names an unknown animal: ${left} / ${right}`);
        const chance = engine.compare(a, b).probability;
        return { left, right, target, basis, chance, error: Math.abs(chance - target), wrong: Math.abs(target - 0.5) >= 0.1 && (chance > 0.5) !== (target > 0.5) };
    });
    const close = rows.filter((row) => row.target > 0.1 && row.target < 0.9);
    return {
        rows,
        wrong: rows.filter((row) => row.wrong),
        meanError: rows.reduce((sum, row) => sum + row.error, 0) / rows.length,
        meanErrorClose: close.reduce((sum, row) => sum + row.error, 0) / close.length
    };
}

function groupAnchors(engine, byName) {
    return GROUPS.map(([left, leftCount, right, rightCount, low, high, note]) => {
        const chance = groupChance(engine, byName.get(left), byName.get(right), leftCount, rightCount);
        return { left, leftCount, right, rightCount, low, high, note, chance, ok: chance >= low - 1e-9 && chance <= high + 1e-9 };
    });
}

// The matchups people argue about, for the before/after table.
const FAMOUS = [
    ['Bengal Tiger', 1, 'African Lion', 1],
    ['African Lion', 1, 'Gorilla', 1],
    ['Grizzly Bear', 1, 'Gorilla', 1],
    ['Grizzly Bear', 1, 'African Lion', 1],
    ['Polar Bear', 1, 'Grizzly Bear', 1],
    ['Polar Bear', 1, 'Siberian Tiger', 1],
    ['Orca', 1, 'Great White Shark', 1],
    ['Saltwater Crocodile', 1, 'Great White Shark', 1],
    ['Hippopotamus', 1, 'Nile Crocodile', 1],
    ['African Elephant', 1, 'Rhinoceros', 1],
    ['Jaguar', 1, 'Leopard', 1],
    ['African Lion', 1, 'Hyena', 1],
    ['African Lion', 1, 'Snow Leopard', 1],
    ['African Lion', 1, 'Pronghorn', 1],
    ['Gray Wolf', 1, 'German Shepherd', 1],
    ['Gray Wolf', 1, 'Cougar', 1],
    ['Chimpanzee', 1, 'Human', 1],
    ['Gorilla', 1, 'Human', 1],
    ['Honey Badger', 1, 'African Lion', 1],
    ['King Cobra', 1, 'Mongoose', 1],
    ['Mongoose', 1, 'Indian Cobra', 1],
    ['Stoat', 1, 'Rabbit', 1],
    ['Kangaroo', 1, 'Human', 1],
    ['Human', 100, 'Gorilla', 1],
    ['Human', 10, 'Gorilla', 1],
    ['Human', 5, 'Gorilla', 1],
    ['Blue Whale', 1, 'Great White Shark', 2],
    ['African Lion', 10, 'Bengal Tiger', 10],
    ['Gray Wolf', 3, 'Grizzly Bear', 1],
    ['Hyena', 10, 'African Lion', 1],
    ['African Lion', 10, 'African Elephant', 1],
    ['Africanized Honey Bee', 1000000, 'Human', 1],
    ['Mosquito', 2, 'African Elephant', 1]
];
function famousTable(engine, byName) {
    return FAMOUS.map(([left, leftCount, right, rightCount]) => {
        const chance = groupChance(engine, byName.get(left), byName.get(right), leftCount, rightCount);
        const end = engine.outcome(chance);
        return { left, leftCount, right, rightCount, chance, winner: end === 'draw' ? 'Draw' : end === 'left' ? left : right };
    });
}

function pct(value) {
    return `${Math.round(value * 100)}%`;
}

module.exports = {
    ROOT, STATS, COUNTS, PANEL, FAMOUS,
    loadHuman, equip, fighters, traitProblems, dataProblems, statFlags, pairChecks, upsets, groupChance, groupChecks, panelPairs,
    arenaChecks, arenaAnchors, referenceResults, groupAnchors, famousTable, pct
};
