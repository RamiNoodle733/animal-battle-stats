'use strict';

// Run against a fresh local database ending in -test. Leave the rows for inspection.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?|$)/.test(uri)) {
    throw new Error('Use a fresh local database ending in -test.');
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const Comment = require('../lib/models/Comment');
const Chat = require('../lib/models/ChatMessage');
const Setting = require('../lib/models/SiteSetting');
const Notice = require('../lib/models/Notice');
const Activity = require('../lib/models/SiteActivity');
const Bucket = require('../lib/models/RateLimitBucket');
const reports = require('../lib/reports');
const { postWarning } = require('../astro/src/lib/contact.mjs');

function response() {
    return {
        setHeader() {}, getHeader() {},
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const Model of [Comment, Chat, Setting, Notice, Activity, Bucket]) {
        assert.equal(await Model.collection.countDocuments(), 0);
    }
    const owner = { _id: new mongoose.Types.ObjectId() };
    process.env.ABS_OWNER_USER_IDS = String(owner._id);
    const author = { authorId: owner._id, authorUsername: 'HeronFan', isAnonymous: true };
    const body = { targetType: 'animal', animalName: 'African Lion', content: '555-0143' };
    const res = response();
    const session = require('../lib/auth').signToken({ userId: String(owner._id), username: author.authorUsername });
    await require('../api/comments')({ method: 'POST', headers: { authorization: 'Bearer ' + session }, query: {}, body }, res);
    assert.equal(res.code, 400);
    assert.equal(res.body.error, postWarning);
    for (const Model of [Comment, Activity, Bucket]) assert.equal(await Model.collection.countDocuments(), 0);

    const root = await Comment.create({ ...author, ...body, content: 'the goose wins' });
    const reply = await Comment.create({ ...author, ...body, parentId: root._id });
    const message = await Chat.create({ ...author, content: 'fin@example.com' });
    await reports.contactBatch(1);
    const read = async () => (await Setting.findById('contact-posts').lean()).value;
    assert.equal((await read()).after, String(root._id));
    for (let n = 0; n < 8 && !await reports.contactBatch(1); n++) { /* one batch at a time */ }
    const state = await read();
    assert.ok(state.done);
    assert.equal(state.hidden, 2);
    assert.equal((await Comment.findById(root._id)).isHidden, false);
    assert.equal((await Comment.findById(reply._id)).isHidden, true);
    assert.equal((await Chat.findById(message._id)).isHidden, true);
    assert.equal(await Notice.countDocuments(), 0);
    const queue = response();
    await reports.handle({ method: 'GET', query: { action: 'reported' } }, queue, owner);
    assert.equal(queue.body.contactHidden, 2);
    assert.equal(queue.body.data.length, 2);
    assert.ok(queue.body.data.every(row => row.reason === 'May hold contact details'));
    await reports.handle({ method: 'POST', query: { action: 'review' },
        body: { id: reply._id, type: 'comment', decision: 'keep' } }, response(), owner);
    await reports.contactBatch();
    assert.deepEqual(await read(), state);
    assert.equal((await Comment.findById(reply._id)).isHidden, false);
    assert.equal(await Notice.countDocuments(), 0);
    console.log('Refusal, restart, review and final count passed.');
}
run().catch(() => {
    console.error('Contact proof failed. Check the fresh test database and assertions.');
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
