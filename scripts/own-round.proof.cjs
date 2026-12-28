'use strict';

// After a build, give this a fresh, loopback-only database ending in -test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
assert.ok(/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test$/.test(uri), 'Use an empty local test database.');
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.PUBLIC_ABS_VIP = 'off';
const dir = ['dist', '.cache/astro-dist'].find(folder => fs.existsSync(path.join(folder, 'data/animals-lite.json')));
assert.ok(dir, 'Build the animal index first.');
process.env.ABS_STATIC_DIR = path.resolve(dir);
const { handle } = require('../server/standalone');
const { signToken } = require('../lib/auth');
const { deleteAccount } = require('../lib/account-deletion');
const { openNews } = require('../lib/news');
const { loadFighters, fightAll } = require('../lib/extreme');
const { closest } = require('../astro/src/lib/extreme-diff.mjs');
const { DAY } = require('../lib/game-day.mjs');
const { ACTIONS } = require('../lib/own-round');
const Round = require('../lib/models/OwnRound');
const Notice = require('../lib/models/Notice');
const User = require('../lib/models/User');
const Bucket = require('../lib/models/RateLimitBucket');
const server = http.createServer(handle);
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const slugs = [...pools.water.slice(0, 2), ...pools.land.slice(0, 5)];
const guest = () => ({ key: randomBytes(16).toString('hex') });
let origin;

async function ask(who, action, body = {}, expected = 200) {
    const headers = { Origin: 'https://animalbattlestats.com', 'Content-Type': 'application/json' };
    if (who._id) headers.Authorization = 'Bearer ' + signToken({ userId: String(who._id), username: who.username });
    const response = await fetch(origin + '/api/auth?action=own-round', {
        method: 'POST', headers, body: JSON.stringify({ key: who.key, do: action, ...body })
    });
    const reply = await response.json();
    assert.equal(response.status, expected, action + ' returned ' + response.status + ' ' + (reply.why || ''));
    return reply.data;
}

async function proof() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoCreate: false });
    assert.match(mongoose.connection.name, /-test$/);
    for (const Model of [User, Round, Notice, Bucket]) {
        await Model.init();
        assert.equal(await Model.countDocuments(), 0, 'Use a fresh database.');
    }
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    origin = 'http://127.0.0.1:' + server.address().port;
    const host = { _id: new mongoose.Types.ObjectId(), username: 'GoldTeam', lifetimeXp: 17, createdAt: new Date() };
    await User.collection.insertOne(host);
    const before = await User.findById(host._id).lean();
    const visitor = guest();
    await ask(visitor, 'make', { name: 'www.example.org', slugs }, 400);
    await ask(visitor, 'make', { name: 'Blue', slugs: slugs.slice(1) }, 400);
    const { code } = await ask(host, 'make', { name: 'Ignored', slugs });
    assert.deepEqual(await ask(visitor, 'see', { code }), { maker: 'GoldTeam', first: slugs[0], lead: null, played: false, made: false });
    assert.equal((await Round.findById(code).lean()).expiresAt, undefined);
    const { fights } = await ask(visitor, 'play', { code });
    assert.deepEqual(fights.map(f => f.slug), slugs);
    const fighters = await loadFighters();
    const picks = [];
    for (const { slug, arena } of fights) picks.push(closest(engine, fighters[arena], slug, arena, picks, 1)[0].slug);
    const expected = fightAll(fights, picks, fighters).score;
    assert.ok(expected > 0);
    await ask(visitor, 'finish', { code, picks: slugs }, 400);
    const first = await ask(visitor, 'finish', { code, picks, score: -1 });
    assert.ok(first.needsName && !first.rows.length);
    await ask(visitor, 'name', { code, name: 'www.example.org' }, 400);
    const named = await ask(visitor, 'name', { code, name: ' Blue   Team ' });
    assert.deepEqual(named.rows[0], { name: 'Blue Team', score: expected, animal: picks[0], you: true, made: false });
    const blank = Array(7).fill(null);
    const retry = await ask(visitor, 'finish', { code, picks: blank, score: 700 });
    assert.deepEqual(retry, named);
    const second = guest();
    await Promise.all([0, 1].map(() => ask(second, 'finish', { code, picks: blank })));
    await ask(second, 'name', { code, name: 'BlueTeam' }, 409);
    await ask(second, 'name', { code, name: 'Green' });
    const board = await ask(host, 'finish', { code, picks: blank, score: 700 });
    assert.equal(board.rows.length, 3);
    assert.ok(board.rows.some(row => row.you && row.made && row.score === 0));
    const mine = await ask(host, 'mine');
    assert.deepEqual(mine.rounds[0].lead, { name: 'Blue Team', score: expected });
    assert.equal(mine.rounds[0].count, 3);
    assert.equal(await Notice.countDocuments({ to: host._id }), 1);
    assert.deepEqual(await User.findById(host._id).lean(), before);
    const line = (await openNews(host)).find(row => row.kind === 'round');
    assert.equal(line.href, '/round/' + code);
    assert.equal(line.words, '2 people played your round. Blue Team leads with ' + expected + '.');
    await User.updateOne({ _id: host._id }, { $set: { requiresUsernameChange: true } });
    assert.equal((await ask(visitor, 'see', { code })).maker, 'Player');
    assert.equal((await ask(visitor, 'scores', { code })).rows.find(row => row.made).name, 'Player');

    const made = await ask(visitor, 'make', { name: 'Blue', slugs });
    await ask(visitor, 'make', { name: 'Blue', slugs }, 429);
    const unsigned = await Round.findById(made.code).lean();
    assert.equal(+unsigned.expiresAt - unsigned.at, 90 * DAY);
    const later = +unsigned.at + DAY;
    await ACTIONS.finish({ ...second, code: made.code, picks }, later);
    assert.equal(+(await Round.findById(made.code).lean()).expiresAt, later + 90 * DAY);
    await assert.rejects(ACTIONS.see({ ...visitor, code: made.code }, later + 90 * DAY), { why: 'gone' });
    for (let i = 1; i < 20; i++) await ask(host, 'make', { slugs });
    await ask(host, 'make', { slugs }, 429);
    await deleteAccount(host._id, { copy: true });
    const left = await Round.findById(code).lean();
    assert.equal(left.name, 'Player');
    assert.ok(!left.user && left.players.length === 2 && left.players.every(row => !row.user));
    assert.equal(await Notice.countDocuments({ to: host._id }), 0);
    console.log('Own rounds passed: HTTP replay, first scores, limits, names, bell, expiry and account deletion.');
}

proof().catch(error => {
    console.error(error.name, error.code || '', error.stack?.split('\n').find(line => line.includes('own-round.proof.cjs:')) || '');
    if (error.name === 'AssertionError') console.error(error.message.split('\n')[0]);
    process.exitCode = 1;
}).finally(async () => {
    server.close();
    await mongoose.disconnect();
});
