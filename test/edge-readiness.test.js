'use strict';

// Run the real CLI with local responses and a virtual clock. No network or real sleeps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const source = fs.readFileSync(require.resolve('../scripts/edge/check-edge.js'), 'utf8');
const current = { version: '4.34.6', commit: '70256a3565f52e03d5db955593864375c9bee941', builtAt: '2026-12-21T15:33:45.633Z' };
const stale = { ...current, version: '4.34.5', commit: '371cea55c384c41ca70b9f8422ff5bd267ea5bd5' };

async function run(samples, { staging = true, broken, commit = current.commit, backendCommit, alone, marked, usedUp } = {}) {
    const base = staging ? 'https://abs.example.workers.dev' : 'https://animalbattlestats.com';
    const argv = ['node', 'check-edge.js', '--url', base];
    if (commit !== null) argv.push('--commit', commit);
    if (backendCommit) argv.push('--backend-commit', backendCommit);
    if (alone) argv.push('--pictures-alone');
    const calls = [], versions = [], log = [];
    let now = 0, exit;
    const html = '<html><script src="/_astro/app.js"></script></html>';
    const reply = (body = '', status = 200, headers = {}) => ({ status, headers: new Headers(headers), text: async () => body });
    const redirect = location => reply('', 308, { location });
    const routes = {
        '/': reply(html, 200, { 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff',
            'strict-transport-security': 'max-age=63072000', 'x-robots-tag': staging ? 'noindex' : 'index' }),
        ...Object.fromEntries(['/embed', '/login', '/tier-list/feral-animal-survival'].map(path => [path, reply(html, 200, { 'x-frame-options': 'DENY' })])),
        ...Object.fromEntries(['feral', 'savannah-life', 'pixel-savannah'].map(game => ['/embed/' + game, reply(html, 200, { 'content-security-policy': 'frame-ancestors *' })])),
        '/robots.txt': reply('User-agent: *\nAllow: /\nDisallow: /api/'),
        '/stats/': redirect('/stats?x=1'), '/stats.html': redirect('/stats?x=1'),
        '/vs': reply('<meta property="og:image" content="https://animalbattlestats.com/matchup-card/v5/african-lion/1/gorilla/1/neutral.jpg">'),
        '/battle': redirect('/compare?a=lion&b=tiger'), '/methodology': redirect('/about#model'),
        '/_astro/app.js': reply('', 200, { 'cache-control': 'immutable' }),
        '/images/favicon-32.png': reply('', 200, { 'content-type': 'image/png', 'cache-control': 'max-age=31536000' }),
        '/images/animals/no-such-picture-for-the-check.webp': reply('', 404),
        '/no-such-page-for-the-check': reply(html, 404), '/profile/some-user-for-the-check': reply(html),
        '/healthz': reply(JSON.stringify({ edge: true, commit: stale.commit, host: 'animalbattlestats.com', clientAddress: '127.0.0.1' })),
        '/api/auth': reply('{}'), '/api/no-such-endpoint-for-the-check': reply('', 404),
        '/compare/no-such-animal-vs-another-one': reply('', 404), '/site-activity_xV4PFzoF89': reply('', 410),
        '/api/community': reply('{}')
    };
    if (marked) routes['/images/favicon-32.png'].headers.set('x-abs-pictures', '1');
    // What Cloudflare answers in place of the Worker once the day's free requests are used up. Built files stay.
    if (usedUp) for (const path of Object.keys(routes)) {
        if (!/^\/(?:$|embed|login|tier-list|robots|_astro)/.test(path)) routes[path] = reply('<html>Error 1027</html>', 429);
    }
    await runInNewContext(source, {
        URL, performance: { now: () => now },
        process: { argv, exit: code => { exit = code; } },
        console: { log: message => log.push(message), error: message => log.push(message) },
        setTimeout: (resolve, ms) => { now += ms; resolve(); },
        AbortSignal: { timeout: ms => ({ ms }) },
        fetch: async (url, init) => {
            const { pathname } = new URL(url);
            if (pathname !== '/version.json') {
                calls.push(pathname);
                if (pathname === broken) {
                    if (pathname === '/' || pathname.startsWith('/embed')) return reply(html); // 200 but missing security headers
                    return reply('', 503);
                }
                return routes[pathname] || reply();
            }
            if (versions.length >= 15) throw new Error('unbounded retry');
            const sample = samples[Math.min(versions.length, samples.length - 1)];
            versions.push({ now, timeout: init.signal.ms, cache: init.cache, redirect: init.redirect });
            if (sample.error) throw new Error(sample.error);
            now += sample.delay || 0;
            return reply(sample.raw ?? JSON.stringify(sample), sample.status || 200, {
                'content-type': 'application/json', 'cache-control': 'no-store, max-age=0', ...sample.headers
            });
        }
    });
    assert.equal(new Set(calls).size, calls.length, 'non-version checks run at most once');
    return { exit, calls, versions, now, log: log.join('\n') };
}

test('a split release requires the test address to reach the pictures Worker', async () => {
    assert.equal((await run([current], { alone: true })).exit, 1);
    assert.equal((await run([current], { alone: true, marked: true })).exit, 0);
});

test('above the day\'s free requests only the built files are checked, and a broken one still counts', async () => {
    const result = await run([current], { usedUp: true, alone: true, backendCommit: current.commit });
    assert.equal(result.exit, 0, result.log);
    assert.match(result.log, /^skip {2}API answers through the edge$/m);
    assert.match(result.log, /^ok {4}pages are built from /m);
    assert.match(result.log, /\n\d\d check\(s\) not made: the day's free requests are used up/);
    for (const broken of ['/', '/robots.txt', '/embed/feral']) assert.equal((await run([current], { usedUp: true, broken })).exit, 1, broken);
    assert.equal((await run([stale], { usedUp: true })).exit, 1);
});

test('backend and page checks require their own exact commits', async () => {
    assert.equal((await run([current], { backendCommit: stale.commit })).exit, 0);
    assert.equal((await run([current], { backendCommit: current.commit })).exit, 1);
    assert.equal((await run([stale], { backendCommit: stale.commit })).exit, 1);
});

test('only workers.dev commit checks wait for two consecutive exact matches', async () => {
    const healthy = await run([current]);
    assert.equal(healthy.exit, 0, healthy.log);
    assert.deepEqual(healthy.versions.map(v => v.now), [0, 2000]);
    assert.ok(healthy.calls.includes('/api/community'));
    for (const sequence of [[stale, current], [current, stale, current]]) {
        const result = await run(sequence);
        assert.equal(result.exit, 0, result.log);
        assert.equal(result.versions.length, sequence.length + 1);
        assert.deepEqual(result.calls, healthy.calls);
        assert.ok(result.now > 0 && result.now <= 15000);
    }
    for (const options of [{ staging: false }, { commit: null }]) {
        const result = await run([stale, current], options);
        assert.equal(result.versions.length, 1);
        assert.equal(result.versions[0].timeout, 120000);
        assert.equal(result.now, 0);
        assert.equal(result.exit, options.commit === null ? 0 : 1);
    }
});

test('workers.dev can regress after a match and stabilize beyond 15s', async t => {
    // Reproduce the release race: old, new, old through 20s, then new at 22s and 24s.
    const deployed = { ...current, version: '4.35.0', commit: '1af3bc86eade90260d14ba7eee076098e2a992d8' };
    const prior = { ...stale, version: '4.34.9', commit: 'f6d23d4348c118f24609981279b9f05d4674bc92' };
    const result = await run([prior, deployed, ...Array(9).fill(prior), deployed, deployed], { commit: deployed.commit });
    assert.equal(result.exit, 0, result.log);
    assert.deepEqual(result.versions.map(v => v.now), Array.from({ length: 13 }, (_, i) => i * 2000));
    for (const v of result.versions) {
        assert.equal(v.cache, 'no-store');
        assert.equal(v.redirect, 'manual');
        assert.ok(v.timeout <= 15000 && v.now + v.timeout <= 30000);
    }
    assert.deepEqual(result.calls, (await run([current])).calls);
    t.diagnostic('Old at 0s, new at 2s, old through 20s, confirmed at 22s and 24s. Other routes checked once.');
});

test('wrong, flipping or late revisions cannot pass the deployment budget', async () => {
    for (const sequence of [[stale], [{ ...current, commit: current.commit.slice(0, 12) + 'a'.repeat(28) }],
        Array.from({ length: 16 }, (_, i) => i % 2 ? stale : current), [...Array(14).fill(stale), current]]) {
        const result = await run(sequence);
        assert.equal(result.exit, 1, result.log);
        assert.match(result.log, /twice within 30s/);
        assert.equal(result.versions.length, 15);
        assert.equal(result.now, 28000);
        for (const { now, timeout } of result.versions) assert.ok(now + timeout <= 30000);
    }
    const late = await run([current, { ...current, delay: 16000 }]);
    assert.equal(late.exit, 1, late.log);
    assert.match(late.log, /twice within 15s/);
    const slow = await run([stale, { ...current, delay: 15000 }, current]);
    assert.equal(slow.exit, 1, slow.log);
    assert.equal(slow.versions.length, 2);
    const deadline = await run([...Array(13).fill(stale), current, { ...current, delay: 2000 }]);
    assert.equal(deadline.exit, 1, deadline.log);
    assert.equal(deadline.now, 30000);
    assert.equal(deadline.versions.at(-1).timeout, 2000);
});

test('bad version responses fail immediately, and other edge failures stay failures', async () => {
    for (const bad of [{ ...current, status: 503 }, { error: 'network error' }, { raw: '{' }, { raw: 'null' },
        { ...current, commit: 'short' }, { ...current, version: '' }, { ...current, builtAt: 'invalid' },
        { ...current, headers: { 'cache-control': 'public, x-no-store' } },
        { ...current, headers: { age: '30' } }, { ...current, headers: { 'cf-cache-status': 'STALE' } },
        { ...current, headers: { 'content-type': 'text/html' } }]) {
        // Errors must stop polling immediately, including after the original window.
        for (const count of [1, 8]) {
            const result = await run([...Array(count).fill(stale), bad, current]);
            assert.equal(result.exit, 1, result.log);
            assert.equal(result.versions.length, count + 1, result.log);
            assert.equal(result.now, count * 2000);
        }
    }
    for (const broken of ['/', '/embed', '/embed/feral', '/healthz', '/api/community']) {
        const result = await run([current], { broken });
        assert.equal(result.exit, 1, result.log);
        assert.ok(result.calls.includes(broken));
        assert.equal(result.versions.length, broken === '/' || broken.startsWith('/embed') ? 1 : 2);
    }
});
