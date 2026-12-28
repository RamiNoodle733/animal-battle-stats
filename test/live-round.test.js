'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ServerResponse } = require('node:http');
const settings = require('../data/own-rounds.json');
const Round = require('../lib/models/OwnRound');
const { DAY } = require('../lib/game-day.mjs');
const { liveAddress } = require('../server/live-round');
const { handle } = require('../server/standalone');
const marks = '?utm_source=live&utm_medium=short-address&utm_campaign=live';
const fallback = '/extreme-diff' + marks;
const target = '/round/bc23456' + marks;
const now = Date.UTC(2026, 11, 28);

function stream(t, value = 'a'.repeat(64)) {
    const before = settings.stream;
    t.after(() => { settings.stream = before; });
    settings.stream = value;
}

test('GET and HEAD for both live paths skip the database when no stream is set', async t => {
    stream(t, null);
    const connect = t.mock.fn();
    assert.equal(await liveAddress(connect)(), fallback);
    assert.equal(connect.mock.callCount(), 0);
    for (const method of ['GET', 'HEAD']) for (const url of ['/live', '/live/?other=1']) {
        const req = { method, url, headers: {}, socket: {} };
        const res = new ServerResponse(req);
        await handle(req, res);
        assert.equal(res.statusCode, 302);
        assert.equal(res.getHeader('Location'), fallback);
        assert.equal(res.getHeader('Cache-Control'), 'no-store');
        assert.equal(res.getHeader('X-Robots-Tag'), 'noindex');
        assert.ok(res.writableEnded);
    }
});

test('500 live opens share the newest indexed read for ten seconds, including misses', async t => {
    stream(t);
    t.mock.timers.enable({ apis: ['Date'], now });
    const calls = [];
    t.mock.method(Round, 'findOne', (filter, fields) => {
        const call = { filter, fields };
        calls.push(call);
        return {
            sort(order) { call.order = order; return this; },
            hint(index) { call.index = index; return this; },
            setOptions(options) { call.ms = options.maxTimeMS; return this; },
            async lean() { return calls.length === 1 ? { _id: 'bc23456' } : null; }
        };
    });
    const location = liveAddress(async () => {});
    assert.deepEqual(new Set(await Promise.all(Array.from({ length: 500 }, location))), new Set([target]));
    t.mock.timers.tick(9999);
    assert.equal(await location(), target);
    assert.deepEqual(calls, [{
        filter: { guest: settings.stream, at: { $gte: new Date(now - 7 * DAY), $lte: new Date(now) } },
        fields: { _id: 1 }, order: { at: -1 }, index: { guest: 1, at: -1 }, ms: 1500
    }]);
    t.mock.timers.tick(1);
    assert.equal(await location(), fallback);
    assert.equal(await location(), fallback);
    assert.equal(calls.length, 2);
});

test('a broken read or slow connection sends the crowd to the daily game', async t => {
    stream(t);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.mock.method(Round, 'findOne', () => { throw new Error('offline'); });
    assert.equal(await liveAddress(async () => {})(), fallback);
    const slow = liveAddress(() => new Promise(() => {}));
    const answer = slow();
    t.mock.timers.tick(1500);
    assert.equal(await answer, fallback);
    assert.equal(await slow(), fallback);
});

test('a query still waiting at 1.5 seconds is aborted and cannot overwrite the fallback', async t => {
    stream(t);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const read = Promise.withResolvers();
    let signal;
    t.mock.method(Round, 'findOne', () => ({
        sort() { return this; }, hint() { return this; },
        setOptions(options) { signal = options.signal; return this; },
        lean() { return read.promise; }
    }));
    const location = liveAddress(async () => {});
    const answer = location();
    await Promise.resolve();
    t.mock.timers.tick(1499);
    assert.equal(signal.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(signal.aborted, true);
    assert.equal(await answer, fallback);
    read.resolve({ _id: 'bc23456' });
    assert.equal(await location(), fallback);
});

test('the Worker handles an absent, failed or stalled backend and forwards the live HEAD redirect', async t => {
    const worker = await import('../edge/worker.mjs');
    const env = { ABS_ORIGIN: 'https://backend.test' };
    const visit = (path, options = env) => worker.handle(new Request('https://site.test' + path, { method: 'HEAD' }), options);
    function check(reply, destination) {
        assert.equal(reply.status, 302);
        assert.equal(reply.headers.get('Location'), destination);
        assert.equal(reply.headers.get('Cache-Control'), 'no-store');
        assert.equal(reply.headers.get('X-Robots-Tag'), 'noindex');
        assert.equal(reply.body, null);
    }
    t.mock.method(console, 'error', () => {});
    t.mock.timers.enable({ apis: ['setTimeout'] });
    check(await visit('/live', {}), fallback);
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
    check(await visit('/live/'), fallback);
    fetch.mock.mockImplementation(() => new Promise(() => {}));
    const waiting = visit('/live');
    t.mock.timers.tick(2500);
    check(await waiting, fallback);
    assert.ok(fetch.mock.calls[1].arguments[1].signal.aborted);
    fetch.mock.mockImplementation(async () => new Response(null, { status: 302, headers: {
        Location: target, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'
    } }));
    check(await visit('/live/'), target);
    const [url, options] = fetch.mock.calls.at(-1).arguments;
    assert.equal(url, env.ABS_ORIGIN + '/live/');
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
});
