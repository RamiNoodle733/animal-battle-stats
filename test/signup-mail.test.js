'use strict';

// No email at signup (api/auth.js). Nothing here reaches a database or sends a mail.
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const stand = (name, exports) => {
    const at = require.resolve(name);
    require.cache[at] = { id: at, filename: at, loaded: true, exports };
};
stand('../lib/mongodb', { connectToDatabase: async () => {} });
stand('../lib/distributed-rate-limit', { consumeRateLimit: async () => ({ allowed: true, remaining: 5 }), clearRateLimit: async () => {}, clientAddress: () => '203.0.113.10' });
const events = [];
stand('../lib/site-events', { ...require('../lib/site-events'), recordSiteEvent: async (name, data) => events.push([name, data]) });
const User = require('../lib/models/User');
const handler = require('../api/auth');

test('signup from an older page ignores the email in storage, events and the response', async (t) => {
    const saved = [];
    t.mock.method(User, 'findOne', async () => null);
    t.mock.method(User.prototype, 'save', async function save() { saved.push(this.toObject()); });
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
    const address = 'quiet.heron@example.com';
    await handler({ method: 'POST', query: { action: 'signup' }, headers: {}, body: { username: 'quiet_heron', email: address, password: 'three-long-words' } }, res);
    assert.equal(res.code, 201);
    assert.equal(saved.length, 1);
    assert.ok(saved[0].email.endsWith('@no-email.invalid'));
    assert.deepEqual(events, [['signup', { username: 'quiet_heron' }]]);
    assert.equal(res.body.data.user.email, null);
    assert.equal(res.body.data.mailed, false);
    assert.ok(!JSON.stringify([saved, events, res.body]).includes(address));
});
