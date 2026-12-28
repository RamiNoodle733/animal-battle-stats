'use strict';

// node scripts/news.proof.cjs "mongodb://127.0.0.1:27017/abs-news-test?replicaSet=rs"
// Use a fresh local replica set database. This leaves the test records for inspection.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const http = require('node:http');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Use a local replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const Comment = require('../lib/models/Comment');
const Chat = require('../lib/models/ChatMessage');
const Notice = require('../lib/models/Notice');
const { deleteAccount } = require('../lib/account-deletion');
const { backfill } = require('./backfill-thread-activity.cjs');
const { tell } = require('../lib/news');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { weekOf, weekStart } = require('../astro/src/lib/week.mjs');
const { nextOpponent } = require('../lib/next-opponent.mjs');
const { signGuess } = require('../lib/next-guess');
const { claimNext } = require('../lib/rewards');

const server = http.createServer(handle);
let origin, step = 'connection';
const realNow = Date.now;
async function ask(path, actor, body, status = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + '/api/' + path, {
        method, headers: { Origin: origin, 'Content-Type': 'application/json',
            ...(actor && { Authorization: 'Bearer ' + actor.token }) },
        body: JSON.stringify(body)
    });
    assert.equal(response.status, status);
    return (await response.json()).data;
}
const signup = () => ask('auth?action=signup', null, {
    username: 'Bell' + letters(5), password: randomBytes(16).toString('hex')
}, 201);
const open = (actor, body = {}) => ask('auth?action=news', actor, body);
const badge = async actor => (await ask('auth?action=me', actor)).user.unseen;
const submit = (actor, parentId, isAnonymous = false) => ask('comments', actor, {
    content: 'What about the difference in size?', targetType: 'animal', animalName: 'African Lion', parentId, isAnonymous
}, 201);
const read = async id => (await Comment.findById(id).lean()).lastActivityAt.getTime();
const oid = actor => new mongoose.Types.ObjectId(actor.user.id);

async function run() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    assert.equal(await User.countDocuments(), 0);
    for (const model of [User, Comment, Chat, Notice]) await model.init();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.SITE_ORIGIN = origin;
    let now = Math.max(realNow(), weekStart(1) + 3600000);
    Date.now = () => now;
    step = 'signups';
    const owner = await signup(), a = await signup(), b = await signup(), c = await signup(), d = await signup();
    process.env.ABS_OWNER_USER_IDS = owner.user.id;
    step = 'old roots and ordering';
    const old = await submit(a), recent = await submit(b);
    const age = new Date(now - 41 * 86400000);
    await Comment.collection.updateOne({ _id: new mongoose.Types.ObjectId(old._id) }, {
        $set: { createdAt: age }, $unset: { lastActivityAt: '' }
    });
    const feed = () => ask('chat?feed=true&limit=2');
    assert.deepEqual((await feed()).map(r => r._id), [recent._id, old._id]);
    now += 1000;
    const first = await submit(b, old._id, true);
    const lifted = await read(old._id);
    assert.equal(lifted, Date.parse(first.createdAt));
    assert.equal((await feed())[0]._id, old._id);
    assert.equal((await ask('comments?animalName=African%20Lion&limit=1'))[0]._id, old._id);
    now += 1000;
    const second = await submit(b, first._id);
    assert.equal(await read(old._id), lifted);
    assert.equal(await badge(a), 2);
    assert.equal(await badge(b), 0);
    step = 'anonymous reply, scope and reset';
    const thread = await ask('comments?thread=' + first._id);
    assert.equal(thread[0].replies[0].authorUsername, 'Somebody');
    assert.equal(thread[0].replies[0].replies[0].parentUsername, 'Somebody');
    for (const row of [first, thread[0].replies[0]]) {
        assert.equal(row.profileUrl, null);
        assert.equal(row.profileAnimal, null);
    }
    await open(b, { to: a.user.id });
    assert.equal(await badge(a), 2);
    const visit = await open(a);
    assert.ok(visit.every(r => r.unseen));
    for (const post of [first, second]) assert.equal(visit.find(r => r.href.endsWith(post._id)).said, post.content);
    const anonymous = visit.find(r => r.href.endsWith(first._id));
    assert.equal(anonymous.person.authorUsername, 'Somebody');
    assert.ok(!JSON.stringify(anonymous).includes(b.user.username));
    assert.equal(await badge(a), 0);
    assert.ok((await open(a)).every(r => !r.unseen));
    now += 1000;
    const nested = await submit(c, second._id);
    assert.equal(await badge(a), 1);
    assert.equal(await badge(b), 1);
    assert.equal(await badge(c), 0);
    assert.ok((await open(a))[0].inThread);
    assert.equal((await open(b))[0].inThread, false);
    await ask('comments?id=' + nested._id, c, undefined, 200, 'DELETE');
    assert.equal(await read(old._id), lifted);
    assert.equal(await Notice.countDocuments({ post: nested._id }), 0);

    step = 'distinct reports, automatic hide and Keep';
    const report = (actor, status) => ask('auth?action=report', actor, { type: 'comment', id: first._id }, status);
    const decide = decision => ask('auth?action=review', owner, { type: 'comment', id: first._id, decision });
    for (let i = 0; i < 3; i++) await report(c);
    await report(c, 429);
    await report(null);
    await report(d);
    assert.equal(await read(old._id), lifted);
    await report(a);
    assert.equal(await badge(owner), 4);
    assert.equal(await read(old._id), age.getTime());
    assert.equal(await badge(a), 0);
    await ask('comments?thread=' + second._id, null, undefined, 404);
    await ask('auth?action=reported', a, undefined, 403);
    const queue = await ask('auth?action=reported', owner);
    assert.equal(queue[0].count, 4);
    assert.equal(queue[0].writer, 'Somebody');
    await decide('keep');
    now += 601000;
    for (const actor of [a, c, d]) await report(actor);
    assert.equal(await read(old._id), lifted);
    assert.equal((await ask('auth?action=reported', owner)).length, 0);
    await report(null);
    await decide('hide');
    assert.equal(await read(old._id), age.getTime());

    step = 'idempotent backfill, including chat';
    const chat = await ask('chat', a, { content: 'How fast is it?' }, 201);
    const answer = await ask('chat', b, { content: 'Which distance?', parentId: chat._id }, 201);
    await Chat.collection.updateOne({ _id: new mongoose.Types.ObjectId(chat._id) }, { $unset: { lastActivityAt: '' } });
    await backfill(Chat);
    const before = await Chat.findById(chat._id).lean();
    assert.equal(before.lastActivityAt.getTime(), Date.parse(answer.createdAt));
    await backfill(Chat);
    assert.deepEqual(await Chat.findById(chat._id).lean(), before);
    assert.equal((await ask('chat?thread=' + answer._id))[0]._id, chat._id);
    await ask('chat?messageId=' + answer._id, b, undefined, 200, 'DELETE');
    assert.equal((await Chat.findById(chat._id)).lastActivityAt.getTime(), Date.parse(chat.createdAt));
    step = 'agreements, pass and correct guess';
    for (const actor of [a, c, d]) await ask('comments?id=' + recent._id, actor, { action: 'upvote' }, 200, 'PATCH');
    const agrees = (await open(b)).filter(row => row.kind === 'agree');
    assert.equal(agrees.length, 1);
    assert.equal(agrees[0].count, 3);
    const n = weekOf(now);
    for (const [actor, xp] of [[a, 100], [b, 105], [c, 99]]) {
        await User.updateOne({ _id: actor.user.id }, { $set: { week: { n, xp, at: new Date(now) } } });
    }
    for (let i = 0; i < 2; i++) await tell('passed', { from: oid(b), previous: 95, week: { n, xp: 105 }, now });
    const passes = (await open(a)).filter(r => r.kind === 'passed');
    assert.equal(passes.length, 1);
    assert.equal(passes[0].place, 2);
    assert.ok(!(await open(c)).some(r => r.kind === 'passed'));
    const day = dayNumber(now);
    const pick = { day, animal: nextOpponent(day).slug };
    for (let i = 0; i < 2; i++) await claimNext(d.user.id, [{ ...pick, receipt: signGuess(pick) }], now);
    assert.equal((await open(d)).filter(r => r.kind === 'guess').length, 1);
    step = 'account deletion';
    await deleteAccount(b.user.id);
    assert.equal(await Notice.countDocuments({ $or: [{ to: oid(b) }, { from: oid(b) }] }), 0);
    assert.equal((await open(a)).find(row => row.kind === 'passed').person.authorUsername, 'Somebody');
    console.log('OK: discussion order, private notices, reports, rewards and account cleanup.');
}

run().catch(() => {
    console.error('News proof failed at ' + step);
    process.exitCode = 1;
}).finally(async () => {
    Date.now = realNow;
    server.close();
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
