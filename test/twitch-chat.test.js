'use strict';

// The page that reads a streamer's Twitch chat, against a pretend Twitch: what happens when its access runs out
// in the middle of a long stream (dev.twitch.tv/docs/authentication/refresh-tokens).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'astro', 'src', 'scripts', 'twitch-chat.js')).href);
const moment = () => new Promise((resolve) => setImmediate(resolve));
async function settle() { for (let turn = 0; turn < 12; turn += 1) await moment(); }

// `good`: the access Twitch still takes. `keys`: renewal key -> what it answers with.
async function streamer(t, { good = [], keys = {}, kept = { access: 'old', renewal: 'key-1' } } = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const store = new Map(kept ? [['abs:twitch', JSON.stringify(kept)]] : []);
    const calls = [];
    const lines = [];
    const states = [];
    const turns = {}; // what the page does when it is left and shown again
    const world = {
        addEventListener: (type, act) => { turns[type] = act; },
        sessionStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) },
        WebSocket: class extends EventTarget {
            constructor(url) { super(); this.url = url; lines.push(this); }
            say(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })); }
            close() { this.closed = true; }
        },
        fetch: async (url, options = {}) => {
            const step = String(url).split('/').pop();
            const access = String(options.headers?.Authorization || '').split(' ')[1];
            const body = options.body instanceof URLSearchParams ? Object.fromEntries(options.body) : null;
            calls.push({ step, access, body });
            const answer = (status, json = {}) => ({ status, ok: status < 300, json: async () => json });
            if (step === 'validate') return good.includes(access) ? answer(200, { user_id: '1', login: 'mossgames' }) : answer(401);
            if (step === 'token') { const next = keys[body.refresh_token] ?? 400; return typeof next === 'number' ? answer(next) : answer(200, next); }
            if (step === 'subscriptions') return answer(good.includes(access) ? 202 : 401);
            return answer(200);
        }
    };
    const before = Object.fromEntries(Object.keys(world).map((key) => [key, globalThis[key]]));
    for (const [key, value] of Object.entries(world)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => { for (const [key, value] of Object.entries(before)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }); });
    const { makeTwitch } = await load();
    const twitch = makeTwitch({ clientId: 'ours', page: 'https://example.test/vs-chat', onMessage() {}, onState: (state) => states.push(state) });
    const welcome = () => lines.at(-1).say({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session' } } });
    return { twitch, calls, lines, states, turns, store, good, keys, welcome, saved: () => JSON.parse(store.get('abs:twitch') || 'null'), renewals: () => calls.filter(({ step }) => step === 'token') };
}

test('a page that was left holds no line, and coming back to it dials again', async (t) => {
    const here = await streamer(t, { good: ['old'] });
    here.turns.pageshow({ persisted: false }); // every page is shown once when it opens
    await settle();
    assert.equal(here.lines.length, 0);
    await here.twitch.connect();
    here.welcome();
    await settle();
    here.turns.pagehide();
    assert.equal(here.lines[0].closed, true, 'Twitch allows a streamer three lines at a time');
    t.mock.timers.tick(2 * 3600000);
    await settle();
    assert.equal(here.lines.length, 1, 'it does not dial by itself');
    here.turns.pageshow({ persisted: true });
    await settle();
    here.welcome();
    await settle();
    assert.equal(here.lines.length, 2);
    assert.equal(here.states.at(-1), 'on');
});

test('access that has run out is renewed without asking the streamer again', async (t) => {
    const here = await streamer(t, { good: ['new'], keys: { 'key-1': { access_token: 'new', refresh_token: 'key-2' } } });
    await here.twitch.connect();
    here.welcome();
    await settle();
    assert.deepEqual(here.states, ['connecting', 'on']);
    assert.deepEqual(here.saved(), { access: 'new', renewal: 'key-2' });
    assert.deepEqual(here.renewals().map(({ body }) => body), [{ client_id: 'ours', grant_type: 'refresh_token', refresh_token: 'key-1' }]);
    assert.equal(here.calls.at(-1).access, 'new', 'the chat is asked for with the new access');
});

test('four hours into a stream the hourly check renews it, and the chat stays connected', async (t) => {
    const here = await streamer(t, { good: ['old'], keys: { 'key-1': { access_token: 'new', refresh_token: 'key-2' }, 'key-2': { access_token: 'newer', refresh_token: 'key-3' } } });
    await here.twitch.connect();
    here.welcome();
    await settle();
    here.good.splice(0, 1, 'new'); // the first access runs out
    const alive = async (minutes) => { for (let at = 0; at < minutes * 2; at += 1) { t.mock.timers.tick(30000); here.lines.at(-1).say({ metadata: { message_type: 'session_keepalive' } }); await settle(); } };
    await alive(61);
    assert.equal(here.saved().access, 'new');
    here.good.splice(0, 1, 'newer');
    await alive(61);
    assert.deepEqual(here.saved(), { access: 'newer', renewal: 'key-3' });
    assert.deepEqual(here.states, ['connecting', 'on'], 'nobody noticed');
    assert.equal(here.lines.length, 1);
});

test('when Twitch won’t renew it, the page says so and keeps nothing', async (t) => {
    const here = await streamer(t, { keys: { 'key-1': 400 } });
    assert.equal(await here.twitch.connect(), false);
    assert.deepEqual(here.states, ['connecting', 'ended']);
    assert.equal(here.saved(), null);
    assert.equal(here.twitch.signedIn, false);
});

test('Twitch being down is no reason to sign anybody out', async (t) => {
    const here = await streamer(t, { good: ['new'], keys: { 'key-1': 503 } });
    await here.twitch.connect();
    assert.deepEqual(here.states, ['connecting', 'lost']);
    assert.equal(here.saved().renewal, 'key-1');
    here.keys['key-1'] = { access_token: 'new', refresh_token: 'key-2' };
    t.mock.timers.tick(2000);
    await settle();
    here.welcome();
    await settle();
    assert.equal(here.states.at(-1), 'on');
});

test('Twitch takes the chat away: a renewal brings it back, and a streamer who disconnected us is left alone', async (t) => {
    const here = await streamer(t, { good: ['old', 'new'], keys: { 'key-1': { access_token: 'new', refresh_token: 'key-2' } } });
    await here.twitch.connect();
    here.welcome();
    await settle();
    const taken = { metadata: { message_type: 'revocation' }, payload: { subscription: { status: 'authorization_revoked' } } };
    here.lines[0].say(taken);
    await settle();
    t.mock.timers.tick(2000);
    await settle();
    here.welcome();
    await settle();
    assert.deepEqual([here.lines.length, here.lines[0].closed, here.states.at(-1)], [2, true, 'on']);
    here.lines[1].say(taken); // key-2 is unknown to Twitch: they removed us in their settings
    await settle();
    assert.equal(here.states.at(-1), 'ended');
    assert.equal(here.twitch.signedIn, false);
});

test('a renewal key works once, so two questions at the same time share one', async (t) => {
    const here = await streamer(t, { good: ['new'], keys: { 'key-1': { access_token: 'new', refresh_token: 'key-2' } } });
    await Promise.all([here.twitch.connect(), here.twitch.connect()]);
    assert.equal(here.renewals().length, 1);
    assert.equal(here.saved().access, 'new');
});

test('whoever disconnects during a renewal stays disconnected', async (t) => {
    const here = await streamer(t, { good: ['new'], keys: { 'key-1': { access_token: 'new', refresh_token: 'key-2' } } });
    const connecting = here.twitch.connect();
    await here.twitch.leave();
    await connecting;
    assert.equal(here.twitch.signedIn, false);
    assert.equal(here.saved(), null);
});
