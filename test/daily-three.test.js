// "2 of 3 done today" reads what the three daily games keep on a device. When one of them keeps it differently, this fails.
const test = require('node:test');
const assert = require('node:assert/strict');

const kept = new Map();
globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) };
const { THREE, doneOn } = require('../astro/src/lib/daily-three.mjs');
const extreme = require('../astro/src/lib/extreme-diff-day.mjs');
const mystery = require('../astro/src/lib/mystery.mjs');
const rare = require('../astro/src/lib/rare-day.mjs');
const { SIZE } = require('../astro/src/lib/rare.mjs');
const plan = require('../data/mystery-fighters.json');

const DAY = plan.first + 3;
const fights = (count) => kept.set(extreme.saveKey(DAY), JSON.stringify({ picks: Array(count).fill('gray-wolf'), startedAt: 1 }));
const questions = (count) => rare.keepGame(DAY, { typed: Array(count).fill('okapi'), picks: Array(count).fill({ name: 'Okapi', points: 50 }) });

test('a game counts from its last answer on, and only for its day', () => {
    assert.deepEqual(doneOn(DAY), []);
    fights(extreme.ROUNDS - 1);
    questions(SIZE - 1);
    mystery.keepGame(DAY, ['gray-wolf']);
    assert.deepEqual(doneOn(DAY), []);
    fights(extreme.ROUNDS);
    assert.ok(extreme.finished(extreme.savedGame(DAY)));
    assert.deepEqual(doneOn(DAY), ['extreme-diff']);
    questions(SIZE);
    assert.ok(rare.finished(rare.savedGame(DAY)));
    assert.deepEqual(doneOn(DAY), ['extreme-diff', 'rare-spawn']);
    mystery.keepGame(DAY, ['gray-wolf', mystery.hiddenOn(DAY, plan)], { over: true });
    assert.ok(mystery.finishedOn(DAY, plan));
    assert.deepEqual(doneOn(DAY), THREE);
    assert.deepEqual(doneOn(DAY + 1), []);
});

test('a game from the account counts too, and a save somebody broke doesn’t stop the page', () => {
    mystery.keepGame(DAY + 1, ['gray-wolf'], { saved: true });
    assert.deepEqual(doneOn(DAY + 1), ['mystery-fighter']);
    assert.equal(mystery.savedGame(DAY + 1).saved, true);
    kept.set(extreme.saveKey(DAY + 1), '{');
    kept.set(`abs-rare-${DAY + 1}`, 'null');
    assert.deepEqual(doneOn(DAY + 1), ['mystery-fighter']);
});

test('a translated Rare Spawn day also counts for the next game', () => {
    kept.set(`abs-rare-de-${DAY + 2}`, JSON.stringify({ typed: Array(SIZE).fill('okapi') }));
    assert.deepEqual(doneOn(DAY + 2), ['rare-spawn']);
    assert.deepEqual(doneOn(DAY + 3), []);
});
