'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');

function freshRun() {
    delete require.cache[require.resolve('../lib/indexes')];
    return require('../lib/indexes');
}

test('connect returns first, then builds every managed declaration once, even after a cached init failure', async t => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/index-test';
    const indexes = freshRun();
    const before = require('../lib/models/Vote');
    const { connectToDatabase } = require('../lib/mongodb');
    const opened = Promise.withResolvers();
    const stored = new Set();
    let active = 0, peak = 0, calls = 0;
    function collection(name) {
        return {
            async indexes() { return []; },
            async estimatedDocumentCount() { return 0; },
            async createIndex(fields, options) {
                calls++;
                peak = Math.max(peak, ++active);
                await new Promise(resolve => setImmediate(resolve));
                stored.add(JSON.stringify([name, fields, options]));
                active--;
            }
        };
    }
    // Keep real Mongoose compilation, init and createIndexes. Substitute only
    // the driver so a model compiled mid-connect cannot create its collection.
    t.mock.method(mongoose.connection, 'createClient', async function open(_uri, options) {
        this.readyState = 2;
        this.config.bufferCommands = options.bufferCommands;
        this.config.autoIndex = options.autoIndex;
        await opened.promise;
        this.db = { collection, createCollection: async name => collection(name) };
        this.onOpen();
    });
    const connecting = Promise.all([connectToDatabase(), connectToDatabase()]);
    const during = require('../lib/models/XpClaim');
    await assert.rejects(during.init());
    opened.resolve();
    await connecting;
    assert.equal(calls, 0);
    assert.equal(indexes.indexStatus(), 'making');
    const after = require('../lib/models/LeagueMember');
    await indexes.waitForIndexes(before, during, after);
    for (const model of [before, during, after]) assert.equal(indexes.indexUnconfirmed(model), false);
    await indexes.startIndexes();
    assert.equal(indexes.indexStatus(), 'ready');
    assert.equal(peak, 1);
    const expected = new Set();
    for (const file of fs.readdirSync(path.join(__dirname, '../lib/models')).filter(f => f.endsWith('.js'))) {
        const model = require('../lib/models/' + file);
        if (model.schema.options.autoIndex === false) continue;
        for (const [fields, options] of model.schema.indexes()) expected.add(JSON.stringify([model.collection.name, fields, options]));
    }
    assert.deepEqual(stored, expected);
    await connectToDatabase();
    await indexes.startIndexes();
    assert.equal(calls, expected.size);
    // A new process on the same database can re-issue the same definitions.
    await freshRun().startIndexes();
    assert.equal(calls, 2 * expected.size);
    assert.deepEqual(stored, expected);
});

test('an expiry index that would delete what people did is reported, never made', async t => {
    const run = freshRun();
    const made = [];
    let there = [];
    const collection = mongoose.Collection.prototype;
    t.mock.method(collection, 'createIndex', async function (fields) { made.push(this.name + ' ' + Object.keys(fields)); });
    t.mock.method(collection, 'indexes', async () => there);
    t.mock.method(collection, 'estimatedDocumentCount', async () => 5);
    const warnings = t.mock.method(console, 'warn', () => {});
    const SiteActivity = require('../lib/models/SiteActivity').collection.name;
    const Presence = require('../lib/models/Presence').collection.name;
    await run.startIndexes();
    assert.equal(run.indexStatus(), 'kept');
    assert.ok(made.includes(Presence + ' lastSeen'));
    assert.ok(!made.includes(SiteActivity + ' expiresAt'));
    assert.ok(made.some(line => line.startsWith(SiteActivity + ' ')));
    assert.deepEqual(warnings.mock.calls.map(call => call.arguments[0]).sort(), ['DeletedAccount', 'ExtremeFinish', 'OwnRound', 'SiteActivity']
        .map(name => '[indexes] ' + name + ' expiresAt not made, old rows stay'));
    // The live database already has it: the same definition is simply confirmed.
    made.length = 0;
    there = [{ key: { expiresAt: 1 } }];
    const again = freshRun();
    await again.startIndexes();
    assert.equal(again.indexStatus(), 'ready');
    assert.ok(made.includes(SiteActivity + ' expiresAt'));
});

test('one failed index logs only its model and fields and does not block later indexes', async t => {
    const run = freshRun();
    t.mock.method(mongoose.Collection.prototype, 'createIndex', async () => {});
    const warnings = t.mock.method(console, 'warn', () => {});
    const claim = require('../lib/models/RewardClaim');
    const made = [];
    t.mock.method(claim.collection, 'createIndex', async fields => {
        if (fields.claimKey) throw new Error('duplicate private value');
        made.push(fields);
    });
    await run.startIndexes();
    assert.equal(run.indexStatus(), 'missing');
    assert.deepEqual(warnings.mock.calls.map(c => c.arguments), [['[indexes] RewardClaim claimKey']]);
    assert.ok(made.some(fields => fields.userId));
    assert.equal(run.indexUnconfirmed(claim), true);
    assert.equal(run.indexUnconfirmed(require('../lib/models/User')), false);
});

test('writers share a single three second limit while the build continues', async t => {
    const run = freshRun();
    t.mock.method(mongoose.Collection.prototype, 'createIndex', async () => {});
    const claim = require('../lib/models/RewardClaim');
    const resume = Promise.withResolvers();
    t.mock.method(claim, 'createIndexes', () => resume.promise);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const done = run.startIndexes();
    let passed = 0;
    const write = () => run.waitForIndexes(claim).then(() => passed++);
    const first = write();
    t.mock.timers.tick(2999);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(passed, 0);
    const second = write();
    t.mock.timers.tick(1);
    await Promise.all([first, second, write()]);
    assert.equal(passed, 3);
    assert.equal(run.indexUnconfirmed(claim), true);
    resume.resolve();
    await done;
    assert.equal(run.indexStatus(), 'ready');
});

test('the startup pass never reconciles or removes existing indexes', () => {
    for (const file of ['indexes', 'mongodb']) {
        const code = fs.readFileSync(require.resolve('../lib/' + file), 'utf8');
        assert.ok(!code.includes('sync' + 'Indexes'));
        assert.doesNotMatch(code, /dropIndex|deleteMany|updateOne/);
    }
});
