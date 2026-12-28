'use strict';

// Run against a fresh local replica set after building the site.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const http = require('node:http');
const path = require('node:path');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a local replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.ABS_STATIC_DIR = path.resolve(__dirname, '../dist');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const Run = require('../lib/models/TonRun');
const Claim = require('../lib/models/RewardClaim');
const Backup = require('../lib/models/SaveBackup');
const { dayNumber, loadFighters } = require('../lib/extreme');
const { rules, payFor } = require('../astro/src/lib/one-ton.mjs');
const server = http.createServer(handle);
let origin;

async function ask(endpoint, player, body, status = 200) {
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    if (player) headers.Authorization = 'Bearer ' + player.token;
    const response = await fetch(origin + '/api/' + endpoint, {
        headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body)
    });
    assert.equal(response.status, status, endpoint + ' returned ' + response.status);
    return (await response.json()).data;
}
async function signup() {
    const username = 'Ton' + letters(6);
    const password = randomBytes(16).toString('hex');
    const { token } = await ask('auth?action=signup', null, { username, password }, 201);
    const user = await User.findOne({ username }).lean();
    return { token, password, u: user._id, before: user.lifetimeXp || 0 };
}

async function proof() {
    assert.ok(require('node:fs').existsSync(path.join(process.env.ABS_STATIC_DIR, 'data/animals-lite.json')), 'Build the site first');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, Run, Claim, Backup]) await model.init();
    const day = dayNumber(Date.now());
    assert.equal(await Run.countDocuments({ d: day }), 0, 'Use a fresh test database');
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = process.env.SITE_ORIGIN = 'http://127.0.0.1:' + server.address().port;
    const { land } = await loadFighters();
    const game = rules(land);
    const light = [...land.keys()].sort((a, b) => game.weight(a) - game.weight(b));
    function play(n, key = day) {
        let run = game.start(key);
        while (run.n < n) run = game.send(run, light.find(s => !game.blocked(run, s) && game.outcome(s, run.foe) === 'win'));
        return run;
    }
    const daily = 'auth?action=ton';
    const board = 'community?action=ton';
    const body = run => ({ day, picks: run.picks, stopped: true });
    const guest = play(4);
    const preview = () => ask(board + '&n=' + guest.n + '&left=' + guest.left);
    assert.equal((await preview()).place, 1);
    await ask(daily, null, body(guest), 401);
    const top = await signup(), low = await signup();
    await ask(daily, top, body(play(5)));
    await ask(daily, low, body(play(3)));
    assert.equal((await preview()).place, 2);
    const me = await signup();
    await ask(daily, me, { day, picks: guest.picks }, 400);
    await ask(daily, me, { ...body(guest), code: 'bcdfg' }, 400);
    const post = () => ask(daily, me, body(guest));
    const both = await Promise.all([post(), post()]);
    const pay = payFor(guest);
    assert.equal(both.filter(x => x.duplicate).length, 1);
    assert.equal(both[0].xp + both[1].xp, pay.xp);
    const { u } = me;
    assert.equal(await Run.countDocuments({ u }), 1);
    assert.equal(await Claim.countDocuments({ userId: u, action: 'ton', bpAwarded: pay.coins }), 1);
    assert.ok(await Backup.exists({ _id: u }));
    const table = await ask(board, me);
    assert.equal(table.place, 2);
    assert.equal(table.players, 3);
    assert.deepEqual(table.rows.map(row => row.n), [5, 4, 3]);
    assert.ok(table.rows.every(row => !('p' in row || 'picks' in row)));
    const practice = { code: 'bcdfg', picks: play(6, 'bcdfg').picks, stopped: true };
    const result = await ask('auth?action=ton-extra', me, practice);
    assert.equal(result.xp, 0);
    assert.equal(result.coins, 0);
    assert.deepEqual(await ask(board, me), table);
    const saved = await User.findById(u).lean();
    assert.equal(saved.lifetimeXp, me.before + pay.xp);
    assert.equal(saved.economy.ton.runs, 2);
    assert.equal(saved.economy.ton.best, 6);
    assert.equal(await Run.countDocuments({ u }), 2);
    await ask('auth?action=delete-account', me, { password: me.password });
    assert.equal(await Run.countDocuments({ u }), 0);
    assert.equal((await ask(board, top)).players, 2);
    console.log('Guest transfer, concurrent daily payment, neighbors, extra and deletion passed.');
}
proof().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('one-ton.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
