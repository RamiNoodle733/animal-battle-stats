'use strict';

// Finished tournaments stay (lib/kept-tournaments.js), against a real MongoDB on this computer. It empties the database
// it is given, so it only takes one here whose name ends in -test. The database should look for old documents every
// second (mongod --setParameter ttlMonitorSleepSecs=1):
//   node scripts/kept-tournaments.proof.cjs "mongodb://127.0.0.1:27017/abs-tournaments-test"
const assert = require('node:assert/strict');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a MongoDB on this computer with a database name that ends in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.on('unhandledRejection', (error) => { console.error('unhandled', error); process.exit(1); });

const mongoose = require('mongoose');
const Tournament = require('../lib/models/TournamentSubmission');
const { keepFinishedTournaments, finishedTournaments } = require('../lib/kept-tournaments');

const ok = (what) => console.log('ok  ', what);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rule = async () => (await Tournament.collection.indexes()).find(({ key }) => key.expiresAt);
const doc = (id, status, minutes) => ({ submissionKey: id, submissionId: id, userId: new mongoose.Types.ObjectId(), bracketSize: 8, participants: [], matchHistory: [], status, participantCount: 8, expiresAt: new Date(Date.now() + minutes * 60000), createdAt: new Date() });

(async () => {
    await mongoose.connect(uri, { bufferCommands: false });
    await mongoose.connection.dropDatabase();
    assert.equal(await keepFinishedTournaments(), 'already so');
    assert.deepEqual((await rule()).partialFilterExpression, { status: 'active' });
    ok('a new database gets the right rule');

    // The database as the site has had it: the rule that sees everything.
    await mongoose.connection.dropDatabase();
    const all = Tournament.collection;
    await all.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await all.insertMany([doc('finished-soon-over', 'completed', 0.05), doc('finished', 'completed', 60), doc('running', 'active', 60)]);
    assert.equal(await keepFinishedTournaments(), 'the old rule is gone');
    assert.equal(finishedTournaments(), 'kept');
    assert.deepEqual(await all.countDocuments(), 3);
    const now = await rule();
    assert.deepEqual([now.name, now.expireAfterSeconds, now.partialFilterExpression], ['expiresAt_1', 0, { status: 'active' }]);
    ok('the old rule is swapped, no document is touched');

    // The database looks for expired documents once a minute. Here it looks every second.
    const look = (seconds) => mongoose.connection.db.admin().command({ setParameter: 1, ttlMonitorSleepSecs: seconds });
    await look(1);
    await all.insertOne(doc('never-finished', 'active', -1));
    await sleep(6000);
    assert.deepEqual((await all.distinct('submissionKey')).sort(), ['finished', 'finished-soon-over', 'running'], 'only the unfinished one whose time is over goes');
    await look(60);
    ok('a finished tournament stays although its old date has passed; an unfinished one goes');

    assert.equal(await keepFinishedTournaments(), 'already so');
    // An older version of the site asks for its own rule again when it starts, as after a step back.
    const Old = mongoose.model('OldTournament', new mongoose.Schema({ submissionKey: String, expiresAt: Date }, { collection: 'tournamentsubmissions' }).index({ expiresAt: 1 }, { expireAfterSeconds: 0 }));
    await Old.init().then(() => assert.fail('the database took the old rule back'), (error) => assert.match(String(error), /same name|already exists|conflict/i));
    assert.deepEqual((await rule()).partialFilterExpression, { status: 'active' });
    ok('an older version of the site cannot bring the old rule back');

    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    console.log('ALL GOOD');
})().catch((error) => { console.error('FAILED', error); process.exit(1); });
