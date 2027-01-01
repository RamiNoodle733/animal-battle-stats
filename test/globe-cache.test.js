'use strict';

// World Stats activity: one answer for every range reads the whole visit log, so
// api/community.js keeps it in memory and in the database (globeBody, globeStore).
const test = require('node:test');
const assert = require('node:assert/strict');

// The handler's modules want these when they load; nothing here connects or signs in.
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/globe-cache-test';
process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
const { globeBody, globeCache, globeFor } = require('../api/community')._test;

const counter = (make) => {
    const build = async (range) => { build.calls += 1; return make(build.calls, range); };
    build.calls = 0;
    return build;
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('visitors who ask together share one build, and a fresh copy is served as it is', async () => {
    globeCache.delete('t-fresh');
    const build = counter((n, range) => ({ n, range }));
    const [first, second] = await Promise.all([globeBody('t-fresh', build), globeBody('t-fresh', build)]);
    assert.deepEqual(first, { n: 1, range: 't-fresh' });
    assert.equal(second, first);
    assert.equal(await globeBody('t-fresh', build), first);
    assert.equal(build.calls, 1);
});

test('an old copy is served at once and rebuilt behind it', async () => {
    globeCache.delete('t-stale');
    const build = counter((n) => ({ n }));
    await globeBody('t-stale', build);
    // freshMs 0: every copy counts as old.
    assert.deepEqual(await globeBody('t-stale', build, 0), { n: 1 });
    await settle();
    assert.equal(build.calls, 2);
    assert.deepEqual(await globeBody('t-stale', build), { n: 2 });
    assert.equal(build.calls, 2);
});

test('a failed rebuild keeps the copy in hand, and a failed first build is tried again', async () => {
    globeCache.delete('t-fail');
    let fail = true;
    const build = counter((n) => { if (fail) throw new Error('database away'); return { n }; });
    await assert.rejects(globeBody('t-fail', build), /database away/);
    fail = false;
    assert.deepEqual(await globeBody('t-fail', build), { n: 2 });
    fail = true;
    const error = console.error;
    console.error = () => {};
    try {
        assert.deepEqual(await globeBody('t-fail', build, 0), { n: 2 });
        await settle();
    } finally {
        console.error = error;
    }
    assert.equal(build.calls, 3);
    fail = false;
    assert.deepEqual(await globeBody('t-fail', build), { n: 2 });
});

test('a restarted server serves the stored answer and builds a new one only when that is old', async () => {
    const saved = [];
    const store = { load: async () => ({ at: Date.now() - 1000, body: { n: 'stored' } }), save: async (value) => { saved.push(value); } };
    globeCache.delete('t-store');
    const build = counter((n) => ({ n }));
    const [first, second] = await Promise.all([globeBody('t-store', build, 5000, store), globeBody('t-store', build, 5000, store)]);
    assert.deepEqual([first, second], [{ n: 'stored' }, { n: 'stored' }]);
    assert.equal(build.calls, 0);
    // Older than allowed: served once more, and the new one is stored.
    assert.deepEqual(await globeBody('t-store', build, 500, store), { n: 'stored' });
    await settle();
    assert.deepEqual(await globeBody('t-store', build, 5000, store), { n: 1 });
    assert.deepEqual(saved.map((value) => value.body), [{ n: 1 }]);
    assert.ok(Date.now() - saved[0].at < 1000);
});

test('without a stored answer, or without the database, it is built', async () => {
    const error = console.error;
    console.error = () => {};
    try {
        for (const load of [async () => null, async () => { throw new Error('away'); }]) {
            globeCache.delete('t-none');
            const build = counter((n) => ({ n }));
            assert.deepEqual(await globeBody('t-none', build, 5000, { load, save: async () => { throw new Error('away'); } }), { n: 1 });
            assert.deepEqual(await globeBody('t-none', build, 5000, { load, save: async () => {} }), { n: 1 });
            assert.equal(build.calls, 1);
        }
        await settle();
    } finally {
        console.error = error;
    }
});

test('a shorter range is cut out of the one answer, which stays whole', () => {
    const now = Date.UTC(2026, 11, 31, 12);
    const trend = Array.from({ length: 60 }, (_, i) => ({ day: new Date(now - (59 - i) * 86400000).toISOString().slice(0, 10), events: i }));
    const body = { success: true, data: { trend, trendRange: 'all', summary: { totalEvents: 9 } } };
    const cut = globeFor(body, '14d', now);
    assert.equal(cut.data.trend.length, 15);
    assert.equal(cut.data.trend[0].day, '2026-12-17');
    assert.equal(cut.data.trendRange, '14d');
    assert.deepEqual(cut.data.summary, { totalEvents: 9 });
    assert.equal(body.data.trend.length, 60);
    assert.equal(globeFor(body, 'all', now), body);
});
