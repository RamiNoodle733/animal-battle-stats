'use strict';

// What the animal bracket pays, with real accounts in a real MongoDB on this computer, asked through the site's own server. It empties
// the database it is given, so it only takes one here whose name ends in -test. Needs dist/data (npm run build):
//   node scripts/animal-bracket.proof.cjs "mongodb://127.0.0.1:27017/abs-bracket-test?replicaSet=rs"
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
const engine = require('../js/battle-engine.js');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { signToken } = require('../lib/auth');
const { loadFighters } = require('../lib/extreme');
const { ITEMS, normalizeEconomy, dayIndex } = require('../lib/economy');
const { addGames, newSave: newExtreme } = require('../lib/extreme-pay.mjs');
const { brackets, themes } = require('../data/animal-brackets.json');
const { encode, payFor, play, score, winnersOf } = require('../astro/src/lib/bracket.mjs');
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
    const fighters = await loadFighters();

    // A finished bracket where `wrong` of the first answers are wrong, and what it is worth.
    const filled = (id, wrong = 0) => {
        const { theme, animals } = brackets[id - 1];
        const fights = play(engine, fighters[themes[theme].arena], animals, themes[theme].arena);
        const picks = fights.map(({ pair, winner }, index) => (index < wrong ? 1 - pair.indexOf(winner) : pair.indexOf(winner)));
        return { send: { id, picks: encode(picks) }, points: score(winnersOf(animals, picks), fights).points };
    };
    const ask = async (user, body, method = 'POST') => {
        const response = await fetch(`${origin}/api/auth?action=bracket`, {
            method, headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com', ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username }, { expiresIn: '3d' })}` }) },
            ...(method === 'POST' && { body: JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, data: (() => { try { return JSON.parse(text).data; } catch { return text; } })() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    // Everything in the save except what a payment is meant to change
    const rest = ({ battlePoints, xp, level, lifetimeXp, updatedAt, __v, economy: { bracket, ...economy } = {}, ...save }) => ({ ...save, economy });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });

    /* ---------------- a player who has been here for a while */
    const eco = normalizeEconomy({}, dayIndex(Date.now()));
    eco.extreme = newExtreme();
    addGames(eco.extreme, [{ day: today - 1 < 0 ? 0 : today - 1, score: 420, grades: Array.from({ length: 7 }, () => 'mid'), picks: ['lion', 'moose', 'goose', 'emu', 'yak', 'orca', 'mule'] }]);
    eco.owned = ITEMS.filter((item) => item.price).slice(0, 3).map(({ id }) => id);
    const old = await newUser('OldPlayer', { economy: normalizeEconomy(eco, dayIndex(Date.now())), battlePoints: 5000, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose' });
    const start = await raw(old);

    const good = filled(1).send;
    for (const [what, body] of [
        ['nothing', {}], ['no list', { brackets: 'all' }], ['odd things', { brackets: [null, 7, 'x', {}, []] }],
        ['no such bracket', { brackets: [{ id: brackets.length + 1, picks: good.picks }] }], ['number 0', { brackets: [{ id: 0, picks: good.picks }] }],
        ['an answer missing', { brackets: [{ id: 1, picks: '7f' }] }], ['too many answers', { brackets: [{ id: 1, picks: 'ffff' }] }],
        ['points instead of answers', { brackets: [{ id: 1, points: 32, count: 15 }] }]
    ]) assert.equal((await ask(old, body)).status, 400, what);
    assert.equal((await ask(null, { brackets: [good] })).status, 401);
    assert.equal((await ask(old, null, 'GET')).status, 405);
    assert.deepEqual(await raw(old), start);
    ok('brackets that aren’t finished or don’t exist, guests and other questions change nothing');

    const first = filled(1, 3);
    const hoped = payFor(first.points);
    let answer = await ask(old, { brackets: [{ ...first.send, points: 32, count: 15 }] });
    assert.equal(answer.status, 200);
    assert.deepEqual([answer.data.coins - answer.data.levelCoins, answer.data.xp, answer.data.bracket.points], [hoped.coins, hoped.xp, first.points]);
    let now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + answer.data.coins);
    assert.equal(answer.data.wallet, now.battlePoints);
    assert.deepEqual(rest(now), rest(start));
    assert.deepEqual(now.economy.bracket, { last: today, played: 1, best: first.points, done: [1] });
    assert.equal(await SaveBackup.countDocuments({}), 1);
    ok(`${first.points} points: ${hoped.coins} BattlePoints and ${hoped.xp} XP, what the page had promised, a copy of the save before it, and nothing else in the save moved`);

    for (const again of [filled(1), first]) {
        answer = await ask(old, { brackets: [again.send] });
        assert.deepEqual([answer.status, answer.data.bracket], [200, null]);
    }
    assert.deepEqual({ ...await raw(old), updatedAt: 0, __v: 0 }, { ...now, updatedAt: 0, __v: 0 });
    ok('the same bracket again, with better answers: paid nothing, and nothing changes');

    answer = await ask(old, { brackets: [filled(2).send] });
    assert.deepEqual([answer.status, answer.data.bracket], [200, null]);
    assert.deepEqual((await raw(old)).economy.bracket, { last: today, played: 2, best: 32, done: [1, 2] });
    assert.equal((await raw(old)).battlePoints, now.battlePoints);
    ahead += 86400000;
    answer = await ask(old, { brackets: [filled(2).send] });
    assert.equal(answer.data.bracket, null);
    answer = await ask(old, { brackets: [filled(3).send] });
    assert.equal(answer.data.coins - answer.data.levelCoins, 740);
    assert.equal((await raw(old)).economy.bracket.last, today + 1);
    ok('a second one on the same day counts without pay, and the next day pays again');

    /* ---------------- eight taps at once */
    const quick = await newUser('QuickTap');
    const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => ask(quick, { brackets: [filled(1 + index % 4).send] })));
    const paid = answers.filter(({ data }) => data?.bracket);
    now = await raw(quick);
    assert.equal(paid.length, 1, JSON.stringify(answers.map(({ status, data }) => [status, data?.bracket])));
    assert.equal(await RewardClaim.countDocuments({ userId: quick._id }), 1);
    assert.equal(paid[0].data.wallet, now.battlePoints);
    ok(`eight taps at once: paid once (${paid[0].data.coins})`);

    /* ---------------- somebody who finished five as a guest */
    const guest = await newUser('FiveBrackets');
    const five = [4, 1, 6, 2, 8].map((wrong, index) => filled(index + 1, wrong));
    const best = Math.max(...five.map(({ points }) => points));
    answer = await ask(guest, { brackets: five.map(({ send }) => send) });
    assert.deepEqual([answer.status, answer.data.bracket.points, answer.data.coins - answer.data.levelCoins], [200, best, payFor(best).coins]);
    now = await raw(guest);
    assert.deepEqual(now.economy.bracket, { last: today + 1, played: 5, best, done: [1, 2, 3, 4, 5] });
    ok(`a new account brings five along: the best one pays (${payFor(best).coins}), all five count as done`);

    const seen = await (await fetch(`${origin}/api/auth?action=user&username=FiveBrackets`)).text();
    assert.match(seen, /FiveBrackets/);
    assert.doesNotMatch(seen, /"bracket"/);
    ok('nobody else sees it on a player’s page');

    server.close();
    await mongoose.disconnect();
    console.log(`${done} parts, all good`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
