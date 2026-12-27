'use strict';

// The owner's Live and Settings views (Community → Events). Both lost their
// Discord parts when the activity feed was removed in 4.27.0; these tests hold
// what is left: the numbers come from stored events, and settings keep only
// the accounts hidden from the Events view.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
const dbPath = require.resolve('../lib/mongodb');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };

const handler = require('../api/community');
const User = require('../lib/models/User');
const Presence = require('../lib/models/Presence');
const SiteActivity = require('../lib/models/SiteActivity');
const SiteSetting = require('../lib/models/SiteSetting');
const tracking = require('../lib/tracking-settings');
const { signToken } = require('../lib/auth');

const OWNER_ID = '64b7f0c2a1b2c3d4e5f60718';
process.env.ABS_OWNER_USER_IDS = OWNER_ID;
const ALICE_ID = '64b7f0c2a1b2c3d4e5f60799';
const token = signToken({ userId: OWNER_ID, username: 'Owner' }, { expiresIn: 60 });

function response() {
    return {
        statusCode: 200,
        setHeader() {},
        getHeader() { return undefined; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
}

const request = (method, action, body) => ({
    method,
    query: { action },
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body
});

async function withModels(run) {
    const original = {
        findById: User.findById,
        find: User.find,
        findOne: User.findOne,
        userCount: User.countDocuments,
        presenceFind: Presence.find,
        aggregate: SiteActivity.aggregate,
        distinct: SiteActivity.distinct,
        countDocuments: SiteActivity.countDocuments,
        updateOne: SiteSetting.updateOne,
        robloxKey: process.env.ROBLOX_OPEN_CLOUD_KEY
    };
    const state = { counts: [], pipelines: [], saved: [], role: 'admin' };
    const now = new Date();

    delete process.env.ROBLOX_OPEN_CLOUD_KEY;
    tracking.resetTrackingCache();
    User.findById = () => ({ select: () => ({ lean: async () => ({ _id: OWNER_ID, role: state.role, username: 'Owner' }) }) });
    User.find = () => ({ select: () => ({ lean: async () => [{ _id: ALICE_ID, username: 'Alice' }] }) });
    User.findOne = () => ({ select: () => ({ lean: async () => ({ _id: '64b7f0c2a1b2c3d4e5f60720', username: 'Bob' }) }) });
    User.countDocuments = async () => 3;
    Presence.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [
        { _id: 'visitor:abcdef123456', page: '/animals/cassowary', lastSeen: now },
        { _id: `user:${ALICE_ID}`, userId: ALICE_ID, page: '/tournament', lastSeen: now }
    ] }) }) });
    SiteActivity.aggregate = async (pipeline) => {
        state.pipelines.push(pipeline);
        const group = pipeline.find((stage) => stage.$group)?.$group?._id;
        if (group === '$eventType') return [{ _id: 'site_visit', count: 40 }, { _id: 'vote', count: 5 }, { _id: 'vote_changed', count: 1 }, { _id: 'signup', count: 2 }, { _id: 'chat_message', count: 3 }];
        if (group === '$metadata.referrer') return [{ _id: 'https://www.google.com/search', count: 3 }, { _id: 'https://google.com/', count: 2 }, { _id: 'https://animalbattlestats.com/animals', count: 9 }, { _id: 'not a url', count: 4 }];
        if (group?.$ifNull?.[0] === '$accountId') return [{ _id: ALICE_ID, accountId: ALICE_ID, username: 'Alice', count: 12, last: now }];
        return [{ _id: { page: '/animals/cassowary', search: null }, count: 20, visitors: 15 }];
    };
    SiteActivity.distinct = async () => ['a', 'b', null];
    SiteActivity.countDocuments = async (query) => { state.counts.push(query); return 7; };
    SiteSetting.updateOne = async (filter, update, options) => { state.saved.push({ filter, update, options }); return { acknowledged: true }; };

    try {
        await run(state);
    } finally {
        User.findById = original.findById;
        User.find = original.find;
        User.findOne = original.findOne;
        User.countDocuments = original.userCount;
        Presence.find = original.presenceFind;
        SiteActivity.aggregate = original.aggregate;
        SiteActivity.distinct = original.distinct;
        SiteActivity.countDocuments = original.countDocuments;
        SiteSetting.updateOne = original.updateOne;
        if (original.robloxKey === undefined) delete process.env.ROBLOX_OPEN_CLOUD_KEY;
        else process.env.ROBLOX_OPEN_CLOUD_KEY = original.robloxKey;
        tracking.resetTrackingCache();
    }
}

test('players, moderators and other admins get no owner history or recovery actions', () => withModels(async state => {
    process.env.ABS_OWNER_USER_IDS = ALICE_ID;
    try {
        for (const role of ['user', 'moderator', 'admin']) {
            state.role = role;
            for (const [method, action] of [['GET', 'admin-analytics'], ['GET', 'admin-old-events'], ['POST', 'admin-old-events'], ['POST', 'admin-account-copy']]) {
                const res = response();
                await handler(request(method, action, method === 'POST' ? { op: 'restore' } : undefined), res);
                assert.equal(res.statusCode, 403);
                assert.equal(res.body.data, undefined);
            }
            const actor = { role, _id: OWNER_ID };
            await assert.rejects(require('../lib/admin').listUsers({ filter: 'deleted' }, actor), { status: 403 });
        }
    } finally { process.env.ABS_OWNER_USER_IDS = OWNER_ID; }
}));

test('the Live view reports who is online and the last day from stored events, with no Discord backlog', () => withModels(async (state) => {
    const res = response();
    await handler(request('GET', 'admin-overview'), res);

    assert.equal(res.statusCode, 200);
    const data = res.body.data;
    assert.deepEqual(Object.keys(data).sort(), ['online', 'players', 'referrers', 'today', 'topPages']);
    assert.equal('discord' in data, false);

    assert.equal(data.online.length, 2);
    assert.equal(data.online[0].who, 'Guest abcdef');
    assert.equal(data.online[0].player, false);
    assert.ok(data.online[0].pageLabel);
    assert.equal(data.online[1].who, 'Alice');
    assert.equal(data.online[1].player, true);

    assert.deepEqual(data.today, { pageViews: 40, visits: 7, visitors: 2, signups: 2, logins: 0, fights: 0, votes: 6, comments: 0, chat: 3, tournaments: 0, events: 51 });
    assert.deepEqual(data.referrers, [{ host: 'google.com', count: 5 }]);
    assert.deepEqual(data.players.map((row) => [row.username, row.events]), [['Alice', 12]]);
    assert.equal(data.topPages[0].views, 20);
    assert.equal(data.topPages[0].visitors, 15);

    // One count is left (visits that began today); the two delivery counts went with the feed.
    assert.equal(state.counts.length, 1);
    assert.equal(/Delivery/.test(JSON.stringify([state.counts, state.pipelines])), false);
}));

test('the Live view stays closed to guests and regular players', () => withModels(async (state) => {
    const guest = response();
    await handler({ method: 'GET', query: { action: 'admin-overview' }, headers: {} }, guest);
    assert.equal(guest.statusCode, 401);

    state.role = 'user';
    const player = response();
    await handler(request('GET', 'admin-overview'), player);
    assert.equal(player.statusCode, 403);
    assert.equal(state.pipelines.length, 0);
}));

test('Settings hold the accounts hidden from Events and the Roblox link, and no Discord choices', () => withModels(async (state) => {
    const res = response();
    await handler(request('GET', 'admin-settings'), res);

    assert.equal(res.statusCode, 200);
    const data = res.body.data;
    assert.deepEqual(Object.keys(data).sort(), ['excludedAccounts', 'ignored', 'roblox']);
    assert.deepEqual(data.excludedAccounts, []);
    assert.deepEqual(data.ignored, []);
    assert.equal(data.roblox.saves.ok, false);
    assert.equal(data.roblox.saves.code, 'not_configured');
    assert.equal(data.roblox.linked, 3);
    assert.equal(state.saved.length, 0);
}));

test('hiding an account saves the view exclusion only; the old Discord change is refused', () => withModels(async (state) => {
    const old = response();
    await handler(request('POST', 'admin-settings', { op: 'discord', discord: { pageViews: 'off', off: ['login'] } }), old);
    assert.equal(old.statusCode, 400);
    assert.equal(old.body.error, 'Unknown settings change');
    assert.equal(state.saved.length, 0);

    const res = response();
    await handler(request('POST', 'admin-settings', { op: 'exclude', username: 'bob' }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.excludedAccounts.map((entry) => entry.username), ['Bob']);
    assert.match(res.body.data.message, /still tracked/);
    assert.equal(state.saved.length, 1);
    assert.deepEqual(Object.keys(state.saved[0].update.$set.value).sort(), ['excludedAccounts', 'ignored']);
    assert.deepEqual(state.saved[0].update.$set.value.ignored, []);

    const back = response();
    await handler(request('POST', 'admin-settings', { op: 'include', username: 'Bob' }), back);
    assert.equal(back.statusCode, 200);
    assert.deepEqual(back.body.data.excludedAccounts, []);
    assert.equal(state.saved.length, 2);
}));
