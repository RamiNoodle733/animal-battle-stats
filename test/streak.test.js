'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dayIndex, normalizeEconomy, economyState } = require('../lib/economy');
const { dayStart, onThisDevice } = require('../astro/src/lib/extreme-diff-day.mjs');
const { newSave, addGames, streakNow, nextStreak } = require('../lib/extreme-pay.mjs');
const mystery = require('../astro/src/lib/mystery.mjs');
const rare = require('../astro/src/lib/rare-day.mjs');
const { DAILY, history, settleDays, runState } = require('../lib/daily-run.mjs');
const { importGames } = require('../astro/src/lib/device-run.mjs');
const plan = require('../data/mystery-fighters.json');
const today = 80;
const now = dayStart(today) + 3600000;
const utc = dayIndex(now);
const picks = Array.from({ length: 7 }, (_, i) => 'animal-' + i);
const extreme = day => ({ day, score: 310, picks, grades: picks.map(() => 'mid') });
const games = {
    extreme: [newSave, addGames, extreme],
    mystery: [mystery.newSave, mystery.addDays, day => ({ day, tries: picks, found: true })],
    rare: [rare.newSave, rare.addDays, day => ({ day, typed: picks, points: 200, kinds: 'ccccccc' })]
};
function play(eco, name, day) {
    const [make, add, game] = games[name];
    return add(eco[name] ||= make(), [game(day)], today)[0];
}

test('512 old saves keep every active counter, best, legacy result and payment', () => {
    for (let n = 0; n < 512; n++) {
        const raw = { owned: ['frame_gold'], cards: { otter: { at: 1 } } };
        for (let i = 0; i < 9; i++) {
            if (!(n & (1 << i))) continue;
            const name = Object.keys(games)[(n % 3 + i) % (1 + n % 3)];
            play(raw, name, today - 9 + i);
        }
        if (n % 5 === 1) raw.login = { run: 14, best: 16, day: utc - (n % 4 + 1), step: 7, savedDay: n % 2 ? null : utc - 4 };
        if (n % 19 === 0) raw.rare = { days: 'bad', last: 'no', best: 3, streak: 'bad' };
        const eco = normalizeEconomy(raw, utc);
        assert.deepEqual(normalizeEconomy(eco, utc), eco);
        assert.deepEqual(eco.cards, raw.cards);
        assert.ok(eco.owned.includes('frame_gold'));
        const state = economyState(eco, now);
        const previous = history(eco, today);
        const old = structuredClone(eco);
        const results = [];
        for (const name of Object.keys(games)) {
            assert.ok(state[name].streak >= streakNow(eco[name], today).streak);
            assert.ok(state.have.dayRun >= (eco[name]?.best || 0));
            const expected = play(old, name, today);
            const actual = play(eco, name, today);
            assert.deepEqual(eco[name], old[name]);
            results.push({ ...actual, name, expected });
        }
        const before = nextStreak({ ...eco.run, streak: eco.run.days }, today);
        settleDays(eco.run, results, today, previous);
        assert.equal(eco.run.last, today);
        assert.equal(eco.run.days, Math.max(before.streak, ...results.map(row => row.expected.streak)));
        for (const row of results) {
            assert.equal(row.streak, eco.run.days);
            assert.ok(row.coins >= row.expected.coins && row.xp >= row.expected.xp);
            assert.equal(row.lines.find(line => line.key === 'streak')?.xp || 0, 5 * Math.min(10, row.streak - 1));
        }
        const saved = structuredClone(eco);
        settleDays(eco.run, results, today, history(eco, today));
        assert.deepEqual(eco, saved);
        assert.deepEqual(normalizeEconomy(eco, utc + 1).run, saved.run);
    }
});

test('a shield covers one gap, then needs seven days, including over UTC midnight', () => {
    const eco = normalizeEconomy({ login: { run: 6, day: utc - 2, savedDay: null } }, utc);
    assert.equal(runState(eco.run, today).saving, true);
    const add = day => settleDays(eco.run, [{ day, streak: 1, lines: [] }], day);
    add(today);
    assert.deepEqual(eco.run, { days: 7, last: today, best: 7, shield: today });
    add(today);
    assert.equal(eco.run.days, 7);
    add(today + 2);
    assert.equal(eco.run.days, 1);
    for (let day = today + 3; day <= today + 5; day++) add(day);
    add(today + 7);
    assert.equal(eco.run.shield, today + 7);
    assert.equal(eco.run.days, 5);
    const empty = normalizeEconomy({}, utc);
    empty.login = { run: 4, day: utc, best: 4 };
    assert.equal(normalizeEconomy(empty, utc + 1).run.days, 0);
});

test('a guest joins with alternating games, one language-independent Rare Spawn and no totals sent', async t => {
    const store = new Map();
    const put = (key, value) => store.set(key, JSON.stringify(value));
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) } });
    t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
    put('abs-extreme-rounds', { wait: [] });
    put('abs-mystery-run', { over: true });
    put('abs-extreme-diff-76', { picks: [1, 2, 3, null, null, null, null] });
    put('abs-rare-de-77', { typed: picks, picks: picks.map(() => ({ points: 20 })) });
    put('abs-rare-fr-77', { typed: picks, picks: picks.map(() => ({ points: 20 })) });
    for (const day of [78, 80]) put('abs-mystery-' + day, { tries: [mystery.hiddenOn(day, plan)], over: true });
    put('abs-extreme-diff-79', extreme(79));
    const guest = onThisDevice(today);
    assert.equal(guest.streak, 4);
    const eco = normalizeEconomy({}, utc);
    const result = await importGames({ economy: economyState(eco, now) }, today, async (action, batch) => {
        assert.equal(action, 'daily-games');
        assert.equal(batch.body.rare.length, 1);
        assert.equal(batch.body.rare[0].tongue, 'de');
        assert.deepEqual(Object.keys(batch.body.extreme[0]), ['day', 'picks']);
        const days = [];
        for (const [name, sent] of Object.entries(batch.body)) {
            for (const game of sent) {
                assert.ok(DAILY[name].finished({ ...game, found: true }));
                const [make, add] = games[name];
                const checked = name === 'extreme' ? extreme(game.day) : name === 'mystery' ? { ...game, found: true }
                    : { ...game, points: 140, kinds: 'ccccccc' };
                days.push({ ...add(eco[name] ||= make(), [checked], today)[0], name });
            }
        }
        settleDays(eco.run, days, today);
        return { ok: true, body: { data: { economy: economyState(eco, now), days } } };
    });
    for (const name of Object.keys(games)) assert.equal(result.economy[name].streak, guest.streak);
    for (const key of ['coins', 'xp']) assert.equal(result.days.reduce((sum, row) => sum + row[key], 0), guest[key]);
    const { showcase } = require('../lib/player-profile');
    const { weeksOf } = require('../astro/src/lib/extreme-diff-calendar.mjs');
    const profile = showcase(eco, { now }).extreme;
    const calendar = weeksOf(profile.days, today, profile.streak, profile.calendar).flat();
    assert.deepEqual(calendar.filter(cell => cell.run).map(cell => cell.day), [77, 78, 79, 80]);
    assert.deepEqual(calendar.filter(cell => cell.daily).map(cell => cell.day), [77, 78, 80]);
    assert.equal(onThisDevice(today).xp, 0);
    assert.equal(onThisDevice(today).streak, guest.streak);
});

test('the actual reward transaction saves a device once, and the gift cannot grow it later', async t => {
    const mongoose = require('mongoose');
    const log = require.resolve('../lib/site-events');
    const prior = require.cache[log];
    require.cache[log] = { exports: { recordSiteEvent: async () => {} } };
    t.after(() => { if (prior) require.cache[log] = prior; else delete require.cache[log]; });
    const User = require('../lib/models/User');
    const RewardClaim = require('../lib/models/RewardClaim');
    const SaveBackup = require('../lib/models/SaveBackup');
    const { claimGames, claimExtreme, claimDaily } = require('../lib/rewards');
    let user;
    const claims = new Set();
    const reset = () => {
        user = new User({ username: 'test_owl', level: 95, xp: 0, battlePoints: 70 });
        claims.clear();
    };
    reset();
    t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: work => work(), endSession() {} }));
    t.mock.method(User, 'findById', () => ({ session: async () => user }));
    t.mock.method(User, 'aggregate', () => ({ option: async () => {} })); // weekly passing notice
    t.mock.method(User.prototype, 'save', async () => user);
    t.mock.method(SaveBackup, 'updateOne', async () => {});
    t.mock.method(RewardClaim, 'create', async rows => {
        for (const row of rows) {
            assert.ok(!claims.has(row.claimKey));
            claims.add(row.claimKey);
        }
    });
    const written = [];
    t.mock.method(require('../lib/models/GameRound'), 'find', () => ({ lean: () => written }));
    t.mock.method(require('../lib/models/GameRound'), 'insertMany', async (rows, { session }) => {
        assert.ok(session.withTransaction);
        written.push(...rows);
    });
    const stamp = dayStart(5) + 1000;
    const batch = { extreme: [extreme(2), extreme(5)], mystery: [games.mystery[2](3), games.mystery[2](5)],
        rare: [4, 5].map(d => ({ ...games.rare[2](d), picks: [['Cat', 50], ['Owl', 50], ['Dog', 50], ['Elk', 50]] })) };
    const result = await claimGames('one', batch, stamp);
    assert.deepEqual(result.days.filter(d => d.day === 5).map(d => d.streak), [4, 4, 4]);
    assert.deepEqual(user.economy.run, { last: 5, days: 4, best: 4, shield: null });
    assert.equal(user.economy.extreme.streak, 1);
    assert.equal(user.economy.mystery.streak, 2);
    assert.equal(user.economy.rare.streak, 2);
    assert.equal(claims.size, 6);
    assert.deepEqual(written.map(r => r.game), ['mystery', 'mystery', 'rare', 'rare']);
    const before = user.toObject();
    assert.equal((await claimGames('one', batch, stamp)).xp, 0);
    assert.deepEqual(user.toObject(), before);
    const now = dayStart(6);
    const picks = ['hippopotamus', 'african-lion', 'saltwater-crocodile', 'grizzly-bear', 'komodo-dragon', 'king-cobra', 'asian-elephant'];
    const feral = require('../lib/game-day.js').checkDays('feral', [{ day: 6, picks }], now);
    const combined = await claimGames('one', { feral, mystery: [games.mystery[2](6)] }, now);
    assert.deepEqual(combined.days.map(row => row.streak), [5, 5]);
    assert.equal(combined.economy.feral.game.points, 602);
    assert.equal(combined.economy.feral.game.coins, 782);
    assert.equal(combined.economy.feral.extremes, 6);
    assert.equal(user.economy.run.days, 5);
    assert.equal(claims.size, 8);
    assert.equal((await claimGames('one', { feral }, now)).coins, 0);
    assert.equal(user.economy.feral.played, 1);
    assert.equal(user.economy.rounds.played, before.economy.rounds.played);
    reset();
    for (const d of [1, 2, 3]) await claimDaily('one', dayStart(d));
    assert.equal(user.economy.run.days, 0);
    for (const d of [4, 5]) {
        await claimExtreme('one', [extreme(d)], dayStart(d));
        assert.equal(user.economy.run.days, d - 3);
        assert.equal(user.economy.extreme.streak, d);
    }
});

test('sixty dates can come along, only seven pay, and the new day never credits extras', () => {
    const results = Array.from({ length: 60 }, (_, i) => ({
        name: i % 2 ? 'rare' : 'mystery', day: today - 59 + i, streak: 1, ...rare.payFor(100, 1)
    }));
    const eco = normalizeEconomy({}, utc);
    settleDays(eco.run, results, today);
    assert.equal(eco.run.days, 60);
    assert.equal(results.filter(row => row.coins).length, 7);
    for (const row of results.slice(-7)) assert.deepEqual([row.coins, row.xp], [400, 120]);
    assert.equal(DAILY.extreme.finished({ picks: [1, 2, 3, null, null, null, null] }), false);
    assert.equal(DAILY.rare.finished({ typed: [1, 2, 3, null, null, null, null] }), false);
    assert.equal(DAILY.mystery.finished({ tries: picks }), false);
});
