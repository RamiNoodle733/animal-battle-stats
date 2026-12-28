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
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = fresh() + fresh();
process.env.GOOGLE_CLIENT_ID = fresh();
process.env.GOOGLE_CLIENT_SECRET = fresh();
const User = require('../lib/models/User');
const Claim = require('../lib/models/RewardClaim');
const Game = require('../lib/models/GameRound');
const { connect, offer } = require('../lib/connect-account');
const handler = require('../api/auth');
const request = global.fetch;
let step = 'connect';
let sub;
global.fetch = async url => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: fresh() });
    if (url === 'https://www.googleapis.com/oauth2/v3/userinfo') return Response.json({ sub });
    throw new Error('Unexpected request');
};

async function call(action, cookie, query = {}, body) {
    const headers = { host: 'animalbattlestats.com', origin: 'https://animalbattlestats.com', cookie, 'content-type': 'application/json' };
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        getHeader(name) { return this.headers[name.toLowerCase()]; },
        status(status) { this.statusCode = status; return this; },
        json(value) { this.body = value; return this; },
        end() { return this; }
    };
    await handler({ method: body ? 'POST' : 'GET', headers, query: { action, ...query }, body }, res);
    res.cookie = [].concat(res.headers['set-cookie'] || []).map(s => s.split(';')[0]).join('; ');
    return res;
}

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    assert.ok(info.setName && mongoose.connection.name.endsWith('-test'));
    for (const model of [User, Claim, Game]) await model.init();
    const password = fresh();
    const base = () => ({ username: 'R' + fresh(), email: fresh() + '@no-email.invalid' });
    const old = await User.create({ ...base(), password, lifetimeXp: 5, xp: 5, battlePoints: 40 });
    step = 'first button';
    sub = fresh();
    const start = await call('google-start', '');
    const state = new URL(start.headers.location).searchParams.get('state');
    const first = await call('google-callback', start.cookie, { state, code: fresh() });
    const source = await User.findOne({ 'authProviders.providerUserId': sub });
    assert.ok(source && first.cookie && source.email.endsWith('@no-email.invalid'));
    await User.updateOne({ _id: source._id }, { $set: { lifetimeXp: 17, xp: 17, battlePoints: 23, 'economy.extreme': { played: 1, streak: 1 } } });
    const record = { _id: fresh(), game: 'zoom', u: source._id, d: 1, key: 'c1', v: { got: [100, 80, 60, 40, 20] } };
    await Game.create(record);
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
    assert.equal(opened.lifetimeXp, 22);
    assert.equal(opened.battlePoints, 63);
    assert.ok(!opened.economy?.extreme?.streak);
    assert.equal(await Claim.countDocuments({ action: 'connect_account', sourceId: String(source._id) }), 1);
    assert.equal(await User.findById(source._id), null);
    assert.equal(await User.findOne({ username: source.username }), null);
    assert.equal((await call('me', first.cookie)).statusCode, 404);
    const archived = await User.collection.findOne({ _id: source._id });
    assert.equal(archived.movedName, source.username);
    assert.ok(archived.movedTo.equals(old._id) && archived.economy.extreme.streak === 1);
    assert.ok(await Game.exists({ u: source._id }) && !await Game.exists({ u: old._id }));
    step = 'refused moves';
    for (const kind of ['password', 'third', 'different']) {
        const id = fresh();
        const other = await User.create({ ...base(), authProviders: [{ provider: 'google', providerUserId: id }],
            ...(kind === 'password' && { password }), ...(kind === 'third' && { economy: { ton: { runs: 3 } } }) });
        const target = await User.create({ ...base(), password });
        const actor = { id: String(target._id), connect: { from: String(other._id), provider: 'google', until: Date.now() + 60000 } };
        assert.equal(await connect(actor, 'google', kind === 'different' ? fresh() : id, () => assert.fail()), false);
        assert.ok(await User.exists({ _id: other._id }) && !await Claim.exists({ userId: target._id }));
    }
    console.log('Both callbacks, one grant, private records and refused moves passed.');
}
run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/signin\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    global.fetch = request;
    await mongoose.disconnect();
});
