'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recordCall, readCalls, keepReason, callWords } = require('../astro/src/lib/call-streak.mjs');
const { countedAs, ONCE } = require('../astro/src/lib/counted.mjs');

function storage(t, raw = null) {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
    t.after(() => {
        if (before) Object.defineProperty(globalThis, 'localStorage', before);
        else delete globalThis.localStorage;
    });
    return store;
}

test('one call per pair per UTC day, with a run across midnight and a lasting best', t => {
    storage(t);
    assert.equal(readCalls().calls, 0);
    const pick = (a, b, right, time = 86400000) => recordCall(a, b, right, time);
    assert.equal(pick('A', 'B', true, 86399999).streak, 1);
    assert.equal(pick('B', 'A', true).streak, 2);
    assert.ok(pick('A', 'B', true).duplicate);
    assert.ok(pick('B', 'A', false).duplicate);
    assert.equal(pick('B', 'C', true).streak, 3);
    assert.deepEqual(pick('A', 'C', false), { previous: 3, streak: 0, best: 3, number: 4, correct: false, newBest: false });
    assert.equal(pick('A', 'D', true).newBest, false);
    assert.deepEqual(readCalls(), { calls: 5, right: 4, streak: 1, best: 3, pairs: ['A|B', 'B|C', 'A|C', 'A|D'], day: 1 });
});

test('blocked reads, refused writes and corrupt records produce no stats', t => {
    const store = storage(t);
    store.setItem = () => { throw new Error('full'); };
    assert.equal(recordCall('A', 'B', true), null);
    for (const raw of ['', '{', 'null', '{}', '{"streak":99}', '{"calls":1,"right":0,"streak":1,"best":1,"pairs":[],"day":1}']) {
        store.getItem = () => raw;
        assert.equal(readCalls(), null);
        assert.equal(recordCall('A', 'B', true), null);
    }
    store.getItem = () => { throw new Error('blocked'); };
    assert.equal(readCalls(), null);
    assert.equal(recordCall('A', 'B', true), null);
});

test('only an uninterrupted tail of these right calls earns the offer', () => {
    const picks = Array.from({ length: 30 }, (_, i) => ({ number: i + 1, correct: i >= 25 }));
    const line = (list, n = 5) => keepReason(true, { calls: 30, streak: n }, list);
    const normal = 'Make a free account to keep them.';
    const promise = 'Make a free account to keep them, and your streak of 5.';
    assert.equal(line(picks), promise);
    assert.equal(line(picks.slice(-5)), promise);
    assert.equal(line(picks.slice(-4)), normal);
    assert.equal(line(picks.toSpliced(27, 1)), normal);
    assert.equal(line(picks.toReversed()), normal);
    assert.equal(line([...picks, {}]), normal);
    assert.equal(line(picks.with(-1, {})), normal);
    assert.equal(line(picks.with(-6, { correct: true })), normal);
    assert.equal(line(picks.slice(-2), 2), normal);
    assert.match(line(picks.slice(-3), 3), /streak of 3\.$/);
    assert.equal(keepReason(true, null, picks), normal);
    assert.equal(keepReason(false, { calls: 30, streak: 5 }, picks), 'Log in or make a free account to keep them.');
});

test('right and wrong words distinguish a new best, a tie, a longer best and a short run', () => {
    const yes = { correct: true, winner: 'Gorilla' };
    const no = { correct: false, winner: 'Grizzly Bear' };
    assert.equal(callWords(yes), 'You called it!');
    assert.equal(callWords(yes, { streak: 1, newBest: true }), 'You called it! Gorilla won.');
    assert.equal(callWords(yes, { streak: 2, newBest: true }), 'You called it! 2 right in a row.');
    assert.equal(callWords(yes, { streak: 3, newBest: true }), "You called it! 3 right in a row. That's your best.");
    assert.equal(callWords(yes, { streak: 5, best: 5 }), 'You called it! 5 right in a row.');
    assert.equal(callWords(yes, { streak: 5, best: 8 }), 'You called it! 5 right in a row. Your best is 8.');
    for (const previous of [0, 1]) assert.equal(callWords(no, { previous }), 'Grizzly Bear won this one.');
    assert.equal(callWords(no, { previous: 2, best: 2 }), "Grizzly Bear won. Your streak ends at 2. That's your best so far.");
    assert.equal(callWords(no, { previous: 5, best: 8 }), 'Grizzly Bear won. Your streak ends at 5. Your best is 8.');
});

test('only a right call with a loaded fan split at both limits gets the underdog line', () => {
    const fan = { totalVotes: 20, animal1Percentage: 30, animal2Percentage: 70 };
    const say = (split, side = 'a') => callWords({ correct: true }, { streak: 5, best: 8 }, split, side);
    assert.equal(say(fan), 'You called it! 5 right in a row. Only 30% of fans called that.');
    assert.equal(callWords({ correct: true }, { streak: 3, newBest: true }, fan, 'a'),
        "You called it! 3 right in a row. That's your best. Only 30% of fans called that.");
    assert.match(say({ totalVotes: 100, animal2Percentage: 23 }, 'b'), /Only 23% of fans called that\.$/);
    for (const split of [null, {}, { totalVotes: 20 }, { ...fan, totalVotes: 19 }, { ...fan, animal1Percentage: 31 }]) {
        assert.match(say(split), /Your best is 8\.$/);
    }
    assert.doesNotMatch(say(fan, 'b'), /fans/);
    assert.doesNotMatch(callWords({ correct: false, winner: 'Bear' }, {}, fan, 'a'), /fans/);
});

test('each milestone is counted once per view', () => {
    for (const n of [3, 5, 10]) {
        const name = 'call_streak_' + n;
        assert.ok(ONCE.has(name));
        assert.equal(countedAs(name), name);
    }
    assert.equal(countedAs('call_streak_4'), '');
});
