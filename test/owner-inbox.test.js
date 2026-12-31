'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const dbPath = require.resolve('../lib/mongodb');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };
const User = require('../lib/models/User');
const { signToken } = require('../lib/auth');
const { openPacket, ownerInbox } = require('../lib/owner-inbox');
const handler = require('../api/auth');
const ownerId = '640000000000000000000001';
const staffId = '640000000000000000000002';
process.env.ABS_OWNER_USER_IDS = ownerId;
function request(action, auth, body, origin = 'https://animalbattlestats.com') {
    return { method: body ? 'POST' : 'GET', query: { action, op: 'codex' },
        headers: { origin, ...(auth && { authorization: 'Bearer ' + auth }) }, body };
}
async function call(req, expected) {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
        status(code) { this.code = code; return this; }, json(value) { this.body = value; }, end() {} };
    await handler(req, res);
    assert.equal(res.code, expected);
    assert.match(res.headers['Cache-Control'], /no-store/);
    assert.equal(res.body?.data, undefined);
}

test('private messages reject guests, staff, revoked sessions and off-site sends', async t => {
    const user = { _id: staffId, role: 'user' };
    t.mock.method(User, 'findById', async () => user);
    const token = signToken({ userId: staffId, username: 'Staff' });
    await call(request('admin'), 401);
    for (const role of ['user', 'moderator', 'admin']) {
        user.role = role;
        await call(request('admin', token), 403);
        await assert.rejects(ownerInbox(user, { text: 'test' }), { status: 403 });
    }
    user._id = ownerId;
    const owner = signToken({ userId: ownerId, username: 'Owner' });
    await call(request('admin', owner, { op: 'codex' }, 'https://outside.invalid'), 403);
    user.passwordChangedAt = new Date(Date.now() + 10000);
    await call(request('admin', owner), 401);
    await call(request('owner-inbox', owner, { packet: '{}' }), 401);
    await call(request('owner-inbox'), 405);
});

test('the inbox is closed: an owner message is checked and then turned away', async () => {
    const user = { _id: ownerId, role: 'admin' };
    for (const text of [null, 5, '\0', '  ', {}, ['hello'], 'a'.repeat(2001)]) {
        await assert.rejects(ownerInbox(user, { id: crypto.randomUUID(), text }), { status: 400 });
    }
    await assert.rejects(ownerInbox(user, { id: 'invalid', text: 'hello' }), { status: 400 });
    // Nothing new is taken in. What was written before stays readable for its owner.
    await assert.rejects(ownerInbox(user, { id: crypto.randomUUID(), text: 'hello' }), { status: 410 });
});

test('only the paired receiver can authenticate a fresh, unchanged request', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const make = (at, secret = privateKey) => {
        const packet = JSON.stringify({ at, op: 'pending' });
        const signature = crypto.sign(null, Buffer.from('animalbattlestats.com/owner-inbox/v1\n' + packet), secret);
        return request('owner-inbox', signature.toString('base64url'), { packet });
    };
    const valid = make(Date.now());
    process.env.ABS_INBOX_PUBLIC_KEY = key;
    assert.equal(openPacket(valid).op, 'pending');
    assert.equal(openPacket(make(Date.now() - 120000)), null);
    assert.equal(openPacket(make(Date.now() + 120000)), null);
    assert.equal(openPacket(make(Date.now(), crypto.generateKeyPairSync('ed25519').privateKey)), null);
    const changed = { ...valid, body: { packet: valid.body.packet.replace('pending', 'reply') } };
    assert.equal(openPacket(changed), null);
    process.env.ABS_INBOX_PUBLIC_KEY = 'off';
    assert.equal(openPacket(valid), null);
    delete process.env.ABS_INBOX_PUBLIC_KEY;
});
