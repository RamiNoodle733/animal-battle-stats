'use strict';

// What a party of Don't Wake the Lion pays, with real accounts in a real MongoDB on this computer, asked through the site's own server. It
// empties the database it is given, so it only takes one here whose name ends in -test. Needs dist/data (npm run build):
//   node scripts/lion.proof.cjs "mongodb://127.0.0.1:27017/abs-lion-test?replicaSet=rs"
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
process.env.ABS_EDGE_SECRET = 'only-for-tests';
process.chdir(path.join(__dirname, '..'));
// Noon, so an hour back is the same day.
const real = Date.now;
const ahead = Math.floor(real() / 86400000) * 86400000 + 12 * 3600000 - real();
Date.now = () => real() + ahead;

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { signToken } = require('../lib/auth');
const { ITEMS, normalizeEconomy, dayIndex } = require('../lib/economy');
const { handle } = require('../server/standalone');

let done = 0;
const ok = (what) => { done += 1; console.log('ok  ', what); };
(async () => {
    const { sign } = await import('../edge/party-room.mjs');
    await mongoose.connect(uri);
    assert.match(mongoose.connection.name, /-test$/);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), RewardClaim.init()]);
    const server = http.createServer(handle);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ask = async (user, body, method = 'POST') => {
        const response = await fetch(`${origin}/api/auth?action=lion`, {
            method, headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com', ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username })}` }) },
            ...(method === 'POST' && { body: JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, data: (() => { try { return JSON.parse(text).data; } catch { return text; } })() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    const rest = ({ week, battlePoints, xp, level, lifetimeXp, updatedAt, __v, economy: { lion, ...economy } = {}, ...save }) => ({ ...save, economy });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });
    const game = (more = {}) => sign('only-for-tests', { party: 'k7m2xabc', game: 1, id: 'p1', named: 8, points: 204, place: 2, of: 3, at: Math.floor(Date.now() / 1000) - 60, ...more });

    const eco = normalizeEconomy({}, dayIndex(Date.now()));
    eco.owned = ITEMS.filter((item) => item.price).slice(0, 3).map(({ id }) => id);
    const old = await newUser('OldPlayer', { economy: normalizeEconomy(eco, dayIndex(Date.now())), battlePoints: 5000, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose' });
    const start = await raw(old);

    const good = await game();
    for (const [what, body] of [
        ['signed by somebody else', { games: [await sign('guessed', { party: 'x', game: 1, points: 700, of: 8, place: 1, named: 9, at: Math.floor(Date.now() / 1000) })] }],
        ['more points than were signed', { games: [`${Buffer.from(JSON.stringify({ party: 'k7m2xabc', game: 1, points: 700, of: 3, at: Math.floor(Date.now() / 1000) })).toString('base64url')}.${good.split('.')[1]}`] }],
        ['played alone', { games: [await game({ of: 1 })] }],
        ['a month ago', { games: [await game({ at: Math.floor(Date.now() / 1000) - 30 * 86400 })] }],
        ['nothing', {}], ['no list', { games: good }], ['odd things', { games: [null, 7, {}, [], 'x.y', '.'] }]
    ]) assert.equal((await ask(old, body)).status, 400, what);
    assert.equal((await ask(null, { games: [good] })).status, 401);
    assert.equal((await ask(old, null, 'GET')).status, 405);
    assert.deepEqual(await raw(old), start);
    ok('made-up games, guests and other questions change nothing');

    let answer = await ask(old, { games: [good] });
    assert.equal(answer.status, 200);
    assert.deepEqual([answer.data.coins - (answer.data.levelCoins || 0), answer.data.xp, answer.data.games.length, answer.data.economy.lion.left], [304, 80, 1, 2]);
    let now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + answer.data.coins);
    assert.deepEqual(rest(now), rest(start));
    assert.deepEqual([now.economy.lion.played, now.economy.lion.won, now.economy.lion.named], [1, 0, 8]);
    assert.equal(await SaveBackup.countDocuments({}), 1);
    ok('204 points: 304 BattlePoints and 80 XP, a copy of the save before it, and nothing else in the save moved');

    for (const again of [good, await game({ id: 'p2', points: 700 })]) {
        answer = await ask(old, { games: [again] });
        assert.deepEqual([answer.status, answer.data.games], [200, []]);
    }
    assert.equal((await raw(old)).battlePoints, now.battlePoints);
    ok('the same game again, also from a second phone: paid nothing');

    // The next four of the day at once.
    answer = await ask(old, { games: await Promise.all([2, 3, 4, 5].map((number) => game({ game: number, place: 1 }))) });
    assert.deepEqual([answer.data.games.length, answer.data.economy.lion.left], [2, 0]);
    answer = await ask(old, { games: [await game({ game: 6 })] });
    assert.deepEqual([answer.status, answer.data.games, answer.data.coins || 0], [200, [], 0]);
    ok('three games a day pay');

    const quick = await newUser('QuickTap');
    const answers = await Promise.all(Array.from({ length: 8 }, () => ask(quick, { games: [good] })));
    now = await raw(quick);
    assert.equal(answers.filter(({ data }) => data?.games?.length).length, 1);
    assert.equal(await RewardClaim.countDocuments({ userId: quick._id }), 1);
    assert.equal(now.economy.lion.played, 1);
    ok('eight taps at once: paid once');

    const guest = await newUser('OneWeek');
    answer = await ask(guest, { games: await Promise.all([6, 6, 6, 6, 2, 0].map((back, index) => game({ party: 'week', game: index, at: Math.floor(Date.now() / 1000) - back * 86400 + index }))) });
    assert.equal(answer.data.games.length, 5, 'three of the first day, and the two others');
    assert.equal(answer.data.coins - (answer.data.levelCoins || 0), 5 * 304);
    ok('a guest who makes an account gets the week they played before');

    console.log(`\n${done} of 6 good`);
    server.close();
    await mongoose.disconnect();
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
