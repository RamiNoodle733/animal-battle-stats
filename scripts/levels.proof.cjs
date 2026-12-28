'use strict';

// A local replica set only. Two new, isolated accounts per run.
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri)) {
    console.error('Use a local replica set with a database ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const { totalXpForLevel, getBpForLevelUp } = require('../lib/xpSystem');
const { LOGIN } = require('../lib/economy');
const { PAY, SIZE } = require('../astro/src/lib/beat.mjs');
const { guestLevel } = require('../astro/src/lib/guest-level.mjs');
const grounds = require('../data/grounds.json');
const server = http.createServer(handle);
let origin, step = 'connect';

async function ask(action, player, body, status) {
    const response = await fetch(origin + '/api/auth?action=' + action, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, 'Content-Type': 'application/json', ...(player && { Authorization: 'Bearer ' + player.token }) },
        body: JSON.stringify(body)
    });
    const reply = await response.json();
    if (status) assert.equal(response.status, status);
    else assert.ok(response.ok && reply.success, String(response.status));
    return reply.data;
}
const join = () => ask('signup', null, { username: 'Levels' + letters(5), password: randomBytes(16).toString('hex') });
async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    await Promise.all([User.init(), require('../lib/models/RewardClaim').init(), require('../lib/models/SaveBackup').init()]);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.SITE_ORIGIN = origin;

    step = 'old save';
    const player = await join();
    const filter = { _id: new mongoose.Types.ObjectId(player.user.id) };
    const read = () => User.collection.findOne(filter, { projection: { _id: 0, level: 1, xp: 1, lifetimeXp: 1, battlePoints: 1, economy: 1 } });
    const lifetimeXp = totalXpForLevel(8) + 2;
    await User.collection.updateOne(filter, { $set: { level: 2, xp: 1, lifetimeXp, battlePoints: 77 } });
    const old = await read();
    const view = (await ask('profile', player)).user;
    assert.deepEqual([view.level, view.xp, view.economy.place], [8, 2, 'ice']);
    assert.deepEqual(await read(), old);

    step = 'choice';
    await ask('place', player, { slug: 'forest' });
    await ask('place', player, { slug: 'jungle' }, 400);
    assert.deepEqual(await read(), { ...old, economy: { ...old.economy, place: 'forest' } });
    const profile = (await ask('user&username=' + player.user.username)).user;
    assert.deepEqual([profile.level, profile.place, profile.economy], [8, 'forest', undefined]);

    step = 'one lift';
    const gift = await ask('claim', player, { what: 'daily' });
    const bp = [3, 4, 5, 6, 7, 8].reduce((sum, n) => sum + getBpForLevelUp(n), 0);
    assert.deepEqual([gift.newLevel, gift.levelCoins, gift.levelsGained], [8, bp, []]);
    const saved = await read();
    assert.deepEqual([saved.level, saved.xp, saved.lifetimeXp, saved.battlePoints, saved.economy.place],
        [8, 2 + LOGIN[0].xp, lifetimeXp + LOGIN[0].xp, 77 + LOGIN[0].coins + bp, 'forest']);
    await ask('claim', player, { what: 'daily' }, 409);
    assert.deepEqual(await read(), saved);
    const lists = [{ id: 2, picks: '2'.repeat(SIZE) }];
    const second = await ask('beat', player, { lists });
    assert.equal(second.levelCoins, second.levelsGained.reduce((sum, n) => sum + getBpForLevelUp(n), 0));
    assert.ok(second.levelsGained.every(n => n > 8));

    step = 'guest joins, two tabs';
    const preview = guestLevel(Date.now(), PAY);
    const guest = await join();
    const replies = await Promise.all([ask('beat', guest, { lists }), ask('beat', guest, { lists })]);
    assert.equal(replies.filter(r => r.levelsGained.length).length, 1);
    const joined = (await ask('profile', guest)).user;
    assert.deepEqual([joined.lifetimeXp, joined.level, joined.economy.place], [preview.xp, preview.level, grounds.findLast(item => item.level <= preview.level)?.slug || null]);
    console.log('Passed legacy read, choice, rejection, one lift and concurrent signup claims.');
}

run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/levels\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
