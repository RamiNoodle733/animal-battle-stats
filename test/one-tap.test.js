'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
process.env.JWT_SECRET = randomBytes(48).toString('hex');
const { signToken, verifyToken } = require('../lib/auth');
const { needsPassword } = require('../lib/one-tap');
const User = require('../lib/models/User');
const vip = require('../lib/vip');
const { handleVip } = require('../lib/vip-api');
const { dayStart } = require('../lib/game-day.mjs');
const { quickStep } = require('../astro/src/lib/counted.mjs');
const { canQuick } = require('../astro/src/lib/one-tap.mjs');
const events = [];
const policies = [];
let deny;
function stub(name, exports) {
    const id = require.resolve('../lib/' + name);
    require.cache[id] = { id, filename: id, loaded: true, exports };
}
stub('mongodb', { connectToDatabase: async () => {} });
stub('distributed-rate-limit', {
    consumeRateLimit: async policy => { policies.push(policy); return { allowed: policy.scope !== deny }; },
    clearRateLimit: async () => {}, clientAddress: () => 'localhost'
});
stub('site-events', { recordSiteEvent: async name => events.push(name) });
stub('week-winner', { current: async () => null, badge: () => ({}) });
stub('news', { unseen: async () => 0 });
const handler = require('../api/auth');
function response() {
    return {
        headers: {},
        setHeader(k, v) { this.headers[k] = v; },
        getHeader(k) { return this.headers[k]; },
        status(n) { this.code = n; return this; },
        json(data) { this.body = data; },
        end() {}
    };
}
async function request(action, body, token) {
    const res = response();
    await handler({ method: body ? 'POST' : 'GET', query: { action }, body,
        headers: token ? { authorization: 'Bearer ' + token } : {} }, res);
    return res;
}
const age = res => Number(/Max-Age=(\d+)/.exec(res.headers['Set-Cookie'])?.[1]);
const username = 'QuietHeron';
const password = randomBytes(15).toString('hex');
const quick = { username, quick: true };

test('only a missing password and literal true make a one tap signup, with both limits and the normal event', async t => {
    let saved;
    t.mock.method(User, 'findOne', () => null);
    t.mock.method(User.prototype, 'save', async function() { await this.validate(); saved = this; });
    for (const scope of ['signup-attempt-ip', 'signup-attempt-id']) {
        deny = scope;
        assert.equal((await request('signup', quick)).code, 429);
    }
    deny = null;
    assert.deepEqual(policies.slice(0, 2).map(p => p.scope), ['signup-attempt-ip', 'signup-attempt-id']);
    assert.equal(policies[1].identity, username.toLowerCase());
    for (const fields of [{ username }, { username, quick: 'true' }, { ...quick, password: '' },
        { ...quick, password: 'short' }, { ...quick, username: 'SiteAdmin' }, { ...quick, username: 'a!' }]) {
        assert.equal((await request('signup', fields)).code, 400);
    }
    assert.ok(!saved);
    for (const fields of [{ username, password }, { ...quick, password }, quick]) {
        const res = await request('signup', fields);
        assert.equal(res.code, 201);
        assert.equal(age(res), 400 * 86400);
        assert.equal(saved.signupMethod, 'password');
        assert.equal(Boolean(saved.quickAt), fields === quick);
        assert.equal(Boolean(saved.password), fields !== quick);
        assert.equal(res.body.data.user.needsPassword, fields === quick ? true : undefined);
    }
    assert.deepEqual(events, ['signup', 'signup', 'signup']);
    t.mock.method(User, 'findOne', () => ({ select: async () => saved }));
    assert.equal((await request('signup', quick)).body.error, 'An account with this username already exists');
    const login = await request('login', { login: username, password });
    assert.equal(login.code, 401);
    assert.match(login.body.error, /password is wrong/);
});

test('one tap status requires no hash and ends on the first password or provider', () => {
    const user = { quickAt: new Date() };
    assert.ok(needsPassword(user));
    assert.ok(!needsPassword({}));
    for (const extra of [{ passwordChangedAt: new Date() }, { roblox: { userId: '1' } },
        ...['google', 'github', 'roblox'].map(provider => ({ authProviders: [{ provider }] }))]) {
        assert.ok(!needsPassword({ ...user, ...extra }));
    }
});

test('only me renews a signed session under 400 days for a current, eligible account', async t => {
    const user = new User({ username, email: 'test@no-email.invalid', quickAt: new Date(), economy: { profileGift: 'lion' } });
    user.isNew = false;
    let current = user;
    t.mock.method(User, 'findById', () => ({ then: resolve => resolve(current), select: async () => current }));
    user.save = async () => { await User.schema.s.hooks.execPre('save', user, []); };
    const old = (days, extra) => signToken({ username, userId: user.id, iat: Math.floor(Date.now() / 1000) - days * 86400, ...extra }, { expiresIn: '7d' });
    const me = token => request('me', null, token);
    const expired = async token => {
        const res = await me(token);
        assert.equal(res.code, 401);
        assert.ok(!res.headers['Set-Cookie']);
    };
    for (const days of [8, 399]) {
        const token = old(days);
        assert.equal(verifyToken(token), null);
        const res = await me(token);
        assert.equal(res.code, 200);
        assert.equal(res.body.data.user.needsPassword, true);
        assert.equal(age(res), 400 * 86400);
        const fresh = require('jsonwebtoken').decode(res.body.data.token);
        assert.equal(fresh.exp - fresh.iat, 7 * 86400);
    }
    await expired(old(401));
    await expired(old(8, { purpose: 'test' }));
    await expired(old(8) + 'x');
    assert.equal((await request('profile', null, old(8))).code, 401);
    current = null;
    await expired(old(8));
    current = user;
    for (const change of [{ role: 'admin' }, { role: 'user', email: 'test@example.invalid' }]) {
        Object.assign(user, change);
        await expired(old(8));
        assert.equal(age(await me(old(2))), 7 * 86400);
    }
    user.email = 'test@no-email.invalid';
    const saved = await request('password', { password }, old(1));
    assert.equal(saved.code, 200);
    assert.equal(saved.body.data.user.needsPassword, undefined);
    assert.equal(age(saved), 400 * 86400);
    assert.equal((await me(saved.body.data.token)).body.data.user.username, username);
    assert.equal((await me(old(1))).body.data.user, null);
    await expired(old(8));
    assert.ok(await user.comparePassword(password));
});

test('VIP checkout, a gift, a parent link and a place work before and after adding a password', async t => {
    const user = { username, _id: 'one', quickAt: new Date() };
    t.mock.method(User, 'findOne', async () => user);
    t.mock.method(User, 'findById', async () => user);
    t.mock.method(vip, 'salesCount', async () => 0);
    const checkout = t.mock.method(vip, 'checkout', () => 'link');
    const take = t.mock.method(vip, 'take', async () => 1);
    for (const safe of [false, true]) {
        if (safe) user.passwordChangedAt = new Date();
        for (const query of [{ plan: 'month' }, { plan: 'month', name: username }, { parent: '1', name: username }, { take: '1' }]) {
            const res = response();
            await handleVip({ query, method: query.take ? 'POST' : 'GET' }, res, { id: query.name ? 'two' : 'one' }, {});
            assert.equal(res.code, 200);
        }
        assert.equal(checkout.mock.callCount(), safe ? 4 : 2);
        assert.equal(take.mock.callCount(), safe ? 2 : 1);
    }
});

test('first guest scores in both unlimited games offer once per day across visits and never for accounts', () => {
    const source = require('node:fs').readFileSync('astro/src/scripts/score-offer.js', 'utf8')
        .replace(/^import .+$/gm, '').replace('export function', 'function');
    const seen = [], store = new Map(), window = {};
    const load = () => require('node:vm').runInNewContext(source + '\noffer', {
        window, location: { pathname: '/wrong-size', search: '', hash: '' },
        localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
        offerJoin: (panel, back) => { assert.ok(!panel.hidden); seen.push(back); }
    });
    for (const game of ['zoom', 'size']) {
        const offer = load();
        const before = seen.length;
        offer({}, game, 4);
        offer({}, game, 4);
        load()({}, game, 4);
        assert.equal(seen.length, before + 1);
        window.ABS_USER = {};
        offer({}, game, 5);
        window.ABS_USER = null;
        window.ABS_UNSURE = true;
        offer({}, game, 5);
        assert.equal(seen.length, before + 1);
        window.ABS_UNSURE = false;
        offer({}, game, 5);
        assert.equal(seen.length, before + 2);
    }
});

test('fresh writable storage and cookies only, and each retention event once for the right player', () => {
    const values = new Map();
    const storage = { getItem: key => values.get(key) ?? null, setItem: (key, v) => values.set(key, v), removeItem: key => values.delete(key) };
    const prior = ['navigator', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
    try {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { cookieEnabled: true } });
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage });
        assert.ok(canQuick());
        for (const key of ['abs:in', 'abs:been']) {
            values.set(key, '1');
            assert.ok(!canQuick());
            values.clear();
        }
        navigator.cookieEnabled = false;
        assert.ok(!canQuick());
        navigator.cookieEnabled = true;
        globalThis.localStorage = { ...storage, setItem() { throw new Error(); } };
        assert.ok(!canQuick());
        globalThis.localStorage = { ...storage, getItem() { throw new Error(); } };
        assert.ok(!canQuick());
        globalThis.localStorage = storage;
        for (const first of ['back', 'safe']) {
            const user = { id: first, needsPassword: true };
            const got = [];
            const step = (step, day, who = user) => quickStep(who, step, event => got.push(event), dayStart(day));
            step('made', 2);
            step('made', 2);
            step('back', 2);
            step('safe', 2);
            step('back', 3, { id: 'other' });
            assert.deepEqual(got, ['quick_made']);
            delete user.needsPassword;
            for (const kind of [first, first, 'safe', 'back', 'safe']) step(kind, 3);
            assert.deepEqual(got, ['quick_made', first === 'safe' ? 'quick_password' : 'quick_back', 'quick_kept', first === 'safe' ? 'quick_back' : 'quick_password']);
        }
    } finally {
        for (const [key, descriptor] of prior) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        }
    }
});
