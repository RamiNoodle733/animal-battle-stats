'use strict';

// node scripts/next-opponent.proof.cjs "mongodb://127.0.0.1:27017/abs-next-test?replicaSet=rs"
// Use a fresh account in a local test replica set. No tables need to be cleared.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const http = require('node:http');
const mongoose = require('mongoose');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a local MongoDB replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { nextOpponent } = require('../lib/next-opponent.mjs');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { normalizeEconomy } = require('../lib/economy');

const server = http.createServer(handle);
const real = Date.now;
let day = 5;
Date.now = () => dayStart(day) + 12 * 3600000;

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    await User.init();
    await RewardClaim.init();
    await SaveBackup.init();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    process.env.SITE_ORIGIN = origin;
    const ask = async (action, body, token, status = 200) => {
        const response = await fetch(`${origin}/api/auth?action=${action}`, {
            method: 'POST', body: JSON.stringify(body),
            headers: { Origin: origin, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }
        });
        assert.equal(response.status, status, `${action} returned ${response.status}, expected ${status}`);
        const result = await response.json();
        return status >= 400 ? result : result.data;
    };
    const guess = (number, animal = nextOpponent(number).slug) => ({ day: number, animal });
    const guest = async pick => ({ ...pick, ...await ask('next-guess', pick) });
    const open = (token, ...guesses) => ask('next-open', { guesses }, token);
    const good = await guest(guess(6));
    assert.ok(typeof good.receipt === 'string');
    await ask('next-open', { guesses: [good] }, null, 401);
    for (const bad of [guess(7), { day: '6', animal: 'african-lion' }, guess(6, 'Lion'), guess(6, ['african-lion'])]) {
        await ask('next-guess', bad, null, 400);
    }
    const username = 'Next' + letters(6);
    const password = randomBytes(16).toString('hex');
    const { token, user } = await ask('signup', { username, password }, null, 201);
    assert.equal(user.economy.nextGuess, null);
    const read = () => User.collection.findOne({ username });
    const account = await read();
    const userId = account._id;
    const claims = () => RewardClaim.find({ userId, action: 'next_opponent' }).sort({ sourceId: 1 }).lean();
    const economy = normalizeEconomy({ ...account.economy, login: { run: 4, best: 8 }, call: { streak: 3, best: 6 }, lifetime: { vote: 2 } });
    economy.quests.claimed = [1];
    economy.today.n.vote = 2;
    await User.collection.updateOne({ _id: userId }, { $set: { economy } });
    const before = await read();
    const rest = ({ battlePoints, level, xp, lifetimeXp, updatedAt, __v, week, economy: { next, run, ...saved }, ...other }) => ({ ...other, saved });
    const unchanged = (value, original) => assert.ok(require('node:util').isDeepStrictEqual(rest(value), rest(original)), 'unrelated save data changed');
    day = 6;
    const late = await ask('next-guess', guess(6), null, 409);
    assert.ok(late.began && late.message && !late.data?.receipt);
    assert.deepEqual((await open(token, { ...good, animal: 'african-lion' })).opened, []);
    const results = await Promise.all([open(token, good), open(token, good)]);
    const [paid] = results.filter(result => result.opened.length);
    assert.equal(results.flatMap(result => result.opened).length, 1);
    assert.deepEqual(paid.opened, [{ ...guess(6), guess: 'hedgehog', right: true, coins: 300, xp: 60 }]);
    assert.deepEqual([paid.coins - paid.levelCoins, paid.xp], [300, 60]);
    assert.deepEqual((await open(token, good)).opened, []);
    const after = await read();
    assert.equal(after.battlePoints, before.battlePoints + 300 + paid.levelCoins);
    assert.equal(after.lifetimeXp, before.lifetimeXp + 60);
    unchanged(after, before);
    const backup = await SaveBackup.findById(userId).lean();
    assert.equal(backup.battlePoints, before.battlePoints);
    assert.deepEqual(backup.economy, before.economy);
    assert.deepEqual((await claims()).map(c => [c.sourceId, c.bpAwarded, c.xpAwarded]), [['6', 300, 60]]);
    console.log('ok  Guest, signup, midnight, concurrent opens and retry. Paid once and kept the old save.');

    const other = await guest(guess(7));
    const wrong = guess(7, 'african-lion');
    assert.deepEqual((await ask('next-guess', wrong, token)).guess, wrong);
    assert.deepEqual((await ask('next-guess', guess(7), token)).guess, wrong);
    assert.deepEqual((await open(token, other)).economy.nextGuess, wrong);
    day = 7;
    const tried = await open(token, other);
    assert.deepEqual(tried.opened, [{ ...guess(7), guess: 'african-lion', right: false, coins: 50, xp: 10 }]);
    assert.equal(tried.economy.nextGuess, null);
    assert.deepEqual((await open(token, other)).opened, []);
    assert.equal((await read()).battlePoints, after.battlePoints + 50 + tried.levelCoins);
    unchanged(await read(), before);
    console.log('ok  The first account guess beats a second guess and a guest receipt. Paid 50 BP and 10 XP.');

    const early = await guest(guess(8));
    const kept = await open(token, early);
    assert.deepEqual(kept.opened, []);
    assert.deepEqual(kept.economy.nextGuess, guess(8));
    day = 8;
    const device = await ask('login', { login: username, password });
    assert.deepEqual(device.user.economy.nextGuess, guess(8));
    const old = await read();
    const fromAccount = await open(device.token);
    assert.deepEqual(fromAccount.opened, [{ ...guess(8), guess: guess(8).animal, right: true, coins: 300, xp: 60 }]);
    assert.deepEqual((await open(token, early)).opened, []);
    const final = await read();
    assert.equal(final.economy.next.guess, null);
    assert.equal(final.lifetimeXp, before.lifetimeXp + 130);
    assert.equal(final.battlePoints, before.battlePoints + 650 + paid.levelCoins + tried.levelCoins + fromAccount.levelCoins);
    assert.deepEqual((await claims()).map(c => [c.sourceId, c.bpAwarded, c.xpAwarded]), [['6', 300, 60], ['7', 50, 10], ['8', 300, 60]]);
    unchanged(final, old);
    console.log('ok  Tomorrow’s receipt was kept. A second sign-in opened it without a receipt.');
}

run().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('next-opponent.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    Date.now = real;
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
