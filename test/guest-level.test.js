'use strict';

// The level a guest sees next to "Sign up" (astro/src/lib/guest-level.mjs) is the one an account would start with, so its
// numbers have to be the server's.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIONS } = require('../lib/economy');
const { calculateLevelFromTotalXp } = require('../lib/xpSystem');
const { EXTRA, payFor } = require('../lib/extreme-pay.mjs');
const { dayNumber, dayStart, keepRound, saveKey } = require('../astro/src/lib/extreme-diff-day.mjs');
const { PENDING, PICK, guestLevel, levelOf } = require('../astro/src/lib/guest-level.mjs');

const today = dayNumber(Date.now());
const noon = dayStart(today) + 12 * 3600000;
function device(entries = {}) {
    const store = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) } });
}
const played = (score, more = {}) => ({ picks: Array.from({ length: 7 }, (_, index) => `animal-${index}`), startedAt: null, score, ...more });
const pick = (index, at = noon) => ({ kind: 'fight', a: `a${index}`, b: `b${index}`, pick: `a${index}`, at });

test('a pick pays here what the server pays for one', () => {
    const { coins, xp, cap } = ACTIONS.matchup_call;
    assert.deepEqual({ ...PICK }, { coins, xp, cap });
});

test('the levels are the server’s', () => {
    for (let xp = 0; xp < 14000; xp += 3) assert.equal(levelOf(xp), calculateLevelFromTotalXp(xp).level, `${xp} XP`);
});

test('everything an account is paid for at once counts, and nothing else', () => {
    device();
    assert.deepEqual(guestLevel(noon), { coins: 0, xp: 0, level: 1 });

    device({ [saveKey(today)]: played(640), [PENDING]: [...Array.from({ length: 30 }, (_, index) => pick(index)), pick(99, noon - 8 * 86400000), { kind: 'rank', name: 'Lion', type: 'up', at: noon }] });
    for (const round of [4, 5]) keepRound({ round, picks: played(0).picks, score: 200 });
    const day = payFor(640, 1);
    const xp = day.xp + 2 * EXTRA.xp + PICK.cap * PICK.xp;
    assert.deepEqual(guestLevel(noon), { coins: day.coins + 2 * EXTRA.coins + PICK.cap * PICK.coins, xp, level: calculateLevelFromTotalXp(xp).level });

    const other = { xp: 60, coins: 100 };
    assert.deepEqual(guestLevel(noon, other), { coins: guestLevel(noon).coins + 100, xp: xp + 60, level: calculateLevelFromTotalXp(xp + 60).level });
    assert.equal(guestLevel(noon).xp, xp, 'the game on screen is added only once');

    // What an account already has, and a game from before the paid week, are not waiting any more.
    device({ [saveKey(today)]: played(640, { saved: true }), [saveKey(today - 8)]: played(500) });
    assert.deepEqual(guestLevel(noon), { coins: 0, xp: 0, level: 1 });
});

test('a browser that keeps nothing has no level', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
    assert.equal(guestLevel(noon).level, 1);
});
