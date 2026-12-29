'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');

process.env.JWT_SECRET = randomBytes(32).toString('hex');
const stand = (name, exports) => {
    const at = require.resolve(name);
    require.cache[at] = { id: at, filename: at, loaded: true, exports };
};
let limited = false;
const mail = [];
stand('../lib/mongodb', { connectToDatabase: async () => {} });
stand('../lib/distributed-rate-limit', {
    consumeRateLimit: async () => ({ allowed: !limited }), clearRateLimit: async () => {}, clientAddress: () => '203.0.113.10'
});
stand('../lib/site-events', { ...require('../lib/site-events'), recordSiteEvent: async () => {} });
stand('../lib/email', { ...require('../lib/email'), sendEmail: async (message) => { mail.push(message); } });
const User = require('../lib/models/User');
const handler = require('../api/auth');

async function call(action, body, session) {
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(data) { this.body = data; return this; },
        end() { return this; }
    };
    const headers = session ? { authorization: 'Bearer ' + session } : {};
    await handler({ method: 'POST', query: { action }, headers, body }, res);
    return res;
}

const player = { username: 'QuietHeron', password: 'herons-fly' };
const reserved = 'name-1234567890abcdef@NO-EMAIL.INVALID';
const address = 'quiet-heron@example.org';

test('two simultaneous registrations for one name save one account even without a unique index', async t => {
    const saved = [];
    t.mock.method(User, 'findOne', async () => null);
    t.mock.method(User.prototype, 'save', async function save() {
        await new Promise(resolve => setImmediate(resolve));
        saved.push(this.username);
    });
    const request = () => call('signup', { username: 'RiverHeron', quick: true });
    const responses = await Promise.all([request(), request()]);
    assert.deepEqual(responses.map(r => r.code).sort(), [201, 400]);
    assert.deepEqual(saved, ['RiverHeron']);
});

test('name-only signup creates a session and never sends mail, even with updates checked', async (t) => {
    const saved = [];
    t.mock.method(User, 'findOne', async (query) => saved.find((user) => query.$or.some(({ username, email }) => username?.test(user.username) || email === user.email)));
    t.mock.method(User.prototype, 'save', async function save() { await this.validate(); saved.push(this); });
    for (const body of [player, { ...player, username: 'OtherHeron', email: '', updates: true },
        { ...player, username: 'LastHeron', email: address, updates: true }, { ...player, username: 'NewHeron', email: 'wrong' }]) {
        const result = await call('signup', body);
        assert.equal(result.code, 201);
        assert.ok(result.headers['Set-Cookie']);
        assert.equal(result.body.message, 'Account created successfully.');
        const { user, mailed } = result.body.data;
        assert.deepEqual([user.email, user.hasEmail, user.emailVerified, mailed], [null, false, false, false]);
        const stored = saved.at(-1);
        assert.equal(stored.username, body.username);
        assert.equal(user.needsPublicName, false);
        assert.match(stored.email, /^name-[a-f0-9]{16}@no-email\.invalid$/);
        assert.ok(!stored.emailVerificationTokenHash && !stored.emailVerificationExpiresAt);
        assert.ok(!stored.emailNotifications.enabled && !stored.emailNotifications.newFeatures);
        assert.ok(!JSON.stringify(user).includes('no-email.invalid'));
    }
    assert.notEqual(saved[0].email, saved[1].email);
    for (const fields of [{ username: 'quietheron' }, { username: 'a' }, { username: 'bad name' }, { password: 'short' }]) {
        assert.equal((await call('signup', { ...player, ...fields })).code, 400);
    }
    assert.equal(saved.length, 4);
    assert.equal((await call('login', { login: reserved, password: player.password })).code, 401);
    const reset = await call('forgot-password', { email: reserved });
    assert.equal(reset.body.message, 'If an account matches that email, a password reset link has been sent.');
    assert.equal(mail.length, 0);
});

test('only the signed-in owner can add one real address, with the signup limits and verification', async (t) => {
    mail.length = 0;
    let current;
    t.mock.method(User, 'findOne', async () => null);
    t.mock.method(User.prototype, 'save', async function save() { current = this; });
    const session = (await call('signup', player)).body.data.token;
    t.mock.method(User, 'findById', async (id) => id === String(current._id) ? current : null);
    t.mock.method(User, 'exists', async ({ email }) => email === 'taken@example.org');
    const update = t.mock.method(User, 'findOneAndUpdate', async (filter, changes) => {
        if (filter.email !== current.email || !current._id.equals(filter._id)) return null;
        return Object.assign(current, changes.$set);
    });
    const add = (email) => call('add-email', { email }, session);
    assert.equal((await call('add-email', { email: address })).code, 401);
    assert.equal((await add(address)).code, 403);
    assert.equal((await call('allow-email', {}, session)).code, 403);
    t.mock.method(User, 'updateOne', async (filter, change) => {
        assert.deepEqual(change.$set, { emailAllowed: true });
        Object.assign(current, change.$set);
    });
    assert.equal((await call('allow-email', { emailAllowed: true }, session)).code, 200);
    for (const invalid of ['', reserved, 'wrong', 'taken@example.org']) assert.equal((await add(invalid)).code, 400);
    limited = true;
    assert.equal((await add(address)).code, 429);
    limited = false;
    assert.equal(mail.length, 0);
    const added = await add(address.toUpperCase());
    assert.equal(added.code, 200);
    assert.ok(added.body.data.mailed);
    assert.equal(current.emailVerified, false);
    assert.ok(current.emailVerificationTokenHash && current.emailVerificationExpiresAt > new Date());
    assert.equal((await add('another@example.org')).code, 409);
    assert.equal(update.mock.callCount(), 1);
    assert.equal(current.email, address);
    assert.equal(mail.length, 1);
    assert.doesNotMatch(mail[0].text, /[?&](?:age|email)=|%40/);
    assert.ok(mail[0].to === address && mail[0].text.includes('action=verify-email'));
});

test('password recovery sends only a token in the link', async t => {
    mail.length = 0;
    const account = new User({ ...player, email: address });
    t.mock.method(User, 'findOne', async () => account);
    t.mock.method(account, 'save', async () => {});
    assert.equal((await call('forgot-password', { email: address })).code, 200);
    assert.equal(mail.length, 1);
    const url = new URL(mail[0].text.match(/https?:\/\/\S+/)[0].replace(/\.$/, ''));
    assert.deepEqual([...url.searchParams.keys()], ['token']);
    assert.ok(!decodeURIComponent(url.href).includes(address));
    assert.equal((await call('forgot-password', { username: player.username })).code, 200);
    assert.equal(mail.length, 2);
});

test('an old address can be changed or removed without a stored permission', async t => {
    const current = new User({ ...player, email: address });
    const session = require('../lib/auth').signToken({ userId: current._id, username: current.username }, { expiresIn: 60 });
    t.mock.method(User, 'findById', async () => current);
    t.mock.method(User, 'exists', async () => false);
    t.mock.method(User, 'findOneAndUpdate', async (filter, change) => {
        assert.ok(filter.email === address && !filter.emailAllowed);
        assert.ok(change.$unset.passwordResetTokenHash);
        return Object.assign(current, change.$set);
    });
    t.mock.method(User, 'updateOne', async (filter, change) => {
        assert.ok(filter.email === current.email && change.$set.email.endsWith('@no-email.invalid'));
        return { modifiedCount: 1 };
    });
    assert.equal((await call('add-email', { email: 'changed@example.invalid', replace: true }, session)).code, 200);
    assert.equal((await call('remove-email', {}, session)).code, 200);
});
