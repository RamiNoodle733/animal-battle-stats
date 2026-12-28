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

test('name-only signup creates a session and never sends mail, even with updates checked', async (t) => {
    const saved = [];
    t.mock.method(User, 'findOne', async (query) => saved.find((user) => query.$or.some(({ username, email }) => username?.test(user.username) || email === user.email)));
    t.mock.method(User.prototype, 'save', async function save() { await this.validate(); saved.push(this); });
    for (const body of [player, { ...player, username: 'OtherHeron', email: '', updates: true }]) {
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
    for (const fields of [{ username: 'quietheron' }, { username: 'a' }, { username: 'bad name' }, { password: 'short' },
        { email: reserved }, { email: 'player@sub.no-email.invalid' }, { email: [] }, { email: 'wrong' }]) {
        assert.equal((await call('signup', { ...player, ...fields })).code, 400);
    }
    assert.equal(saved.length, 2);
    assert.equal((await call('login', { login: reserved, password: player.password })).code, 401);
    const reset = await call('forgot-password', { email: reserved });
    assert.equal(reset.body.message, 'If an account matches that email, a password reset link has been sent.');
    assert.equal(mail.length, 0);

    const sunday = require('../data/sunday-mail.json');
    const before = sunday.on;
    t.after(() => { sunday.on = before; });
    sunday.on = false;
    const real = await call('signup', { ...player, username: 'RealHeron', email: address, updates: true, sundayPlace: true });
    assert.equal(real.code, 201);
    assert.ok(real.body.data.mailed && saved.at(-1).emailNotifications.newFeatures);
    assert.equal(mail.length, 1);
    assert.ok(!saved.at(-1).emailNotifications.sundayPlace && !real.body.data.user.sundayMail);
    sunday.on = true;
    const opted = await call('signup', { ...player, username: 'PlaceHeron', email: 'place@example.org', sundayPlace: true });
    assert.equal(opted.code, 201);
    assert.ok(saved.at(-1).sundayClosed && !saved.at(-1).emailVerified);
    const choices = opted.body.data.user.emailNotifications;
    assert.ok(choices.sundayPlace && choices.enabled && !choices.newFeatures);
    assert.equal((await call('signup', { ...player, username: 'LastHeron', email: address })).code, 400);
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
    assert.ok(mail[0].to === address && mail[0].text.includes('action=verify-email'));
});
