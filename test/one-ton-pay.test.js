'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/one-ton-test';
const mongoose = require('mongoose');
const User = require('../lib/models/User');
const Run = require('../lib/models/TonRun');
const Claim = require('../lib/models/RewardClaim');
const Backup = require('../lib/models/SaveBackup');
const extreme = require('../lib/extreme');
const { checked, table } = require('../lib/one-ton');
const { ton, buildRewardClaimKey } = require('../lib/rewards');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { rules } = require('../astro/src/lib/one-ton.mjs');
const { land } = require('../scripts/build-one-ton.mjs');
const { syncTon, readTon, writeTon } = require('../astro/src/scripts/one-ton-save.js');
const game = rules(land);
const day = 20, now = dayStart(day) + 500;
const picks = ['african-lion', 'gray-wolf', 'leopard'];
const daily = { day, picks, stopped: true };

test('a daily save requires a finished, legal line, no extra or friend fields', () => {
    const check = body => checked('ton', body, day, game);
    assert.throws(() => check({ day, picks }), /Finish/);
    assert.throws(() => check({ day, picks: [], stopped: true }), /Finish/);
    for (const invalid of [null, {}, ['orca'], [null], ['african-elephant'], ['goose', 'goose'], Array(33).fill('goose')]) {
        assert.throws(() => check({ ...daily, picks: invalid }));
    }
    for (const value of [day - 8, day + 1, 'bcdfg', '20', -1, 1.1, null]) assert.throws(() => check({ ...daily, day: value }));
    for (const field of [{ code: 'bcdfg' }, { friend: day - 1 }, { extra: true }, { r: 'bcdfg' }, { n: 30 }, { xp: 50 }, { left: 1999 }]) {
        assert.throws(() => check({ ...daily, ...field }));
    }
    assert.throws(() => checked('ton-extra', { ...daily, code: 'bcdfg' }, day, game));
    assert.throws(() => checked('ton-extra', { code: day, picks, stopped: true }, day, game));
    const archived = { friendDay: day - 1, picks, stopped: true };
    assert.throws(() => check(archived));
    assert.throws(() => checked('ton-extra', { ...archived, friendDay: day }, day, game));
    const friend = checked('ton-extra', archived, day, game);
    assert.equal(friend.pay, null);
    assert.equal(friend.d, day);
    assert.ok(friend.r);
    assert.equal(friend.run.foe, game.replay(day - 1, picks).foe);
    assert.equal(check({ ...daily, day: day - 7 }).d, day - 7);
    assert.deepEqual(check({ ...daily, picks: picks.slice(0, 2) }).pay, { coins: 0, xp: 0 });
    assert.deepEqual(check(daily).pay, { coins: 160, xp: 66 });
});

function harness(t) {
    const user = new User({ username: 'runner', level: 1, xp: 0, battlePoints: 0 });
    const rows = new Map(), claims = [], backups = [];
    const session = { withTransaction: async fn => fn(), endSession: async () => {} };
    const mock = (target, method, fn) => t.mock.method(target, method, fn);
    mock(extreme, 'loadFighters', async () => ({ land }));
    mock(mongoose, 'startSession', async () => session);
    mock(User, 'aggregate', () => ({ option: async () => [] }));
    mock(User, 'findById', () => ({ session: async () => user }));
    mock(user, 'save', async () => user);
    mock(require('../lib/site-events'), 'recordSiteEvent', async () => {});
    mock(Backup, 'updateOne', async (...args) => backups.push(args));
    mock(Claim, 'create', async docs => claims.push(...docs));
    mock(Run, 'init', async () => {});
    mock(Run, 'findById', id => ({ session: () => ({ lean: async () => rows.get(id) }) }));
    mock(Run, 'countDocuments', () => ({ session: async () => [...rows.values()].filter(r => r.slot).length }));
    mock(Run, 'create', async ([row]) => {
        if (rows.has(row._id)) throw Object.assign(new Error(), { code: 11000 });
        rows.set(row._id, row);
    });
    return { rows, claims, backups, user, save: (action, sent) => ton(user._id, action, sent, now) };
}

test('the day pays and backs up once, including simultaneous requests, and reaches the week', async t => {
    const { save, rows, user, claims, backups } = harness(t);
    const both = await Promise.all([save('ton', daily), save('ton', daily)]);
    assert.equal(both.filter(r => r.duplicate).length, 1);
    assert.equal(both.reduce((n, r) => n + r.xp, 0), 66);
    assert.equal(user.week.xp, 66);
    assert.equal(user.lifetimeXp, 66);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].claimKey, buildRewardClaimKey(user._id, 'ton', String(day)));
    assert.equal(claims[0].bpAwarded, 160);
    assert.equal(rows.size, 1);
    const [row] = rows.values();
    assert.equal(row.left, game.replay(day, picks).left);
    assert.equal(row.r, null);
    assert.equal(row.slot, 0);
    assert.equal(user.economy.ton.best, 3);
    assert.equal(backups.length, 1);
    await save('ton', { ...daily, day: day - 1 });
    assert.equal(user.economy.ton.game.day, day);
    assert.equal(backups.length, 1);
});

test('One Ton and Extreme Diff use the same five paid starts, with replay-only records beyond them', async t => {
    const { user, save, claims } = harness(t);
    const { EXTRA, addRounds, newRounds } = require('../lib/extreme-pay.mjs');
    const { startId, answer } = require('../lib/allowance.mjs');
    const { addGames } = require('../lib/game-record.mjs');
    const starts = [];
    for (let i = 0; i < 6; i++) {
        const id = startId(i === 4 || i === 5 ? 'ton' : 'extra', i < 4 ? i : day);
        user.starts = answer(user, user.starts, id, now, false, false, picks[0]).save;
        starts.push(id);
    }
    const first = addRounds(newRounds(), starts.slice(0, 4).map((start, round) => ({
        start, round, picks, score: 200, grades: Array(7).fill('high')
    })), day, user.starts);
    const run = (code, start) => save('ton-extra', { code, start, picks, stopped: true });
    const fifth = await run('bcdfg', starts[4]);
    assert.equal(first.xp + fifth.xp, EXTRA.xp * 5);
    assert.equal(fifth.coins - fifth.levelCoins, EXTRA.coins);
    assert.equal((await run('bcdfg', starts[4])).duplicate, true);
    assert.equal((await run('bcdfh', starts[5])).xp, 0);
    assert.equal((await run('bcdfj', starts[4])).xp, 0);
    assert.equal(claims.length, 1);
    assert.equal(user.economy.run.days, 0);
    assert.equal(user.week.xp, EXTRA.xp);
    const stats = addGames([], { economy: user.economy }).ton;
    assert.equal(stats.rounds, 3);
    assert.equal(stats.favorite.times, 3);
    assert.equal(addGames([], { economy: user.economy, publicDay: day }).ton, undefined);
});

test('the daily batch replays One Ton, counts one shared day and keeps short runs out of rewards', async t => {
    const { user, claims, save } = harness(t);
    const { checkDays } = require('../lib/one-ton');
    const { claimGames } = require('../lib/rewards');
    const ton = await checkDays([daily, daily, { ...daily, n: 30 }, { ...daily, picks: ['invalid'] }], now);
    assert.equal(ton.length, 1);
    const extreme = [day - 1, day].map(d => ({ day: d, score: 200, picks: Array(7).fill('cat'), grades: Array(7).fill('high') }));
    const result = await claimGames(user._id, { ton, extreme }, now);
    assert.equal(result.economy.extreme.streak, 2);
    assert.equal(result.economy.ton.game.streak, 2);
    assert.equal(result.economy.ton.game.xp, 71);
    assert.equal((await save('ton', daily)).duplicate, true);
    const short = await save('ton', { day: day - 2, picks: picks.slice(0, 1), stopped: true });
    assert.equal(short.xp, 0);
    assert.equal(short.economy.ton.runs, 2);
    assert.equal(short.economy.extreme.streak, 2);
    assert.equal(claims.length, 3);
});

test('even 60 extra runs without a recorded start pay nothing, never advance a streak or week, and occupy distinct private slots', async t => {
    const { save, rows, user, claims, backups } = harness(t);
    const { dealer, newCode } = require('../astro/src/lib/again.mjs');
    const next = dealer('extras');
    const sent = () => ({ code: newCode(next), picks, stopped: true });
    for (let i = 1; i <= 60; i++) {
        const body = sent();
        const result = await save('ton-extra', body);
        assert.equal(result.awarded, false);
        assert.equal(result.xp, 0);
        assert.equal(result.coins, 0);
        assert.equal(rows.get([user._id, day, body.code].join(':')).slot, i);
        if (i === 1) assert.ok((await save('ton-extra', body)).duplicate);
    }
    await assert.rejects(save('ton-extra', sent()), /60/);
    assert.equal(user.economy.ton.runs, 60);
    assert.equal(user.economy.ton.game, undefined);
    assert.equal(user.economy.extreme, undefined);
    assert.equal(user.week, undefined);
    assert.equal(claims.length + backups.length, 0);
});

test('a finished guest run joins the shared streak, and only its picks go to the server', async t => {
    const { deviceRun, importGames } = require('../astro/src/lib/device-run.mjs');
    const { addRecord } = require('../astro/src/lib/one-ton.mjs');
    const { user } = harness(t);
    const row = { ...daily, key: day, n: 3, finished: true, pending: true };
    const stats = addRecord(null, game.replay(day, picks, true), null);
    writeTon({ runs: { ['day-' + day]: row }, stats });
    const pending = deviceRun(day);
    assert.equal(pending.streak, 1);
    assert.equal(pending.days[0].xp, 66);
    await importGames(user, day, async (action, { body }) => {
        assert.equal(action, 'daily-games');
        assert.deepEqual(body, { ton: [daily] });
        return { ok: true, body: { data: { economy: {}, days: [{ day, name: 'ton' }] } } };
    });
    assert.equal(deviceRun(day).days.length, 0);
    assert.equal(readTon().runs['day-' + day].pending, false);
    writeTon({});
});

test('a nearest miss is the loss with the fewest opponent HP left', () => {
    const { addRecord } = require('../astro/src/lib/one-ton.mjs');
    const run = game.start(day);
    for (const slug of land.keys()) {
        if (game.blocked(run, slug) || game.outcome(slug, run.foe) !== 'loss') continue;
        const loss = game.send(run, slug);
        const stats = addRecord(null, loss, null);
        assert.deepEqual(stats.miss, { slug, foe: run.foe, hp: loss.fights[0].hp });
        assert.ok(stats.miss.hp > 0);
        return;
    }
    assert.fail('Expected an affordable loss');
});

test('blocked storage retains the guest run, retries failed saves and separates codes', async () => {
    writeTon({ runs: { daily: { ...daily, key: day, pending: true }, extra: { key: 'bcdfg', picks, stopped: true, pending: true } } });
    await syncTon(async () => ({ ok: false, status: 503 }), day, () => {});
    assert.ok(readTon().runs.daily.pending);
    const sent = [];
    await syncTon(async (action, { body }) => {
        sent.push([action, body]);
        return { ok: true, body: { data: {} } };
    }, day, () => {});
    assert.deepEqual(sent, [['ton', daily], ['ton-extra', { code: 'bcdfg', picks, stopped: true }]]);
    assert.ok(readTon().runs.daily.saved);
    const attempt = 'ton-' + day + '-' + 'a'.repeat(24);
    writeTon({ runs: { extra: { key: 'bcdfh', attempt, picks, stopped: true, pending: true } } });
    sent.length = 0;
    await syncTon(async (action, { body }) => {
        sent.push([action, body]);
        return { ok: true, body: { data: {} } };
    }, day, () => {});
    assert.deepEqual(sent, [['allowance', { round: attempt, day, first: picks[0] }],
        ['ton-extra', { code: 'bcdfh', start: attempt, picks, stopped: true }]], 'the server hears of the start before it pays');
});

test('only a new coin award on the current run can trigger its flight', async () => {
    writeTon({ runs: {
        today: { ...daily, key: day, pending: true },
        old: { ...daily, key: day - 1, pending: true },
        extra: { key: 'bcdfh', picks, stopped: true, pending: true }
    } });
    const api = async (action, { body }) => ({ ok: true, body: { data: {
        duplicate: body.day === day, coins: action === 'ton-extra' ? 0 : 160
    } } });
    const paid = await syncTon(api, day, () => {});
    assert.deepEqual([...paid], ['old']);
    assert.equal((await syncTon(api, day, () => {})).size, 0);
    writeTon({});
});

test('guest preview and account places use score, pounds, then finish order without returning picks', async t => {
    const rows = [130, 90, 90, 20].map((left, i) => ({
        _id: String(i), d: day, slot: 0, n: 7, left, u: 'u' + i, at: new Date(now - 10 + i), p: picks
    }));
    rows.push({ ...rows[0], slot: 1, n: 20 }, { ...rows[0], d: day - 1, n: 22 });
    function matches(row, where) {
        return Object.entries(where).every(([field, value]) => {
            if (field === '$or') return value.some(item => matches(row, item));
            if (value?.$gt !== undefined) return row[field] > value.$gt;
            if (value?.$lt !== undefined) return row[field] < value.$lt;
            return row[field] === value;
        });
    }
    t.mock.method(Run, 'countDocuments', async where => rows.filter(r => matches(r, where)).length);
    t.mock.method(Run, 'findOne', where => {
        const sorted = rows.filter(r => matches(r, where));
        return {
            select(fields) { assert.ok(!fields.split(' ').includes('p')); return this; },
            sort(order) { if (order.n === 1) sorted.reverse(); return this; },
            populate() { return this; },
            async lean() {
                const row = sorted[0];
                return row && { ...row, u: { username: 'runner' + row.u } };
            }
        };
    });
    const actual = await table('u1', { n: '30', left: '2000' }, now);
    assert.equal(actual.players, 4);
    assert.equal(actual.place, 2);
    assert.deepEqual(actual.rows.map(r => r.left), [130, 90, 90]);
    const preview = await table(null, { n: '7', left: '90' }, now);
    assert.equal(preview.place, 4);
    assert.deepEqual(preview.rows.map(r => r.rank), [3, 4, 5]);
    assert.equal(preview.rows[1].you, true);
    for (const row of [...actual.rows, ...preview.rows]) assert.deepEqual(Object.keys(row).sort(), ['left', 'n', 'rank', 'username', 'you']);
    assert.equal((await table(null, {}, now)).place, null);
    rows.length = 0;
    const first = await table(null, { n: '0', left: '1997' }, now);
    assert.equal(first.place, 1);
    assert.equal(first.rows.length, 1);
});
