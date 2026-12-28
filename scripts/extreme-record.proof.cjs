'use strict';

// After the site build, pass a local replica set with a fresh database ending in -test.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const http = require('node:http');
const path = require('node:path');
const mongoose = require('mongoose');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a local MongoDB replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ABS_STATIC_DIR = path.resolve(__dirname, '../dist');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const Round = require('../lib/models/ExtremeRound');
const { deleteAccount } = require('../lib/account-deletion');
const { loadFighters, replayRow } = require('../lib/extreme');
const { deal, dealExtra, dayNumber } = require('../astro/src/lib/extreme-diff.mjs');
const { addUp, rowKey } = require('../lib/extreme-record.mjs');
const { KEPT_SINCE, countKept } = require('../lib/extreme-rounds');
const RewardClaim = require('../lib/models/RewardClaim');
const { EXTRA } = require('../lib/extreme-pay.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const server = http.createServer(handle);

async function run() {
    assert.ok(require('node:fs').existsSync(path.join(process.env.ABS_STATIC_DIR, 'data/animals-lite.json')), 'Build the site first');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, Round, require('../lib/models/RewardClaim'), require('../lib/models/SaveBackup')]) await model.init();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = process.env.SITE_ORIGIN = 'http://127.0.0.1:' + server.address().port;
    const ask = async (action, body, token, status = 200) => {
        const response = await fetch(origin + '/api/auth?action=' + action, {
            method: body ? 'POST' : 'GET', body: JSON.stringify(body),
            headers: { Origin: origin, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }
        });
        assert.equal(response.status, status, action + ' returned ' + response.status);
        return (await response.json()).data;
    };
    const d = dayNumber(Date.now());
    const fighters = await loadFighters();
    function guest(r) {
        const fights = r === null ? deal(d, pools) : dealExtra(r, pools);
        const p = [];
        for (const { slug, arena } of fights) p.push([...fighters[arena].keys()].find(a => a !== slug && !p.includes(a)));
        return { d, r, p };
    }
    const daily = guest(null);
    const extras = Array.from({ length: 11 }, (_, i) => guest(i));
    const rounds = [daily, ...extras];
    const expected = rounds.map(item => replayRow(item, fighters));
    await ask('record', { rounds }, null, 401);
    const username = 'Rec' + letters(5);
    const { token } = await ask('signup', { username, password: randomBytes(16).toString('hex') }, null, 201);
    const { _id: u } = await User.findOne({ username }).select('_id').lean();
    const post = batch => ask('record', { rounds: batch }, token);
    const bytes = async () => mongoose.mongo.BSON.serialize(await User.collection.findOne({ _id: u }, {
        projection: { level: 1, xp: 1, lifetimeXp: 1, battlePoints: 1, economy: 1 }
    }));
    const beforePay = await bytes();
    assert.deepEqual(await post([daily]), { kept: [], refused: [rowKey(daily)] });
    assert.ok(beforePay.equals(await bytes()));
    const reward = await ask('extreme', {
        games: [{ day: d, picks: daily.p }], rounds: extras.slice(0, 10).map(({ r, p }) => ({ round: r, picks: p }))
    }, token);
    assert.equal(reward.rounds.rounds.length, EXTRA.most);
    assert.equal(await Round.countDocuments({ u }), 1 + EXTRA.most, 'The payment alone keeps the daily game and the extra rounds it pays');
    assert.equal((await ask('record', undefined, token)).extra, EXTRA.most);
    const before = await bytes();
    const answer = { kept: rounds.map(rowKey), refused: [] };
    const both = await Promise.all([post(rounds), post(rounds)]);
    for (const result of both) assert.deepEqual(result, answer);
    const stored = () => Round.find({ u }).sort({ _id: 1 }).lean();
    const first = await stored();
    assert.equal(first.length, 12);
    assert.deepEqual(await post(rounds), answer);
    assert.deepEqual(await stored(), first);
    // Played before midnight, paid after it: the browser sends the day before.
    assert.deepEqual(await post([{ ...extras[0], d: d - 1 }]), { kept: [rowKey({ d: d - 1, r: extras[0].r })], refused: [] });
    assert.deepEqual(await stored(), first);
    const { week, ...stats } = await ask('record', undefined, token);
    assert.ok(week === null || week.place === 1);
    assert.deepEqual(stats, addUp(expected));
    assert.equal(stats.extra, 11);
    assert.equal((await ask('record&username=' + username.toLowerCase())).rounds, 12);
    assert.ok(before.equals(await bytes()), 'Recording changed the save or balance');
    // Receipts from before the fights were kept, and two later ones: one round is on the page, one is missing.
    const receipt = (r, at) => ({ claimKey: 'proof-' + u + '-' + r, userId: u, action: 'extreme_round', sourceId: d + ':' + r, xpAwarded: 40, bpAwarded: 50, appliedAt: new Date(at) });
    await RewardClaim.insertMany([90001, 90002, 90003].map(r => receipt(r, KEPT_SINCE - 86400000)));
    const older = await ask('record', undefined, token);
    assert.deepEqual([older.rounds, older.extra, older.early, older.average], [15, 14, { rounds: 3, extreme: 0 }, stats.average]);
    await RewardClaim.updateOne({ userId: u, sourceId: d + ':' + extras[0].r }, { $set: { appliedAt: new Date(KEPT_SINCE + 1000) } });
    assert.deepEqual(await countKept(KEPT_SINCE + 3600000), { paid: 1, kept: 1 });
    await RewardClaim.create(receipt(90004, KEPT_SINCE + 2000));
    assert.deepEqual(await countKept(KEPT_SINCE + 3600000), { paid: 2, kept: 1 });
    assert.deepEqual(Object.keys(await ask('record-check')), ['paid', 'kept']);
    assert.ok(before.equals(await bytes()), 'Old receipts changed the save or balance');
    console.log('Guest signup, concurrent writes and retries kept all 11 extras. Save and balances identical.');

    const batch = Array.from({ length: 60 }, (_, i) => guest(i + 11));
    const start = performance.now();
    const result = await post(batch);
    const elapsed = performance.now() - start;
    assert.equal(result.kept.length, 60);
    console.log('60 rounds including local HTTP and database writes took ' + elapsed.toFixed(1) + ' ms.');
    for (let i = 71; i < 299; i += 60) await post(Array.from({ length: Math.min(60, 299 - i) }, (_, n) => guest(i + n)));
    const race = await Promise.all([post([guest(299)]), post([guest(300)])]);
    assert.equal(race.flatMap(value => value.kept).length, 1);
    assert.equal(race.flatMap(value => value.refused).length, 1);
    assert.equal(await Round.countDocuments({ u }), 301);
    assert.ok(before.equals(await bytes()));
    await deleteAccount(u);
    assert.equal(await Round.countDocuments({ u }), 0);
    await ask('record', { rounds }, token, 404);
    console.log('The last extra slot was taken once. Deletion removed the record.');
}

run().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('extreme-record.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
