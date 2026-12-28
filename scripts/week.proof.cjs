'use strict';

// node scripts/week.proof.cjs "mongodb://127.0.0.1:27017/abs-week-test?replicaSet=rs"
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const mongoose = require('mongoose');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a local replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const letters = (n) => randomBytes(n).toString('hex').replace(/./g, (c) => 'bcdfghjkmnpqrtvw'[parseInt(c, 16)]); // digits could look like a phone number
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { ACTIONS, dayIndex, normalizeEconomy, questsFor, passXpFor } = require('../lib/economy');
const { dailyCard, addCard } = require('../lib/collection');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { PAY, SIZE } = require('../astro/src/lib/beat.mjs');
const { nextOpponent } = require('../lib/next-opponent.mjs');
const { signGuess } = require('../lib/next-guess');
const { weekStart, weekOf } = require('../astro/src/lib/week.mjs');
const rewards = require('../lib/rewards');

// Same day, rules and database, but the comparison account's weekly clock never starts.
function beforeLaunch() {
    const clock = require.resolve('../astro/src/lib/week.mjs');
    const file = require.resolve('../lib/rewards');
    const original = require.cache[clock];
    const active = require.cache[file];
    try {
        require.cache[clock] = { ...original, exports: { ...original.exports, weekOf: () => 0 } };
        delete require.cache[file];
        return require(file);
    } finally {
        require.cache[clock] = original;
        require.cache[file] = active;
    }
}
const control = beforeLaunch();
const real = Date.now;
const server = http.createServer(handle);
let now, origin;
let step = 'connect';

async function ask(path, token, body) {
    const response = await fetch(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        body: JSON.stringify(body)
    });
    assert.ok(response.ok, String(response.status));
    if (path.startsWith('community?action=week')) assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const result = await response.json();
    assert.ok(result.success);
    return result.data;
}
const signup = () => ask('auth?action=signup', null, {
    username: 'Week' + letters(6), password: randomBytes(16).toString('hex')
});
const place = (token, xp = 20000) => ask('community?action=week&xp=' + xp, token);
const board = () => ask('community?action=leaderboard&board=week');
const read = (_id) => User.collection.findOne({ _id }, {
    projection: { level: 1, xp: 1, lifetimeXp: 1, prestige: 1, battlePoints: 1, economy: 1, week: 1, _id: 0 }
});

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, RewardClaim, SaveBackup]) await model.init();
    let n = 1;
    while (!nextOpponent(dayNumber(weekStart(n))) || await User.exists({ 'week.n': { $in: [n, n + 1] } })) n += 2;
    // Keep the seven-day signup session valid through the reset.
    now = weekStart(n) + 12 * 3600000;
    Date.now = () => now;
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.SITE_ORIGIN = origin;
    step = 'legacy saves';
    const player = await signup();
    const other = await signup();
    const userId = new mongoose.Types.ObjectId(player.user.id);
    const comparison = new mongoose.Types.ObjectId(other.user.id);
    const today = dayIndex(now);
    const day = dayNumber(now);
    const economy = normalizeEconomy((await read(userId)).economy, today);
    economy.login = { day: today - 1, run: 3, step: 3, best: 6 };
    economy.call = { streak: 2, best: 5 };
    economy.pass.xp = passXpFor(1);
    for (const quest of questsFor(today)) economy.today.n[quest.kind] = 20;
    addCard(economy, dailyCard(today).slug, 'shop', now - 1);
    await User.collection.updateMany({ _id: { $in: [userId, comparison] } }, {
        $set: { economy, level: 3, xp: 24, lifetimeXp: 74, battlePoints: 123 }
    });
    assert.equal((await read(userId)).week, undefined);
    assert.equal((await place(player.token)).place, null);

    async function check(action, give, paysXp = true) {
        step = action;
        now += 1;
        const before = await read(userId);
        const expected = await give(control, comparison);
        assert.equal(expected.xp > 0, paysXp);
        const claim = () => give(rewards, userId);
        const both = await Promise.allSettled([claim(), claim()]);
        const results = [];
        for (const result of both) {
            if (result.status === 'fulfilled') results.push(result.value);
            else if (result.reason.status !== 409 && result.reason.code !== 11000) throw result.reason;
        }
        assert.equal(results.filter(r => r.awarded).length, 1);
        assert.equal(results.reduce((sum, r) => sum + r.xp, 0), expected.xp);
        const { week, ...saved } = await read(userId);
        const baseline = await read(comparison);
        assert.equal(baseline.week, undefined);
        assert.deepEqual(saved, baseline);
        assert.equal(saved.lifetimeXp - before.lifetimeXp, expected.xp);
        const prior = before.week?.n === weekOf(now) ? before.week.xp : 0;
        assert.deepEqual(week, paysXp ? { n: weekOf(now), xp: prior + expected.xp, at: new Date(now) } : before.week);
        const claims = await RewardClaim.find({ userId, action, appliedAt: new Date(now) }).lean();
        assert.equal(claims.length, 1);
        assert.equal(claims[0].xpAwarded, expected.xp);
    }

    for (const action of Object.keys(ACTIONS)) {
        await check(action, (r, id) => r.awardUserReward({ userId: id, action, sourceId: 'test-' + action, call: { correct: true }, now }));
    }
    const game = { day, score: 400, picks: Array.from({ length: 7 }, (_, i) => 'pick-' + i), grades: Array(7).fill('mid') };
    await check('extreme_diff', (r, id) => r.claimExtreme(id, [game], now));
    await check('extreme_round', (r, id) => r.claimExtreme(id, [], now, [{ ...game, round: 1 }]));
    await check('mystery_fighter', (r, id) => r.claimMystery(id, [{ day, tries: ['orca'], found: true }], now));
    await check('rare_spawn', (r, id) => r.claimRare(id, [{ day, typed: ['lion', 'tiger', 'wolf', 'bear', null, null, null], picks: [], points: 100, kinds: 'cccc---' }], now));
    const guess = { day, animal: nextOpponent(day).slug };
    await check('next_opponent', (r, id) => r.claimNext(id, [{ ...guess, receipt: signGuess(guess) }], now));
    await check('animal_bracket', (r, id) => r.claimBracket(id, [1], now));
    await check('beat_list', (r, id) => r.claimBeat(id, [1], now));
    const party = { party: 'test', game: 1, place: 2, named: 8, points: 200, at: Math.floor(now / 1000) };
    await check('lion', (r, id) => r.claimLion(id, [party], now));
    await check('daily_login', (r, id) => r.claimDaily(id, now));
    for (const { slot } of questsFor(today)) await check('quest', (r, id) => r.claimQuest(id, slot, now));
    await check('quest_chest', (r, id) => r.claimChest(id, now));
    await check('pass', (r, id) => r.claimPass(id, now), false);
    await check('card_daily', (r, id) => r.claimDailyCard(id, now), false);
    console.log('ok  Concurrent claims paid once. Every save matched the comparison account.');

    step = 'rollover';
    now = weekStart(n + 1);
    const reset = await place(player.token);
    assert.deepEqual([reset.players, reset.place, reset.xp, reset.rows], [0, null, 0, []]);
    assert.deepEqual(await board(), []);
    await check('beat_list', (r, id) => r.claimBeat(id, [2], now));
    assert.equal((await read(userId)).week.xp, PAY.xp);

    step = 'guest signup and ties';
    const preview = await place(null, PAY.xp);
    assert.deepEqual([preview.place, preview.missing, preview.players], [2, 1, 1]);
    now += 1;
    const joined = await signup();
    const lists = [{ id: 2, picks: '2'.repeat(SIZE) }];
    const paid = await ask('auth?action=beat', joined.token, { lists });
    assert.equal(paid.xp, PAY.xp);
    const actual = await place(joined.token);
    assert.deepEqual([actual.place, actual.xp, actual.missing], [preview.place, preview.xp, preview.missing]);
    const tied = await board();
    assert.equal(tied.length, 2);
    assert.deepEqual(tied.map(row => row.rankedXp), [PAY.xp, PAY.xp]);
    assert.equal(tied[0].profileUrl, actual.next.profileUrl);
    assert.equal(tied[1].profileUrl, actual.rows.find(row => row.you).profileUrl);
    now += 1;
    assert.equal((await ask('auth?action=beat', joined.token, { lists })).xp, 0);
    assert.deepEqual(await board(), tied);
    assert.equal((await place(player.token)).place, 1);
    console.log('ok  Clean reset, guest place matched signup, tied order stayed stable.');
}

run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/week\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    Date.now = real;
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
});
