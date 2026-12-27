'use strict';

// What Mystery Fighter pays, with real accounts in a real MongoDB on this computer, asked through the site's own server. It
// empties the database it is given, so it only takes one here whose name ends in -test. Needs dist/data (npm run build):
//   node scripts/mystery-fighter.proof.cjs "mongodb://127.0.0.1:27017/abs-mystery-test?replicaSet=rs"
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

const plan = require('../data/mystery-fighters.json');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
// It is noon on the game's eighth day, so a whole week can be paid.
const day = plan.first + 7;
const real = Date.now;
const ahead = dayStart(day) + 12 * 3600000 - real();
Date.now = () => real() + ahead;

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { signToken } = require('../lib/auth');
const { loadFighters } = require('../lib/extreme');
const { ITEMS, normalizeEconomy, dayIndex } = require('../lib/economy');
const { addGames, newSave: newExtreme } = require('../lib/extreme-pay.mjs');
const { TRIES, addDays, hiddenOn, newSave } = require('../astro/src/lib/mystery.mjs');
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

    // tries that miss, then whoever hides
    const game = (on, misses, found = true) => {
        const hidden = hiddenOn(on, plan);
        const arena = fighters.land.has(hidden) ? 'land' : 'water';
        const others = [...fighters[arena].keys()].filter((slug) => slug !== hidden).slice(on, on + misses);
        return { day: on, tries: found ? [...others, hidden] : others };
    };
    const ask = async (user, body, method = 'POST') => {
        const response = await fetch(`${origin}/api/auth?action=mystery`, {
            method, headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com', ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username }, { expiresIn: '1h' })}` }) },
            ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, data: (() => { try { return JSON.parse(text).data; } catch { return text; } })() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    // Everything in the save except what a payment is meant to change
    const rest = ({ battlePoints, xp, level, lifetimeXp, updatedAt, __v, week, economy: { mystery, run, owned, ...economy } = {}, ...save }) => ({ ...save, economy });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });

    /* ---------------- a player who has been here for a while */
    const eco = normalizeEconomy({}, dayIndex(Date.now()));
    eco.extreme = newExtreme();
    addGames(eco.extreme, [3, 2, 1].map((back) => ({ day: day - back, score: 420, grades: Array.from({ length: 7 }, () => 'mid'), picks: ['lion', 'moose', 'goose', 'emu', 'yak', 'orca', 'mule'] })));
    eco.owned = ITEMS.filter((item) => item.price).slice(0, 3).map(({ id }) => id);
    eco.quests = { day: dayIndex(Date.now()), claimed: [0], chest: false };
    const old = await newUser('OldPlayer', { economy: normalizeEconomy(eco, dayIndex(Date.now())), battlePoints: 5000, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose' });
    const start = await raw(old);

    for (const [what, body] of [
        ['three misses, not finished', { games: [game(day, 3, false)] }],
        ['the animal, and then one more', { games: [{ day, tries: [...game(day, 1).tries, 'african-lion'] }] }],
        ['nine tries', { games: [game(day, 8)] }],
        ['the same animal twice', { games: [{ day, tries: ['moose', 'moose', hiddenOn(day, plan)] }] }],
        ['an animal nobody has', { games: [{ day, tries: ['unicorn', hiddenOn(day, plan)] }] }],
        ['tomorrow', { games: [game(day + 1, 1)] }],
        ['eight days ago', { games: [game(day - 7, 1)] }],
        ['before the first day', { games: [{ day: plan.first - 1, tries: ['kangaroo'] }] }],
        ['nothing', {}], ['no list', { games: 'all' }], ['odd things', { games: [null, 7, { day: 'x' }, { tries: [] }] }]
    ]) assert.equal((await ask(old, body)).status, 400, what);
    assert.equal((await ask(null, { games: [game(day, 1)] })).status, 401);
    assert.equal((await ask(old, null, 'GET')).status, 405);
    assert.deepEqual(await raw(old), start);
    ok('games that couldn’t have been played, guests and other questions change nothing');

    let answer = await ask(old, { games: [game(day, 2)] });
    assert.equal(answer.status, 200);
    assert.deepEqual([answer.data.coins - answer.data.levelCoins, answer.data.xp, answer.data.days.length, answer.data.days[0].streak], [700 + 60, 120 + 15, 1, 4]); // the three days before count for every game
    let now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + answer.data.coins);
    assert.equal(answer.data.wallet, now.battlePoints);
    assert.deepEqual(rest(now), rest(start));
    assert.deepEqual([now.economy.run.days, now.economy.run.best, now.economy.owned], [4, 4, [...start.economy.owned, 'title_locked_in']]);
    assert.deepEqual(now.economy.mystery.game.tries, game(day, 2).tries);
    assert.deepEqual([now.economy.mystery.last, now.economy.mystery.days], [day, [[day, 3]]]);
    assert.equal(await SaveBackup.countDocuments({}), 1);
    ok('found on the third try: 700 BattlePoints and 120 XP, a copy of the save before it, and nothing else in the save moved');

    for (const again of [game(day, 2), game(day, 0), game(day, 8, false), game(day - 1, 1)]) {
        answer = await ask(old, { games: [again] });
        assert.deepEqual([answer.status, answer.data.days], [200, []]);
    }
    assert.deepEqual({ ...await raw(old), updatedAt: 0, __v: 0 }, { ...now, updatedAt: 0, __v: 0 });
    ok('the same day again, with a better game, a worse one or yesterday’s: paid nothing, and the first one stays');

    /* ---------------- eight taps at once */
    const quick = await newUser('QuickTap');
    const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => ask(quick, { games: [game(day, index % 4)] })));
    const paid = answers.filter(({ data }) => data?.days?.length);
    now = await raw(quick);
    assert.equal(paid.length, 1, JSON.stringify(answers.map(({ status, data }) => [status, data?.days?.length])));
    assert.equal(await RewardClaim.countDocuments({ userId: quick._id }), 1);
    assert.equal(now.economy.mystery.played, 1);
    assert.equal(paid[0].data.wallet, now.battlePoints);
    ok(`eight taps at once: paid once (${paid[0].data.coins})`);

    /* ---------------- somebody who played a week as a guest */
    const guest = await newUser('OneWeek');
    const week = Array.from({ length: 7 }, (_, index) => day - 6 + index).map((on, index) => game(on, index === 3 ? TRIES : index, index !== 3));
    const save = newSave();
    const hoped = addDays(save, week.map(({ day: on, tries }, index) => ({ day: on, tries, found: index !== 3 })));
    const sum = (key) => hoped.reduce((total, one) => total + one[key], 0);
    answer = await ask(guest, { games: [...week].reverse() });
    assert.deepEqual([answer.status, answer.data.days.length, answer.data.coins - answer.data.levelCoins, answer.data.xp], [200, 7, sum('coins'), sum('xp')]);
    now = await raw(guest);
    assert.deepEqual([now.economy.mystery.streak, now.economy.mystery.played, now.economy.mystery.found], [7, 7, 6]);
    assert.equal(answer.data.economy.mystery.game.tries.at(-1), hiddenOn(day, plan));
    ok(`a new account brings its week along: 7 days, ${sum('coins')} BattlePoints and ${sum('xp')} XP, just what the page had promised`);

    /* ---------------- who sees what */
    const seen = await (await fetch(`${origin}/api/auth?action=user&username=OneWeek`)).text();
    assert.match(seen, /OneWeek/);
    assert.doesNotMatch(seen, /mystery|tries/);
    ok('nobody else can read today’s animal off a player’s page');

    server.close();
    await mongoose.disconnect();
    console.log(`${done} parts, all good`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
