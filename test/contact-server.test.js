'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { nameWarning, postWarning } = require('../astro/src/lib/contact.mjs');
const { publicName, validatePublicName } = require('../lib/moderation');

function response() {
    return {
        setHeader() {}, getHeader() {},
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

test('refused writes never reach storage, event logs, limits or points', async t => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const calls = [];
    const watch = (file, exports) => {
        const key = require.resolve(file);
        const before = require.cache[key];
        require.cache[key] = { id: key, filename: key, loaded: true, exports };
        t.after(() => { if (before) require.cache[key] = before; else delete require.cache[key]; });
    };
    const fail = () => { calls.push('side effect'); throw new Error('Unexpected write'); };
    watch('../lib/mongodb', { connectToDatabase: fail });
    watch('../lib/distributed-rate-limit', { consumeRateLimit: fail, enforceRateLimit: fail });
    watch('../lib/site-events', { ...require('../lib/site-events'), recordSiteEvent: fail });
    for (const name of ['Comment', 'ChatMessage', 'SiteActivity', 'RateLimitBucket', 'User', 'League', 'LeagueMember', 'OwnRound']) {
        const { collection } = require('../lib/models/' + name);
        for (const method of ['insertOne', 'updateOne', 'findOneAndUpdate']) t.mock.method(collection, method, fail);
    }
    const headers = { origin: 'https://animalbattlestats.com', authorization: 'Bearer ' + require('../lib/auth').signToken({ userId: '1'.repeat(24), username: 'SwiftGoose' }) };
    for (const endpoint of ['comments', 'chat']) {
        const handler = require('../api/' + endpoint);
        for (const body of [{ content: '555-0138' }, { content: 'dm me', parentId: '1'.repeat(24), isAnonymous: true }]) {
            const res = response();
            await handler({ method: 'POST', headers, body, query: {} }, res);
            assert.equal(res.code, 400);
            assert.equal(res.body.error, postWarning);
        }
    }
    const auth = require('../api/auth');
    for (const [action, body] of [
        ['league', { do: 'start', title: 'snap_finch22', name: 'Goose' }],
        ['league', { do: 'join', name: '555-0139' }],
        ['own-round', { do: 'make', name: 'insta.finch' }],
        ['own-round', { do: 'name', name: 'dc: fin' }],
        ['profile', { displayName: 'fin@example.com' }], ['profile', { username: '5550140' }],
        ['signup', { username: 'snap_finch22' }]
    ]) {
        const res = response();
        await auth({ method: 'POST', headers, body, query: { action } }, res);
        assert.equal(res.code, 400);
        assert.equal(res.body.error, nameWarning);
    }
    assert.deepEqual(calls, []);
});

test('old names stay private and can be replaced', () => {
    const user = { _id: '1'.repeat(24), username: 'snap_finch22' };
    assert.equal(validatePublicName(user.username).error, nameWarning);
    assert.equal(publicName(user), 'Player 1111');
    assert.equal(user.username, 'snap_finch22');
    assert.equal(publicName({ ...user, username: 'SwiftGoose' }), 'SwiftGoose');
    const linked = { roblox: { userId: '1', showPublic: true, username: user.username } };
    assert.equal(require('../lib/roblox-sync').publicRoblox(linked).account, null);
    assert.throws(() => require('../lib/leagues').cleanName(user.username, 20), { message: nameWarning });
});

test('a typed party answer is refused before lookup or counting', async () => {
    const { Party } = await import('../edge/party-room.mjs');
    const replies = [];
    const line = { deserializeAttachment: () => ({ id: 'a' }), send: json => replies.push(JSON.parse(json)) };
    const room = { room: {}, lines: new Map([['a', line]]), tooMuch: assert.fail, answer: assert.fail };
    await Party.prototype.webSocketMessage.call(room, line, JSON.stringify({ t: 'say', n: 1, text: '555-0144' }));
    assert.deepEqual(replies, [{ t: 'no', n: 1, is: 'contact', error: nameWarning }]);
});

test('a stopped scan resumes, counts a hide once, honors Keep and never starts over', async t => {
    const Comment = require('../lib/models/Comment');
    const Chat = require('../lib/models/ChatMessage');
    const Setting = require('../lib/models/SiteSetting');
    const Notice = require('../lib/models/Notice');
    const { contactBatch, handle } = require('../lib/reports');
    const id = n => String(n).padStart(24, '0');
    const owner = { _id: id(7) };
    process.env.ABS_OWNER_USER_IDS = owner._id;
    const comments = [{ _id: id(1), content: '555-0141' }, { _id: id(2), content: 'good game' },
        { _id: id(3), parentId: id(2), content: 'my snap is fin' }];
    const chat = [{ _id: id(4), content: 'im 12' }, { _id: id(5), content: 'dm me', reports: { kept: true } }];
    let state, reads = 0, stopped = false;
    t.mock.method(Setting, 'findById', () => ({ lean: () => state && { value: state } }));
    t.mock.method(Setting, 'updateOne', async (filter, update) => {
        if (!stopped) { stopped = true; throw new Error('stop'); }
        state = update.$set.value;
    });
    const removed = [];
    t.mock.method(Notice, 'deleteMany', async query => removed.push(...query.post.$in));
    t.mock.method(Notice, 'create', assert.fail);
    for (const [model, rows] of [[Comment, comments], [Chat, chat]]) {
        t.mock.method(model, 'findOne', () => ({ lean: () => null }));
        t.mock.method(model, 'find', filter => {
            if (filter.parentId) return { lean: () => [] };
            reads++;
            return {
                select() { return this; }, sort() { return this; }, limit(n) { this.n = n; return this; },
                lean() { return rows.filter(row => !filter._id || row._id > filter._id.$gt).slice(0, this.n); }
            };
        });
        t.mock.method(model, 'findOneAndUpdate', (filter, update) => ({ lean() {
            const row = rows.find(item => item._id === filter._id);
            const fields = (Array.isArray(update) ? update[0] : update).$set;
            row.isHidden = fields.isHidden;
            row.reports ||= {};
            for (const key of ['contact', 'pending', 'kept']) {
                if ('reports.' + key in fields) row.reports[key] = fields['reports.' + key];
            }
            return row;
        } }));
    }
    await assert.rejects(contactBatch(1), /stop/);
    assert.ok(comments[0].isHidden && comments[0].reports.pending);
    const res = response();
    await handle({ method: 'POST', query: { action: 'review' }, body: { id: id(1), decision: 'keep', type: 'comment' } }, res, owner);
    assert.equal(res.code, 200);
    await contactBatch(1);
    assert.equal(state.after, id(1));
    assert.equal(state.hidden, 1);
    for (let i = 0; i < 8 && !state.done; i++) await contactBatch(1);
    assert.ok(state.done);
    assert.equal(state.hidden, 3);
    assert.deepEqual(removed, [id(1), id(3), id(4)]);
    assert.ok(!comments[0].isHidden && !comments[1].isHidden && !chat[1].isHidden);
    assert.ok(comments[2].isHidden && chat[0].reports.pending);
    const done = reads;
    assert.equal(await contactBatch(), true);
    assert.equal(reads, done);
});
