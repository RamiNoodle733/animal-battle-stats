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

test('even 60 extra runs pay nothing, never advance a streak or week, and occupy distinct private slots', async t => {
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
