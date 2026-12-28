'use strict';

// What a list of animals somebody could beat pays, and how everybody's answers are counted, with real accounts in a real MongoDB on this
// computer, asked through the site's own server. It empties the database it is given, so it only takes one here whose name ends in -test:
//   node scripts/beat-animals.proof.cjs "mongodb://127.0.0.1:27017/abs-beat-test?replicaSet=rs"
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a MongoDB on this computer with a database name that ends in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET ||= 'local-test-only-secret-long-enough-for-the-check';
process.chdir(path.join(__dirname, '..'));

const { dayNumber, dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
// Noon of today, so no part of this runs over midnight. `ahead` moves on to the next day later.
const real = Date.now;
const today = dayNumber(real());
let ahead = dayStart(today) + 12 * 3600000 - real();
Date.now = () => real() + ahead;

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const BeatCount = require('../lib/models/BeatCount');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { signToken } = require('../lib/auth');
const { normalizeEconomy, dayIndex } = require('../lib/economy');
const { newSave: newBracket } = require('../astro/src/lib/bracket.mjs');
const { LISTS, PAY } = require('../astro/src/lib/beat.mjs');
const { handle } = require('../server/standalone');

let done = 0;
const ok = (what) => { done += 1; console.log('ok  ', what); };
(async () => {
    await mongoose.connect(uri);
    assert.match(mongoose.connection.name, /-test$/);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), RewardClaim.init()]);
    const server = http.createServer(handle);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ask = async (user, body, { method = 'POST', action = 'beat', from = 'https://animalbattlestats.com' } = {}) => {
        const response = await fetch(`${origin}/api/auth?action=${action}`, {
            method, headers: { 'Content-Type': 'application/json', ...(from && { Origin: from }), ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username }, { expiresIn: '1h' })}` }) },
            ...(method === 'POST' && { body: JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, data: (() => { try { return JSON.parse(text).data; } catch { return text; } })() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    const rest = ({ week, battlePoints, xp, level, lifetimeXp, updatedAt, __v, economy: { beat, ...economy } = {}, ...save }) => ({ ...save, economy });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });
    const list = (id, tier = '0') => ({ id, picks: tier.repeat(20) });

    /* ---------------- a player who has been here for a while */
    const eco = { ...normalizeEconomy({}, dayIndex(Date.now())), bracket: { ...newBracket(), last: today, done: [3] } };
    const old = await newUser('OldPlayer', { economy: normalizeEconomy(eco, dayIndex(Date.now())), battlePoints: 5000, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose' });
    const start = await raw(old);
    for (const [what, body] of [['nothing', {}], ['no list', { lists: 'all' }], ['odd things', { lists: [null, 7, 'x', {}, []] }], ['no such list', { lists: [list(LISTS.length + 1)] }], ['a pick missing', { lists: [{ id: 1, picks: '0'.repeat(19) }] }], ['a sixth tier', { lists: [list(1, '5')] }]]) assert.equal((await ask(old, body)).status, 400, what);
    assert.equal((await ask(null, { lists: [list(1)] })).status, 401);
    assert.equal((await ask(old, null, { method: 'GET' })).status, 405);
    assert.deepEqual(await raw(old), start);
    ok('lists that aren’t finished or don’t exist, guests and other questions change nothing');

    let answer = await ask(old, { lists: [{ ...list(1), coins: 9999 }] });
    assert.deepEqual([answer.status, answer.data.coins - answer.data.levelCoins, answer.data.xp, answer.data.beat], [200, PAY.coins, PAY.xp, { ...PAY }]);
    let now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + answer.data.coins);
    assert.equal(answer.data.wallet, now.battlePoints);
    assert.deepEqual(rest(now), rest(start));
    assert.deepEqual([now.economy.beat, now.economy.bracket], [{ last: today, done: [1] }, { last: today, done: [3] }]);
    assert.equal(await SaveBackup.countDocuments({}), 1);
    ok(`the first list: ${PAY.coins} BattlePoints and ${PAY.xp} XP, what the page had promised, a copy of the save before it, and nothing else in the save moved`);

    for (const again of [list(1), list(1, '4'), list(2)]) assert.deepEqual([(await ask(old, { lists: [again] })).data.beat], [null]);
    assert.equal((await raw(old)).battlePoints, now.battlePoints);
    ahead += 86400000;
    assert.equal((await ask(old, { lists: [list(2)] })).data.beat, null);
    answer = await ask(old, { lists: [list(3, '4')] });
    assert.equal(answer.data.coins - answer.data.levelCoins, PAY.coins);
    ok('the same one again and a second one that day pay nothing, and the next day “no chance” everywhere pays the same as “easy” everywhere');

    const quick = await newUser('QuickTap');
    const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => ask(quick, { lists: [list(1 + index % 4)] })));
    const paid = answers.filter(({ data }) => data?.beat);
    assert.equal(paid.length, 1, JSON.stringify(answers.map(({ status, data }) => [status, data?.beat])));
    assert.equal(await RewardClaim.countDocuments({ userId: quick._id }), 1);
    assert.equal(paid[0].data.wallet, (await raw(quick)).battlePoints);
    ok(`eight taps at once: paid once (${paid[0].data.coins})`);

    const guest = await newUser('ThreeLists');
    answer = await ask(guest, { lists: [list(1), list(2, '2'), list(5, '4')] });
    assert.equal(answer.data.coins - answer.data.levelCoins, PAY.coins);
    assert.deepEqual((await raw(guest)).economy.beat, { last: today + 1, done: [1, 2, 5] });
    ok('a new account brings three lists along: one payment, all three count as done');

    /* ---------------- everybody's answers */
    const count = (body, more) => ask(null, body, { action: 'beat-count', ...more });
    const picks = '01234'.repeat(4);
    answer = await count({ id: 4, picks });
    assert.deepEqual([answer.status, answer.data], [200, { id: 4, n: 1, yes: Array.from({ length: 20 }, (_, index) => (index % 5 < 2 ? 1 : 0)) }]);
    const many = await Promise.all(Array.from({ length: 12 }, () => count(list(4))));
    assert.ok(many.every(({ status }) => status === 200));
    assert.deepEqual((await count(list(4, '4'))).data, { id: 4, n: 14, yes: Array.from({ length: 20 }, (_, index) => (index % 5 < 2 ? 13 : 12)) });
    assert.equal((await count({ id: 4, picks: 'x' })).status, 400);
    assert.notEqual((await count(list(4), { from: 'https://example.com' })).status, 200);
    assert.equal((await count(null, { method: 'GET' })).status, 405);
    assert.deepEqual((await BeatCount.collection.find({}).toArray()).map((row) => Object.keys(row).sort()), [['_id', 'n', 'yes']]);
    ok('guests’ lists are counted, twelve at once too, only from our own pages, and only the sums are kept');

    const seen = await (await fetch(`${origin}/api/auth?action=user&username=ThreeLists`)).text();
    assert.match(seen, /ThreeLists/);
    assert.doesNotMatch(seen, /"beat"/);
    ok('nobody else sees it on a player’s page');

    server.close();
    await mongoose.disconnect();
    console.log(`${done} parts, all good`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
