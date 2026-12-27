'use strict';

// Google's one-tap sign-in: what Google signed counts and nothing else, it ends where the way to Google and back would
// have ended, and that way still works as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const User = require('../lib/models/User');
const { signToken, verifyToken } = require('../lib/auth');

const SITE = 'https://animalbattlestats.com';
const ID = 'client-123.apps.googleusercontent.com';
const google = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = { ...google.publicKey.export({ format: 'jwk' }), kid: 'key-1', use: 'sig', alg: 'RS256' };
const ANA = { sub: '1001', email: 'Ana@Example.com', email_verified: true, name: 'Ana Real-Name', picture: 'https://example.com/ana.jpg' };
const seconds = (ago = 0) => Math.floor(Date.now() / 1000) - ago;
const note = (said = {}, { key = google.privateKey, kid = 'key-1', algorithm = 'RS256' } = {}) => jwt.sign({ iss: 'https://accounts.google.com', aud: ID, iat: seconds(), exp: seconds(-3600), ...ANA, ...said }, key, { algorithm, keyid: kid });

function response() {
    return {
        headers: {}, statusCode: 200,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        getHeader(name) { return this.headers[name.toLowerCase()]; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
}

// The API with `users` in place of the database. Runs `run({ call, users, saved, asked })`; `asked` counts questions for Google's keys.
async function withApi(users, run, more = {}) {
    const stub = (file, exports) => { require.cache[require.resolve(file)] = { id: file, filename: file, loaded: true, exports }; };
    const env = { GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: 'secret', APP_URL: SITE, GOOGLE_AUTO_LINK_VERIFIED_EMAILS: '', ...more };
    const before = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
    const originals = { findOne: User.findOne, exists: User.exists, save: User.prototype.save, fetch: globalThis.fetch };
    const fresh = ['../api/auth', '../lib/google-credential', '../lib/mongodb', '../lib/site-events'].map((file) => require.resolve(file));
    const state = { saved: [], asked: 0, users };
    Object.assign(process.env, env);
    fresh.forEach((file) => { delete require.cache[file]; });
    stub('../lib/mongodb', { connectToDatabase: async () => {} });
    stub('../lib/site-events', { recordSiteEvent: async () => {} });
    User.findOne = async (query) => state.users.find((user) => (query.email ? user.email === query.email : user.authProviders.some((one) => one.provider === query.authProviders.$elemMatch.provider && one.providerUserId === query.authProviders.$elemMatch.providerUserId))) || null;
    User.exists = async () => null;
    User.prototype.save = async function save() { state.saved.push(this); return this; };
    globalThis.fetch = async (address, options) => {
        const url = String(address);
        if (url === 'https://www.googleapis.com/oauth2/v3/certs') { state.asked += 1; return Response.json({ keys: [KEY] }); }
        if (url === 'https://oauth2.googleapis.com/token') { state.code = options.body.get('code'); return Response.json({ access_token: 'access' }); }
        if (url === 'https://www.googleapis.com/oauth2/v3/userinfo') return Response.json(ANA);
        throw new Error(`Nobody should ask ${url}`);
    };
    const handler = require('../api/auth');
    state.call = async (action, { method = 'POST', body, headers = {}, query = {} } = {}) => {
        const res = response();
        await handler({ method, query: { action, ...query }, body, headers: { origin: SITE, host: 'animalbattlestats.com', 'content-type': 'application/json', ...headers } }, res);
        return res;
    };
    state.tap = (credential, returnTo = '/extreme-diff?lang=de', headers) => state.call('google-tap', { body: { credential, returnTo }, headers });
    try { await run(state); } finally {
        Object.assign(User, { findOne: originals.findOne, exists: originals.exists }); User.prototype.save = originals.save; globalThis.fetch = originals.fetch;
        fresh.forEach((file) => { delete require.cache[file]; });
        for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
}
const session = (res) => [].concat(res.getHeader('Set-Cookie') || []).map((cookie) => /^abs_auth_token=([^;]+)/.exec(cookie)?.[1]).filter(Boolean).map((token) => verifyToken(decodeURIComponent(token)))[0] || null;
const known = (more) => { const user = new User({ username: 'ana_abs', email: 'ana@example.com', authProviders: [], ...more }); return user; };

test('a new Google account gets an account here, under a neutral name, and goes back to the page it came from', () => withApi([], async (api) => {
    const res = await api.tap(note());
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.to, `${SITE}/extreme-diff?lang=de&auth_event=sign_up&auth_method=google`);
    const [user] = api.saved;
    assert.match(user.username, /^[A-Za-z]+\d{2,4}$/);
    assert.equal(user.publicNameChosen, false);
    assert.equal(user.email, 'ana@example.com');
    assert.equal(user.emailVerified, true);
    assert.deepEqual([user.authProviders[0].provider, user.authProviders[0].providerUserId], ['google', '1001']);
    assert.doesNotMatch(JSON.stringify(user.toObject()), /Real-Name|ana\.jpg/, 'neither the name nor the picture is kept');
    assert.equal(session(res).username, user.username);
}));

test('a Google account that is known gets back into its own', () => withApi([known({ email: 'other@example.com', authProviders: [{ provider: 'google', providerUserId: '1001', email: 'other@example.com' }] })], async (api) => {
    const back = await api.tap(note());
    assert.equal(back.body.data.to, `${SITE}/extreme-diff?lang=de&auth_event=login&auth_method=google`);
    assert.equal(session(back).username, 'ana_abs');
}));

test('an account with the same address is handed over only where that is switched on, and only a confirmed one', async () => {
    for (const [emailVerified, switched, handed] of [[true, 'true', true], [false, 'true', false], [true, '', false]]) {
        const user = known({ emailVerified });
        await withApi([user], async (api) => {
            const res = await api.tap(note());
            assert.match(res.body.data.to, handed ? /auth_event=login/ : /\/login\?google_error=existing_account&/);
            assert.equal(session(res)?.username, handed ? 'ana_abs' : undefined);
            assert.equal(user.authProviders.length, handed ? 1 : 0);
        }, { GOOGLE_AUTO_LINK_VERIFIED_EMAILS: switched });
    }
});

test('only a fresh note that Google signed for this site opens anything', () => withApi([], async (api) => {
    const open = google.publicKey.export({ type: 'spki', format: 'pem' });
    const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const said = { iss: 'https://accounts.google.com', aud: ID, iat: seconds(), exp: seconds(-3600), ...ANA };
    const forged = `${part({ alg: 'HS256', kid: 'key-1', typ: 'JWT' })}.${part(said)}`;
    for (const [why, credential] of Object.entries({
        'another key': note({}, { key: stranger.privateKey }),
        'an unknown key': note({}, { kid: 'key-9' }),
        'another site': note({ aud: 'someone-else.apps.googleusercontent.com' }),
        'another sender': note({ iss: 'https://example.com' }),
        'over': note({ iat: seconds(7200), exp: seconds(3600) }),
        'eleven minutes old': note({ iat: seconds(12 * 60) }),
        'nobody': note({ sub: '' }),
        'no signature': `${part({ alg: 'none', kid: 'key-1' })}.${part(said)}.`,
        'signed with the open key': `${forged}.${crypto.createHmac('sha256', open).update(forged).digest('base64url')}`,
        'our own session': signToken({ userId: '1', username: 'x' }, { expiresIn: '7d' }),
        'nothing': undefined,
        'not a note': { a: 1 }
    })) {
        const res = await api.tap(credential);
        assert.equal(res.statusCode, 401, why);
        assert.equal(session(res), null, why);
    }
    assert.equal(api.saved.length, 0);
    assert.match((await api.tap(note({ email_verified: false }))).body.data.to, /google_error=unverified_email/);
}));

test('other sites can’t sign anybody in, and nobody is led away from ours', () => withApi([], async (api) => {
    assert.equal((await api.tap(note(), '/', { origin: 'https://example.com' })).statusCode, 403);
    assert.equal((await api.tap(note(), '/', { origin: undefined })).statusCode, 403);
    assert.equal((await api.call('google-tap', { method: 'GET' })).statusCode, 405);
    for (const away of ['https://example.com/x', '//example.com', '/\\example.com', 'javascript:alert(1)']) assert.equal(new URL((await api.tap(note(), away)).body.data.to).origin, SITE, away);
}));

test('Google’s keys are looked up once, and again for an unknown one, but not more than once a minute', () => withApi([], async (api) => {
    await Promise.all([api.tap(note()), api.tap(note()), api.tap(note())]);
    assert.equal(api.asked, 1);
    await api.tap(note({}, { kid: 'key-2' })); await api.tap(note({}, { kid: 'key-3' }));
    assert.equal(api.asked, 1);
}));

test('the page hears for whom to ask, and the way to Google and back ends as before', () => withApi([], async (api) => {
    const told = (await api.call('providers', { method: 'GET' })).body.data;
    assert.deepEqual([told.google, told.googleId], [true, ID]);
    const start = await api.call('google-start', { method: 'GET', query: { returnTo: '/collection' } });
    assert.equal(start.statusCode, 302);
    const cookie = [].concat(start.getHeader('Set-Cookie')).find((one) => one.startsWith('abs_google_oauth_state=')).split(';')[0];
    const state = new URL(start.getHeader('Location')).searchParams.get('state');
    const end = await api.call('google-callback', { method: 'GET', query: { code: 'abc', state }, headers: { cookie } });
    assert.deepEqual([end.statusCode, end.getHeader('Location'), api.code], [302, `${SITE}/collection?auth_event=sign_up&auth_method=google`, 'abc']);
    assert.equal(session(end).username, api.saved[0].username);
    assert.match(api.saved[0].username, /^[A-Za-z]+\d{2,4}$/);
    assert.equal(api.saved[0].publicNameChosen, false);
    const cancelled = await api.call('google-callback', { method: 'GET', query: { error: 'access_denied', state }, headers: { cookie } });
    assert.match(cancelled.getHeader('Location'), /\/login\?google_error=cancelled&message=.*returnTo=%2Fcollection$/);
    const stale = await api.call('google-callback', { method: 'GET', query: { code: 'abc', state } });
    assert.match(stale.getHeader('Location'), /google_error=invalid_state/);
    globalThis.fetch = async () => new Response('no', { status: 500 });
    const broken = await api.call('google-callback', { method: 'GET', query: { code: 'abc', state }, headers: { cookie } });
    assert.match(broken.getHeader('Location'), /google_error=oauth_failed/);
}));
