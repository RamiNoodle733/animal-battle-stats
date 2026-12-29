'use strict';

// Rivals (lib/rivals.js): who somebody wants to beat in Extreme Diff, and only what a public profile shows anyway.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/rivals-test';

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const { addGames, newSave } = require('../lib/extreme-pay.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff.mjs');
const { MOST, RivalError, betweenUs, listRivals, setRival, versus } = require('../lib/rivals');

const now = Date.now();
const today = dayNumber(now);
const GRADES = ['extreme', 'high', 'mid', 'low', 'no', 'loss', 'none'];
const PICKS = ['goose', 'lion', 'orca', 'wolf', 'bison', null, null];

// A player as the database keeps one. scores: { days ago: score }.
function player(username, scores = {}, more = {}) {
    const extreme = newSave();
    for (const [ago, score] of Object.entries(scores).sort(([a], [b]) => b - a)) addGames(extreme, [{ day: today - ago, score, grades: GRADES, picks: PICKS }], today - ago);
    return { _id: new mongoose.Types.ObjectId(), username, displayName: username, email: `${username}@example.test`, password: 'secret-hash', level: 4, profileAnimal: 'Goose', economy: { extreme }, ...more };
}

// The few questions lib/rivals.js asks the database, answered from a list of players.
async function withPlayers(players, work) {
    const own = ['findById', 'findOne', 'find', 'updateOne'];
    const before = own.map((name) => [name, Object.prototype.hasOwnProperty.call(User, name) ? User[name] : undefined]);
    const updates = [];
    const query = (result) => {
        const chain = { select: () => chain, sort: () => chain, limit: (count) => { result = result.slice(0, count); return chain; }, lean: async () => result };
        return chain;
    };
    const same = (a, b) => String(a) === String(b);
    User.findById = (id) => query(players.find(({ _id }) => same(_id, id)) || null);
    User.findOne = ({ username }) => query(players.find((each) => username.test(each.username)) || null);
    User.find = ({ _id, rivals, displayName }) => query(players.filter((each) => (displayName ? displayName.test(each.displayName)
        : rivals ? (each.rivals || []).some((id) => same(id, rivals)) && !_id.$nin.some((id) => same(id, each._id))
            : _id.$in.some((id) => same(id, each._id)))));
    User.updateOne = async ({ _id, $or }, change) => {
        updates.push(change);
        const user = players.find((each) => same(each._id, _id));
        const list = user.rivals ||= [];
        if (change.$pull) user.rivals = list.filter((id) => !same(id, change.$pull.rivals));
        else if (!list.some((id) => same(id, $or[0].rivals)) && list.length > Number(Object.keys($or[1])[0].split('.')[1])) return { matchedCount: 0 };
        else if (!list.some((id) => same(id, change.$addToSet.rivals))) list.push(change.$addToSet.rivals);
        return { matchedCount: 1 };
    };
    try { return await work(updates); } finally { for (const [name, value] of before) if (value) User[name] = value; else delete User[name]; }
}

test('only days you both finished count', () => {
    assert.deepEqual(versus([[1, 300], [2, 400], [3, 500], [5, 100]], [[2, 350], [3, 600], [4, 700], [5, 100]]), { won: 1, lost: 1, tied: 1 });
    assert.deepEqual(versus([], [[1, 200]]), { won: 0, lost: 0, tied: 0 });
    assert.deepEqual(versus(undefined, undefined), { won: 0, lost: 0, tied: 0 });
});

test('today’s best score is on top, and only what a profile shows comes along', async () => {
    const [low, top, later] = [player('low_score', { 1: 500, 0: 200 }), player('top_score', { 1: 100, 0: 600 }), player('plays_later', { 1: 450 })];
    const fan = player('new_fan', { 0: 300 });
    const me = player('me_myself', { 1: 400, 0: 300 }, { rivals: [low._id, later._id, top._id] });
    fan.rivals = [me._id];
    top.rivals = [me._id];
    Object.assign(low, { prestige: 1, prestigeFrom: 14155, lifetimeXp: 18128 });
    await withPlayers([low, top, later, fan, me], async () => {
        const { most, rivals, added } = await listRivals(me._id, now);
        assert.equal(most, MOST);
        assert.deepEqual([rivals[1].level, rivals[1].prestige], [52, 1]);
        assert.deepEqual(rivals.map(({ username }) => username), ['top_score', 'low_score', 'plays_later']);
        assert.deepEqual(rivals.map(({ today: game }) => game?.score ?? null), [600, 200, null]);
        assert.deepEqual(rivals.map(({ won, lost }) => [won, lost]), [[1, 1], [1, 1], [0, 1]]);
        assert.deepEqual(added.map(({ username }) => username), ['new_fan'], 'the one who is a rival already is not asked about');
        const text = JSON.stringify([rivals, added]);
        assert.doesNotMatch(text, /example\.test|secret-hash|goose|bison|_id/, 'nothing private, and no animal picked today');
        assert.deepEqual(Object.keys(rivals[0]).sort(), ['animal', 'displayName', 'level', 'lost', 'place', 'streak', 'tied', 'title', 'today', 'username', 'won']);
    });
});

test('a name that may not show is nowhere', async () => {
    const hidden = player('hidden_one', { 0: 700 }, { requiresUsernameChange: true });
    const me = player('me_myself', { 0: 300 }, { rivals: [hidden._id] });
    hidden.rivals = [me._id];
    await withPlayers([hidden, me], async () => {
        const { rivals, added } = await listRivals(me._id, now);
        assert.deepEqual([rivals, added], [[], []]);
        await assert.rejects(setRival(me._id, 'hidden_one', true, now), { status: 404 });
        // Somebody already on the list can still be taken off.
        assert.match((await setRival(me._id, 'hidden_one', false, now)).name, /^Player \w{4}$/);
        assert.deepEqual(me.rivals, []);
    });
});

test('adding goes by username or a name only one player has, up to the limit', async () => {
    const friend = player('Big_Friend', { 0: 300 }, { displayName: 'Mr. Friend' });
    const twins = [player('twin_one', {}, { displayName: 'Twin' }), player('twin_two', {}, { displayName: 'Twin' })];
    const crowd = Array.from({ length: MOST }, (_, index) => player(`crowd_${index}`));
    const me = player('me_myself', { 0: 200 });
    await withPlayers([friend, ...twins, ...crowd, me], async () => {
        assert.equal((await setRival(me._id, ' @big_friend ', true, now)).name, 'Mr. Friend');
        assert.equal(me.rivals.length, 1);
        await setRival(me._id, 'mr. friend', true, now);
        assert.equal(me.rivals.length, 1, 'twice is once');
        for (const [name, status] of [['me_myself', 400], ['', 400], [undefined, 400], ['nobody_here', 404], ['.*', 404], [{ $ne: null }, 404], ['Twin', 409]]) {
            await assert.rejects(setRival(me._id, name, true, now), (error) => error instanceof RivalError && error.status === status, String(name));
        }
        for (const each of crowd.slice(0, MOST - 1)) await setRival(me._id, each.username, true, now);
        assert.equal(me.rivals.length, MOST);
        await assert.rejects(setRival(me._id, crowd.at(-1).username, true, now), { status: 409 });
        await setRival(me._id, 'Big_Friend', false, now);
        await setRival(me._id, crowd.at(-1).username, true, now);
        assert.equal(me.rivals.length, MOST);
    });
});

test('a profile tells a signed-in visitor how they stand', async () => {
    const them = player('Big_Friend', { 2: 100, 1: 300, 0: 500 });
    const me = player('me_myself', { 2: 200, 1: 300, 0: 400 }, { rivals: [them._id] });
    await withPlayers([them, me], async () => {
        assert.deepEqual(await betweenUs(me._id, them), { rival: true, won: 1, lost: 1, tied: 1 });
        assert.deepEqual(await betweenUs(them._id, me), { rival: false, won: 1, lost: 1, tied: 1 });
        assert.equal(await betweenUs(me._id, me), null);
        assert.equal(await betweenUs(new mongoose.Types.ObjectId(), me), null);
    });
});

test('the list is for its owner, and an answer says what is wrong', async () => {
    const mongodb = require.resolve('../lib/mongodb');
    const limits = require('../lib/distributed-rate-limit');
    const [connect, consume] = [require.cache[mongodb], limits.consumeRateLimit];
    require.cache[mongodb] = { id: mongodb, filename: mongodb, loaded: true, exports: { connectToDatabase: async () => {} } };
    let allowed = true;
    limits.consumeRateLimit = async () => ({ allowed });
    delete require.cache[require.resolve('../api/auth')];
    const handler = require('../api/auth');
    const { signToken } = require('../lib/auth');
    const me = player('me_myself', { 0: 200 });
    const friend = player('Big_Friend', { 0: 300 });
    async function ask(method, body, user = me) {
        const res = { headers: {}, statusCode: 200, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, getHeader(name) { return this.headers[name.toLowerCase()]; }, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; }, end() { return this; } };
        await handler({ method, body, query: { action: 'rivals' }, headers: user ? { authorization: `Bearer ${signToken({ userId: String(user._id), username: user.username }, { expiresIn: 60 })}` } : {} }, res);
        return res;
    }
    try {
        await withPlayers([me, friend], async () => {
            assert.equal((await ask('GET', undefined, null)).statusCode, 401);
            assert.equal((await ask('POST', { name: 'Big_Friend' }, null)).statusCode, 401);
            assert.equal((await ask('DELETE')).statusCode, 405);
            const added = await ask('POST', { name: 'Big_Friend', on: true });
            assert.deepEqual([added.statusCode, added.body.data.name, added.body.data.rivals.length], [200, 'Big_Friend', 1]);
            assert.match(added.headers['cache-control'], /private, no-store/);
            const wrong = await ask('POST', { name: 'nobody_here' });
            assert.deepEqual([wrong.statusCode, wrong.body.error], [404, 'No player has that name. Check the spelling.']);
            assert.equal((await ask('POST', undefined)).statusCode, 400);
            assert.equal((await ask('POST', { name: 'Big_Friend', on: false })).body.data.rivals.length, 0);
            allowed = false;
            assert.equal((await ask('POST', { name: 'Big_Friend' })).statusCode, 429);
            assert.equal((await ask('GET')).statusCode, 200);
        });
    } finally {
        limits.consumeRateLimit = consume;
        if (connect) require.cache[mongodb] = connect; else delete require.cache[mongodb];
        delete require.cache[require.resolve('../api/auth')];
    }
});

test('nothing else the site loads carries the list', () => {
    assert.equal(User.schema.path('rivals').options.select, false);
    assert.ok(User.schema.indexes().some(([fields]) => fields.rivals === 1));
});
