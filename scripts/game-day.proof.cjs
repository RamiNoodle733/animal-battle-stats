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
const { hiddenOn } = require('../astro/src/lib/mystery.mjs');
const { importGames } = require('../astro/src/lib/device-run.mjs');
const plans = require('../data/game-days.json');
const plan = plans.feral;
const fighters = require('../data/mystery-fighters.json');
const server = http.createServer(handle);
let origin;

async function post(action, player, body, status = 200) {
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    if (player) headers.Authorization = 'Bearer ' + player.token;
    const result = await fetch(origin + '/api/auth?action=' + action, { headers, method: 'POST', body: JSON.stringify(body) });
    assert.equal(result.status, status, action + ' returned ' + result.status);
    return (await result.json()).data;
}
async function signup() {
    const username = 'Day' + letters(8);
    const { token } = await post('signup', null, { username, password: randomBytes(16).toString('hex') }, 201);
    const user = await User.findOne({ username }).lean();
    return { token, id: user._id };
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
    const player = await signup();
    const api = 'daily-games';
    const game = { feral: [{ ...sent, points: -1, streak: 99 }] };
    await post(api, player, { feral: [{ day, picks: picks.with(0, picks[1]) }] }, 400);
    const paid = await post(api, player, game);
    assert.deepEqual([paid.coins - paid.levelCoins, paid.xp], [amount.coins, amount.xp]);
    const before = await User.findById(player.id).lean();
    assert.equal(before.economy.feral.game.points, checked.points);
    assert.deepEqual(before.economy.feral.game.picks, picks);
    assert.equal(before.economy.feral.played, 1);
    assert.ok(await Backup.exists({ _id: player.id }));
    const again = await post(api, player, game);
    assert.deepEqual([again.coins, again.xp], [0, 0]);
    const after = await User.findById(player.id).lean();
    assert.deepEqual([after.battlePoints, after.lifetimeXp], [before.battlePoints, before.lifetimeXp]);
    assert.equal(await Claim.countDocuments({ userId: player.id, action: 'feral_day', bpAwarded: amount.coins }), 1);

    const storage = new Map([['abs-feral-' + day, JSON.stringify({ picks, startedAt: null, saved: false })]]);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)
    } });
    const guest = await signup();
    const account = { economy: { feral: { last: null } } };
    const reward = await importGames(account, day, async (action, { body }) => ({
        ok: true, body: { data: await post(action, guest, body) }
    }));
    assert.equal(reward.coins - reward.levelCoins, amount.coins);
    assert.equal((await User.findById(guest.id).lean()).economy.feral.played, 1);
    assert.equal(JSON.parse(storage.get('abs-feral-' + day)).saved, true);
    await importGames(account, day, () => assert.fail('already claimed'));

    const both = await signup();
    const mystery = [day - 1, day].map(d => ({ day: d, tries: [hiddenOn(d, fighters)] }));
    const other = await post(api, both, { mystery });
    assert.equal(other.economy.run.days, 2);
    const same = await post(api, both, game);
    assert.equal(same.economy.run.days, 2);
    assert.equal(same.coins - same.levelCoins, dailyPay(checked.points, 2, 'points').coins);
    const saved = await User.findById(both.id).lean();
    assert.equal(saved.economy.run.days, 2);
    assert.equal(saved.economy.feral.game.streak, 2);

    // A second game of this kind has its own save and pays by itself, on the same streak.
    const cards = Object.keys(require('../data/game-numbers.json').savannah.animals);
    const mine = [];
    for (const key of dayAt(plans.savannah, day).fights) mine.push(cards.find(slug => !mine.includes(slug) && slug !== key.split('*').at(-1)));
    const second = await post(api, both, { savannah: [{ day, picks: mine }] });
    assert.equal(second.coins - second.levelCoins, dailyPay(replay('savannah', { day, picks: mine }).points, 2, 'points').coins);
    assert.deepEqual([(await post(api, both, { savannah: [{ day, picks: mine }] })).coins, (await post(api, both, game)).coins], [0, 0]);
    const two = await User.findById(both.id).lean();
    assert.deepEqual([two.economy.savannah.played, two.economy.feral.played, two.economy.run.days], [1, 1, 2]);
    console.log('Replay, refusal, single payout, guest import, a second game and shared streak passed.');
}
proof().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('game-day.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit();
});
