'use strict';
// Sanity tests from the December 2026 accuracy pass (docs/ACCURACY_PASS_2026-12.md).
// They hold the ratings and the who-would-win engine to the checks of
// scripts/audit/battle-audit.js, so the problems that pass fixed cannot come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../js/battle-engine');
const metrics = require('../lib/animal-metrics');
const roster = require('../animal_stats.json');
const corrections = require('../data/stat-corrections.json');
const { applyStatCorrections } = require('../lib/stat-corrections');
const checks = require('../scripts/audit/checks');
const traits = require('../lib/battle-traits');

const human = checks.loadHuman();
// Every animal the way the site hands it to the engine: with its battle traits.
const equipped = checks.equip(roster);
const byName = checks.fighters(roster, human);
const chance = (left, right, leftCount = 1, rightCount = 1) => checks.groupChance(model, byName.get(left), byName.get(right), leftCount, rightCount);

// The browser's copy of the profile builder (astro/src/scripts/fighter.js), and an
// animal the way the browser gets it (astro/src/pages/data/animals-lite.json.js).
const fighterSource = fs.readFileSync(path.join(checks.ROOT, 'astro', 'src', 'scripts', 'fighter.js'), 'utf8');
const loadFighter = () => import(`data:text/javascript;base64,${Buffer.from(fighterSource).toString('base64')}`);
const lite = (animal) => ({
    n: animal.name, atk: animal.attack, def: animal.defense, agi: animal.agility, sta: animal.stamina, int: animal.intelligence,
    spl: animal.special ?? animal.special_attack, w: animal.weight_kg, ...traits.compact(animal.name)
});

test('the power index and the engine use the same weights, adding up to 100%', () => {
    const weights = Object.fromEntries(model.FACTORS.map((factor) => [factor.key, factor.weight]));
    assert.deepEqual(weights, { ...metrics.POWER_WEIGHTS });
    assert.ok(Math.abs(model.FACTORS.reduce((sum, factor) => sum + factor.weight, 0) - 1) < 1e-9);
    assert.equal(human.powerIndex, metrics.powerIndex(human));
});

test('every animal has complete ratings and a weight', () => {
    assert.deepEqual(checks.dataProblems(roster), []);
});

test('attack and defense fit each animal\'s size and body plan', () => {
    // A new animal must be placed in a group in scripts/audit/archetypes.js. One that
    // really is an exception gets an entry in OWN there, with the reason.
    assert.deepEqual(checks.statFlags(roster), []);
});

test('the corrections of the accuracy pass are in the data', () => {
    const again = applyStatCorrections(roster, corrections);
    assert.deepEqual(again.filter((record, index) => record !== roster[index]).map((record) => record.name), []);
    for (const [name, entry] of Object.entries(corrections.animals)) assert.ok(entry.why && entry.why.length > 20, `${name} needs a reason`);
});

test('display percentages show only the tails as 0 and 100 and always add to 100', () => {
    for (const [raw, expected] of [[0.99, 0], [1, 1], [1.4, 1], [2, 2], [50, 50], [98, 98], [99, 99], [99.01, 100]]) {
        const margin = model.SCALE * Math.log(raw / (100 - raw));
        assert.equal(model.percent(margin), expected);
        assert.equal(model.percent(-margin), 100 - expected);
    }
    const half = model.SCALE * Math.log(62.5 / 37.5);
    assert.equal(model.percent(half) + model.percent(-half), 100);
    assert.equal(model.percent(null), null);
    assert.equal(model.percent(model.compare({}, {}).margin), null);
});

test('page sources use the engine for display percentages', () => {
    // Daily games (Extreme Diff, One Ton and friends) keep their scoring math.
    // The printed lib/class-kit.js and raw api/battles.js votes are outside the page tree.
    const src = path.join(checks.ROOT, 'astro', 'src');
    for (const file of fs.readdirSync(src, { recursive: true })) {
        if (!/\.(?:astro|m?js|ts)$/.test(file) || file === path.join('lib', 'extreme-diff.mjs')) continue;
        const code = fs.readFileSync(path.join(src, file), 'utf8');
        assert.doesNotMatch(code, /Math\.round\(\s*(?:[^;]*?\b(?:probability|humansWin|odds|chance)\b|(?:\w+\.)?pA?\s*\*\s*100\b)/, file);
    }
});

test('every 1 v 1 pair gives a chance between 1% and 99% that adds up from both sides', () => {
    const result = checks.pairChecks(model, equipped);
    assert.equal(result.pairs, roster.length * (roster.length - 1) / 2);
    assert.deepEqual(result.notFinite, []);
    assert.deepEqual(result.outOfRange, []);
    assert.deepEqual(result.asymmetric, []);
    for (const animal of equipped) {
        const p = model.compare(animal, byName.get('Human')).probability;
        assert.ok(p >= model.MIN_PROBABILITY && p <= model.MAX_PROBABILITY, animal.name);
    }
});

test('no animal is clearly favoured over one ten times heavier without a reason', () => {
    assert.deepEqual(checks.upsets(model, equipped).filter((row) => !row.reason).map((row) => `${row.light} beats ${row.heavy}`), []);
});

test('known matchups: the favourite is right in every one', () => {
    const result = checks.referenceResults(model, byName);
    assert.ok(result.rows.length >= 262);
    assert.deepEqual(result.wrong.map((row) => `${row.left} vs ${row.right}`), []);
    assert.ok(result.meanError < 0.07, `mean error ${result.meanError}`);
    // A few that were wrong or a coin flip before the pass.
    assert.ok(chance('African Lion', 'Hyena') > 0.8);
    assert.ok(chance('African Lion', 'Gorilla') > 0.6);
    assert.ok(chance('African Lion', 'Pronghorn') > 0.95);
    assert.ok(chance('African Lion', 'Snow Leopard') > 0.8);
    assert.ok(chance('Cougar', 'Gray Wolf') > 0.6);
    assert.ok(chance('Orca', 'Great White Shark') > 0.85);
    const tiger = chance('Bengal Tiger', 'African Lion');
    assert.ok(tiger > 0.5 && tiger < 0.7, `tiger vs lion ${tiger}`);
});

test('group fights land where they should', () => {
    for (const row of checks.groupAnchors(model, byName)) {
        assert.ok(row.ok, `${row.leftCount} ${row.left} vs ${row.rightCount} ${row.right}: ${row.chance} (${row.note})`);
    }
});

test('more fighters never hurt, nothing jumps, and the result is the same either way round', () => {
    const result = checks.groupChecks(model, checks.panelPairs(byName));
    assert.deepEqual(result.notFinite, []);
    assert.deepEqual(result.drops, []);
    assert.deepEqual(result.jumps, []);
    assert.deepEqual(result.asymmetric, []);
    assert.deepEqual(result.evenNumbersDiffer, []);
    // The old engine capped 1 v 1 at 5% but groups at 1%, so a second mosquito lowered the chance.
    assert.ok(chance('Mosquito', 'African Elephant', 2) >= chance('Mosquito', 'African Elephant', 1));
    // Odd counts are read as whole fighters, at least one a side.
    const lion = byName.get('African Lion');
    const wolf = byName.get('Gray Wolf');
    for (const count of [0, -3, NaN, undefined, null, '', 'many', 2.7, '12', 1e9, Infinity]) {
        const p = model.compareGroups(wolf, lion, count, 1).probability;
        assert.ok(Number.isFinite(p) && p >= model.MIN_PROBABILITY && p <= model.MAX_PROBABILITY, `count ${count}`);
    }
    assert.equal(model.compareGroups(wolf, lion, 0, 1).probability, model.compare(wolf, lion).probability);
    assert.equal(model.compareGroups(wolf, lion, 2.7, 1).probability, model.compareGroups(wolf, lion, 2, 1).probability);
});

test('ten times the numbers counts about the same as ten times the weight', () => {
    // 23 points for ten times the numbers; 12 for size plus about 11 from the ratings of a
    // ten times heavier animal of the same build. Kept within a few points of each other.
    const numbers = model.GROUP_WEIGHT * Math.log(10);
    assert.ok(numbers > 20 && numbers < 26, String(numbers));
    const base = { attack: 50, defense: 45, agility: 60, stamina: 60, intelligence: 50, special: 40, weight_kg: 50 };
    const tenTimes = { ...base, attack: base.attack + 14.1, defense: base.defense + 15.2, weight_kg: 500 };
    const weight = model.compare(tenTimes, base).margin;
    assert.ok(Math.abs(weight - numbers) < 3, `${weight} vs ${numbers}`);
});

test('a specialist gets its edge against its own prey and against nobody else', () => {
    assert.deepEqual(checks.traitProblems(roster), []);
    const all = [...byName.values()];
    const hits = (rule, animal) => (rule.against.kind
        ? (traits.table.kinds[rule.against.kind] || []).includes(animal.name)
        : rule.against.names.includes(animal.name));
    const worth = (hunter, prey) => traits.table.specialists
        .filter((rule) => rule.who === hunter.name && hits(rule, prey))
        .reduce((sum, rule) => sum + rule.points, 0);
    for (const rule of traits.table.specialists) {
        const hunter = byName.get(rule.who);
        assert.ok(all.some((animal) => hits(rule, animal)), `${rule.who} has prey on the site`);
        for (const other of all) {
            if (other === hunter) continue;
            const result = model.compare(hunter, other);
            const expected = worth(hunter, other) - worth(other, hunter);
            assert.equal(result.specialist, expected, `${hunter.name} vs ${other.name}`);
            assert.equal(model.compare(other, hunter).specialist + expected, 0, `${other.name} vs ${hunter.name}`);
            assert.ok(Math.abs(result.margin - result.ratings - result.size - result.specialist) < 1e-9);
            // Every point of it is a line the page can show, with its reason.
            const lines = result.adjustments.filter((item) => item.key === 'specialist');
            assert.equal(lines.reduce((sum, item) => sum + (item.side === 'left' ? item.points : -item.points), 0), expected);
            for (const item of lines) assert.ok(item.why.length >= 30);
        }
    }
    // The edge is what tips these, and the biggest cobra still beats the mongoose.
    assert.ok(chance('Mongoose', 'Indian Cobra') > 0.6);
    assert.ok(chance('King Cobra', 'Mongoose') > 0.6);
    assert.ok(chance('Stoat', 'Rabbit') > 0.6);
    assert.ok(chance('Fisher', 'Porcupine') > 0.6);
    assert.ok(chance('Tarantula Hawk', 'Mexican Red-knee Tarantula') > 0.6);
    // The six ratings alone do not show it: without its edge the mongoose loses.
    assert.ok(model.compare({ ...byName.get('Mongoose'), traits: null }, byName.get('Indian Cobra')).probability < 0.5);
});

test('numbers: a team gets full credit, loners a little less', () => {
    const wolf = byName.get('Gray Wolf');
    const lion = byName.get('African Lion');
    const tiger = byName.get('Bengal Tiger');
    const leopard = byName.get('Leopard');
    assert.ok(wolf.traits.team && lion.traits.team && byName.get('Human').traits.team);
    assert.ok(!tiger.traits.team && !leopard.traits.team);
    let lastPenalty = 0;
    let lastCredit = 0;
    for (const count of [2, 3, 5, 10, 100, 10000, 1e6]) {
        const team = model.compareGroups(wolf, tiger, count, 1);
        assert.equal(team.teamwork, 0);
        assert.deepEqual(team.adjustments.filter((item) => item.key === 'teamwork'), []);
        const loners = model.compareGroups(tiger, wolf, count, 1);
        // The penalty grows with the crowd but never passes LONER_PENALTY...
        assert.ok(loners.teamwork < lastPenalty && loners.teamwork >= -model.LONER_PENALTY, `${count} tigers: ${loners.teamwork}`);
        // ...so more loners are still always worth more than fewer.
        assert.ok(loners.numbers + loners.teamwork > lastCredit, `${count} tigers`);
        assert.ok(Math.abs(loners.margin - loners.ratings - loners.size - loners.specialist - loners.arena - loners.numbers - loners.teamwork) < 1e-9);
        lastPenalty = loners.teamwork;
        lastCredit = loners.numbers + loners.teamwork;
    }
    // Even numbers are the 1 v 1 result when both sides fight the same way...
    for (const [left, right] of [[tiger, leopard], [lion, wolf]]) {
        assert.ok(Math.abs(model.compareGroups(left, right, 10, 10).probability - model.compare(left, right).probability) < 1e-12);
    }
    // ...and move a little towards the team when only one side is one: ten lions against ten tigers.
    const one = model.compare(lion, tiger).probability;
    const ten = model.compareGroups(lion, tiger, 10, 10).probability;
    assert.ok(ten > one && ten - one < 0.2, `${one} to ${ten}`);
    // One against one has no numbers at all.
    const solo = model.compareGroups(tiger, wolf, 1, 1);
    assert.equal(solo.numbers, 0);
    assert.equal(solo.teamwork, 0);
});

test('unarmed people get a share of the numbers credit', () => {
    const man = byName.get('Human');
    const gorilla = byName.get('Gorilla');
    const wolf = byName.get('Gray Wolf');
    assert.equal(man.traits.crowd, 0.55);
    assert.equal(man.traits.crowdMost, 20);
    assert.equal(wolf.traits.crowd, undefined);
    const hundred = model.compareGroups(man, gorilla, 100, 1);
    // A small group gets 0.55 of the credit; a big one loses 20 points and no more.
    assert.ok(Math.abs(model.compareGroups(man, gorilla, 20, 1).numbers - model.GROUP_WEIGHT * 0.55 * Math.log(20)) < 1e-9);
    assert.ok(Math.abs(hundred.numbers - (model.GROUP_WEIGHT * Math.log(100) - 20)) < 1e-9);
    assert.ok(Math.abs(model.compareGroups(man, gorilla, 1e6, 1).numbers - (model.GROUP_WEIGHT * Math.log(1e6) - 20)) < 1e-9);
    // Any count still gives a chance, and more men never hurt.
    let last = 0;
    for (const count of [1, 2, 3, 10, 80, 85, 90, 1000, 1e9, Infinity]) {
        const p = model.compareGroups(man, gorilla, count, 1).probability;
        assert.ok(Number.isFinite(p) && p >= last, `count ${count}`);
        last = p;
    }
    assert.ok(Math.abs(model.compareGroups(wolf, gorilla, 100, 1).numbers - model.GROUP_WEIGHT * Math.log(100)) < 1e-9);
    // Twenty men lose to a gorilla; a hundred are narrow favourites.
    assert.ok(model.compareGroups(man, gorilla, 20, 1).probability < 0.35);
    assert.ok(hundred.probability > 0.5 && hundred.probability < 0.75, String(hundred.probability));
    // One on one nothing changes, and the result is the same from the other side.
    assert.equal(model.compareGroups(man, gorilla, 1, 1).probability, model.compare(man, gorilla).probability);
    assert.ok(Math.abs(model.compareGroups(gorilla, man, 1, 20).probability + model.compareGroups(man, gorilla, 20, 1).probability - 1) < 1e-12);
    // Men against the same number of wolves: the wolves gain, never the men.
    assert.ok(model.compareGroups(man, wolf, 10, 10).probability < model.compare(man, wolf).probability);
});

test('the fight is on neutral ground unless an arena is picked', () => {
    const shark = byName.get('Great White Shark');
    const lion = byName.get('African Lion');
    const neutral = model.compare(shark, lion);
    assert.equal(neutral.arenaKey, 'neutral');
    assert.equal(neutral.arena, 0);
    assert.equal(neutral.stranded, false);
    assert.deepEqual(neutral.adjustments, []);
    assert.match(neutral.scenario, /^Neutral ground/);
    // No arena, an unknown one, or the two weights older callers passed: all neutral.
    for (const options of [undefined, null, {}, { arena: 'neutral' }, { arena: 'moon' }, { arena: 'toString' }, 'land', shark.weight_kg]) {
        assert.equal(model.compare(shark, lion, options).probability, neutral.probability, String(options && options.arena));
    }
    assert.equal(model.compareGroups(shark, lion, 1, 1, shark.weight_kg, lion.weight_kg).probability, neutral.probability);
    assert.equal(model.compareGroups(shark, lion, 3, 2, shark.weight_kg, lion.weight_kg).probability, model.compareGroups(shark, lion, 3, 2).probability);
});

test('a picked arena takes points off the animal that is out of its element', () => {
    const result = checks.arenaChecks(model, equipped);
    assert.equal(result.pairs, roster.length * (roster.length - 1));
    assert.deepEqual(result.notFinite, []);
    assert.deepEqual(result.asymmetric, []);
    assert.deepEqual(result.sameLevelDiffers, []);
    assert.deepEqual(result.homeWorse, []);
    for (const row of checks.arenaAnchors(model, byName)) {
        assert.ok(row.ok, `${row.left} vs ${row.right}, ${row.arena}: ${row.chance} (${row.note})`);
    }
    // The points are the table in the engine, shown as lines, and nothing else moves.
    const croc = byName.get('Saltwater Crocodile');
    const tiger = byName.get('Bengal Tiger');
    const neutral = model.compare(croc, tiger);
    for (const arena of ['land', 'water']) {
        const there = model.compare(croc, tiger, { arena });
        const levels = [model.groundLevel(croc, arena), model.groundLevel(tiger, arena)];
        assert.equal(there.arena, model.GROUND_PENALTY[levels[1]] - model.GROUND_PENALTY[levels[0]]);
        assert.ok(Math.abs(there.margin - neutral.margin - there.arena) < 1e-9);
        assert.equal(there.adjustments.filter((item) => item.key === 'arena').length, levels.filter((level) => level < 3).length);
    }
    assert.deepEqual([...model.GROUND_PENALTY], [100, 15, 6, 0]);
    // Two that cannot fight there at all: the neutral result stands, and the page is told.
    const gorilla = byName.get('Gorilla');
    const chimp = byName.get('Chimpanzee');
    const stranded = model.compare(gorilla, chimp, { arena: 'water' });
    assert.equal(stranded.stranded, true);
    assert.equal(stranded.probability, model.compare(gorilla, chimp).probability);
    // A group fight takes the arena too.
    const pack = model.compareGroups(byName.get('Gray Wolf'), byName.get('Bull Shark'), 5, 1, { arena: 'water' });
    assert.equal(pack.arenaKey, 'water');
    assert.ok(pack.probability < model.compareGroups(byName.get('Gray Wolf'), byName.get('Bull Shark'), 5, 1).probability);
    // A profile with no traits is a land animal: at home on land, poor in deep water.
    const plain = { attack: 50, defense: 50, agility: 50, stamina: 50, intelligence: 50, special: 50, weight_kg: 50 };
    assert.equal(model.groundLevel(plain, 'land'), 3);
    assert.equal(model.groundLevel(plain, 'water'), 1);
});

test('the Human on the site has the traits of the table', () => {
    const table = traits.traitsFor('Human');
    assert.equal(human.ground, table.land * 10 + table.water);
    assert.equal(Boolean(human.team), table.team);
    assert.equal(human.crowd, table.crowd);
    assert.equal(human.crowdMost, table.crowdMost);
});

test('every screen gives the engine the same profile', async () => {
    const { toModel, mathLines } = await loadFighter();
    // The browser unpacks the short trait fields to exactly what the server builds.
    for (const animal of equipped) {
        const profile = toModel(lite(animal));
        assert.deepEqual(profile.traits, { ...animal.traits }, animal.name);
        assert.equal(profile.name, animal.name);
        assert.equal(profile.weight_kg, animal.weight_kg);
    }
    // The Human too, with the crowd share.
    assert.deepEqual(toModel({ n: 'Human', ...traits.compact('Human') }).traits, { ...byName.get('Human').traits });
    assert.equal(traits.compact('Human').cw, 0.55);
    assert.equal(traits.compact('Human').cm, 20);
    // So the Versus screen and the bracket game score a fight as the matchup pages and the API do.
    const pairs = [['Mongoose', 'Indian Cobra'], ['Great White Shark', 'African Lion'], ['Bengal Tiger', 'African Lion'], ['Gray Wolf', 'Grizzly Bear'], ['Saltwater Crocodile', 'Bengal Tiger'], ['Fisher', 'Porcupine']];
    for (const [left, right] of pairs) {
        const a = byName.get(left);
        const b = byName.get(right);
        for (const arena of ['neutral', 'land', 'water']) {
            for (const [na, nb] of [[1, 1], [3, 1], [10, 10]]) {
                const server = model.compareGroups(a, b, na, nb, { arena });
                const browser = model.compareGroups(toModel(lite(a)), toModel(lite(b)), na, nb, { arena });
                assert.equal(browser.probability, server.probability, `${na} ${left} vs ${nb} ${right}, ${arena}`);
                // The list a page shows adds up to the margin the win chance comes from.
                const shown = mathLines(browser, { one: left, all: left, count: na }, { one: right, all: right, count: nb });
                assert.ok(Math.abs(shown.reduce((sum, line) => sum + line.points, 0) - browser.margin) < 0.5, `${left} vs ${right}, ${arena}`);
                for (const line of shown) assert.ok(line.favors === left || line.favors === right);
            }
        }
    }
    // Each screen builds its profile in one place. The bracket game once left weight out,
    // so it disagreed with the Versus screen.
    const read = (file) => fs.readFileSync(path.join(checks.ROOT, file), 'utf8');
    assert.match(fighterSource, /weight_kg: animal\.w\b/);
    for (const file of ['astro/src/scripts/tournament.js', 'astro/src/scripts/versus.js']) {
        assert.match(read(file), /import \{[^}]*\btoModel\b[^}]*\} from '\.\/fighter\.js'/, file);
        assert.doesNotMatch(read(file), /weight_kg:/, `${file} builds no profile of its own`);
    }
    const api = read('api/battles.js');
    assert.match(api, /weight_kg: animal\.weight_kg\b/);
    assert.match(api, /traits: traitsFor\(animal\.name\)/);
    assert.match(read('astro/src/lib/catalog.js'), /traits: traitIndex\.traitsFor\(animal\.name\)/);
    assert.match(read('astro/src/pages/data/animals-lite.json.js'), /\.\.\.compactTraits\(animal\.name\)/);
});
