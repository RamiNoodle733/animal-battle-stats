'use strict';

// A fresh local replica set and a built site, as in one-ton.proof.cjs.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const mongoose = require('mongoose');
const { letters } = require('./made-up-names.cjs');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test\?replicaSet=[\w-]+$/.test(uri)) {
    console.error('Give a local replica set and a fresh database ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.ABS_STATIC_DIR = path.resolve(__dirname, '../dist');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const Claim = require('../lib/models/RewardClaim');
const Backup = require('../lib/models/SaveBackup');
const { dayNumber } = require('../lib/game-day.mjs');
const { replay } = require('../lib/game-day.js');
const { dailyPay } = require('../lib/daily-run.mjs');
const { dayAt } = require('../astro/src/lib/game-day.mjs');
const { importGames } = require('../astro/src/lib/device-run.mjs');
const plan = require('../data/game-days.json').feral;
const server = http.createServer(handle);
let origin;

async function post(action, player, body, status = 200) {
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    if (player) headers.Authorization = 'Bearer ' + player.token;
    const result = await fetch(origin + '/api/auth?action=' + action, { headers, method: 'POST', body: JSON.stringify(body) });
    assert.equal(result.status, status, action + ' returned ' + result.status);
    return (await result.json()).data;
}
async function me(token) {
    const response = await fetch(origin + '/api/auth?action=me', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(response.status, 200);
    return (await response.json()).data.user;
}

async function proof() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, Claim, Backup]) await model.init();
    assert.equal(await User.countDocuments(), 0, 'Use a fresh database');
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = process.env.SITE_ORIGIN = 'http://127.0.0.1:' + server.address().port;
    const day = dayNumber(Date.now());
    const roster = Object.keys(require('../data/game-numbers.json').feral.animals);
    const picks = [];
    for (const key of dayAt(plan, day).fights) picks.push(roster.find(slug => !picks.includes(slug) && slug !== key.split('*').at(-1)));
    const sent = { day, picks };
    const checked = replay('feral', sent);
    const amount = dailyPay(checked.points, 1, 'points');
    const username = 'Heron' + letters(8);
    const guest = await post('signup', null, { username, quick: true }, 201);
    const id = guest.user.id;
    assert.equal(guest.user.needsPassword, true);
    const made = await User.findById(id).select('+password').lean();
    assert.ok(made.quickAt && !made.password);
    assert.equal(made.signupMethod, 'password');

    const storage = new Map([['abs-feral-' + day, JSON.stringify({ picks, startedAt: null, saved: false })]]);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)
    } });
    const account = { economy: { feral: { last: null } } };
    const reward = await importGames(account, day, async (action, { body }) => ({
        ok: true, body: { data: await post(action, guest, body) }
    }));
    assert.equal(reward.coins - reward.levelCoins, amount.coins);
    assert.equal((await User.findById(id).lean()).economy.feral.played, 1);
    assert.equal(JSON.parse(storage.get('abs-feral-' + day)).saved, true);
    await importGames(account, day, () => assert.fail('already claimed'));

    const before = await User.findById(id).lean();
    assert.equal(before.battlePoints, made.battlePoints + reward.coins);
    assert.equal(before.lifetimeXp, made.lifetimeXp + reward.xp);
    assert.equal(before.economy.feral.game.points, checked.points);
    assert.equal(await Claim.countDocuments({ userId: made._id, action: 'feral_day', bpAwarded: amount.coins }), 1);
    const paid = await post('daily-games', guest, { feral: [sent] });
    assert.equal(paid.coins, 0);
    const password = randomBytes(18).toString('hex');
    const changed = await post('password', guest, { password });
    assert.equal((await me(changed.token)).needsPassword, undefined);
    assert.equal(await me(guest.token), null);
    const other = await post('login', null, { login: username, password });
    const back = await me(other.token);
    assert.equal(back.id, id);
    assert.equal(back.battlePoints, before.battlePoints);
    assert.equal(back.economy.feral.game.points, checked.points);
    console.log('One tap, waiting points, password, sign-in on another device and old session passed.');
}
proof().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('one-tap.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit();
});
