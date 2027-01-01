'use strict';

// Run after a build, against an isolated local replica set.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const http = require('node:http');
const path = require('node:path');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a local replica set and a database ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ABS_STATIC_DIR = path.resolve(__dirname, '../dist');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const Round = require('../lib/models/GameRound');
const Deleted = require('../lib/models/DeletedAccount');
const { dayNumber } = require('../lib/extreme');
const { hiddenOn } = require('../astro/src/lib/mystery.mjs');
const { questionsOn, roundOf } = require('../astro/src/lib/rare-day.mjs');
const rarePlan = require('../data/rare-days.json');
const examples = require('../data/rare/ladders.json');
const { replay, bookFor } = require('../lib/rare');
const { judge } = require('../astro/src/lib/rare.mjs');
const server = http.createServer(handle);

function answers(questions) {
    const used = new Set();
    return questions.map(id => {
        for (const [name] of examples[id]) {
            if (name.length > 48) continue;
            const got = judge(id, name, bookFor(name, id, 'en'));
            if (got.is !== 'yes' || used.has(got.name)) continue;
            used.add(got.name);
            return name;
        }
        return null;
    });
}

async function run() {
    assert.ok(require('node:fs').existsSync(path.join(process.env.ABS_STATIC_DIR, 'data/animals-lite.json')), 'Build the site first');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, Round, Deleted, require('../lib/models/RewardClaim'), require('../lib/models/SaveBackup')]) await model.init();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = process.env.SITE_ORIGIN = 'http://127.0.0.1:' + server.address().port;
    async function ask(action, body, token, status = 200) {
        const response = await fetch(origin + '/api/auth?action=' + action, {
            method: body ? 'POST' : 'GET', body: JSON.stringify(body),
            headers: { Origin: origin, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }
        });
        assert.equal(response.status, status, action + ' returned ' + response.status);
        return (await response.json()).data;
    }
    const d = dayNumber(Date.now());
    const tries = [hiddenOn(d, require('../data/mystery-fighters.json'))];
    const typed = answers(questionsOn(d, rarePlan));
    const code = 'rw2r6';
    const more = answers(roundOf(code, rarePlan));
    // An unlimited round in Japanese, where every round counts miles.
    const own = require('../data/rare/abroad/ja/game.json').plan, known = require('../data/rare/abroad/ja/ladders.json');
    const drive = 'm' + code, inJapanese = [];
    for (const id of roundOf(drive, own)) inJapanese.push(known[id].map(([name]) => name).find(name => !inJapanese.includes(name)));
    const japanese = replay({ day: d, typed: inJapanese, tongue: 'ja' }, drive, true);
    assert.equal(japanese.picks.filter(Boolean).length, 7, inJapanese.join());
    const rounds = [
        { game: 'mystery', d, tries }, { game: 'rare', d, typed },
        { game: 'rare', d, code, typed: more, points: 999 },
        { game: 'zoom', d, code, got: [100, 80, 0, 0, 40], own: false },
        { game: 'beat', d, id: 1, picks: '0'.repeat(20) },
        { game: 'lion', d, code: '12345-1', won: true, points: 120 },
        { game: 'rare', d, code: drive, typed: inJapanese, tongue: 'ja', points: 999 }
    ];
    await ask('game-record', { rounds }, null, 401);
    const username = 'Rec' + letters(5);
    const password = randomBytes(18).toString('hex');
    const { token } = await ask('signup', { username, password }, null, 201);
    const { _id: u } = await User.findOne({ username }).select('_id').lean();
    const reward = await ask('daily-games', { mystery: [{ day: d, tries }], rare: [{ day: d, typed }] }, token);
    assert.equal(reward.days.length, 2);
    assert.equal(await Round.countDocuments({ u }), 2);
    await ask('bracket', { brackets: [{ id: 1, picks: '0000' }] }, token);
    assert.equal(await Round.countDocuments({ u, game: 'bracket' }), 1);
    const state = async () => mongoose.mongo.BSON.serialize(await User.collection.findOne({ _id: u }, {
        projection: { level: 1, xp: 1, lifetimeXp: 1, battlePoints: 1, economy: 1 }
    }));
    const before = await state();
    const post = () => ask('game-record', { rounds }, token);
    for (const result of await Promise.all([post(), post()])) assert.deepEqual(result.kept, [0, 1, 2, 3, 4, 5, 6]);
    assert.equal(await Round.countDocuments({ u }), 8);
    assert.ok(before.equals(await state()));
    const mine = await ask('game-record', undefined, token);
    assert.equal(mine.mystery.first, 1);
    await ask('game-record', { rounds: [], best: { size: 422 } }, token);
    assert.equal((await ask('game-record', undefined, token)).size.deviceBest, 422);
    assert.equal(mine.rare.rounds, 3);
    assert.equal(mine.rare.best, Math.max(replay({ day: d, typed }).points, replay({ day: d, typed: more }, code, true).points, japanese.points));
    assert.equal(mine.zoom.first, 1);
    assert.equal(mine.beat.yes, 20);
    assert.equal(mine.lion.won, 1);
    const outside = await ask('game-record&username=' + username);
    assert.deepEqual(Object.keys(outside).sort(), ['bracket', 'mystery', 'rare']);
    assert.equal(outside.mystery.favorite, undefined);
    assert.equal(outside.rare.rounds, 3);
    await ask('delete-account', { password, copy: true }, token);
    assert.equal(await Round.countDocuments({ u }), 0);
    assert.equal((await Deleted.findById(u).select('games').lean()).games.length, 8);
    await ask('game-record', { rounds }, token, 404);
    console.log('Daily and extra rounds (one in Japanese), signup, repeat upload, privacy, balances and deletion passed.');
}
run().catch(error => {
    console.error('Proof failed.', error.name, error.stack?.split('\n').find(line => line.includes('game-record.proof.cjs:'))?.trim());
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
