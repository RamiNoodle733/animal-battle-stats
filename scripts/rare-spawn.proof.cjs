'use strict';

// What Rare Spawn pays, with real accounts in a real MongoDB on this computer, asked through the site's own server. It
// empties the database it is given, so it only takes one here whose name ends in -test. Needs dist/data (npm run build):
//   node scripts/rare-spawn.proof.cjs "mongodb://127.0.0.1:27017/abs-rare-test?replicaSet=rs"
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

const plan = require('../data/rare-days.json');
const ladders = require('../data/rare/ladders.json');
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
const { ITEMS, normalizeEconomy, dayIndex } = require('../lib/economy');
const { addGames, newSave: newExtreme } = require('../lib/extreme-pay.mjs');
const { replay } = require('../lib/rare');
const { FINISH, addDays, newSave, questionsOn } = require('../astro/src/lib/rare-day.mjs');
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

    // Seven right answers for a day, from the questions' own examples: `at` 0 is what everybody says, a higher one is rarer.
    const game = (on, at = 0, missing = 0) => {
        const typed = [];
        for (const id of questionsOn(on, plan)) typed.push([...ladders[id].slice(at), ...ladders[id]].map(([name]) => name.toLowerCase()).find((name) => !typed.includes(name)));
        return { day: on, typed: typed.map((words, index) => (index < missing ? null : words)) };
    };
    const ask = async (user, body, method = 'POST') => {
        const response = await fetch(`${origin}/api/auth?action=rare`, {
            method, headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com', ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username }, { expiresIn: '1h' })}` }) },
            ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, data: (() => { try { return JSON.parse(text).data; } catch { return text; } })() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    // Everything in the save except what a payment is meant to change
    const rest = ({ battlePoints, xp, level, lifetimeXp, updatedAt, __v, week, economy: { rare, run, owned, ...economy } = {}, ...save }) => ({ ...save, economy });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });

    /* ---------------- a player who has been here for a while */
    const eco = normalizeEconomy({}, dayIndex(Date.now()));
    eco.extreme = newExtreme();
    addGames(eco.extreme, [3, 2, 1].map((back) => ({ day: day - back, score: 420, grades: Array.from({ length: 7 }, () => 'mid'), picks: ['lion', 'moose', 'goose', 'emu', 'yak', 'orca', 'mule'] })));
    eco.owned = ITEMS.filter((item) => item.price).slice(0, 3).map(({ id }) => id);
    eco.quests = { day: dayIndex(Date.now()), claimed: [0], chest: false };
    const old = await newUser('OldPlayer', { economy: normalizeEconomy(eco, dayIndex(Date.now())), battlePoints: 5000, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose' });
    const start = await raw(old);

    const good = game(day);
    for (const [what, body] of [
        ['only three answers', { games: [game(day, 0, 4)] }],
        ['six questions', { games: [{ day, typed: good.typed.slice(1) }] }],
        ['eight questions', { games: [{ day, typed: [...good.typed, 'lion'] }] }],
        ['nonsense', { games: [{ day, typed: Array(7).fill('blorptonk') }] }],
        ['the same animal seven times', { games: [{ day, typed: Array(7).fill(good.typed[0]) }] }],
        ['a whole book', { games: [{ day, typed: Array(7).fill('lion '.repeat(400)) }] }],
        ['another day’s answers', { games: [{ day, typed: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }] }],
        ['the points of the browser', { games: [{ day, typed: Array(7).fill(null), points: 700, picks: Array(7).fill(['Olm', 100, 0]) }] }],
        ['odd words', { games: [{ day, typed: ['../../package', '%2e%2e', '__proto__', 'constructor', '\0', '<b>', '💥'] }] }],
        ['tomorrow', { games: [game(day + 1)] }],
        ['eight days ago', { games: [game(day - 7)] }],
        ['before the first day', { games: [{ day: plan.first - 1, typed: good.typed }] }],
        ['nothing', {}], ['no list', { games: 'all' }], ['odd things', { games: [null, 7, { day: 'x' }, { typed: [] }, { day, typed: [1, {}, [], true, null, null, null] }] }]
    ]) assert.equal((await ask(old, body)).status, 400, what);
    assert.equal((await ask(null, { games: [good] })).status, 401);
    assert.equal((await ask(old, null, 'GET')).status, 405);
    assert.deepEqual(await raw(old), start);
    ok('games that couldn’t have been played, guests and other questions change nothing');

    // The browser may claim what it likes: the words count.
    const mine = replay(good);
    let answer = await ask(old, { games: [{ ...good, points: 700, picks: [] }] });
    assert.equal(answer.status, 200);
    assert.deepEqual([answer.data.coins - answer.data.levelCoins, answer.data.xp, answer.data.days.length, answer.data.days[0].streak], [FINISH.coins + mine.points + 60, FINISH.xp + Math.round(mine.points / 10) + 15, 1, 4]); // the three days before count for every game
    let now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + answer.data.coins);
    assert.equal(answer.data.wallet, now.battlePoints);
    assert.deepEqual(rest(now), rest(start));
    assert.deepEqual([now.economy.run.days, now.economy.run.best, now.economy.owned], [4, 4, [...start.economy.owned, 'title_locked_in']]);
    assert.deepEqual(now.economy.rare.game.typed, good.typed);
    assert.deepEqual([now.economy.rare.last, now.economy.rare.days], [day, [[day, mine.points, mine.kinds]]]);
    assert.equal(await SaveBackup.countDocuments({}), 1);
    ok(`${mine.points} points: ${answer.data.coins - answer.data.levelCoins} BattlePoints and ${answer.data.xp} XP, a copy of the save before it, and nothing else in the save moved`);

    for (const again of [good, game(day, 3), game(day - 1)]) {
        answer = await ask(old, { games: [again] });
        assert.deepEqual([answer.status, answer.data.days], [200, []]);
    }
    assert.deepEqual({ ...await raw(old), updatedAt: 0, __v: 0 }, { ...now, updatedAt: 0, __v: 0 });
    ok('the same day again, with a better game or yesterday’s: paid nothing, and the first one stays');

    /* ---------------- eight taps at once */
    const quick = await newUser('QuickTap');
    const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => ask(quick, { games: [game(day, index % 3)] })));
    const paid = answers.filter(({ data }) => data?.days?.length);
    now = await raw(quick);
    assert.equal(paid.length, 1, JSON.stringify(answers.map(({ status, data }) => [status, data?.days?.length])));
    assert.equal(await RewardClaim.countDocuments({ userId: quick._id }), 1);
    assert.equal(now.economy.rare.played, 1);
    assert.equal(paid[0].data.wallet, now.battlePoints);
    ok(`eight taps at once: paid once (${paid[0].data.coins})`);

    /* ---------------- somebody who played a week as a guest, once with an answer that ran out of time */
    const guest = await newUser('OneWeek');
    const week = Array.from({ length: 7 }, (_, index) => game(day - 6 + index, index % 3, index === 3 ? 2 : 0));
    const hoped = addDays(newSave(), week.map((one) => replay(one)));
    const sum = (key) => hoped.reduce((total, one) => total + one[key], 0);
    const before = real();
    answer = await ask(guest, { games: [...week].reverse() });
    const took = real() - before;
    assert.deepEqual([answer.status, answer.data.days.length, answer.data.coins - answer.data.levelCoins, answer.data.xp], [200, 7, sum('coins'), sum('xp')]);
    now = await raw(guest);
    assert.deepEqual([now.economy.rare.streak, now.economy.rare.played], [7, 7]);
    assert.deepEqual(answer.data.economy.rare.game.typed, week.at(-1).typed);
    ok(`a new account brings its week along: 7 days, ${sum('coins')} BattlePoints and ${sum('xp')} XP, just what the page had promised (${took} ms)`);

    /* ---------------- the same day in every other language */
    const { ABROAD } = require('../astro/src/lib/rare-abroad.mjs');
    const abroad = await newUser('Traveller');
    for (const tongue of ABROAD) {
        const own = require(`../data/rare/abroad/${tongue}/game.json`).plan;
        const examples = require(`../data/rare/abroad/${tongue}/ladders.json`);
        const typed = [];
        for (const id of questionsOn(day, own)) typed.push(examples[id].map(([name]) => name.toLowerCase()).find((name) => !typed.includes(name)));
        const one = { day, typed, tongue };
        const worth = replay(one);
        assert.ok(worth.picks.every(Boolean), `${tongue}: ${typed}`);
        const player = await newUser(`Only${tongue.toUpperCase()}`);
        answer = await ask(player, { games: [one] });
        assert.deepEqual([answer.status, answer.data.days.length, answer.data.coins - answer.data.levelCoins], [200, 1, FINISH.coins + worth.points], tongue);
        assert.deepEqual([answer.data.economy.rare.game.tongue, answer.data.economy.rare.game.typed], [tongue, typed]);
        answer = await ask(player, { games: [game(day)] });
        assert.deepEqual([answer.status, answer.data.days], [200, []], `${tongue}: the same day in English`);
        assert.equal((await ask(player, { games: [{ ...one, tongue: 'xx' }] })).status, 400);
    }
    answer = await ask(abroad, { games: [game(day), { ...game(day), tongue: 'de' }] });
    assert.equal(answer.data.days.length, 1);
    ok(`${ABROAD.length} other languages: each pays by its own points, and a day once, whatever language it was played in`);

    /* ---------------- who sees what */
    const seen = await (await fetch(`${origin}/api/auth?action=user&username=OneWeek`)).text();
    assert.match(seen, /OneWeek/);
    assert.doesNotMatch(seen, /typed|"rare"/);
    ok('nobody else can read today’s answers off a player’s page');

    server.close();
    await mongoose.disconnect();
    console.log(`${done} parts, all good`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
