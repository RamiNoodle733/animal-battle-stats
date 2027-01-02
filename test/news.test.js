'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { roots, activity, descendants, discussion } = require('../lib/threads');
const Notice = require('../lib/models/Notice');
const User = require('../lib/models/User');
const { LINES, tell, recipients, unseen, openNews } = require('../lib/news');

test('a line for everybody shows once to each account that was there, and lines on file are whole', async t => {
    for (const { at, words, href } of LINES) {
        assert.ok(at.getTime() > 0 && /^\/[\w#/-]*$/.test(href), words);
        if (href === '/rare-spawn' && words.startsWith('Rare Spawn is now ')) {
            const { NAME, OPEN } = require('../astro/src/lib/heard.mjs');
            assert.ok(OPEN);
            assert.equal(words, 'Rare Spawn is now ' + NAME + '. Every answer drives you down one long road, from the farm to the middle of nowhere. The questions are getting easier too.');
        } else assert.ok(words.length < 90, words);
    }
    const now = Date.UTC(2026, 11, 29);
    t.mock.method(Date, 'now', () => now);
    t.after(() => LINES.splice(LINES.findIndex(line => line.words === 'test'), 1));
    LINES.push({ at: new Date(now - 1000), words: 'test', href: '/rewards' });
    t.mock.method(Notice, 'countDocuments', async () => 2);
    t.mock.method(Notice, 'find', () => ({ sort() { return this; }, limit: () => ({ lean: async () => [] }) }));
    t.mock.method(Notice, 'updateMany', async () => {});
    const saves = [];
    t.mock.method(User, 'updateOne', async (query, change) => saves.push(change.$set.newsAt.getTime()));
    const old = { _id: id(), createdAt: new Date(now - 9e8) };
    const fresh = { _id: id(), createdAt: new Date(now - 500) };
    const before = LINES.filter(line => line.at >= old.createdAt && line.at <= now).length;
    assert.equal(await unseen(old), 2 + before);
    assert.equal(await unseen(fresh), 2);
    const row = (await openNews(old)).find(line => line.words === 'test');
    assert.deepEqual([row.kind, row.href, row.unseen], ['line', '/rewards', true]);
    assert.deepEqual(saves, [now]);
    old.newsAt = new Date(now);
    assert.equal(await unseen(old), 2);
    assert.equal((await openNews(old)).find(line => line.words === 'test').unseen, false);
    assert.deepEqual(saves, [now]);
    assert.ok(!(await openNews(fresh)).some(line => line.words === 'test'));
});

test('both models stamp new roots at creation and leave replies unstamped', async t => {
    for (const Model of [require('../lib/models/Comment'), require('../lib/models/ChatMessage')]) {
        t.mock.method(Model.collection, 'insertOne', async doc => ({ insertedId: doc._id }));
        const data = { content: 'Test', targetType: 'animal', authorId: id(), authorUsername: 'Player' };
        const root = await Model.create(data);
        const child = await Model.create({ ...data, parentId: root._id });
        assert.equal(root.lastActivityAt.getTime(), root.createdAt.getTime());
        assert.equal(child.lastActivityAt, undefined);
    }
});

const id = () => new mongoose.Types.ObjectId();
const a = id(), b = id(), c = id();
const post = (authorId, days, parentId = null) => ({
    _id: id(), authorId, parentId, createdAt: new Date(Date.UTC(2026, 10, 1 + days))
});

test('a 41 day old comment rises once per change of writer, and falls after hiding or deleting the reply', async () => {
    const old = post(a, 0), recent = post(b, 40);
    const first = post(b, 41, old._id);
    const second = post(b, 42, first._id);
    const third = post(c, 43, second._id);
    assert.equal(activity(old, [post(a, 42)]), old.createdAt);
    assert.equal(activity(old, [second, first]), first.createdAt);
    assert.equal(activity(old, [first, third, second]), third.createdAt);
    const rows = [old, recent, first, second, third];
    const Model = { find(query) {
        const result = query.parentId
            ? rows.filter(r => query.parentId.$in.includes(r.parentId) && r.isHidden !== query.isHidden.$ne)
            : rows.filter(r => !r.parentId && Boolean(r.lastActivityAt) === query.lastActivityAt.$exists);
        return { sort() { return this; }, limit() { return this; }, lean: async () => result };
    } };
    const order = async () => (await roots(Model, {}, { limit: 2 })).map(row => row._id);
    assert.deepEqual(await order(), [recent._id, old._id]);
    old.lastActivityAt = activity(old, [first]);
    assert.deepEqual(await order(), [old._id, recent._id]);
    assert.equal((await roots(Model, {}, { skip: 1, limit: 1 }))[0], recent);
    first.isHidden = true;
    old.lastActivityAt = activity(old, await descendants(Model, [old._id]));
    assert.deepEqual(await order(), [recent._id, old._id]);
    rows.splice(2, 1);
    assert.equal(activity(old, await descendants(Model, [old._id])), old.createdAt);
});

test('one reply per distinct recipient, no self notice, no anonymous sender even in storage', async t => {
    const root = post(a, 1), parent = post(b, 2), reply = post(c, 3);
    assert.equal(recipients(reply, root, root).length, 1);
    assert.deepEqual(recipients(post(a), parent, root).map(r => r.to), [b]);
    assert.deepEqual(recipients(post(a), root, root), []);
    const stored = new Map();
    t.mock.method(Notice, 'updateOne', async (filter, update) => stored.set(filter._id, update.$setOnInsert));
    reply.isAnonymous = true;
    reply.authorUsername = 'PrivateAlias';
    for (let i = 0; i < 2; i++) await tell('reply', { root, parent, post: reply });
    assert.equal(stored.size, 2);
    assert.deepEqual([...stored.values()].map(row => [row.to, row.inThread, row.from]), [[b, false, null], [a, true, null]]);
    for (const row of stored.values()) {
        assert.ok(!JSON.stringify(row).includes(String(c)));
        assert.match(row.href, new RegExp('reply=' + reply._id));
    }
    const Model = { find: () => ({ sort() { return this; }, limit() { return this; }, lean: async () => [] }) };
    const data = await discussion(Model, [reply], null);
    assert.equal(data[0].authorUsername, 'Somebody');
    assert.doesNotMatch(JSON.stringify(data), /PrivateAlias/);
});

test('a direct link retains its whole path even beyond the normal depth limit', async () => {
    const rows = [post(a, 1)];
    for (let i = 2; i < 25; i++) rows.push(post(b, i, rows.at(-1)._id));
    const Model = { find: query => ({
        sort() { return this; }, limit() { return this; },
        lean: async () => rows.filter(row => query.parentId.$in.includes(row.parentId))
    }) };
    rows.forEach(row => { row.isAnonymous = true; });
    const page = { path: rows.slice().reverse() };
    let [node] = await discussion(Model, [rows[0]], null, page);
    assert.equal(page.truncated, true);
    assert.equal(node.replyCount, rows.length - 1);
    while (node.replies.length) node = node.replies[0];
    assert.equal(node._id, rows.at(-1)._id);
});

test('news only reads and clears the authenticated account, preserving this visit and limiting to 50', async t => {
    // This case checks personal replies only. Announcements have their own test above.
    const announcements = LINES.splice(0);
    t.after(() => LINES.push(...announcements));
    process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
    const { signToken } = require('../lib/auth');
    const db = require.resolve('../lib/mongodb');
    const saved = require.cache[db];
    require.cache[db] = { loaded: true, exports: { connectToDatabase: async () => {} } };
    t.after(() => { if (saved) require.cache[db] = saved; else delete require.cache[db]; });
    const handler = require('../api/auth');
    const rows = Array.from({ length: 52 }, (_, i) => ({
        to: i ? a : b, kind: 'reply', from: null, createdAt: new Date(i), seenAt: null
    }));
    const matching = query => rows.filter(row => String(row.to) === String(query.to) && (!query.createdAt || row.createdAt <= query.createdAt.$lte));
    t.mock.method(User, 'findById', async value => String(value) === String(a) ? { _id: a } : null);
    t.mock.method(Notice, 'find', query => ({
        sort(order) { assert.equal(order.createdAt, -1); return this; },
        limit(n) { assert.equal(n, 50); return { lean: async () => matching(query).reverse().slice(0, n) }; }
    }));
    t.mock.method(Notice, 'countDocuments', async query => matching(query).filter(row => !row.seenAt).length);
    t.mock.method(Notice, 'updateMany', async (query, change) => matching(query).forEach(row => Object.assign(row, change.$set)));
    const res = { getHeader() {}, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    const token = signToken({ userId: String(a), username: 'PlayerA' });
    const req = { method: 'POST', headers: {}, query: { action: 'news', to: String(b) }, body: { userId: String(b) } };
    await handler(req, res);
    assert.equal(res.code, 401);
    assert.equal(await unseen({ _id: a }), 51);
    req.headers.authorization = 'Bearer ' + token;
    await handler(req, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.data.length, 50);
    assert.ok(res.body.data.every(row => row.unseen && row.person.authorUsername === 'Somebody'));
    assert.equal(await unseen({ _id: a }), 0);
    assert.equal(await unseen({ _id: b }), 1);
    assert.ok((await openNews({ _id: a })).every(row => !row.unseen));
    req.query.action = 'reported';
    req.method = 'GET';
    await handler(req, res);
    assert.equal(res.code, 403);
});

test('a failed notice is contained and a weekly pass uses one indexed interval with a daily key', async t => {
    t.mock.method(console, 'warn', () => {});
    t.mock.method(Notice, 'updateOne', async () => { throw new Error('offline'); });
    await tell('guess', { to: a, day: 5 });
    const queries = [];
    t.mock.method(User, 'aggregate', query => { queries.push(query); return { option: async () => {} }; });
    for (const xp of [50, 100, 125]) await tell('passed', { from: a, previous: 90, week: { n: 1, xp } });
    assert.equal(queries.length, 1);
    assert.deepEqual(queries[0][0].$match['week.xp'], { $gte: 100, $lt: 125 });
    assert.equal(queries[0].at(-1).$merge.whenMatched, 'keepExisting');
    assert.match(queries[0][1].$project._id.$concat[0], /^passed:\d+:$/);
});

test('report updates reject duplicates, exclude guests and hide after three new accounts since Keep', async t => {
    const Comment = require('../lib/models/Comment');
    const Bucket = require('../lib/models/RateLimitBucket');
    const { handle } = require('../lib/reports');
    const owner = { _id: id() };
    const target = { _id: id(), reports: { accounts: [], reviewed: 0 }, isHidden: false };
    const prior = process.env.ABS_OWNER_USER_IDS;
    process.env.ABS_OWNER_USER_IDS = String(owner._id);
    t.after(() => {
        if (prior) process.env.ABS_OWNER_USER_IDS = prior;
        else delete process.env.ABS_OWNER_USER_IDS;
    });
    t.mock.method(Bucket.collection, 'findOneAndUpdate', async (_, pipeline) => {
        assert.equal(pipeline[1].$set.allowed.$lt[1], 3);
        return { allowed: true };
    });
    t.mock.method(User, 'find', () => ({ select() { return this; }, lean: async () => [owner] }));
    t.mock.method(Comment, 'find', () => ({ lean: async () => [] }));
    t.mock.method(Comment, 'findOne', () => ({ lean: async () => target }));
    t.mock.method(Comment, 'updateOne', async () => ({ matchedCount: 1 }));
    t.mock.method(Notice, 'deleteMany', async () => {});
    const notices = [];
    t.mock.method(Notice, 'updateOne', async (_, update) => notices.push(update.$setOnInsert));
    // Inspect the actual atomic commands sent through Mongoose, applying the account boundary in memory.
    t.mock.method(Comment.collection, 'findOneAndUpdate', async (query, pipeline) => {
        const change = pipeline[0].$set;
        if (query.$expr) {
            const [index, reviewed] = query.$expr.$gte;
            const [, who] = index.$indexOfArray;
            assert.equal(reviewed.$ifNull[0], '$reports.reviewed');
            assert.equal(String(change['reports.accounts'].$filter.cond.$ne[1]), String(who));
            const at = target.reports.accounts.indexOf(String(who));
            if (at < target.reports.reviewed || !target.reports.pending) return null;
            const prior = { ...target };
            target.reports.accounts.splice(at, 1);
            const after = pipeline[1].$set;
            const pending = target.reports.accounts.length - target.reports.reviewed;
            assert.deepEqual(after.isHidden.$or[0], { $and: ['$reports.contact', { $not: ['$reports.kept'] }] });
            target.isHidden = pending >= after.isHidden.$or[1].$gte[1];
            target.reports.pending = pending > after['reports.pending'].$or[1].$gt[1] || target.reports.guests > 0;
            return prior;
        }
        if (query['reports.pending']) {
            target.reports.pending = false;
            target.reports.guests = 0;
            assert.deepEqual(change['reports.reviewed'].$size.$ifNull[0], '$reports.accounts');
            target.reports.reviewed = target.reports.accounts.length;
            target.isHidden = change.isHidden;
        } else {
            const added = change['reports.accounts']?.$concatArrays[1][0];
            if (added) {
                assert.equal(String(query['reports.accounts'].$ne), String(added));
                if (target.reports.accounts.includes(String(added))) return null;
                target.reports.accounts.push(String(added));
            } else {
                assert.ok(change['reports.guests']);
                target.reports.guests = (target.reports.guests || 0) + 1;
            }
            target.reports.pending = true;
            const [sum, threshold] = pipeline[1].$set.isHidden.$gte;
            const [difference, guests] = sum.$add;
            // Guests only count toward hiding a comment under a game.
            assert.deepEqual(guests.$cond, [{ $eq: ['$targetType', 'game'] }, { $ifNull: ['$reports.guests', 0] }, 0]);
            assert.deepEqual(difference.$subtract, [
                { $size: { $ifNull: ['$reports.accounts', []] } }, { $ifNull: ['$reports.reviewed', 0] }
            ]);
            target.isHidden = target.reports.accounts.length - target.reports.reviewed >= threshold;
        }
        return target;
    });
    const act = async (actor, action = 'report', status = 200) => {
        const res = { status(code) { this.code = code; return this; }, json() {} };
        await handle({ method: 'POST', query: { action }, body: {
            type: 'comment', id: String(target._id), decision: 'keep'
        } }, res, actor);
        assert.equal(res.code, status);
    };
    for (const user of [a, a, a, b]) await act({ _id: user });
    await act(null);
    assert.equal(target.isHidden, false);
    await act({ _id: c });
    assert.equal(target.isHidden, true);
    assert.equal(notices.length, 4);
    assert.ok(notices.every(row => !row.from && row.kind === 'report'));
    await act({ _id: id() }, 'unreport', 409);
    assert.equal(target.isHidden, true);
    await act({ _id: c }, 'unreport');
    assert.equal(target.isHidden, false);
    assert.deepEqual(target.reports.accounts, [String(a), String(b)]);
    assert.equal(target.reports.pending, true);
    await act({ _id: c });
    await act(owner, 'review');
    const next = id();
    await act({ _id: next });
    await act({ _id: a }, 'unreport', 409);
    await act({ _id: next }, 'unreport');
    assert.equal(target.reports.pending, false);
    for (const user of [a, b, c, id(), id()]) await act({ _id: user });
    assert.equal(target.isHidden, false);
    await act({ _id: id() });
    assert.equal(target.isHidden, true);
});

test('a guest can withdraw only the pending report made in this session on this post', async t => {
    const Chat = require('../lib/models/ChatMessage');
    const Bucket = require('../lib/models/RateLimitBucket');
    const { handle } = require('../lib/reports');
    const { reportSession, serializeCommunityItem } = require('../lib/community-serializer');
    const row = { _id: id(), reports: { pending: false, guests: 1, guestMarks: [] } };
    t.mock.method(Bucket.collection, 'findOneAndUpdate', async () => ({ allowed: true }));
    t.mock.method(User, 'find', () => ({ select() { return this; }, lean: async () => [] }));
    t.mock.method(Chat.collection, 'findOneAndUpdate', async (query, stages) => {
        assert.deepEqual(query.isDeleted, { $ne: true });
        const change = stages[0].$set;
        if (query['reports.pending']) {
            const mark = query['reports.guestMarks'];
            assert.equal(change['reports.guestMarks'].$filter.cond.$ne[1], mark);
            assert.equal(change['reports.accounts'], undefined);
            if (!row.reports.guestMarks.includes(mark)) return null;
            row.reports.guestMarks = row.reports.guestMarks.filter(value => value !== mark);
            row.reports.guests -= change['reports.guests'].$subtract[1];
        } else {
            const mark = change['reports.guestMarks'].$concatArrays[1][0];
            assert.equal(query['reports.guestMarks'].$ne, mark);
            row.reports.guestMarks.push(mark);
            row.reports.pending = true;
            row.reports.guests++;
        }
        return row;
    });
    const send = async (action, cookie) => {
        const req = { method: 'POST', query: { action }, headers: { cookie }, body: { type: 'chat', id: String(row._id) } };
        const res = { status(code) { this.code = code; return this; }, setHeader(_, value) { this.cookie = value.split(';')[0]; }, json() {} };
        await handle(req, res, null);
        return res;
    };
    const { cookie } = await send('report');
    const session = reportSession({ headers: { cookie } });
    assert.equal(serializeCommunityItem(row, { session }).reportedByMe, true);
    assert.equal((await send('unreport', 'absReport=' + '0'.repeat(36))).code, 409);
    assert.equal(row.reports.guests, 2);
    assert.equal((await send('unreport', cookie)).code, 200);
    assert.equal(row.reports.guests, 1);
    assert.equal(serializeCommunityItem(row, { session }).reportedByMe, false);
    assert.equal((await send('unreport', cookie)).code, 409);
});

test('the owner’s own report puts a post on the list but never counts toward hiding it', async t => {
    const Comment = require('../lib/models/Comment');
    const Bucket = require('../lib/models/RateLimitBucket');
    const { handle } = require('../lib/reports');
    const { serializeCommunityItem } = require('../lib/community-serializer');
    const owner = { _id: id() };
    const before = process.env.ABS_OWNER_USER_IDS;
    process.env.ABS_OWNER_USER_IDS = String(owner._id);
    t.after(() => { if (before === undefined) delete process.env.ABS_OWNER_USER_IDS; else process.env.ABS_OWNER_USER_IDS = before; });
    const row = { _id: id(), reports: { pending: true, guestMarks: [] } };
    let change;
    t.mock.method(Bucket.collection, 'findOneAndUpdate', async () => ({ allowed: true }));
    t.mock.method(User, 'find', () => ({ select() { return this; }, lean: async () => [] }));
    t.mock.method(Comment.collection, 'findOneAndUpdate', async (query, stages) => {
        change = stages[0].$set;
        return row;
    });
    const res = { status(code) { this.code = code; return this; }, setHeader() { assert.fail('the owner needs no cookie'); }, json() {} };
    await handle({ method: 'POST', query: { action: 'report' }, headers: {}, body: { type: 'comment', id: String(row._id) } }, res, owner);
    assert.equal(res.code, 200);
    assert.equal(change['reports.accounts'], undefined);
    row.reports.guestMarks.push(change['reports.guestMarks'].$concatArrays[1][0]);
    assert.equal(serializeCommunityItem(row, { viewerId: String(owner._id) }).reportedByMe, true);
    assert.equal(serializeCommunityItem(row, { viewerId: String(id()) }).reportedByMe, false);
});
