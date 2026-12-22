'use strict';

// The Barely game (/barely): every opponent it can deal has a fair, close answer, and the rules hold.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const pools = require('../data/barely-fighters.json');

const root = path.resolve(__dirname, '..');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const built = fs.existsSync(lite);
const rules = import('../astro/src/lib/barely.mjs');

test('each day deals seven different opponents, the same for everyone', async () => {
    const { deal, ROUNDS } = await rules;
    const sets = new Set();
    for (let day = 0; day < 400; day += 1) {
        const rounds = deal(day, pools);
        assert.deepEqual(rounds, deal(day, pools));
        assert.equal(rounds.length, ROUNDS);
        assert.equal(new Set(rounds.map((round) => round.slug)).size, ROUNDS, `day ${day}`);
        assert.equal(rounds.filter((round) => round.arena === 'water').length, 2);
        for (const { slug, arena } of rounds) assert.ok(pools[arena].includes(slug), `${slug} ${arena}`);
        sets.add(rounds.map((round) => round.slug).join());
    }
    assert.equal(sets.size, 400);
    // Yesterday's opponents never come straight back within one pass of the pool.
    const seen = Array.from({ length: Math.floor(pools.land.length / 5) }, (_, day) => deal(day, pools).filter((round) => round.arena === 'land').map((round) => round.slug)).flat();
    assert.equal(new Set(seen).size, seen.length);
});

test('every opponent can be barely beaten by an animal that belongs in that arena', { skip: !built && 'dist/ not built' }, async () => {
    const { canFight, closest, fight } = await rules;
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const animals = JSON.parse(fs.readFileSync(lite, 'utf8'));
    for (const arena of ['land', 'water']) {
        const models = new Map(animals.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]));
        assert.equal(new Set(pools[arena]).size, pools[arena].length);
        for (const slug of pools[arena]) {
            assert.ok(models.has(slug), `${slug} fights ${arena}`);
            const best = closest(engine, models, slug, arena, [], 400);
            assert.ok(best.length >= 8, `${slug}: only ${best.length} winners`);
            assert.ok(best[0].percent <= 54, `${slug}: closest is ${best[0].slug} at ${best[0].percent}%`);
            assert.ok(best[0].points >= 90, `${slug}: best score ${best[0].points}`);
        }
        const [first, second] = closest(engine, models, pools[arena][0], arena);
        assert.equal(closest(engine, models, pools[arena][0], arena, [first.slug])[0].slug, second.slug);
        const result = fight(engine, models.get(first.slug), models.get(pools[arena][0]), arena);
        assert.equal(result.grade, 'barely');
    }
    const bySlug = new Map(animals.map((animal) => [animal.s, animal]));
    for (const [slug, land, water] of [['blue-whale', false, true], ['hummingbird', true, false], ['gray-wolf', true, false], ['emperor-penguin', true, true], ['vampire-bat', true, false], ['saltwater-crocodile', true, true]]) {
        assert.equal(canFight(bySlug.get(slug), 'land'), land, `${slug} on land`);
        assert.equal(canFight(bySlug.get(slug), 'water'), water, `${slug} in water`);
    }
});

test('closer wins score more, and only wins score', async () => {
    const { pointsFor, gradeFor, MAX_SCORE, ROUNDS, titleFor, squares } = await rules;
    assert.equal(pointsFor(51, true), 100);
    assert.equal(pointsFor(99, true), 5);
    assert.equal(pointsFor(50, false), 0);
    for (let percent = 52; percent <= 99; percent += 1) assert.ok(pointsFor(percent, true) <= pointsFor(percent - 1, true));
    assert.equal(MAX_SCORE, ROUNDS * pointsFor(51, true));
    assert.deepEqual([51, 60, 75, 95].map((percent) => gradeFor(percent, 'win')), ['barely', 'close', 'easy', 'overkill']);
    assert.equal(gradeFor(55, 'win'), 'barely');
    assert.equal(gradeFor(49, 'loss'), 'loss');
    assert.notEqual(titleFor(700), titleFor(0));
    assert.equal([...squares([{ grade: 'barely' }, { grade: 'loss' }, { grade: 'none' }])].length, 3);
});

test('streaks count finished days and the clock runs to midnight UTC', async () => {
    const { streak, untilNext, dayNumber, dayStart } = await rules;
    assert.equal(streak(10, (day) => day >= 7), 4);
    assert.equal(streak(10, (day) => day >= 7 && day < 10), 3);
    assert.equal(streak(10, () => false), 0);
    assert.equal(untilNext(Date.UTC(2026, 11, 22, 23, 59, 30)), '1m');
    assert.equal(untilNext(Date.UTC(2026, 11, 22, 16, 48)), '7h 12m');
    assert.equal(dayNumber(dayStart(5)), 5);
    assert.equal(dayNumber(dayStart(5) - 1), 4);
});
