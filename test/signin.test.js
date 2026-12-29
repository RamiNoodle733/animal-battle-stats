'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decision } = require('../astro/src/lib/visit.mjs');
const { CONNECT_MS, connect, original, fewerThanThree } = require('../lib/connect-account');
const User = require('../lib/models/User');

test('only a whole age in range can close or open the question', () => {
    for (const value of ['1', '12']) assert.equal(decision(value), 'closed');
    for (const value of ['13', '17', '120']) assert.equal(decision(value), 'open');
    for (const value of ['121', '0', '-1', '', 'abc', '13.5', '1e2']) assert.equal(decision(value), null);
});

test('only the original button can move a passwordless account', async () => {
    for (const provider of ['google', 'github', 'roblox']) {
        const user = new User({ username: 'Reef_34', email: 'test@no-email.invalid', authProviders: [{ provider, providerUserId: '42' }] });
        await user.validate();
        assert.ok(original(user, provider, '42'));
        assert.ok(!original(user, provider, '43'));
        user.password = 'changed-password';
        assert.ok(!original(user, provider, '42'));
    }
    assert.equal(await connect({ id: 'target' }, 'github', '42'), false);
    assert.equal(await connect({ id: 'target', connect: { from: 'source', provider: 'google', until: Date.now() + 1000 } }, 'github', '42'), false);
    assert.equal(await connect({ id: 'target', connect: { from: 'source', provider: 'google', until: 1 } }, 'google', '42'), false);
});

test('the third round counts across games, without counting a daily replay twice', async t => {
    let rows = [];
    for (const name of ['GameRound', 'ExtremeRound', 'OwnRound']) {
        t.mock.method(require('../lib/models/' + name), 'find', () => ({
            limit() { return this; }, session() { return this; }, lean() { return name === 'GameRound' ? rows : name === 'ExtremeRound' ? [{ slot: 0 }] : []; }
        }));
    }
    const user = { economy: { extreme: { played: 1 }, ton: { runs: 1 } } };
    assert.equal(await fewerThanThree(user), true);
    assert.equal(await fewerThanThree({ economy: { ...user.economy, feral: { played: 1 } } }), false);
    rows = [{ game: 'zoom', key: 'cabc', d: 1, v: { got: [100, 80, 60, 40, 20] } }];
    assert.equal(await fewerThanThree(user), false);
    rows = [];
    user.economy.rounds = { played: 1 };
    assert.equal(await fewerThanThree(user), false);
});


test('a fast connection crosses the session clock boundary before the transaction starts', async t => {
    const issued = 1000250;
    let now = issued;
    t.mock.method(Date, 'now', () => now);
    const wait = t.mock.method(require('node:timers/promises'), 'setTimeout', async ms => { now += ms; });
    t.mock.method(require('../lib/rewards'), 'carryProgress', async () => Math.floor(now / 1000));
    const actor = { id: 'target', connect: { from: 'source', provider: 'google', until: issued + CONNECT_MS } };
    assert.equal(await connect(actor, 'google', '42'), 1001);
    assert.equal(await connect(actor, 'google', '42'), 1001);
    assert.equal(wait.mock.callCount(), 1);
});

for (const badges of [false, true]) test(`moving sign-in uses one transaction and a single grant (prestige: ${badges})`, async t => {
    const Claim = require('../lib/models/RewardClaim');
    const mongoose = require('mongoose');
    const session = { withTransaction: work => work(), endSession: async () => {} };
    const user = new User({ username: 'Reef_42', email: 'old@no-email.invalid', password: 'test-only', lifetimeXp: 10, battlePoints: 6 });
    const source = new User({ username: 'Reef_43', email: 'new@no-email.invalid', lifetimeXp: 31, battlePoints: 8,
        authProviders: [{ provider: 'google', providerUserId: '42' }], economy: { extreme: { streak: 2, played: 2 } } });
    const cap = require('../lib/xpSystem').totalXpForLevel(100);
    const n = require('../astro/src/lib/week.mjs').weekOf(Date.now());
    if (badges) {
        Object.assign(user, { prestige: 1, prestigeFrom: cap, lifetimeXp: cap + 10, xp: 10 });
        Object.assign(source, { prestige: 2, prestigeFrom: 2 * cap, lifetimeXp: 2 * cap + 31, level: 2, xp: 6,
            week: { n, xp: 12, at: new Date() } });
    }
    await source.validate();
    const from = String(source._id);
    const actor = { id: String(user._id), connect: { from, provider: 'google', until: Date.now() + 60000 } };
    const grants = [];
    t.mock.method(mongoose, 'startSession', async () => session);
    t.mock.method(Claim, 'init', async () => {});
    t.mock.method(Claim, 'create', async (rows, opts) => {
        assert.equal(opts.session, session);
        grants.push(...rows);
    });
    t.mock.method(User, 'findById', id => ({
        select() { return this; },
        session: async db => {
            assert.equal(db, session);
            return id === from ? source : user;
        }
    }));
    const save = t.mock.method(user, 'save', async opts => assert.equal(opts.session, session));
    let available = false;
    const update = t.mock.method(User, 'updateOne', async (filter, change, opts) => {
        assert.equal(opts.session, session);
        assert.equal(opts.timestamps, false);
        assert.deepEqual(filter, { _id: source._id, movedTo: { $exists: false } });
        const { passwordChangedAt } = change.$set;
        assert.ok(passwordChangedAt instanceof Date);
        assert.deepEqual(change, {
            $set: { movedTo: user._id, passwordChangedAt, xp: 0, lifetimeXp: 0, level: 1, battlePoints: 0 },
            $unset: { prestige: 1, prestigeFrom: 1, prestigeAt: 1, authProviders: 1, week: 1, previousWeek: 1 }
        });
        return { modifiedCount: available ? 1 : 0 };
    });
    for (const name of ['GameRound', 'ExtremeRound', 'OwnRound']) t.mock.method(require('../lib/models/' + name), 'find', () => ({
        limit() { return this; }, session() { return this; }, lean() { return []; }
    }));
    const attach = target => target.authProviders.push({ provider: 'google', providerUserId: '42' });
    assert.equal(await connect(actor, 'google', 'different', attach), false);
    assert.equal(update.mock.callCount(), 0);
    assert.equal(await connect(actor, 'google', '42', attach), false);
    assert.equal(grants.length, 0);
    assert.equal(user.authProviders.length, 0);
    available = true;
    assert.ok(await connect(actor, 'google', '42', attach));
    assert.ok(await connect(actor, 'google', '42', attach));
    assert.equal(update.mock.callCount(), 2);
    assert.equal(save.mock.callCount(), 1);
    assert.deepEqual(grants.map(row => [row.xpAwarded, row.bpAwarded]), [[badges ? 2 * cap + 31 : 31, 8]]);
    assert.equal(user.lifetimeXp, badges ? 3 * cap + 41 : 41);
    if (badges) {
        assert.deepEqual([user.level, user.xp, user.prestige, user.prestigeFrom], [2, 16, 3, 3 * cap]);
        if (n >= 1) assert.equal(user.week.xp, 12);
    }
    assert.equal(user.battlePoints, 14);
    assert.equal(user.economy?.extreme, undefined);
    assert.equal(source.economy.extreme.streak, 2);
});

test('return addresses keep age and email out of every provider redirect', () => {
    const { safeReturnPath } = require('../lib/auth-return');
    for (const address of ['/games?age=17', '/games?email=x', '/games?query=a%40b.test']) assert.equal(safeReturnPath(address), '/');
    assert.equal(safeReturnPath('/one-ton#continue-1'), '/one-ton#continue-1');
});

test('back, another answer and a second tab keep a refusal, without keeping the number', async t => {
    const saved = new Map();
    const nodes = [];
    const tabs = [];
    function field() {
        const parts = {};
        return {
            dataset: {}, value: '', hidden: false, textContent: '', before() {}, replaceWith() {},
            querySelector(key) { return parts[key] ||= field(); },
            addEventListener(name, fn) { this[name] = fn; }
        };
    }
    const originals = new Map();
    function stand(key, value) {
        originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, { configurable: true, value });
    }
    t.after(() => {
        for (const [key, original] of originals) {
            if (original) Object.defineProperty(globalThis, key, original);
            else delete globalThis[key];
        }
    });
    stand('sessionStorage', { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) });
    stand('document', { createElement() { const node = field(); nodes.push(node); return node; } });
    stand('addEventListener', () => {});
    stand('BroadcastChannel', class {
        constructor() { tabs.push(this); }
        postMessage(data) { for (const tab of tabs) if (tab !== this) tab.onmessage({ data }); }
    });
    const first = await import('../astro/src/lib/visit.mjs?first');
    const second = await import('../astro/src/lib/visit.mjs?second');
    let opens = 0;
    const ask = mod => mod.askFirst(field(), line => line, () => opens++);
    const form = ask(first);
    const enter = value => {
        form.querySelector('input').value = value;
        form.submit({ preventDefault() {} });
    };
    enter('12');
    assert.deepEqual([...saved.values()], ['closed']);
    enter('13');
    assert.ok(ask(first).hidden);
    saved.clear(); // a fresh tab has no session storage yet
    assert.ok(ask(second).hidden);
    assert.equal(opens, 0);
    assert.ok(nodes.some(node => node.textContent.startsWith("You're all set.")));
});

test('ordinary reads and updates keep their filters and the move destination is private', async t => {
    assert.equal(User.schema.path('movedTo').options.select, false);
    const id = new User()._id;
    const filters = [];
    t.mock.method(User.collection, 'findOne', async filter => { filters.push(filter); return null; });
    t.mock.method(User.collection, 'updateOne', async filter => { filters.push(filter); return { modifiedCount: 0 }; });
    t.mock.method(User.collection, 'aggregate', async pipeline => {
        filters.push(pipeline);
        return { toArray: async () => [] };
    });
    await User.findById(id);
    await User.updateOne({ _id: id }, { $set: { battlePoints: 10 } });
    await User.aggregate([{ $sort: { lifetimeXp: -1 } }]);
    assert.deepEqual(filters, [{ _id: id }, { _id: id }, [{ $sort: { lifetimeXp: -1 } }]]);
});
