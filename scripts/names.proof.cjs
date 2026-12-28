'use strict';

// node scripts/names.proof.cjs mongodb://127.0.0.1:27017/abs-names-test
const assert = require('node:assert/strict');
const { randomBytes, randomInt } = require('node:crypto');
const http = require('node:http');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri)) {
    console.error('Give a local database ending in -test.');
    process.exit(1);
}
const fresh = () => randomBytes(8).toString('hex');
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = fresh() + fresh();
for (const provider of ['GOOGLE', 'GITHUB', 'ROBLOX']) {
    process.env[provider + '_CLIENT_ID'] = fresh();
    process.env[provider + '_CLIENT_SECRET'] = fresh();
}
const { weekStart } = require('../astro/src/lib/week.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { isMachineName, nameQuery, animalWord } = require('../lib/names');
const { validatePublicName } = require('../lib/moderation');
const User = require('../lib/models/User');
const { BSON } = mongoose.mongo;
const originalTime = Date.now;
const request = global.fetch;
const providerId = () => String(randomInt(100000000, 999999999));
const google = () => ({ sub: providerId(), email: fresh() + '@example.test', emailVerified: true });
let returning;
require('../lib/google-credential').readGoogleCredential = async () => returning || google();
let robloxName;
global.fetch = async url => {
    const { hostname, pathname } = new URL(url);
    if (pathname.endsWith('/token') || pathname.endsWith('/access_token')) return Response.json({ access_token: fresh() });
    if (hostname === 'www.googleapis.com') return Response.json({ ...google(), email_verified: true });
    if (hostname === 'apis.roblox.com') return Response.json({ sub: providerId(), preferred_username: robloxName });
    if (pathname === '/user/emails') return Response.json([{ email: fresh() + '@example.test', primary: true, verified: true }]);
    if (pathname === '/user') return Response.json({ id: Number(providerId()), login: 'trainer_9876' });
    throw new Error('Unexpected external request');
};
const server = http.createServer(require('../server/standalone').handle);
let origin, step;
const cookies = res => res.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
async function call(path, cookie = '', body, method = body ? 'POST' : 'GET') {
    return request(origin + '/api/' + path, {
        method, redirect: 'manual', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
}
async function ask(path, cookie, body, method) {
    step = path.split('&')[0];
    const res = await call(path, cookie, body, method);
    assert.ok(res.ok);
    const answer = await res.json();
    assert.equal(answer.success, true);
    return answer.data;
}
async function signIn(provider, preferred) {
    step = provider;
    robloxName = preferred;
    let response;
    if (provider === 'google-tap') {
        response = await call('auth?action=google-tap', '', { credential: fresh() });
        assert.ok(response.ok);
    } else {
        const start = await call('auth?action=' + provider + '-start');
        const state = new URL(start.headers.get('location')).searchParams.get('state');
        assert.ok(state);
        response = await call('auth?action=' + provider + '-callback&code=sample&state=' + encodeURIComponent(state), cookies(start));
        assert.equal(response.status, 302);
    }
    const session = cookies(response);
    const { user } = await ask('auth?action=me', session);
    assert.ok(user?.needsPublicName);
    const doc = await User.findById(user.id).lean();
    assert.ok(!isMachineName(doc.username) && validatePublicName(doc.username, { newName: true }).valid);
    assert.match(doc.username, /^[A-Za-z]+\d{2,4}$/);
    assert.ok(doc.username.startsWith(animalWord(doc.profileAnimal)));
    // The Roblox name waits for its owner's tap, and everybody else sees the animal until then.
    if (preferred) assert.equal(user.roblox.username, preferred);
    if (preferred && !isMachineName(preferred)) assert.equal((await (await call('auth?action=name&name=' + preferred, session)).json()).free, true);
    assert.equal(doc.username, user.username);
    return session;
}

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    await User.init();
    const week = randomInt(2, 300);
    const now = weekStart(week) + 100000;
    Date.now = () => now;
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.SITE_ORIGIN = process.env.APP_URL = origin;
    const other = await signIn('google');
    await signIn('google-tap');
    await signIn('github');
    await signIn('roblox', 'Fox' + providerId());
    await signIn('roblox', 'trainer_8765');
    step = 'password signup';
    const password = fresh();
    const signup = await call('auth?action=signup', '', { username: 'Rift' + providerId(), password });
    assert.equal(signup.status, 201);
    const { data: { user } } = await signup.json();
    assert.equal(user.needsPublicName, false);
    assert.equal(isMachineName(user.username), false);
    const session = cookies(signup);
    const id = new mongoose.Types.ObjectId(user.id);
    let digits;
    do { digits = randomInt(1000, 10000); } while (await User.exists(nameQuery('Megalodon' + digits)));
    const old = 'trainer_' + digits;
    const shown = 'Megalodon' + digits;
    const read = () => User.collection.findOne({ _id: id });
    const economy = (await read()).economy;
    economy.login = { day: 12, run: 4, best: 7, step: 4 };
    economy.call = { streak: 3, best: 8 };
    await User.collection.updateOne({ _id: id }, { $set: {
        username: old, displayName: old, profileAnimal: 'Megalodon', economy, publicNameChosen: true,
        week: { n: week, xp: 124, at: new Date(now) }, level: 5, xp: 27, lifetimeXp: 90001, battlePoints: 421
    } });
    const snapshot = async () => {
        const { level, xp, lifetimeXp, battlePoints, economy, week, prestige } = await read();
        return BSON.serialize({ level, xp, lifetimeXp, battlePoints, economy, week, prestige });
    };
    const before = await snapshot();
    const row = { authorId: id, authorUsername: old, profileAnimal: 'Megalodon', content: old + ' reached level 5' };
    const comment = await require('../lib/models/Comment').create({ ...row, targetType: 'animal', animalName: 'Megalodon' });
    const chat = require('../lib/models/ChatMessage');
    const parent = await chat.create(row);
    await chat.create({ ...row, parentId: parent._id });
    await require('../lib/models/Presence').create({ _id: 'user:' + id, userId: id, lastSeen: new Date(now) });
    await require('../lib/models/ExtremeFinish').create({ _id: 'proof:' + id, userId: id, day: dayNumber(now), score: 550, at: new Date(now), expiresAt: new Date(originalTime() + 86400000) });
    const visible = (data, name = shown) => {
        const text = JSON.stringify(data);
        assert.ok(text.includes(name) && !text.includes(old));
    };
    for (const path of ['auth?action=me', 'auth?action=profile', 'auth?action=user&username=' + old,
        'auth?action=user&username=' + shown, 'auth?action=collection&username=' + shown,
        'community?action=leaderboard&limit=50', 'community?action=leaderboard&board=week',
        'community?action=week', 'community?action=presence', 'auth?action=world',
        'chat', 'chat?feed=true', 'comments?thread=' + comment._id]) {
        visible(await ask(path, session));
    }
    visible(await ask('auth?action=rivals', other, { name: shown, on: true }));
    visible(await ask('auth?action=rivals', other));
    const { findPlayer } = require('../server/player-card');
    assert.equal((await findPlayer(old)).name, shown);
    assert.equal((await findPlayer(shown)).name, shown);
    const check = async (name, who) => {
        const result = await call('auth?action=name&name=' + name, who);
        assert.match(result.headers.get('cache-control'), /no-store/);
        const data = await result.json();
        assert.deepEqual(Object.keys(data).sort(), ['error', 'free', 'ideas']);
        assert.equal(new Set(data.ideas).size, 2);
        for (const idea of data.ideas) assert.ok(idea.length <= 20 && !await User.exists(nameQuery(idea)));
        return data.free;
    };
    assert.equal(await check(shown.toUpperCase(), other), false);
    assert.equal(await check(shown, session), true);
    assert.equal((await call('auth?action=signup', '', { username: shown.toLowerCase(), password })).status, 400);
    assert.equal((await call('auth?action=profile', other, { username: shown }, 'PUT')).status, 400);
    await User.collection.updateOne({ _id: id }, { $set: { profileAnimal: 'Snow Leopard' } });
    visible(await ask('auth?action=user&username=' + shown), 'SnowLeopard' + digits);
    const chosen = 'Peak' + providerId() + providerId().slice(0, 7);
    assert.equal(chosen.length, 20);
    assert.equal(await check(chosen, session), true);
    const choice = { firstChoice: true, username: chosen, displayName: chosen };
    const again = await ask('auth?action=profile', session, choice, 'PUT');
    assert.equal(again.user.usernameChangesRemaining, 3);
    assert.equal(again.user.needsPublicName, false);
    assert.equal((await call('auth?action=profile', session, { ...choice, username: 'Peak' + fresh() }, 'PUT')).status, 409);
    assert.equal((await read()).startedAs, old);
    assert.equal(await check(chosen.toLowerCase(), other), false);
    for (const name of [old, shown, chosen.toLowerCase()]) {
        assert.equal((await ask('auth?action=user&username=' + name)).user.username, chosen);
    }
    assert.equal((await ask('auth?action=login', '', { login: old, password })).user.id, user.id);
    visible(await ask('chat?feed=true'), chosen);
    assert.deepEqual(await snapshot(), before);

    // One person stays one person: every event carries the account, whatever it was called then.
    const SiteActivity = require('../lib/models/SiteActivity');
    const Deleted = require('../lib/models/DeletedAccount');
    const Round = require('../lib/models/ExtremeRound');
    const Claim = require('../lib/models/RewardClaim');
    process.env.ABS_OWNER_USER_IDS = user.id;
    await ask('auth?action=admin&op=summary', session);
    const view = (name, accountId = '') => ask('community?action=admin-analytics&account=' + name + '&accountId=' + accountId, session);
    const newcomer = await signIn('google');
    const { user: start } = await ask('auth?action=me', newcomer);
    assert.equal((await view(start.username)).person.id, start.id);
    const firstPick = 'Dune' + providerId();
    await ask('auth?action=profile', newcomer, { firstChoice: true, username: firstPick }, 'PUT');
    assert.equal((await view(start.username)).person.username, firstPick);
    const later = 'Moss' + providerId();
    await ask('auth?action=profile', newcomer, { username: later }, 'PUT');
    const admin = 'Reef' + providerId();
    assert.equal((await view(firstPick)).person.username, later);
    await ask('auth?action=admin', session, { op: 'rename', userId: start.id, username: admin });
    // Somebody else takes the first name, and an old event knows only a name.
    const other2 = await call('auth?action=signup', '', { username: start.username, password });
    assert.equal(other2.status, 201);
    const stranger = (await other2.json()).data.user.id;
    await SiteActivity.collection.insertOne({ eventType: 'site_visit', username: admin, occurredAt: new Date() });
    const mine = await SiteActivity.find({ accountId: start.id }).sort({ occurredAt: 1, _id: 1 }).lean();
    assert.deepEqual(mine.filter((event) => event.eventType !== 'login').map((event) => [event.eventType, event.username, event.metadata?.oldName]), [
        ['signup', start.username, undefined], ['profile_update', firstPick, start.username], ['profile_update', later, firstPick], ['profile_update', admin, later]
    ]);
    const { nameHistory } = await User.findById(start.id).lean();
    assert.deepEqual(nameHistory.map((change) => [change.oldUsername, change.newUsername, String(change.by || '')]), [[start.username, firstPick, ''], [firstPick, later, ''], [later, admin, String(id)]]);
    const reused = await view(start.username);
    assert.equal(reused.person.id, stranger);
    assert.ok(reused.person.others.some(row => row.id === start.id));
    assert.ok(reused.events.length && reused.events.every(row => row.accountId === stranger));
    const original = await view(start.username, start.id);
    assert.equal(original.person.username, admin);
    assert.equal(original.events.length, mine.length + 1);
    assert.ok(original.events.every(row => row.accountId === start.id));
    assert.ok((await ask('community?action=admin-old-events', session)).joinable >= 1);
    let batch;
    do {
        batch = await ask('community?action=admin-old-events', session, {});
        assert.ok(batch.joined > 0 && batch.joined <= 2000);
    } while (batch.more);
    assert.equal((await ask('community?action=admin-old-events', session, {})).joined, 0);
    const uid = new mongoose.Types.ObjectId(start.id);
    const beforeDelete = await User.collection.findOne({ _id: uid });
    const key = fresh();
    await Claim.create({ claimKey: key, userId: uid, action: 'proof', xpAwarded: 0, bpAwarded: 0, appliedAt: new Date() });
    await Round.create({ _id: key, u: uid, at: new Date(), d: 1, x: 1, slot: 0 });
    const post = await chat.create({ authorId: uid, authorUsername: admin, content: 'test' });
    const erase = copy => ask('auth?action=delete-account', newcomer, { confirm: admin, copy });
    await erase(true);
    assert.equal((await call('auth?action=user&username=' + admin)).status, 404);
    assert.ok(!await User.exists({ _id: uid }) && !await Round.exists({ u: uid }) && !await Claim.exists({ userId: uid }));
    assert.ok(!await chat.exists({ _id: post._id }));
    assert.ok(!JSON.stringify(await ask('community?action=leaderboard&limit=50')).includes(admin));
    const gone = await view(firstPick);
    assert.ok(gone.person.deletedAt && gone.person.email === beforeDelete.email);
    assert.equal(gone.total, original.total);
    const archived = await Deleted.findById(uid).lean();
    assert.equal(archived.expiresAt - archived.deletedAt, 30 * 86400000);
    assert.equal(await SiteActivity.countDocuments({ accountId: uid, expiresAt: archived.expiresAt }), original.total);
    assert.equal((await call('community?action=admin-analytics&account=' + admin, other)).status, 403);
    assert.ok((await ask('auth?action=admin&filter=deleted&q=' + admin, session)).users.some(row => row.id === start.id));
    await ask('community?action=admin-account-copy', session, { op: 'restore', accountId: start.id });
    const restored = await User.collection.findOne({ _id: uid });
    assert.ok(BSON.serialize(restored).equals(BSON.serialize(beforeDelete)));
    assert.ok(await Claim.exists({ claimKey: key }) && await Round.exists({ _id: key }));
    assert.ok(!await SiteActivity.exists({ accountId: uid, expiresAt: { $exists: true } }));
    assert.ok(!await Deleted.exists({ _id: uid }) && !await chat.exists({ _id: post._id }));
    returning = { sub: restored.authProviders[0].providerUserId, email: restored.email, emailVerified: true };
    const login = await call('auth?action=google-tap', '', { credential: fresh() });
    assert.ok(login.ok);
    assert.equal((await ask('auth?action=me', cookies(login))).user.id, start.id);
    await ask('auth?action=delete-account', cookies(login), { confirm: admin });
    assert.ok(!await Deleted.exists({ _id: uid }) && !await User.exists({ _id: uid }));
    assert.ok(!await Claim.exists({ userId: uid }) && !await Round.exists({ u: uid }));
    assert.equal(await SiteActivity.countDocuments({ $or: [{ accountId: start.id }, { username: admin }] }), 0);
    assert.equal(await SiteActivity.countDocuments({ accountId: stranger, username: start.username }), 1);
    console.log('Sign-ins, aliases, history, deletion, recovery and the unchanged save passed.');
}

run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/names\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    Date.now = originalTime;
    global.fetch = request;
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
});
