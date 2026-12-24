'use strict';

// What calling a fight in Who Would Win? pays, with real accounts in a real MongoDB on this computer, asked through the site's own
// server. It empties the database it is given, so it only takes one here whose name ends in -test:
//   node scripts/versus-pay.proof.cjs "mongodb://127.0.0.1:27017/abs-versus-test?replicaSet=rs"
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

const economy = require('../lib/economy');
// Noon of the next day whose quests have the one that was for right calls, so no part of this runs over midnight.
const real = Date.now;
const NOW_QUEST = (quest) => quest.slot > 0 && quest.kind === 'matchup_call' && quest.goal < 10;
let day = economy.dayIndex(real()) + 1;
while (!economy.questsFor(day).some(NOW_QUEST)) day += 1;
const ahead = day * economy.DAY_MS + 12 * 3600000 - real();
Date.now = () => real() + ahead;

const mongoose = require('mongoose');
const engine = require('../js/battle-engine.js');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const { signToken } = require('../lib/auth');
const { listAnimals } = require('../lib/canonical-animals');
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

    const headers = (user) => ({ 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com', Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username })}` });
    const call = async (user, [a, b], votedFor) => {
        const response = await fetch(`${origin}/api/battles?action=matchup_votes`, { method: 'POST', headers: headers(user), body: JSON.stringify({ animal1: a, animal2: b, votedFor }) });
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        return body;
    };
    const claim = async (user, slot) => {
        const response = await fetch(`${origin}/api/auth?action=claim`, { method: 'POST', headers: headers(user), body: JSON.stringify({ kind: 'quest', what: 'quest', slot }) });
        return { status: response.status, body: await response.json() };
    };
    const raw = (user) => User.collection.findOne({ _id: user._id });
    const newUser = (username, more = {}) => User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more });

    // Fights between animals that are far apart in the ranking and appear only once, so everybody gets a new card with every call.
    const names = [...listAnimals()].sort((a, b) => a.rank - b.rank).map(({ name }) => name);
    const fights = Array.from({ length: 52 }, (_, index) => [names[index], names[names.length - 1 - index]]);
    const other = ([a, b], name) => (name === a ? b : a);

    /* ---------------- one who is always right, one who is always wrong */
    const [right, wrong] = [await newUser('AlwaysRight'), await newUser('AlwaysWrong')];
    const paid = { right: [], wrong: [] };
    for (const [index, fight] of fights.entries()) {
        const first = await call(right, fight, fight[0]);
        const winner = first.call.winner;
        const second = await call(wrong, fight, other(fight, winner));
        const good = first.call.correct ? first : null;
        assert.ok(good, `${fight.join(' against ')}: the higher one wins`);
        assert.equal(second.call.correct, false);
        for (const [who, answer, name] of [['right', first, winner], ['wrong', second, other(fight, winner)]]) {
            assert.deepEqual([answer.card?.name, answer.card?.from], [name, 'call'], `${who}, fight ${index + 1}`);
            paid[who].push([answer.reward.coins - answer.reward.levelCoins, answer.reward.xp, answer.reward.pass, answer.reward.unlocked.map(({ id }) => id).join()]);
        }
    }
    assert.deepEqual(paid.right, paid.wrong);
    const { coins, xp, cap } = economy.ACTIONS.matchup_call;
    assert.deepEqual(paid.wrong.map(([bp]) => bp), fights.map((_, index) => (index < cap ? coins : 0)));
    assert.deepEqual(paid.wrong.map(([, points]) => points), fights.map((_, index) => (index < cap ? xp : 0)));
    ok(`52 calls each, all right and all wrong: ${coins} BattlePoints and ${xp} XP for each of the first ${cap}, and the card of the animal they backed every time`);

    const [one, two] = [await raw(right), await raw(wrong)];
    assert.deepEqual([one.battlePoints, one.xp, one.level, one.lifetimeXp], [two.battlePoints, two.xp, two.level, two.lifetimeXp]);
    assert.deepEqual([...one.economy.owned].sort(), [...two.economy.owned].sort());
    assert.deepEqual(paid.wrong.flatMap(([, , , looks], index) => (looks ? [[index + 1, looks]] : [])), [[5, 'title_sharpeye'], [25, 'title_oracle'], [50, 'frame_oracle']]);
    assert.deepEqual([one.economy.call, two.economy.call], [{ streak: 52, best: 52 }, { streak: 0, best: 0 }]);
    assert.equal(Object.keys(one.economy.cards).length, Object.keys(two.economy.cards).length);
    ok('both have the same BattlePoints, level and looks (5, 25 and 50 calls) and as many cards; only the counted streak is different');

    /* ---------------- the quests */
    for (const user of [right, wrong]) {
        for (const { slot, kind } of economy.questsFor(day)) {
            const { status, body } = await claim(user, slot);
            assert.equal(status, kind === 'matchup_call' ? 200 : 409, JSON.stringify(body).slice(0, 200));
        }
    }
    const [paidRight, paidWrong] = [await raw(right), await raw(wrong)];
    assert.equal(paidRight.battlePoints, paidWrong.battlePoints);
    assert.deepEqual(paidRight.economy.quests, paidWrong.economy.quests);
    ok(`the quests of that day (${economy.questsFor(day).map(({ text }) => text).join(', ')}): the call quests can be claimed with every call wrong`);

    /* ---------------- somebody from before the change */
    const before = {
        ...economy.normalizeEconomy({}, day - 1),
        owned: ['frame_statcard', 'title_sharpeye', 'title_oracle', 'frame_oracle'], frame: 'frame_oracle', title: 'title_oracle',
        call: { streak: 9, best: 15 }, lifetime: { matchup_call: 21, call_correct: 18, vote: 4 },
        cards: { moose: { at: 1, from: 'call' }, 'african-lion': { at: 2, from: 'starter' } }, starter: 'african-lion'
    };
    const old = await newUser('OldPlayer', { battlePoints: 1234, xp: 7, level: 12, lifetimeXp: 4000, profileAnimal: 'moose', economy: before });
    const start = await raw(old);
    const [fight] = fights;
    const winner = (await call(right, [names[60], names[200]], names[60])).call.winner;
    const answer = await call(old, [names[60], names[200]], other([names[60], names[200]], winner));
    assert.equal(answer.call.correct, false);
    const now = await raw(old);
    assert.equal(now.battlePoints, start.battlePoints + coins);
    assert.equal(now.lifetimeXp >= start.lifetimeXp, true);
    assert.deepEqual(now.economy.owned, start.economy.owned);
    assert.deepEqual([now.economy.title, now.economy.frame], ['title_oracle', 'frame_oracle']);
    assert.deepEqual(now.economy.call, { streak: 0, best: 15 });
    assert.deepEqual(now.economy.lifetime, { matchup_call: 22, call_correct: 18, vote: 4 });
    assert.deepEqual(Object.keys(now.economy.cards).sort(), [...Object.keys(start.economy.cards), answer.card.slug].sort());
    assert.deepEqual(Object.keys(now.economy).sort(), Object.keys(start.economy).sort(), 'no new kind of field in the save, so the old rules can read it too');
    ok('a player from before keeps every look, the title and frame they wear, their cards and their best streak, and gets the full amount for a wrong call');

    /* ---------------- the same fight twice, eight taps at once, a guest */
    const again = await call(old, [names[60], names[200]], winner);
    assert.deepEqual([again.duplicate, again.reward, again.card ?? null], [true, null, null]);
    const quick = await newUser('QuickTap');
    const taps = await Promise.all(Array.from({ length: 8 }, () => call(quick, fight, fight[1])));
    assert.equal(taps.filter(({ reward }) => reward?.coins).length, 1);
    const tapped = await raw(quick);
    assert.deepEqual([tapped.battlePoints, Object.values(tapped.economy.cards).filter(({ from }) => from === 'call').length, await RewardClaim.countDocuments({ userId: quick._id })], [coins, 1, 1]);
    const guest = await fetch(`${origin}/api/battles?action=matchup_votes`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com' }, body: JSON.stringify({ animal1: fight[0], animal2: fight[1], votedFor: fight[0] }) });
    assert.equal(guest.status, 401);
    ok('the same fight again and eight taps at once pay once, and a guest’s call is not taken');

    server.close();
    await mongoose.disconnect();
    console.log(`${done} parts, all good`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
