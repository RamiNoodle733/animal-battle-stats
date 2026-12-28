'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
delete process.env.EMAIL_WEBHOOK_URL;
delete process.env.AUTH_EMAIL_WEBHOOK_URL;
const config = require('../data/sunday-mail.json');
const { weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const { publicName } = require('../lib/moderation');
const { buildMail, run, eligible, closedWeek, pending, rounds } = require('../lib/sunday-mail');
const { normalizeNotificationPreferences, verifyUnsubscribeToken } = require('../lib/email');
const Mail = require('../lib/models/SundayMail');
const Settings = require('../lib/models/SiteSetting');
const Reward = require('../lib/models/RewardClaim');
const User = require('../lib/models/User');
const { signToken } = require('../lib/auth');
const mongo = require.resolve('../lib/mongodb');
require.cache[mongo] = { loaded: true, exports: { connectToDatabase: async () => {} } };
const auth = require('../api/auth');
const now = Date.UTC(2027, 0, 4, 15);
const prefs = { enabled: true, sundayPlace: true };
const player = (i = 0) => ({ _id: String(i + 1).padStart(24, '0'), displayName: 'TestCrow' + i, username: 'PrivateLogin',
    xp: 500 - i * 37, email: 'sample' + i + '@example.org', emailVerified: true, emailNotifications: { ...prefs } });
const board = Array.from({ length: 4 }, (_, i) => player(i));
function enable(t) {
    const before = config.on;
    config.on = true;
    t.after(() => { config.on = before; });
}

test('only a just-finished week, starting January 4 Central, with a daytime retry', () => {
    assert.equal(weekEnd(1), Date.UTC(2027, 0, 4, 8));
    for (const time of [weekStart(1), weekEnd(1) - 1, weekEnd(1), now - 1, weekEnd(1) + 30 * 3600000, weekEnd(2) - 1]) assert.equal(closedWeek(time), 0);
    for (const time of [now, now + 4 * 3600000, now + 24 * 3600000]) assert.equal(closedWeek(time), 1);
});

test('only explicit consent and verified, deliverable addresses with a paid round in this exact week', async t => {
    const p = player();
    assert.ok(eligible(p));
    for (const patch of [{ emailVerified: false }, { email: '' }, { email: 'bad' }, { email: 'test@no-email.invalid' },
        { emailNotifications: null }, ...[{ enabled: false }, { sundayPlace: false }, { sundayPlace: 'yes' }, { unsubscribedAt: new Date() }]
            .map(change => ({ emailNotifications: { ...prefs, ...change } }))]) {
        assert.equal(eligible({ ...p, ...patch }), false);
    }
    t.mock.method(Reward, 'distinct', async (field, query) => {
        assert.equal(field, 'userId');
        assert.deepEqual(query.appliedAt, { $gte: new Date(weekStart(1)), $lt: new Date(weekEnd(1)) });
        assert.deepEqual(query.xpAwarded, { $gt: 0 });
        assert.deepEqual(query.action.$in, rounds);
        assert.ok(rounds.includes('extreme_diff') && !rounds.includes('daily_login') && !rounds.includes('next_opponent') && !rounds.includes('comment'));
        return [p._id];
    });
    t.mock.method(Mail, 'find', () => ({ lean: async () => [] }));
    assert.deepEqual((await pending(board, 1)).map(item => item.index), [0]);
    assert.equal(Mail.schema.path('claimedAt').options.expires, 60 * 86400);
});

test('first, second, last, tied scores, single player and public names only', () => {
    const make = (list, i) => buildMail(list, i, list[i]);
    const winner = make(board, 0);
    assert.equal(winner.subject, 'You won this week');
    assert.ok(winner.text.startsWith('1st of 4 with 500 XP.\nTestCrow0 won with 500 XP.\nYou finished 37 XP ahead.'));
    assert.equal(make(board, 1).subject, 'You came 2nd this week');
    assert.ok(make(board, 1).text.includes("38 XP more and you'd have passed TestCrow0"));
    const last = make(board, 3);
    assert.equal(last.subject, 'You came 4th this week');
    assert.ok(last.text.includes("38 XP more and you'd have passed TestCrow2"));
    const tie = [player(), { ...player(1), xp: 500 }];
    assert.ok(make(tie, 0).text.includes('tied on XP'));
    assert.ok(make(tie, 1).text.includes("1 XP more and you'd have passed"));
    assert.ok(make([player()], 0).text.includes('only player'));
    const hidden = { ...player(), requiresUsernameChange: true };
    const muted = { ...player(1), mutedUntil: new Date(Date.now() + 60000) };
    const message = make([hidden, muted, player(2)], 2);
    assert.ok(message.text.includes(publicName(hidden)) && message.text.includes(publicName({ ...muted, requiresUsernameChange: true })));
    assert.ok(!/PrivateLogin|TestCrow[01]/.test(message.html + message.text));
    assert.ok(!make([{ ...player(), displayName: null }], 0).text.includes('PrivateLogin'));
    const rule = fs.readFileSync(require.resolve('./wording.test.js'), 'utf8').match(/const BANNED = \/(.*)\/i;/)[1];
    for (const mail of [winner, last, message, make(tie, 1), make([player()], 0)]) {
        assert.ok(!new RegExp(rule, 'i').test(mail.subject + '\n' + mail.text + '\n' + mail.html));
        assert.ok(!/<img|—|font-size:1[0-3]px/.test(mail.html));
        assert.equal(mail.text.split('\n\n')[0].split('\n').length, 5);
        assert.ok(mail.text.includes('/extreme-diff?utm_source=email&utm_medium=sunday&utm_campaign=place'));
        assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    }
});

async function request(method, body, user, token) {
    const res = { setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.value = value; }, send(value) { this.value = value; } };
    const headers = user ? { authorization: 'Bearer ' + signToken({ userId: String(user._id), username: user.username }) } : {};
    await auth({ method, query: token ? { action: 'unsubscribe', token } : { action: 'notification-preferences' }, headers, body }, res);
    return res;
}

test('off hides the preference, rejects implicit migration, saves nothing and runs a dry count', async t => {
    const old = 'weekly' + 'Digest';
    for (const path of ['lib/email.js', 'lib/models/User.js', 'api/auth.js', 'lib/admin.js', 'astro/src/pages/profile.astro', 'astro/src/pages/admin.astro', 'astro/src/scripts/owner-profile.js']) {
        assert.ok(!fs.readFileSync(path, 'utf8').toLowerCase().includes(old.toLowerCase()), path);
    }
    const user = User.hydrate({ ...player(), emailNotifications: {} });
    t.mock.method(User, 'findById', async () => user);
    const save = t.mock.method(user, 'save', async () => {});
    const off = config.on;
    t.after(() => { config.on = off; });
    config.on = false;
    assert.ok(!('sundayPlace' in normalizeNotificationPreferences(prefs)));
    assert.equal((await request('PUT', { sundayPlace: true }, user)).code, 200);
    assert.equal(save.mock.callCount(), 0);
    assert.deepEqual(await run({ clock: () => now, db: { standings: () => board, pending: () => board } }), { off: true, would: 4 });
    config.on = true;
    assert.equal(normalizeNotificationPreferences({ [old]: true }).sundayPlace, false);
});

test('preferences, confirmation, permanent dismissal, and the seven-day prompt', async t => {
    enable(t);
    const user = User.hydrate({ ...player(), emailNotifications: {}, emailVerified: false });
    t.mock.method(User, 'findById', async () => user);
    t.mock.method(user, 'save', async () => {});
    t.mock.method(User, 'updateOne', async (filter, patch) => {
        assert.ok(filter.sundayClosed && filter.emailVerified);
        user.sundayAskedAt = patch.$set.sundayAskedAt;
        return { modifiedCount: 1 };
    });
    const put = body => request('PUT', body, user);
    const show = async () => (await put({ sundayPrompt: 'show' })).value.data.show;
    assert.equal((await put({ sundayPlace: true })).code, 400);
    assert.equal(await show(), false);
    user.emailVerified = true;
    assert.equal(await show(), true);
    assert.equal(await show(), false);
    user.sundayAskedAt = new Date(Date.now() - 7 * 86400000);
    assert.equal(await show(), true);
    await put({ sundayPrompt: 'dismiss' });
    user.sundayAskedAt = null;
    assert.equal(await show(), false);
    await put({ sundayPlace: true });
    assert.ok(user.emailNotifications.enabled && user.emailNotifications.sundayPlace);
    await put({ sundayPlace: false });
    assert.equal(user.emailNotifications.enabled, false);
    assert.equal(await show(), false);
});

test('signed Sunday links work by GET and one-click POST without login, leaving other choices intact', async t => {
    const message = buildMail(board, 0, board[0]);
    const token = new URL(message.headers['List-Unsubscribe'].slice(1, -1)).searchParams.get('token');
    assert.equal(verifyUnsubscribeToken(token).scope, 'sundayPlace');
    assert.equal(verifyUnsubscribeToken(token).email, undefined);
    let user;
    t.mock.method(User, 'findOne', async q => q._id === String(user._id) ? user : null);
    for (const method of ['GET', 'POST']) {
        user = User.hydrate({ ...player(), emailNotifications: { ...prefs, newFeatures: true } });
        t.mock.method(user, 'save', async () => {});
        const res = await request(method, { 'List-Unsubscribe': 'One-Click' }, null, token);
        assert.equal(res.code, 200);
        assert.ok(user.sundayClosed && !user.emailNotifications.sundayPlace && user.emailNotifications.enabled && user.emailNotifications.newFeatures);
        const all = new URL(message.text.split(' ').at(-1)).searchParams.get('token');
        assert.equal((await request('POST', {}, null, all)).code, 200);
        assert.ok(!user.emailNotifications.enabled && !user.emailNotifications.newFeatures && user.emailNotifications.unsubscribedAt);
    }
});

test('real claim and quota code with in-memory storage: overlapping runs, one retry, 40 per run, 90 rolling', async t => {
    enable(t);
    const players = Array.from({ length: 105 }, (_, i) => ({ ...player(i), xp: 1000 - i }));
    const records = new Map();
    let times = [], time = now, transactions = Promise.resolve();
    const query = value => ({ select() { return this; }, session() { return this; }, lean: async () => value });
    t.mock.method(Mail.db, 'transaction', fn => (transactions = transactions.then(() => fn({}))));
    t.mock.method(User, 'aggregate', async () => players.map(row => ({ ...row, score: { xp: row.xp } })));
    t.mock.method(User, 'findById', id => query(players.find(row => row._id === id)));
    t.mock.method(Reward, 'distinct', async () => players.map(p => p._id));
    t.mock.method(Mail, 'init', async () => {});
    t.mock.method(Mail, 'find', () => query([...records.values()]));
    t.mock.method(Mail, 'findById', id => query(records.get(id)));
    t.mock.method(Mail, 'create', async ([row]) => { assert.ok(!records.has(row._id)); records.set(row._id, row); });
    t.mock.method(Mail, 'updateOne', async ({ _id }, { $set }) => Object.assign(records.get(_id), $set));
    t.mock.method(Settings, 'findById', () => query({ value: times }));
    t.mock.method(Settings, 'updateOne', async (_, patch) => { if (patch.$set) times = patch.$set.value; });
    const deliveries = new Set();
    let failures = 0;
    const go = () => run({ clock: () => time, wait: async () => {}, send: async message => {
        if (message.to === players[0].email) { failures++; throw new Error('Rejected'); }
        assert.ok(!deliveries.has(message.to));
        deliveries.add(message.to);
        return { queued: true };
    } });
    const both = await Promise.all([go(), go()]);
    assert.ok(both.every(result => result.sent <= 40));
    assert.equal(deliveries.size, 79);
    assert.equal(failures, 1);
    assert.equal((await go()).left, 16);
    assert.equal(failures, 2);
    assert.equal(times.length, 90);
    time += 14 * 3600000;
    assert.equal((await go()).sent, 0);
    time = now + 86400000;
    assert.deepEqual(await go(), { sent: 16, left: 0 });
    assert.equal(deliveries.size, 104);
    assert.equal((await go()).sent, 0);
    assert.equal(failures, 2);

    // A process can die after handing the message to the provider but before
    // recording success. Its committed claim must still exclude that account.
    players.push(player(106));
    players.at(-1).xp = 1;
    Mail.updateOne.mock.mockImplementationOnce(async () => { throw new Error('interrupted'); });
    await assert.rejects(go(), /interrupted/);
    assert.equal(deliveries.size, 105);
    assert.deepEqual(await go(), { sent: 0, left: 0 });
    assert.equal(deliveries.size, 105);
});
