'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const User = require('../lib/models/User');

function response() {
    return {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
}

async function withAuthApi(rateLimitMock, run, connectToDatabase = async () => {}) {
    const databasePath = require.resolve('../lib/mongodb');
    const rateLimitPath = require.resolve('../lib/distributed-rate-limit');
    const setsPath = require.resolve('../lib/win-sets');
    const apiPath = require.resolve('../api/auth');
    const sets = require('../lib/win-sets');
    const prior = {
        sets: require.cache[setsPath],
        database: require.cache[databasePath],
        rateLimit: require.cache[rateLimitPath],
        api: require.cache[apiPath]
    };

    require.cache[databasePath] = {
        id: databasePath,
        filename: databasePath,
        loaded: true,
        exports: { connectToDatabase }
    };
    require.cache[rateLimitPath] = {
        id: rateLimitPath,
        filename: rateLimitPath,
        loaded: true,
        exports: rateLimitMock
    };
    require.cache[setsPath] = { id: setsPath, filename: setsPath, loaded: true, exports: { ...sets, keptFor: async () => ({}) } };
    delete require.cache[apiPath];

    try {
        await run(require('../api/auth'));
    } finally {
        delete require.cache[apiPath];
        for (const [cachePath, cached] of [
            [setsPath, prior.sets],
            [databasePath, prior.database],
            [rateLimitPath, prior.rateLimit],
            [apiPath, prior.api]
        ]) {
            if (cached) require.cache[cachePath] = cached;
            else delete require.cache[cachePath];
        }
    }
}

test('checking a guest session does not connect to MongoDB', async () => {
    let connections = 0;
    await withAuthApi({}, async (handler) => {
        const res = response();
        await handler({ method: 'GET', query: { action: 'me' }, headers: {} }, res);
        assert.equal(res.code, 200);
        assert.deepEqual(res.body, { success: true, data: { user: null } });
        assert.equal(res.headers['Cache-Control'], 'private, no-store');
    }, async () => { connections += 1; });
    assert.equal(connections, 0);
});

for (const action of ['login', 'signup']) {
    test(`${action} consumes persistent IP and normalized identifier budgets before account access`, async () => {
        const policies = [];
        let userLookupCalled = false;
        const originalFindOne = User.findOne;
        User.findOne = () => {
            userLookupCalled = true;
            throw new Error('a throttled request must not query an account');
        };

        try {
            await withAuthApi({
                consumeRateLimit: async (policy) => {
                    policies.push(policy);
                    return { allowed: policy.scope.endsWith('-ip'), remaining: 0 };
                },
                clearRateLimit: async () => {
                    throw new Error('a rejected request must not clear a budget');
                },
                clientAddress: () => '203.0.113.10'
            }, async (handler) => {
                const res = response();
                const body = action === 'login'
                    ? { login: ' Target@Example.COM ', password: 'not-the-password' }
                    : { username: 'Target', password: 'valid-password' };

                await handler({ method: 'POST', query: { action }, headers: {}, body }, res);

                assert.equal(res.code, 429);
                assert.equal(res.body.success, false);
                assert.match(res.body.error, /unable to complete/i);
                assert.equal(res.headers['Retry-After'], action === 'login' ? '900' : '3600');
                assert.equal(userLookupCalled, false);
                assert.deepEqual(policies.map(({ scope, identity }) => ({ scope, identity })), [
                    { scope: `${action}-attempt-ip`, identity: '203.0.113.10' },
                    { scope: `${action}-attempt-id`, identity: action === 'login' ? 'target@example.com' : 'target' }
                ]);
            });
        } finally {
            User.findOne = originalFindOne;
        }
    });
}

test('login does not reveal whether an account exists or uses Google sign-in', async () => {
    const originalFindOne = User.findOne;
    const outcomes = [null, { password: null }];
    User.findOne = () => ({ select: async () => outcomes.shift() });

    try {
        await withAuthApi({
            consumeRateLimit: async () => ({ allowed: true, remaining: 5 }),
            clearRateLimit: async () => {},
            clientAddress: () => '203.0.113.10'
        }, async (handler) => {
            const responses = [];
            for (const login of ['missing@example.com', 'google@example.com']) {
                const res = response();
                await handler({
                    method: 'POST',
                    query: { action: 'login' },
                    headers: {},
                    body: { login, password: 'not-the-password' }
                }, res);
                responses.push(res);
            }

            assert.equal(responses[0].code, 401);
            assert.equal(responses[1].code, 401);
            assert.equal(responses[0].body.error, responses[1].body.error);
            assert.match(responses[0].body.error, /Google sign-in/u);
        });
    } finally {
        User.findOne = originalFindOne;
    }
});

test('login and signup reject malformed credential types before account access', async () => {
    const originalFindOne = User.findOne;
    User.findOne = () => { throw new Error('invalid credentials must not query an account'); };

    try {
        await withAuthApi({
            consumeRateLimit: async () => ({ allowed: true, remaining: 5 }),
            clearRateLimit: async () => {},
            clientAddress: () => '203.0.113.10'
        }, async (handler) => {
            for (const [action, body] of [
                ['login', { login: { $ne: null }, password: 7 }],
                ['signup', { username: ['Rami'], email: 'not-an-email', password: 'valid-password' }],
                ['signup', { username: 'Rami', password: 7 }]
            ]) {
                const res = response();
                await handler({ method: 'POST', query: { action }, headers: {}, body }, res);
                assert.equal(res.code, 400);
            }
        });
    } finally {
        User.findOne = originalFindOne;
    }
});

test('a username is taken in any capitals, and logs in in any', async () => {
    const original = { findOne: User.findOne, save: User.prototype.save };
    const asked = [];
    // The database's own question about names, answered by one player called coolkid.
    const names = (query) => { asked.push(query); return query.$or.some(({ username }) => username?.test?.('coolkid')) ? { username: 'coolkid', email: 'coolkid@example.com', password: null } : null; };
    User.findOne = (query) => { const found = names(query); return { select: async () => found, then: (resolve) => resolve(found) }; };
    User.prototype.save = async () => { throw new Error('nobody may take this name'); };
    try {
        await withAuthApi({ consumeRateLimit: async () => ({ allowed: true, remaining: 5 }), clearRateLimit: async () => {}, clientAddress: () => '203.0.113.10' }, async (handler) => {
            for (const username of ['coolkid', 'COOLKID', 'CoolKid']) {
                const res = response();
                await handler({ method: 'POST', query: { action: 'signup' }, headers: {}, body: { username, password: 'valid-password' } }, res);
                assert.deepEqual([res.code, res.body.error], [400, 'An account with this username already exists']);
            }
            await handler({ method: 'POST', query: { action: 'login' }, headers: {}, body: { login: ' Coolkid ', password: 'valid-password' } }, response());
            assert.ok(asked.at(-1).$or[1].username.test('coolkid') && !asked.at(-1).$or[1].username.test('coolkid2'));
            await handler({ method: 'POST', query: { action: 'login' }, headers: {}, body: { login: 'c.*', password: 'valid-password' } }, response());
            assert.ok(!asked.at(-1).$or[1].username.test('coolkid'), 'what is typed is never a pattern');
        });
    } finally {
        User.findOne = original.findOne;
        User.prototype.save = original.save;
    }
});

test('a new password ends every session from before it', async () => {
    const jwt = require('jsonwebtoken');
    const { signedBefore } = require('../lib/auth');
    const user = new User({ username: 'player', email: 'player@example.com', password: 'old-password', economy: { profileGift: 'lion' } });
    const original = User.findById;
    user.isNew = false;
    const store = { select: async () => user, then: (resolve) => resolve(user) };
    User.findById = () => store;
    // The model's own hooks run; only the database is missing.
    user.save = async () => { await User.schema.s.hooks.execPre('save', user, []); return user; };
    const minutesAgo = (count) => jwt.sign({ userId: String(user._id), username: 'player', iat: Math.floor(Date.now() / 1000) - count * 60 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
    try {
        await withAuthApi({ consumeRateLimit: async () => ({ allowed: true, remaining: 5 }), clearRateLimit: async () => {}, clientAddress: () => '203.0.113.10' }, async (handler) => {
            const me = async (token) => { const res = response(); await handler({ method: 'GET', query: { action: 'me' }, headers: { cookie: `abs_auth_token=${token}` } }, res); return res; };
            const other = minutesAgo(90);
            assert.equal((await me(other)).body.data.user.username, 'player');

            user.comparePassword = async (typed) => typed === 'old-password';
            const changed = response();
            await handler({ method: 'POST', query: { action: 'password' }, headers: { authorization: `Bearer ${minutesAgo(5)}` }, body: { currentPassword: 'old-password', password: 'new-password' } }, changed);
            assert.equal(changed.code, 200);
            assert.ok(user.passwordChangedAt instanceof Date);

            const out = await me(other);
            assert.deepEqual([out.code, out.body.data.user], [200, null]);
            assert.match(String(out.headers['Set-Cookie']), /abs_auth_token=;/, 'and its cookie is dropped');
            const fresh = /abs_auth_token=([^;]+)/.exec(String(changed.headers['Set-Cookie']))[1];
            assert.equal((await me(fresh)).body.data.user.username, 'player', 'the browser that changed it stays signed in');
            assert.equal(signedBefore(fresh, user.passwordChangedAt), false);
        });
    } finally {
        User.findById = original;
    }
});

test('a cookie nobody can read is no reason to fail', async () => {
    await withAuthApi({}, async (handler) => {
        const res = response();
        await handler({ method: 'GET', query: { action: 'me' }, headers: { cookie: 'promo=100%; other=%E0%A4%A' } }, res);
        assert.deepEqual([res.code, res.body.data.user], [200, null]);
    });
});

test('public profiles do not export the internal account identifier', async () => {
    const originalFindOne = User.findOne;
    User.findOne = async () => ({
        _id: '507f1f77bcf86cd799439011',
        username: 'Rami',
        displayName: 'Rami',
        role: 'user',
        level: 3,
        xp: 20,
        createdAt: new Date('2026-01-01T00:00:00.000Z')
    });

    try {
        await withAuthApi({
            consumeRateLimit: async () => ({ allowed: true, remaining: 5 }),
            clearRateLimit: async () => {},
            clientAddress: () => '203.0.113.10'
        }, async (handler) => {
            const res = response();
            await handler({
                method: 'GET',
                query: { action: 'user', username: 'Rami' },
                headers: {}
            }, res);

            assert.equal(res.code, 200);
            assert.equal(res.body.data.user.username, 'Rami');
            assert.equal(Object.hasOwn(res.body.data.user, 'id'), false);
            assert.equal(Object.hasOwn(res.body.data.user, '_id'), false);
        });
    } finally {
        User.findOne = originalFindOne;
    }
});

test('authentication no longer keeps process-local attempt buckets', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'auth.js'), 'utf8');
    assert.doesNotMatch(source, /attemptBuckets|new Map\(\)/u);
});
