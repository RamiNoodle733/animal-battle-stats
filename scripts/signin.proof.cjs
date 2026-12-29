'use strict';

// Use an empty local replica set database ending in -test. No external OAuth or mail calls.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri)) {
    throw new Error('Provide a local replica set database ending in -test.');
}
const fresh = () => randomBytes(8).toString('hex');
const { letters } = require('./made-up-names.cjs');
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = fresh() + fresh();
process.env.GOOGLE_CLIENT_ID = fresh();
process.env.GOOGLE_CLIENT_SECRET = fresh();
const User = require('../lib/models/User');
const Claim = require('../lib/models/RewardClaim');
const Game = require('../lib/models/GameRound');
const { connect, offer } = require('../lib/connect-account');
const handler = require('../api/auth');
const community = require('../api/community');
const { deleteAccount } = require('../lib/account-deletion');
const request = global.fetch;
let step = 'connect';
let sub;
global.fetch = async url => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: fresh() });
    if (url === 'https://www.googleapis.com/oauth2/v3/userinfo') return Response.json({ sub });
    throw new Error('Unexpected request');
};

async function call(action, cookie, query = {}, body, endpoint = handler) {
    const headers = { host: 'animalbattlestats.com', origin: 'https://animalbattlestats.com', cookie, 'content-type': 'application/json' };
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        getHeader(name) { return this.headers[name.toLowerCase()]; },
        status(status) { this.statusCode = status; return this; },
        json(value) { this.body = value; return this; },
        end() { return this; }
    };
    await endpoint({ method: body ? 'POST' : 'GET', headers, query: { action, ...query }, body }, res);
    res.cookie = [].concat(res.headers['set-cookie'] || []).map(s => s.split(';')[0]).join('; ');
    return res;
}

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    assert.ok(info.setName && mongoose.connection.name.endsWith('-test'));
    for (const model of [User, Claim, Game]) await model.init();
    assert.equal(await User.countDocuments(), 0, 'Use an empty test database.');
    const password = fresh();
    const base = () => ({ username: 'R' + letters(6), email: fresh() + '@no-email.invalid' });
    const old = await User.create({ ...base(), password, lifetimeXp: 5, xp: 5, battlePoints: 40 });
    step = 'first button';
    sub = fresh();
    const start = await call('google-start', '');
    const state = new URL(start.headers.location).searchParams.get('state');
    const first = await call('google-callback', start.cookie, { state, code: fresh() });
    const source = await User.findOne({ 'authProviders.providerUserId': sub });
    assert.ok(source && first.cookie && source.email.endsWith('@no-email.invalid'));
    assert.equal(String((await call('me', first.cookie)).body.data.user.id), String(source._id));
    await User.updateOne({ _id: source._id }, { $set: {
        lifetimeXp: 22, xp: 22, battlePoints: 23, 'economy.extreme': { played: 1, streak: 1 },
        week: { n: 2, xp: 12 }, previousWeek: { n: 1, xp: 10 }
    } });
    const readSource = () => User.collection.findOne({ _id: source._id });
    const before = await readSource();
    const record = { _id: fresh(), game: 'zoom', u: source._id, d: 1, key: 'c1', v: { got: [100, 80, 60, 40, 20] } };
    await Game.create(record);
    const result = await Game.findById(record._id).lean();
    assert.equal(await offer(await User.findById(source._id)), 'google');
    step = 'password login and two callbacks';
    const login = await call('login', first.cookie, {}, { login: old.username, password, connect: 'google' });
    assert.ok(login.body?.success);
    const begin = await call('link-google', login.cookie, { connect: '1' });
    const link = new URL(begin.headers.location).searchParams.get('state');
    const finish = () => call('google-callback', login.cookie + '; ' + begin.cookie, { state: link, code: fresh() });
    const replies = await Promise.all([finish(), finish()]);
    assert.ok(replies.every(res => new URL(res.headers.location).searchParams.get('google_linked') === '1'));
    const opened = await User.findById(old._id);
    assert.equal(opened.authProviders[0].providerUserId, sub);
    assert.deepEqual([opened.lifetimeXp, opened.level, opened.xp], [27, 2, 2]);
    assert.equal(opened.battlePoints, 63);
    assert.ok(!opened.economy?.extreme?.streak);
    const claims = () => Claim.find({ action: 'connect_account', sourceId: String(source._id) }).lean();
    const paid = await claims();
    assert.deepEqual(paid.map(c => [String(c.userId), c.xpAwarded, c.bpAwarded]), [[String(old._id), 22, 23]]);
    step = 'name, cards, streak and results';
    const moved = await readSource();
    assert.ok(moved.passwordChangedAt instanceof Date);
    const expected = { ...before, movedTo: old._id, passwordChangedAt: moved.passwordChangedAt,
        xp: 0, lifetimeXp: 0, level: 1, battlePoints: 0 };
    assert.equal(before.prestige, 0);
    for (const field of ['authProviders', 'week', 'previousWeek', 'prestige']) delete expected[field];
    assert.deepEqual(moved, expected);
    assert.ok((await User.findOne({ username: source.username }))._id.equals(source._id));
    assert.deepEqual(await Game.findById(record._id).lean(), result);
    assert.ok(!await Game.exists({ u: old._id }));
    step = 'repeat connection';
    const unchanged = await User.collection.findOne({ _id: old._id });
    assert.equal(new URL((await finish()).headers.location).searchParams.get('google_linked'), '1');
    assert.deepEqual(await User.collection.findOne({ _id: old._id }), unchanged);
    assert.deepEqual(await readSource(), moved);
    assert.deepEqual(await claims(), paid);
    step = 'session closed and sign-in redirected to the old account';
    const closed = await call('me', first.cookie);
    assert.equal(closed.body.data.user, null);
    assert.ok(closed.cookie.includes('abs_auth_token=') && !closed.cookie.includes(first.cookie));
    assert.equal((await call('login', '', {}, { login: source.username, password })).statusCode, 401);
    const again = await call('google-start', '');
    const stateAgain = new URL(again.headers.location).searchParams.get('state');
    const signedIn = await call('google-callback', again.cookie, { state: stateAgain, code: fresh() });
    assert.equal(String((await call('me', signedIn.cookie)).body.data.user.id), String(old._id));
    step = 'all-time table and count';
    const table = (await call('leaderboard', '', { board: 'all' }, undefined, community)).body;
    assert.equal(table.count, 1);
    assert.deepEqual(table.data.map(row => row.username), [old.username]);
    assert.equal(table.nextOffset, null);
    step = 'refused moves';
    for (const kind of ['password', 'third', 'different']) {
        const id = fresh();
        const other = await User.create({ ...base(), authProviders: [{ provider: 'google', providerUserId: id }],
            ...(kind === 'password' && { password }), ...(kind === 'third' && { economy: { ton: { runs: 3 } } }) });
        const target = await User.create({ ...base(), password });
        const actor = { id: String(target._id), connect: { from: String(other._id), provider: 'google', until: Date.now() + 60000 } };
        const original = await User.collection.findOne({ _id: other._id });
        assert.equal(await connect(actor, 'google', kind === 'different' ? fresh() : id, () => assert.fail()), false);
        assert.deepEqual(await User.collection.findOne({ _id: other._id }), original);
        assert.ok(!await Claim.exists({ userId: target._id }));
    }
    step = 'delete both accounts';
    const count = await User.countDocuments();
    await deleteAccount(old._id);
    assert.equal(await User.countDocuments(), count - 2);
    assert.ok(!await User.exists({ _id: { $in: [old._id, source._id] } }));
    assert.ok(!await Game.exists({ u: source._id }));
    assert.equal((await claims()).length, 0);
    assert.equal(await deleteAccount(old._id), null);
    console.log('Concurrent callbacks, one grant, retry, session, records, rankings, refused moves and deletion passed.');
}
run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/signin\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    global.fetch = request;
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
