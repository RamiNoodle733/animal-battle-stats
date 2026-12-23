#!/usr/bin/env node
'use strict';

// Start a packaged bundle (or this checkout) with synthetic settings and check
// that it routes like Vercel: clean URLs, redirects, rewrites, headers, media
// redirects, precompressed assets, the API, and spoofed forwarding headers.
//
//   node scripts/render/smoke-bundle.js render-bundle
//   node scripts/render/smoke-bundle.js --url https://abs.onrender.com   (no spawn)
//
// Exits non-zero on the first failed check.

const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const net = require('node:net');

const urlIndex = process.argv.indexOf('--url');
const remote = urlIndex === -1 ? null : process.argv[urlIndex + 1].replace(/\/+$/, '');
const bundleDir = path.resolve(remote ? '.' : (process.argv[2] || 'render-bundle'));

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
        server.on('error', reject);
    });
}

async function waitFor(base, child) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        if (child && child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
        try {
            const response = await fetch(`${base}/healthz`);
            if (response.ok) return;
        } catch (_error) { /* not up yet */ }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('server did not start');
}

async function main() {
    let base = remote;
    let child = null;
    let output = '';
    if (!remote) {
        const port = await freePort();
        base = `http://127.0.0.1:${port}`;
        child = spawn(process.execPath, ['server/standalone.js'], {
            cwd: bundleDir,
            env: {
                ...process.env,
                PORT: String(port),
                MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:1/abs-synthetic?serverSelectionTimeoutMS=500',
                JWT_SECRET: process.env.JWT_SECRET || 'synthetic-smoke-test-secret-0123456789abcdef'
            },
            stdio: ['ignore', 'pipe', 'pipe']
        });
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.stderr.on('data', (chunk) => { output += chunk; });
    }

    const results = [];
    const request = (pathname, options = {}) => fetch(`${base}${pathname}`, { redirect: 'manual', ...options });
    const check = async (name, run) => {
        try {
            await run();
            results.push(['ok', name]);
        } catch (error) {
            results.push(['FAIL', `${name}: ${error.message}`]);
        }
    };
    const expect = (condition, message) => { if (!condition) throw new Error(message); };
    // fetch() will not send a custom Host header; these checks need one.
    const rawGet = (pathname, headers) => new Promise((resolve, reject) => {
        const target = new URL(base);
        http.get({ host: target.hostname, port: target.port, path: pathname, headers }, (response) => {
            let body = '';
            response.on('data', (chunk) => { body += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
        }).on('error', reject);
    });

    try {
        await waitFor(base, child);
        const info = await (await request('/version.json')).json();

        await check('home page', async () => {
            const response = await request('/');
            expect(response.status === 200, `status ${response.status}`);
            expect(/text\/html/.test(response.headers.get('content-type')), response.headers.get('content-type'));
            expect(response.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff header');
            expect((await response.text()).includes('Animal Battle Stats'), 'no site title');
        });
        await check('animal profile (clean URL)', async () => {
            const response = await request('/stats/orca');
            expect(response.status === 200, `status ${response.status}`);
            expect((await response.text()).toLowerCase().includes('orca'), 'no orca text');
        });
        await check('.html redirects to clean URL', async () => {
            const response = await request('/stats/orca.html?x=1');
            expect(response.status === 308 && response.headers.get('location') === '/stats/orca?x=1', `${response.status} ${response.headers.get('location')}`);
        });
        await check('trailing slash redirect', async () => {
            const response = await request('/stats/');
            expect(response.status === 308 && response.headers.get('location') === '/stats', `${response.status} ${response.headers.get('location')}`);
        });
        await check('vercel.json redirect', async () => {
            const response = await request('/battle');
            expect(response.status === 308 && response.headers.get('location') === '/compare', `${response.status} ${response.headers.get('location')}`);
        });
        await check('rewrite /profile/:username', async () => {
            const response = await request('/profile/someone');
            expect(response.status === 200 && /text\/html/.test(response.headers.get('content-type')), `status ${response.status}`);
        });
        await check('rewrite /community/:tab', async () => {
            const response = await request('/community/talk');
            expect(response.status === 200, `status ${response.status}`);
        });
        await check('unknown page is 404 with the site 404 page', async () => {
            const response = await request('/no-such-page-xyz');
            expect(response.status === 404, `status ${response.status}`);
            expect(/text\/html/.test(response.headers.get('content-type')), 'not html');
        });
        await check('path traversal stays inside the site', async () => {
            for (const probe of ['/..%2fpackage.json', '/%2e%2e/server/standalone.js', '/_astro/..%5c..%5cpackage.json']) {
                const response = await request(probe);
                // 400: Render's edge (Cloudflare) refuses the request before it reaches the app.
                expect([400, 404, 308].includes(response.status), `${probe} -> ${response.status}`);
                expect(!(await response.text()).includes('"dependencies"'), `${probe} leaked a file`);
            }
        });
        await check('precompressed brotli', async () => {
            const response = await request('/stats', { headers: { 'Accept-Encoding': 'br' } });
            expect(response.headers.get('content-encoding') === 'br' || remote, `encoding ${response.headers.get('content-encoding')}`);
            expect((await response.text()).length > 1000, 'empty body');
        });
        await check('conditional GET returns 304', async () => {
            const first = await request('/stats/orca');
            const etag = first.headers.get('etag');
            expect(etag, 'no etag');
            const second = await request('/stats/orca', { headers: { 'If-None-Match': etag } });
            expect(second.status === 304, `status ${second.status}`);
        });
        await check('hashed assets are immutable', async () => {
            const html = await (await request('/')).text();
            const asset = (html.match(/\/_astro\/[^"' )]+\.(?:css|js)/) || [])[0];
            expect(asset, 'no /_astro asset in home page');
            const response = await request(asset);
            expect(response.status === 200 && /immutable/.test(response.headers.get('cache-control')), `${asset} ${response.status} ${response.headers.get('cache-control')}`);
        });
        await check('version.json is not cached', async () => {
            const response = await request('/version.json');
            expect(/no-store/.test(response.headers.get('cache-control')), response.headers.get('cache-control'));
            expect(info.version && info.commit, 'version.json missing version/commit');
        });
        await check('images go to the media origin (or are served)', async () => {
            const response = await request('/images/og-image.png');
            if (response.status === 302) {
                const location = response.headers.get('location');
                expect(/^https:\/\//.test(location) && location.endsWith('/images/og-image.png'), location);
                const media = await fetch(location, { method: 'HEAD' });
                expect(media.status === 200, `media origin ${media.status} for ${location}`);
            } else {
                expect(response.status === 200, `status ${response.status}`);
            }
        });
        await check('favicon redirect', async () => {
            const response = await request('/favicon.ico');
            expect(response.status === 307 && response.headers.get('location') === '/images/favicon-32.png', `${response.status} ${response.headers.get('location')}`);
        });
        await check('API: animal by slug', async () => {
            const response = await request('/api/animals/orca');
            expect(response.status === 200, `status ${response.status}`);
            const body = await response.json();
            expect(body.success !== false, JSON.stringify(body).slice(0, 200));
        });
        await check('API: search', async () => {
            const response = await request('/api/search?q=orca');
            expect(response.status === 200, `status ${response.status}`);
            expect(JSON.stringify(await response.json()).toLowerCase().includes('orca'), 'orca not found');
        });
        await check('API: guest session check', async () => {
            const response = await request('/api/auth?action=me');
            expect(response.status === 200, `status ${response.status}`);
            expect(/no-store/.test(response.headers.get('cache-control')), 'session answer must not be cached');
        });
        await check('API: a guest cannot save an Extreme Diff game', async () => {
            const response = await request('/api/auth?action=extreme', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com' },
                body: JSON.stringify({ games: [{ day: 0, picks: [null, null, null, null, null, null, null] }] })
            });
            expect(response.status === 401, `status ${response.status}`);
        });
        await check('API: invalid JSON is a 400', async () => {
            const response = await request('/api/auth?action=login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: 'https://animalbattlestats.com' },
                body: '{not json'
            });
            expect(response.status === 400, `status ${response.status}`);
        });
        await check('API: oversized body is a 413', async () => {
            const response = await request('/api/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ q: 'x'.repeat(5 * 1024 * 1024) })
            });
            expect(response.status === 413, `status ${response.status}`);
        });
        await check('API: unknown function is 404', async () => {
            const response = await request('/api/does-not-exist');
            expect(response.status === 404, `status ${response.status}`);
        });
        await check('matchup link without a page redirects', async () => {
            const pages = await (await request('/data/matchup-pages.json')).json();
            const [a, b] = String(pages[0]).split('-vs-');
            const response = await request(`/compare/${b}-vs-${a}`);
            expect([301, 302, 307, 308].includes(response.status), `/compare/${b}-vs-${a} -> ${response.status}`);
        });
        if (!remote) {
            await check('spoofed forwarding headers are replaced', async () => {
                const response = await rawGet('/healthz?headers=1', {
                    Host: 'abs-test.onrender.com',
                    'CF-Connecting-IP': '203.0.113.7',
                    'X-Forwarded-For': '198.51.100.1, 10.0.0.1',
                    'X-Vercel-Forwarded-For': '192.0.2.99',
                    'X-Vercel-IP-City': 'Spoofville'
                });
                const body = JSON.parse(response.body);
                expect(body.clientAddress === '203.0.113.7' || body.clientAddress === '10.0.0.1', `client ${body.clientAddress}`);
                expect(body.received['x-vercel-ip-city'] === 'Spoofville', 'echo should show what was received');
            });
            await check('www redirects to the canonical host', async () => {
                const response = await rawGet('/stats/orca', { Host: 'www.animalbattlestats.com' });
                const location = response.headers.location;
                expect(response.status === 308 && location === 'https://animalbattlestats.com/stats/orca', `${response.status} ${location}`);
            });
        }
    } finally {
        if (child) child.kill('SIGTERM');
    }

    for (const [status, name] of results) console.log(`${status.padEnd(4)} ${name}`);
    const failed = results.filter(([status]) => status !== 'ok');
    if (failed.length) {
        if (output) console.log(`--- server output ---\n${output.slice(-4000)}`);
        process.exit(1);
    }
    console.log(`${results.length} checks passed against ${base}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
