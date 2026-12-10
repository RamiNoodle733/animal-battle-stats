'use strict';

// World Stats activity: the answer takes seconds to build, so api/community.js keeps
// each range's answer in memory (globeBody).
const test = require('node:test');
const assert = require('node:assert/strict');

// The handler's modules want these when they load; nothing here connects or signs in.
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/globe-cache-test';
process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
const { globeBody, globeCache } = require('../api/community')._test;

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
