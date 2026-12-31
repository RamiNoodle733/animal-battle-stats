'use strict';

// The world places (lib/world.js) against a real MongoDB on this computer. It empties the database it is given, so it
// only takes one here whose name ends in -test. After npm run build:
//   node scripts/extreme-world.proof.cjs "mongodb://127.0.0.1:27017/abs-world-test?replicaSet=rs"
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a MongoDB on this computer with a database name that ends in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET ||= 'local-test-only-secret-long-enough-for-the-check';
process.chdir(require('node:path').join(__dirname, '..'));

const mongoose = require('mongoose');
const world = require('../lib/world');
const Finish = require('../lib/models/ExtremeFinish');
const Crowd = require('../lib/models/ExtremeCrowd');
const User = require('../lib/models/User');
const Bucket = require('../lib/models/RateLimitBucket');
const PlayerNumbers = require('../lib/models/PlayerNumbers');
const { MOST, giveNumber, playerNumbers } = require('../lib/player-numbers');
const { claimExtreme } = require('../lib/rewards');
const { checkGames, dayNumber, loadFighters } = require('../lib/extreme');
const { deleteAccount } = require('../lib/account-deletion');
const rules = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');

const token = () => crypto.randomBytes(16).toString('hex');
let done = 0;
const ok = (what) => { done += 1; console.log('ok  ', what); };
(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
    assert.match(mongoose.connection.name, /-test$/);
    await mongoose.connection.dropDatabase();
    await Promise.all([Finish.init(), Crowd.init(), User.init(), Bucket.init()]);
    const now = Date.now();
    const day = dayNumber(now);
    const fighters = await loadFighters();
    const rounds = rules.deal(day, pools);
    // Different games that could really have been played that day
    const some = (seed, on = rounds) => { const used = new Set(); return on.map(({ slug, arena }, i) => { const can = [...fighters[arena].keys()].filter((s) => s !== slug && !used.has(s)); const pick = can[(seed * 7919 + i * 104729) % can.length]; used.add(pick); return pick; }); };
    const scoreOf = async (picks, on = day, at = now) => (await checkGames([{ day: on, picks }], at))[0].score;
    const plain = async (score, on = day) => { const all = await Finish.find({ day: on }).lean(); const listed = all.filter((r) => r.userId); return { finished: all.length, players: listed.length, place: listed.filter((r) => r.score > score).length + 1, below: listed.filter((r) => r.score < score).length }; };
    const matches = async (data, on = day) => { const p = await plain(data.mine.score, on); assert.deepEqual({ finished: data.finished, players: data.players, place: data.mine.place, below: data.mine.below }, p); };
    const newUser = (name, more = {}) => User.create({ username: name, displayName: name, email: `${name}@example.test`, password: 'x'.repeat(60), ...more });
    const fresh = () => Promise.all([Finish.deleteMany({}), Bucket.deleteMany({}), Crowd.deleteMany({})]);
    const total = () => Crowd.findById(day).lean();

    // 0, 1 and 2 people
    let d = await world.standing(day);
    assert.deepEqual([d.finished, d.best, d.top.length, d.mine], [0, null, 0, null]);
    ok('nobody yet');
    const t1 = token();
    d = await world.finish({ day, picks: some(1), token: t1, address: '10.0.0.1' }, now);
    assert.equal(d.finished, 1);
    assert.equal(d.mine.place, 1);
    assert.equal(d.mine.score, await scoreOf(some(1)));
    assert.equal(d.top[0].you, true);
    assert.equal(d.top[0].name, null);
    await matches(d);
    assert.deepEqual([d.players, d.best, d.mine.guest, (await world.standing(day)).top], [0, null, true, []], 'nobody else sees a guest');
    ok(`one guest: 1st place would be theirs with ${d.mine.score}`);
    d = await world.finish({ day, picks: some(2), token: token(), address: '10.0.0.1' }, now);
    assert.equal(d.finished, 2);
    await matches(d);
    ok(`two people: the second is ${d.mine.place}`);
    // The same picks twice, and other picks under the same token
    d = await world.finish({ day, picks: some(1), token: t1, address: '10.0.0.1' }, now);
    assert.equal(d.finished, 2);
    const first = d.mine.score;
    d = await world.finish({ day, picks: some(3), token: t1, address: '10.0.0.1' }, now);
    assert.equal(d.finished, 2);
    assert.equal(d.mine.score, first);
    ok('the same person again counts once and keeps the first score');
    // Made-up scores and picks
    for (const [what, body] of [['a made-up animal', { picks: ['dragon', ...some(4).slice(1)] }], ['the opponent itself', { picks: [rounds[0].slug, ...some(4).slice(1)] }], ['one animal twice', { picks: [some(4)[1], ...some(4).slice(1)] }], ['six fights', { picks: some(4).slice(1) }], ['no picks', {}], ['nobody sent in', { picks: Array(7).fill(null) }], ['three animals', { picks: [...some(4).slice(0, 3), null, null, null, null] }]]) {
        d = await world.finish({ day, score: 700, ...body, token: token(), address: '10.0.0.2' }, now);
        assert.equal(d.mine, null, what);
        assert.equal(d.finished, 2, what);
    }
    ok('a made-up score, animal, repeat or short game counts for nothing');
    for (const bad of [undefined, null, '', 'short', 'x'.repeat(65), { $gt: '' }, 5, ['a'.repeat(20)]]) { d = await world.finish({ day, picks: some(5), token: bad, address: '10.0.0.2' }, now); assert.equal(d.mine, null); } assert.equal(await Finish.countDocuments(), 2);
    ok('no real token, no place');
    for (const bad of [day + 1, day - 1, day - 2, -1, 1.5, '1', null, undefined, { $gt: 0 }]) assert.equal(await world.finish({ day: bad, picks: some(5), token: token(), address: '10.0.0.2' }, dayStart(day) + 3 * 3600000), null, String(bad));
    ok('only today can be finished');

    await fresh();
    const close = rules.answers(require('../js/battle-engine.js'), fighters, rounds).map(({ slug }, i) => i === 6 ? null : slug);
    const played = await world.fought(day, close, now);
    const rare = played.grades.map(grade => grade === 'extreme' ? 100 : 0);
    const submit = (key = token(), more = {}) => world.finish({ day, picks: close, token: key, address: '10.0.0.3', ...more }, now);
    const start = dayStart(day);
    for (let i = 0; i < 9; i++) assert.ok(!('crowd' in await submit()));
    assert.ok(!('rare' in await world.today(start)));
    const last = token();
    const ten = await submit(last);
    assert.deepEqual(ten.crowd, { rare, same: [9, 9, 9, 9, 9, 9, null] });
    assert.deepEqual((await submit(last)).crowd, ten.crowd);
    assert.ok(!('crowd' in await submit(last, { picks: ['impossible'] })));
    const intro = await world.today(start + 6000);
    assert.deepEqual(intro.rare, rare);
    assert.ok(!close.some(slug => slug && JSON.stringify(intro).includes(slug)));
    assert.ok(!('crowd' in intro || 'p' in intro));
    const stored = await total();
    assert.deepEqual(Object.keys(stored).sort(), ['_id', 'n', 'p', 'x']);
    assert.equal(stored.n, 10);
    assert.deepEqual(Object.values(stored.x), rare.map(n => n / 10));
    assert.deepEqual(Object.values(stored.p), close.map(slug => slug ? { [slug]: 10 } : {}));
    assert.deepEqual((await Crowd.collection.indexes()).map(index => index.name), ['_id_']);
    const saved = await newUser('saved_game');
    await claimExtreme(saved._id, [played], now);
    const other = [null, ...close.slice(1)];
    assert.notEqual((await world.fought(day, other, now)).score, played.score);
    const mismatch = await submit(token(), { userId: saved._id, picks: other });
    assert.equal(mismatch.mine.score, played.score);
    assert.ok(!('crowd' in mismatch));
    assert.equal((await total()).n, 10);
    const write = Crowd.updateOne;
    try {
        Crowd.updateOne = async () => { throw Error('unavailable'); };
        const failed = await submit();
        assert.equal(failed.mine.score, played.score);
        assert.ok(!('crowd' in failed));
    } finally { Crowd.updateOne = write; }
    await Crowd.updateOne({ _id: day }, { $set: { n: 300, x: { 0: 0, 1: 1, 2: 299, 3: 300, 4: 121, 5: 124, 6: 128 } } });
    assert.deepEqual((await world.today(start + 12000)).rare, [0, 1, 99, 100, 40, 41, 43]);
    ok('daily totals, private picks, ten finishers, skipped fight, score mismatch, failed write and rounding');

    // 50 people in the same second
    await fresh();
    const fifty = await Promise.all(Array.from({ length: 50 }, (_, i) => world.finish({ day, picks: some(i + 10), token: token(), address: `10.1.${i}.1` }, now)));
    assert.equal(await Finish.countDocuments({ day }), 50);
    for (const each of fifty) { assert.deepEqual([each.mine.place, each.mine.below, each.players], [1, 0, 0], 'only accounts are on the list'); } ok('50 finish at once: 50 people, no impossible place');
    // The same person 20 times at once
    const t2 = token();
    const twenty = await Promise.all(Array.from({ length: 20 }, () => world.finish({ day, picks: some(99), token: t2, address: '10.2.0.1' }, now)));
    assert.equal(await Finish.countDocuments({ day }), 51);
    assert.equal((await total()).n, 51);
    assert.ok(twenty.every((e) => e.mine));
    await matches(await world.finish({ day, picks: some(99), token: t2, address: '10.2.0.1' }, now));
    ok('one person sent 20 times at once is one person');

    // A guest who signs up
    await fresh();
    const t3 = token();
    const picks = some(21);
    const asGuest = await world.finish({ day, picks, token: t3, address: '10.3.0.1' }, now);
    const ann = await newUser('ann_test');
    await world.finish({ day, picks: some(22), token: token(), address: '10.3.0.2' }, now);
    d = await world.finish({ userId: ann._id, day, picks, token: t3, address: '10.3.0.1' }, now);
    assert.equal(d.finished, 2);
    assert.equal(d.mine.score, asGuest.mine.score);
    assert.equal((await total()).n, 2);
    assert.equal(d.top.find((r) => r.you).name, 'ann_test');
    await matches(d);
    await claimExtreme(ann._id, await checkGames([{ day, picks }], now), now);
    d = await world.finish({ userId: ann._id, day, picks, token: t3, address: '10.3.0.1' }, now);
    assert.equal(d.finished, 2);
    await matches(d);
    assert.deepEqual([d.players, d.mine.guest, d.top.length], [1, false, 1], 'and on the list from then on');
    ok('a guest who signs up is still one person, before and after the game is saved');
    // Two devices on one account, the second with other picks
    d = await world.finish({ userId: ann._id, day, picks: some(23), token: token(), address: '10.3.0.9' }, now);
    assert.equal(d.finished, 2);
    assert.equal(d.mine.score, asGuest.mine.score);
    ok('two devices on one account are one person, with the score the account has');
    assert.equal((await total()).n, 2);
    // The other device was faster here, but its game isn't the one the account kept
    const bob = await newUser('bob_test');
    d = await world.finish({ userId: bob._id, day, picks: some(31), token: token(), address: '10.3.1.1' }, now);
    await claimExtreme(bob._id, await checkGames([{ day, picks: some(32) }], now), now);
    d = await world.finish({ userId: bob._id, day, picks: some(31), token: token(), address: '10.3.1.1' }, now);
    assert.equal(d.mine.score, await scoreOf(some(32)));
    assert.equal(d.finished, 3);
    await matches(d);
    ok('the game on the account decides');
    // Both at once: a guest's result and the account's, 10 times
    for (let i = 0; i < 10; i += 1) { const who = await newUser(`race_${i}`); const t = token(); const p = some(40 + i); await Promise.all([world.finish({ day, picks: p, token: t, address: '10.4.0.1' }, now), world.finish({ userId: who._id, day, picks: p, token: t, address: '10.4.0.1' }, now), claimExtreme(who._id, await checkGames([{ day, picks: p }], now), now)]); await world.finish({ userId: who._id, day, picks: p, token: t, address: '10.4.0.1' }, now); }
    assert.equal(await Finish.countDocuments({ day }), 13);
    assert.equal((await total()).n, 13);
    ok('guest, account and saving at the same moment: still one person each');

    // Staff
    const mod = await newUser('mod_test', { role: 'moderator' });
    const tm = token();
    await world.finish({ userId: mod._id, day, picks: some(60), token: token(), address: '10.5.0.1' }, now);
    assert.equal((await total()).n, 13);
    await world.finish({ day, picks: some(60), token: tm, address: '10.5.0.1' }, now);
    assert.equal(await Finish.countDocuments({ day }), 14);
    d = await world.finish({ userId: mod._id, day, picks: some(60), token: tm, address: '10.5.0.1' }, now);
    assert.equal(d.mine.staff, true);
    assert.equal(d.finished, 13);
    assert.equal(d.top.some((r) => r.you), false);
    await matches(d);
    ok('staff never count, and still see where they would be');
    // Names
    await fresh();
    const rude = await newUser('hidden_one', { requiresUsernameChange: true, profileAnimal: 'Gorilla' });
    await world.finish({ userId: rude._id, day, picks: some(61), token: token(), address: '10.5.0.2' }, now);
    d = await world.finish({ userId: ann._id, day, picks, token: token(), address: '10.5.0.3' }, now);
    const h = d.top.find((r) => !r.you);
    assert.match(h.name, /^Player \w{4}$/);
    assert.equal(h.username, null);
    assert.ok(!JSON.stringify(d).includes('hidden_one'));
    assert.ok(!JSON.stringify(d).includes(String(ann._id)) && !/example\.test|token|userId/.test(JSON.stringify(d)));
    ok('a hidden name stays hidden, and no ids or emails go out');
    await deleteAccount(ann._id);
    assert.equal(await Finish.countDocuments({ userId: ann._id }), 0);
    ok('deleting an account takes its place away');

    // Ties: the better place for everyone
    await fresh();
    const rows = [500, 500, 400, 400, 400, 100].map((score, i) => ({ _id: `${day}:u:tie${i}`, userId: new mongoose.Types.ObjectId(), day, score, at: new Date(now + i), expiresAt: new Date(now + 1e9) }));
    await Finish.insertMany(rows);
    d = await world.standing(day, { row: rows[4]._id, score: 400 });
    assert.deepEqual(d.top.map((r) => r.place), [1, 1, 3, 3, 3, 6]);
    assert.equal(d.mine.place, 3);
    assert.equal(d.mine.below, 1);
    await matches(d);
    ok('ties share the better place');
    // 1,001 people
    await fresh();
    await Finish.insertMany(Array.from({ length: 1001 }, (_, i) => ({ _id: `${day}:u:big${i}`, userId: new mongoose.Types.ObjectId(), day, score: (i * 37) % 701, at: new Date(now + i), expiresAt: new Date(now + 1e9) })));
    const started = Date.now();
    d = await world.standing(day, { row: `${day}:u:big500`, score: (500 * 37) % 701 });
    const took = Date.now() - started;
    assert.equal(d.finished, 1001);
    assert.equal(d.top.length, d.top.findIndex((r) => r.you) === 10 ? 11 : 10);
    await matches(d);
    ok(`1,001 people counted in ${took} ms: ${d.mine.place}, ${d.mine.below} below`);

    // The change of day
    await fresh();
    const next = dayStart(day + 1);
    d = await world.finish({ day, picks: some(70), token: token(), address: '10.6.0.1' }, next + 29 * 60000);
    assert.equal(d.finished, 1);
    assert.equal(d.day, day);
    assert.equal((await Finish.findOne({ day }).lean()).expiresAt.getTime(), next + world.KEPT);
    assert.equal(await world.finish({ day, picks: some(71), token: token(), address: '10.6.0.1' }, next + 31 * 60000), null);
    const tomorrow = rules.deal(day + 1, pools);
    d = await world.finish({ day: day + 1, picks: some(72, tomorrow), token: token(), address: '10.6.0.1' }, next + 60000);
    assert.equal(d.finished, 1);
    ok('a game from before midnight counts for its own day for 30 minutes, then no more');
    // The same token on two days leaves nothing that connects them
    const same = token();
    assert.notEqual(world.guestRow(day, same).split(':')[2], world.guestRow(day + 1, same).split(':')[2]);
    ok('one token on two days leaves two rows nobody can connect');

    // 40 guests a day from one network
    await fresh();
    let counted = 0;
    for (let i = 0; i < 45; i += 1) counted += (await world.finish({ day, picks: some(100 + i), token: token(), address: '10.7.0.1' }, now)).mine ? 1 : 0;
    assert.equal(counted, 40);
    d = await world.finish({ day, picks: some(200), token: token(), address: '10.7.0.2' }, now);
    assert.ok(d.mine);
    const eve = await newUser('eve_test');
    d = await world.finish({ userId: eve._id, day, picks: some(201), token: token(), address: '10.7.0.1' }, now);
    assert.ok(d.mine);
    ok('40 guests a day from one network, and accounts there still count');

    // Player numbers (lib/player-numbers.js): whoever finished before there were any comes first, in that order
    await Promise.all([User.deleteMany({}), PlayerNumbers.deleteMany({}), mongoose.connection.collection('rewardclaims').deleteMany({})]);
    const early = [];
    for (const name of ['first', 'second', 'gone', 'third']) {
        early.push(await newUser(`${name}_test`));
        await claimExtreme(early.at(-1)._id, await checkGames([{ day, picks: some(300 + early.length) }], now), now + early.length * 1000);
    }
    const boss = await newUser('boss_test', { role: 'admin' });
    await claimExtreme(boss._id, await checkGames([{ day, picks: some(310) }], now), now);
    await User.deleteOne({ _id: early[2]._id });
    await Promise.all(Array.from({ length: 8 }, () => playerNumbers()));
    let numbers = await playerNumbers();
    assert.deepEqual([numbers.next, ...[early[0], early[1], early[3], boss].map(({ _id }) => numbers.of(_id))], [4, 1, 2, 3, null]);
    assert.equal(await PlayerNumbers.countDocuments(), 1);
    ok('whoever finished before there were numbers has the lowest ones, without staff and without deleted accounts');
    // A hundred and twenty people finish at the same moment, each of them on two devices
    const many = await User.insertMany(Array.from({ length: 120 }, (_, i) => ({ username: `many_${i}`, displayName: `many_${i}`, email: `many_${i}@example.test`, password: 'x'.repeat(60), economy: { extreme: { first: day } } })));
    const given = (await Promise.all([...many, ...many].map(({ _id }) => giveNumber(_id)))).slice(0, 120);
    const got = given.filter(Boolean).sort((a, b) => a - b);
    assert.deepEqual(got, Array.from({ length: MOST - 3 }, (_, i) => i + 4));
    numbers = await playerNumbers();
    assert.equal(numbers.next, null);
    assert.ok(many.every(({ _id }, i) => numbers.of(_id) === given[i]));
    ok(`120 people at once on two devices each: numbers 4 to ${MOST}, every one of them once, and 23 people too late`);
    // A deleted account leaves its number empty, and nobody else's changes
    const [seven, eight] = [7, 8].map((number) => many[given.indexOf(number)]);
    await deleteAccount(seven._id);
    numbers = await playerNumbers();
    assert.deepEqual([numbers.of(seven._id), numbers.of(eight._id), numbers.next], [null, 8, null]);
    assert.equal(await giveNumber(many[given.indexOf(null)]._id), null);
    ok('a deleted account’s number is never given again');

    // The start screen's answer is worked out once for everybody who opens it together
    const before = await world.today(now + 1000);
    await Finish.create({ _id: `${day}:g:late`, day, score: 1, at: new Date(), expiresAt: new Date(now + 1e9) });
    assert.equal((await world.today(now + 2000)).finished, before.finished);
    assert.equal((await world.today(now + 7000)).finished, before.finished + 1);
    ok('the start screen is at most 5 seconds old');
    const plan = JSON.stringify(await Finish.find({ day }).explain('queryPlanner'));
    assert.match(plan, /IXSCAN/);
    const indexes = (await Finish.collection.indexes()).map((i) => i.name);
    assert.deepEqual(indexes.sort(), ['_id_', 'day_1_score_-1_at_1', 'expiresAt_1']);
    ok(`indexes ${indexes.join(', ')}`);
    console.log(`all good: ${done} checks, MongoDB ${(await mongoose.connection.db.admin().serverInfo()).version}`);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
})().catch(async (e) => { console.error('FAIL', e.stack.split('\n').slice(0, 6).join('\n'));
await mongoose.disconnect();
process.exit(1);
});
