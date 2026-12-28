'use strict';

// Run after the build on a fresh local replica set. Leave the test rows for inspection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
assert.ok(/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri), 'Use an empty local test replica set.');
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.PUBLIC_ABS_VIP = 'off';
const dir = ['dist', '.cache/astro-dist'].find(folder => fs.existsSync(path.join(folder, 'data/animals-lite.json')));
assert.ok(dir, 'Build the animal index first.');
process.env.ABS_STATIC_DIR = path.resolve(dir);
const { handle } = require('../server/standalone');
const { signToken } = require('../lib/auth');
const { deleteAccount } = require('../lib/account-deletion');
const { weekEnd } = require('../astro/src/lib/week.mjs');
const { dayNumber, dealExtra, answers } = require('../astro/src/lib/extreme-diff.mjs');
const { startId } = require('../lib/allowance.mjs');
const { EXTRA } = require('../lib/extreme-pay.mjs');
const { loadFighters } = require('../lib/extreme');
const User = require('../lib/models/User');
const Winner = require('../lib/models/WeekWinner');
const Notice = require('../lib/models/Notice');
const Round = require('../lib/models/ExtremeRound');
const Reward = require('../lib/models/RewardClaim');
const server = http.createServer(handle);
const clock = Date.now;
let origin, now = weekEnd(1) - 1000;

async function ask(endpoint, user, body, status = 200) {
    const headers = { Origin: 'https://animalbattlestats.com', 'X-Extreme': '1' };
    if (body) headers['Content-Type'] = 'application/json';
    if (user) headers.Authorization = 'Bearer ' + signToken({ userId: String(user._id), username: user.username });
    const response = await fetch(origin + '/api/' + endpoint, { headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body) });
    assert.equal(response.status, status, endpoint + ' returned ' + response.status);
    return response.json();
}

async function proof() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoCreate: false });
    assert.match(mongoose.connection.name, /-test$/);
    assert.ok((await mongoose.connection.db.admin().command({ hello: 1 })).setName);
    for (const model of [User, Winner, Notice, Round, Reward]) {
        await model.init();
        assert.equal(await model.countDocuments(), 0, 'Use an empty database.');
    }
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    Date.now = () => now;
    const user = (username, xp) => ({ _id: new mongoose.Types.ObjectId(), username, displayName: username, email: username + '@example.invalid',
        lifetimeXp: xp, profileAnimal: 'Honey Badger', createdAt: new Date(now - 10000), week: { n: 1, xp, at: new Date(now) } });
    const gold = user('GoldTeam', 1240), player = user('BlueTeam', 50);
    await User.collection.insertMany([gold, player]);
    const board = 'community?action=leaderboard&board=week';
    assert.equal((await ask(board)).winner, undefined);
    now = weekEnd(1) + 1000;
    await User.updateOne({ _id: gold._id }, { $set: { previousWeek: gold.week, week: { n: 2, xp: 10, at: new Date(now) } } });
    const [mine, other] = await Promise.all([ask(board, gold), ask(board, player)]);
    assert.equal(mine.winner.mine, true);
    assert.equal(other.winner.allowed, undefined);
    assert.equal(other.winner.animal, 'honey-badger');
    assert.ok(other.data[0].wonLastWeek);
    assert.equal(await Winner.countDocuments(), 1);
    assert.equal(await Notice.countDocuments({ kind: 'winner', to: gold._id }), 1);
    const news = (await ask('auth?action=news', gold, {})).data;
    assert.equal(news.find(row => row.kind === 'winner').words, 'You won the week with 1,240 XP. Pick the animal everybody fights.');
    const animal = mine.winner.allowed.find(slug => slug !== 'honey-badger');
    const choice = { week: 1, animal };
    await ask('auth?action=week-pick', player, choice, 400);
    await ask('auth?action=week-pick', gold, choice);
    await ask('auth?action=week-pick', gold, choice, 400);
    assert.equal((await ask('auth?action=me')).data.weekFight.animal, animal);
    const round = 42, day = dayNumber(now), start = startId('extra', round);
    const fights = dealExtra(round, require('../data/extreme-diff-fighters.json'), animal);
    const picks = answers(require('../js/battle-engine'), await loadFighters(), fights).map(one => one.slug);
    const rounds = [{ round, start, picks, animal }];
    await ask('auth?action=allowance', player, { round: start, day, first: picks[0] });
    await ask('auth?action=extreme', player, { rounds: [{ ...rounds[0], animal: 'unknown' }] }, 400);
    const paid = await ask('auth?action=extreme', player, { rounds });
    assert.equal(paid.data.xp, EXTRA.xp);
    assert.equal(paid.data.coins - paid.data.levelCoins, EXTRA.coins);
    await ask('auth?action=extreme', player, { rounds });
    assert.equal((await User.findById(player._id).lean()).lifetimeXp, 50 + EXTRA.xp);
    assert.equal(await Reward.countDocuments({ userId: player._id, action: 'extreme_round' }), 1);
    assert.deepEqual((await Round.findOne({ u: player._id, d: day, r: round }).lean()).o, fights.map(foe => foe.slug));
    await deleteAccount(gold._id);
    const left = await Winner.findById(1).lean();
    assert.ok(!left.user && left.animal === animal);
    assert.equal((await ask(board)).winner.player, null);
    assert.equal(await Notice.countDocuments({ to: gold._id }), 0);
    now = weekEnd(2) + 1000;
    assert.equal((await ask(board)).winner.player.username, player.username);
    assert.equal(await Winner.countDocuments(), 2);
    console.log('Passed two weekly wins, concurrent reads, one pick, payment, replay and deletion.');
}

proof().catch(error => {
    console.error(error.name, error.code || '', error.stack?.split('\n').find(line => line.includes('week-winner.proof.cjs:')) || '');
    process.exitCode = 1;
}).finally(async () => {
    Date.now = clock;
    server.close();
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
