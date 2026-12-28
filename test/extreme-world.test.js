'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { keepSpot, nth, placeWords, shareWords, spotOf, startWords } = require('../astro/src/lib/extreme-world.mjs');

const world = (players, place, more = {}) => ({ finished: players + 40, players, best: 455, mine: { place, score: 300, below: players - place, staff: false, guest: false, ...more } });

test('places are said the way people say them', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112, 1003].map(nth), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th', '1,003rd']);
});

test('before playing: nobody, one person, many', () => {
    assert.deepEqual(startWords({ finished: 0, players: 0, best: null }), ['Nobody on the site has finished today yet.', 'Number 1 is still free.']);
    assert.deepEqual(startWords({ finished: 3, players: 0, best: null }), ['3 people on the site have finished today.', 'Number 1 is still free.'], 'guests are counted, but none of them is on the list');
    assert.deepEqual(startWords({ finished: 1, players: 1, best: 455 }), ['1 person on the site has finished today.', 'The score to beat is 455.']);
    assert.deepEqual(startWords({ finished: 4, players: 2, best: 455 }), ['4 people on the site have finished today.', 'The score to beat is 455.']);
});

test('after playing: the place, and who it is among', () => {
    assert.deepEqual(placeWords(world(31, 14)), ['14th on today’s leaderboard', 'of 31 players so far']);
    assert.deepEqual(placeWords(world(1, 1)), ['1st on today’s leaderboard', 'and the only one so far']);
    assert.deepEqual(placeWords(world(34, 17), 13), ['17th on today’s leaderboard', '3 players passed you. 34 players so far']);
    assert.deepEqual(placeWords(world(34, 15), 13), ['15th on today’s leaderboard', '1 player passed you. 34 players so far']);
    assert.deepEqual(placeWords(world(34, 14), 13), ['14th on today’s leaderboard', 'of 34 players so far'], 'nobody passed them');
    assert.deepEqual(placeWords(world(33, 12), 13), ['12th on today’s leaderboard', 'of 33 players so far'], 'somebody ahead deleted their account');
    assert.deepEqual(placeWords(world(5, 3, { staff: true })), ['You’d be 3rd on today’s leaderboard', 'of 5 players so far. Staff don’t count']);
    assert.deepEqual(placeWords(world(1, 2, { staff: true })), ['You’d be 2nd on today’s leaderboard', 'of 1 player so far. Staff don’t count']);
});

test('a guest hears which place is theirs, and that it takes an account', () => {
    assert.deepEqual(placeWords(world(6, 3, { guest: true })), ['3rd place is yours', 'Make a free account to get on the list.']);
    assert.deepEqual(placeWords(world(0, 1, { guest: true, below: 0 })), ['1st place is yours', 'Make a free account to get on the list.']);
    assert.deepEqual(placeWords(world(6, 5, { guest: true }), 2), ['5th place is yours', 'Make a free account to get on the list.']);
    assert.equal(shareWords(world(6, 3, { guest: true })), 'Good for 3rd on today’s Animal Battle Stats leaderboard');
});

test('from a thousand people on it is how many you beat, never rounded up', () => {
    assert.deepEqual(placeWords(world(999, 170)), ['170th on today’s leaderboard', 'of 999 players so far']);
    assert.deepEqual(placeWords(world(1000, 170)), ['You beat 83% of today’s leaderboard', 'of 1,000 players so far']);
    assert.deepEqual(placeWords(world(1001, 2)), ['2nd on today’s leaderboard', 'of 1,001 players so far'], 'the first hundred keep their place');
    assert.deepEqual(placeWords(world(1001, 101)), ['You beat 89% of today’s leaderboard', 'of 1,001 players so far']);
    assert.deepEqual(placeWords(world(1001, 1001)), ['1,001st on today’s leaderboard', 'of 1,001 players so far'], 'nobody hears that they beat 0%');
});

test('what gets shared starts with the place', () => {
    assert.equal(shareWords(world(31, 14)), '14th on today’s Animal Battle Stats leaderboard');
    assert.equal(shareWords(world(1000, 170)), 'I beat 83% of today’s leaderboard');
    assert.equal(shareWords(world(5, 3, { staff: true })), '');
    assert.equal(shareWords({ finished: 4, best: 455, mine: null }), '');
    assert.equal(shareWords(null), '');
});

test('the sign-up page names the place of this score on this day and of nothing else', () => {
    const kept = {}; const store = { setItem: (key, value) => { kept[key] = value; }, getItem: (key) => kept[key] ?? null };
    assert.equal(spotOf(5, 112, store), '');
    keepSpot({ day: 5, score: 112, words: '3rd place is yours' }, store);
    assert.equal(spotOf(5, 112, store), '3rd place is yours');
    assert.equal(spotOf(6, 112, store), '', 'yesterday’s place is gone');
    assert.equal(spotOf(5, 131, store), '', 'another score has another place');
    kept['abs-spot'] = 'broken'; assert.equal(spotOf(5, 112, store), '');
    assert.equal(spotOf(5, 112, null), '', 'storage is blocked');
});
