'use strict';

// node scripts/signup-name.proof.cjs "mongodb://127.0.0.1:27017/abs-signup-test"
// Use a fresh local test database. Nothing is dropped and no email leaves this process.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const mongoose = require('mongoose');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?|$)/.test(uri)) {
    console.error('Give a local MongoDB database whose name ends in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const letters = (n) => randomBytes(n).toString('hex').replace(/./g, (c) => 'bcdfghjkmnpqrtvw'[parseInt(c, 16)]); // digits could look like a phone number
const mail = [];
require('../lib/email').sendEmail = async (message) => { mail.push(message); };
const User = require('../lib/models/User');
const { handle } = require('../server/standalone');
const server = http.createServer(handle);
let step = 'connect';
async function proof() {
    await require('../lib/mongodb').connectToDatabase();
    assert.match(mongoose.connection.name, /-test$/);
    await User.init();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const suffix = letters(5);
    const username = 'Heron_' + suffix;
    const password = randomBytes(12).toString('hex');
    const address = suffix + '@example.org';
    async function call(action, body, cookie) {
        const response = await fetch(origin + '/api/auth?action=' + action, {
            method: body ? 'POST' : 'GET',
            headers: { Origin: 'https://animalbattlestats.com', 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
            body: body && JSON.stringify(body)
        });
        return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    const stored = () => User.findOne({ username }).select('+password +emailVerificationTokenHash +emailVerificationExpiresAt').lean();
    step = 'name signup and session';
    const signup = await call('signup', { username, password, email: address, updates: true });
    assert.equal(signup.status, 201);
    assert.ok(signup.cookie && signup.body.message === 'Account created successfully.');
    assert.equal(signup.body.data.mailed, false);
    assert.equal(signup.body.data.user.email, null);
    const before = await stored();
    assert.match(before.email, /^name-[a-f0-9]{16}@no-email\.invalid$/);
    assert.ok(!JSON.stringify([before, signup.body]).includes(address));
    assert.ok(before.password && before.password !== password);
    assert.ok(!before.emailVerified && !before.emailVerificationTokenHash && !before.emailVerificationExpiresAt && !before.emailNotifications.enabled);
    const me = await call('me', null, signup.cookie);
    assert.ok(me.body.data.user.email === null && !me.body.data.user.hasEmail);
    step = 'rejected input and login by name';
    for (const fields of [{ username: username.toLowerCase() }, { username: 'x' }, { password: 'short' }]) {
        assert.equal((await call('signup', { username, password, ...fields })).status, 400);
    }
    assert.equal((await call('login', { login: username.toLowerCase(), password })).status, 200);
    assert.equal((await call('login', { login: before.email, password })).status, 401);
    assert.equal((await call('forgot-password', { email: before.email })).status, 200);
    assert.equal(mail.length, 0);
    step = 'simultaneous email requests';
    const add = (email) => call('add-email', { email }, signup.cookie);
    assert.equal((await add(before.email)).status, 400);
    assert.equal((await add(address)).status, 403);
    assert.equal((await call('allow-email', { emailAllowed: true }, signup.cookie)).status, 200);
    const results = await Promise.all([add(address), add('other-' + address)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const after = await stored();
    assert.ok(!after.emailVerified && after.emailVerificationTokenHash && after.emailVerificationExpiresAt > new Date());
    assert.equal(mail.length, 1);
    assert.ok(mail[0].to === after.email && mail[0].text.includes('action=verify-email'));
    assert.equal((await add('last-' + address)).status, 409);
    assert.ok((await stored()).email === after.email);
    assert.equal(mail.length, 1);
    step = 'verification and login by email';
    const link = new URL(mail[0].text.match(/https?:\/\/\S+/)[0]);
    assert.ok(!link.searchParams.has('email'));
    const checked = await call('verify-email', { token: link.searchParams.get('token') });
    assert.equal(checked.status, 200);
    assert.equal((await stored()).emailVerified, true);
    assert.equal((await call('login', { login: after.email, password })).status, 200);
    console.log('Passed signup, session, rejected input, one email, verification and both ways to log in.');
}
proof().catch(() => {
    console.error('Failed at ' + step);
    process.exitCode = 1;
}).finally(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
});
