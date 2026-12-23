'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { nth, placeWords, shareWords, startWords } = require('../astro/src/lib/extreme-world.mjs');

const world = (finished, place, more = {}) => ({ finished, best: 455, mine: { place, score: 300, below: finished - place, staff: false, ...more } });

test('places are said the way people say them', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112, 1003].map(nth), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th', '1,003rd']);
});

test('before playing: nobody, one person, many', () => {
    assert.deepEqual(startWords({ finished: 0, best: null }), ['Nobody in the world has finished today yet.', 'Finish now and you’re number 1.']);
    assert.deepEqual(startWords({ finished: 1, best: 455 }), ['1 person in the world has finished today.', 'The best is 455.']);
    assert.deepEqual(startWords({ finished: 4, best: 455 }), ['4 people in the world have finished today.', 'The best is 455.']);
});

test('after playing: the place, and who it is among', () => {
    assert.deepEqual(placeWords(world(31, 14)), ['14th in the world today', 'of 31 people so far']);
    assert.deepEqual(placeWords(world(1, 1)), ['1st in the world today', 'and the only one so far']);
    assert.deepEqual(placeWords(world(34, 17), 13), ['17th in the world now', '3 people passed you. 34 people so far']);
    assert.deepEqual(placeWords(world(34, 14), 13), ['14th in the world today', 'of 34 people so far'], 'nobody passed them');
    assert.deepEqual(placeWords(world(33, 12), 13), ['12th in the world today', 'of 33 people so far'], 'somebody ahead deleted their account');
    assert.deepEqual(placeWords(world(5, 3, { staff: true })), ['You’d be 3rd in the world today', 'of 5 people so far. Staff don’t count']);
});

test('from a thousand people on it is how many you beat, never rounded up', () => {
    assert.deepEqual(placeWords(world(999, 170)), ['170th in the world today', 'of 999 people so far']);
    assert.deepEqual(placeWords(world(1000, 170)), ['You beat 83% of today’s players', '1,000 people have finished so far']);
    assert.deepEqual(placeWords(world(1001, 2)), ['2nd in the world today', 'of 1,001 people so far'], 'the first hundred keep their place');
    assert.deepEqual(placeWords(world(1001, 101)), ['You beat 89% of today’s players', '1,001 people have finished so far']);
    assert.deepEqual(placeWords(world(1001, 1001)), ['1,001st in the world today', 'of 1,001 people so far'], 'nobody hears that they beat 0%');
});

test('what gets shared starts with the place', () => {
    assert.equal(shareWords(world(31, 14)), '14th in the world at this today');
    assert.equal(shareWords(world(1000, 170)), 'I beat 83% of today’s players at this');
    assert.equal(shareWords(world(5, 3, { staff: true })), '');
    assert.equal(shareWords({ finished: 4, best: 455, mine: null }), '');
    assert.equal(shareWords(null), '');
});
