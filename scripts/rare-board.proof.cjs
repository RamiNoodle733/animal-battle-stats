'use strict';

// Run with a fresh, empty local database, e.g. node scripts/rare-board.proof.cjs mongodb://127.0.0.1:27017/abs-rare-test
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri)) {
    throw new Error('Use an empty local MongoDB database ending in -test.');
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const board = require('../lib/rare-board');
const Finish = require('../lib/models/RareFinish');
const User = require('../lib/models/User');
const { deleteAccount } = require('../lib/account-deletion');
const { dayNumber, dayStart } = require('../lib/game-day.mjs');

async function explain(filter, expect) {
    const pipeline = [{ $match: filter }, { $count: 'n' }];
    const result = await Finish.collection.aggregate(pipeline).explain('executionStats');
    const stats = result.executionStats || result.stages[0].$cursor.executionStats;
    const count = await Finish.countDocuments(filter);
    assert.equal(count, expect);
    console.log(`Count ${count}: ${stats.totalKeysExamined} keys, ${stats.totalDocsExamined} documents examined`);
    assert.equal(stats.totalDocsExamined, 0);
}

async function proof() {
    await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    assert.equal((await mongoose.connection.db.listCollections().toArray()).length, 0, 'Use an empty database');
    await Finish.createIndexes();
    const day = dayNumber(), tongue = 'ja', start = dayStart(day);
    const players = Array.from({ length: 200 }, (_, i) => ({
        user: { _id: new mongoose.Types.ObjectId(), username: 'Runner' + i, createdAt: new Date(start) },
        points: 100 + (Math.floor(i / 2) * 37) % 100, at: start + (i + 1) * 1000
    }));
    await User.collection.insertMany(players.map(row => row.user));
    for (const [i, { user, points, at }] of players.entries()) {
        const result = await board.finish(user, { day, tongue, points }, at);
        assert.equal(result.of, i + 1);
        if (i === 1) assert.equal(result.place, 2, 'same points, one second later');
    }
    players.sort((a, b) => b.points - a.points || a.at - b.at);
    const leaders = players.slice(0, 10).map(({ user, points }) => ({ name: user.username, points }));
    for (const [i, { user }] of players.entries()) {
        const result = await board.read(user._id, day, tongue, start + 300000);
        assert.deepEqual(result, { day, place: i + 1, of: 200, top: leaders.map((row, j) => ({ ...row, mine: i === j })) });
    }
    const last = players.at(-1).user;
    const again = await board.finish(last, { day, tongue, points: 700 }, start + 301000);
    assert.deepEqual([again.place, again.of], [200, 200]);
    const late = await board.finish(last, { day: day - 1, tongue, points: 310 }, start + 600000);
    assert.deepEqual([late.day, late.place, late.of], [day - 1, 1, 1]);
    assert.equal(await board.finish(last, { day: day - 1, tongue, points: 700 }, start + 1800001), null);
    console.log('200 places, ten names, ties, first finish and midnight grace passed');
    const me = await Finish.findById(`${day}:ja:${last._id}`).lean();
    assert.equal(+me.expiresAt, dayStart(day + 1) + 8 * 86400000);
    await explain({ day, tongue }, 200);
    await explain(board.ahead(me), 199);
    await deleteAccount(players[0].user._id);
    const next = await board.read(players[1].user._id, day, tongue, start + 310000);
    assert.deepEqual([next.of, next.place, next.top[0].mine], [199, 1, true]);
    assert.equal(await Finish.countDocuments({ userId: players[0].user._id }), 0);
    console.log('Account deletion removed the first place and refreshed the list');
}

proof().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
