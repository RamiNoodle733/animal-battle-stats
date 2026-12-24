'use strict';

// Making an account while the mail service is down (api/auth.js). Nothing here reaches a database or sends a mail.
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.EMAIL_WEBHOOK_URL = 'http://127.0.0.1:9/mail'; // nobody listens there

const stand = (name, exports) => {
    const at = require.resolve(name);
    require.cache[at] = { id: at, filename: at, loaded: true, exports };
};
stand('../lib/mongodb', { connectToDatabase: async () => {} });
stand('../lib/distributed-rate-limit', { consumeRateLimit: async () => ({ allowed: true, remaining: 5 }), clearRateLimit: async () => {}, clientAddress: () => '203.0.113.10' });
stand('../lib/site-events', { ...require('../lib/site-events'), recordSiteEvent: async () => {} });
const User = require('../lib/models/User');
const handler = require('../api/auth');

test('an account that was made is never reported as a failure because its mail did not go out', async (t) => {
    const saved = [];
    t.mock.method(User, 'findOne', async () => null);
    t.mock.method(User.prototype, 'save', async function save() { saved.push(this.username); });
    const log = t.mock.method(console, 'error', () => {});
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
    await handler({ method: 'POST', query: { action: 'signup' }, headers: {}, body: { username: 'quiet_heron', email: 'quiet.heron@example.com', password: 'three-long-words' } }, res);
    assert.equal(res.code, 201, JSON.stringify(res.body));
    assert.deepEqual(saved, ['quiet_heron']);
    assert.equal(res.body.data.mailed, false);
    assert.doesNotMatch(res.body.message, /check your email/i);
    assert.ok(res.headers['Set-Cookie'], 'and the player is logged in');
    assert.match(String(log.mock.calls[0]?.arguments[0]), /Verification email not sent/);
});
