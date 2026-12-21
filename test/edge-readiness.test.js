'use strict';

// Run the real CLI with local responses and a virtual clock. No network or real sleeps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const source = fs.readFileSync(require.resolve('../scripts/edge/check-edge.js'), 'utf8');
const current = { version: '4.34.6', commit: '70256a3565f52e03d5db955593864375c9bee941', builtAt: '2026-12-21T15:33:45.633Z' };
const stale = { ...current, version: '4.34.5', commit: '371cea55c384c41ca70b9f8422ff5bd267ea5bd5' };

async function run(samples, { staging = true, broken, commit = current.commit } = {}) {
    const base = staging ? 'https://abs.example.workers.dev' : 'https://animalbattlestats.com';
    const argv = ['node', 'check-edge.js', '--url', base];
    if (commit !== null) argv.push('--commit', commit);
    const calls = [], versions = [], log = [];
    let now = 0, exit;
    const html = '<html><script src="/_astro/app.js"></script></html>';
    const reply = (body = '', status = 200, headers = {}) => ({ status, headers: new Headers(headers), text: async () => body });
    const redirect = location => reply('', 308, { location });
    const routes = {
        '/': reply(html, 200, { 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff',
            'strict-transport-security': 'max-age=63072000', 'x-robots-tag': staging ? 'noindex' : 'index' }),
        '/robots.txt': reply('User-agent: *\nAllow: /\nDisallow: /api/'),
        '/stats/': redirect('/stats?x=1'), '/stats.html': redirect('/stats?x=1'),
        '/battle': redirect('/compare?a=lion&b=tiger'), '/methodology': redirect('/about#model'),
        '/_astro/app.js': reply('', 200, { 'cache-control': 'immutable' }),
        '/images/favicon-32.png': reply('', 200, { 'content-type': 'image/png', 'cache-control': 'max-age=31536000' }),
        '/images/animals/no-such-picture-for-the-check.webp': reply('', 404),
        '/no-such-page-for-the-check': reply(html, 404), '/profile/some-user-for-the-check': reply(html),
        '/healthz': reply(JSON.stringify({ edge: true, host: 'animalbattlestats.com', clientAddress: '127.0.0.1' })),
        '/api/auth': reply('{}'), '/api/no-such-endpoint-for-the-check': reply('', 404),
        '/compare/no-such-animal-vs-another-one': reply('', 404), '/site-activity_xV4PFzoF89': reply('', 410),
        '/api/community': reply('{}')
    };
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
                    if (pathname === '/') return reply(html); // 200 but missing security headers
                    return reply('', 503);
                }
                return routes[pathname] || reply();
            }
            if (versions.length > 12) throw new Error('unbounded retry');
            const sample = samples[Math.min(versions.length, samples.length - 1)];
            versions.push({ now, timeout: init.signal.ms });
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

test('only workers.dev commit checks wait for two consecutive exact matches', async () => {
    const healthy = await run([current]);
    assert.equal(healthy.exit, 0, healthy.log);
    assert.equal(healthy.versions.length, 2);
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
        assert.equal(result.exit, options.commit === null ? 0 : 1);
    }
});

test('wrong, flipping or late revisions cannot pass the deployment budget', async () => {
    for (const sequence of [[stale], [{ ...current, commit: current.commit.slice(0, 12) + 'a'.repeat(28) }],
        [stale, current, stale, current, stale, current, stale, current, stale]]) {
        const result = await run(sequence);
        assert.equal(result.exit, 1, result.log);
        assert.ok(result.versions.length > 1 && result.versions.length <= 8);
        assert.ok(result.now <= 15000);
        for (const { now, timeout } of result.versions) assert.ok(now + timeout <= 15000);
    }
    const late = await run([current, { ...current, delay: 16000 }]);
    assert.equal(late.exit, 1, late.log);
});

test('bad version responses fail immediately, and other edge failures stay failures', async () => {
    for (const bad of [{ ...current, status: 503 }, { error: 'network error' }, { raw: '{' }, { raw: 'null' },
        { ...current, commit: 'short' }, { ...current, version: '' }, { ...current, builtAt: 'invalid' },
        { ...current, headers: { 'cache-control': 'public, x-no-store' } },
        { ...current, headers: { age: '30' } }, { ...current, headers: { 'cf-cache-status': 'STALE' } },
        { ...current, headers: { 'content-type': 'text/html' } }]) {
        const result = await run([stale, bad, current]);
        assert.equal(result.exit, 1, result.log);
        assert.equal(result.versions.length, 2, result.log);
    }
    for (const broken of ['/', '/healthz', '/api/community']) {
        const result = await run([current], { broken });
        assert.equal(result.exit, 1, result.log);
        assert.ok(result.calls.includes(broken));
        assert.equal(result.versions.length, broken === '/' ? 1 : 2);
    }
});
