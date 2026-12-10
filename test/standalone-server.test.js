'use strict';

// The standalone host (server/standalone.js) must route like vercel.json does on
// Vercel, and must not trust client-sent forwarding headers.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { createRouter } = require('../server/routes');

const vercelConfig = require('../vercel.json');

test('vercel.json rules compile and match like Vercel', () => {
    const router = createRouter(vercelConfig);
    assert.deepEqual(router.redirectFor('/battle'), { destination: '/compare', status: 308 });
    assert.deepEqual(router.redirectFor('/battlepoints'), { destination: '/profile', status: 307 });
    assert.equal(router.redirectFor('/battle/extra'), null);
    assert.equal(router.rewriteFor('/profile/some_user'), '/profile');
    assert.equal(router.rewriteFor('/community/talk'), '/community');
    assert.equal(router.rewriteFor('/compare/lion-vs-tiger'), '/api/search?matchup=lion-vs-tiger');
    assert.equal(router.rewriteFor('/api/admin/analytics'), '/api/community?action=admin-analytics');
    assert.equal(router.rewriteFor('/api/cron/geolocation-repair'), '/api/community?action=geolocation-repair-cron');
    assert.equal(router.rewriteFor('/api/votes'), null, 'identity /api rewrite is not a second chance');
    assert.equal(router.rewriteFor('/profile/a/b'), null);
    const imageHeaders = router.headersFor('/images/a/b.webp').map((header) => header.key);
    assert.ok(imageHeaders.includes('Cache-Control'));
    assert.ok(imageHeaders.includes('X-Content-Type-Options'));
});

function freePort() {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

function get(port, pathname, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
        const request = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (response) => {
            let text = '';
            response.on('data', (chunk) => { text += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: text }));
        });
        request.on('error', reject);
        if (body) request.write(body);
        request.end();
    });
}

test('standalone server routes a built site', async (t) => {
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-standalone-'));
    const write = (relative, content) => {
        fs.mkdirSync(path.dirname(path.join(site, relative)), { recursive: true });
        fs.writeFileSync(path.join(site, relative), content);
    };
    write('index.html', '<h1>home</h1>');
    write('stats.html', '<h1>stats</h1>');
    write('stats/orca.html', '<h1>orca</h1>');
    write('profile.html', '<h1>profile</h1>');
    write('404.html', '<h1>missing</h1>');
    write('version.json', '{"version":"0.0.0","commit":"abc"}');
    write('_astro/app.123.js', 'console.log(1)');
    t.after(() => fs.rmSync(site, { recursive: true, force: true }));

    const port = await freePort();
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'standalone.js')], {
        env: {
            ...process.env,
            PORT: String(port),
            ABS_STATIC_DIR: site,
            ABS_MEDIA_ORIGIN: 'https://media.example',
            ABS_CANONICAL_HOST: 'animalbattlestats.com',
            ABS_CLIENT_IP_HEADER: 'cf-connecting-ip',
            MONGODB_URI: 'mongodb://127.0.0.1:1/abs-synthetic',
            JWT_SECRET: 'synthetic-test-secret-0123456789abcdef'
        },
        stdio: 'ignore'
    });
    t.after(() => child.kill());
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const up = await get(port, '/healthz').catch(() => null);
        if (up && up.status === 200) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    assert.equal((await get(port, '/')).body, '<h1>home</h1>');
    assert.equal((await get(port, '/stats/orca')).body, '<h1>orca</h1>');
    assert.equal((await get(port, '/stats')).body, '<h1>stats</h1>');
    assert.equal((await get(port, '/profile/somebody')).body, '<h1>profile</h1>');

    const html = await get(port, '/stats/orca.html?ref=x');
    assert.equal(html.status, 308);
    assert.equal(html.headers.location, '/stats/orca?ref=x');
    assert.equal((await get(port, '/stats/')).headers.location, '/stats');
    assert.equal((await get(port, '/battle')).headers.location, '/compare');

    // "//host" in a Location header would send the browser to another site.
    assert.equal((await get(port, '//example.org/')).headers.location, '/example.org');
    assert.equal((await get(port, '///example.org/')).headers.location, '/example.org');
    assert.equal((await get(port, '//example.org/page.html?x=1')).headers.location, '/example.org/page?x=1');

    const missing = await get(port, '/nope');
    assert.equal(missing.status, 404);
    assert.equal(missing.body, '<h1>missing</h1>');
    assert.equal((await get(port, '/..%2f..%2fpackage.json')).status, 404);

    const image = await get(port, '/images/animals/orca.webp');
    assert.equal(image.status, 302);
    assert.equal(image.headers.location, 'https://media.example/images/animals/orca.webp');
    assert.match(image.headers['cache-control'], /max-age=86400/);

    assert.match((await get(port, '/_astro/app.123.js')).headers['cache-control'], /immutable/);
    assert.match((await get(port, '/version.json')).headers['cache-control'], /no-store/);
    assert.equal((await get(port, '/stats')).headers['x-frame-options'], 'DENY');
    assert.equal((await get(port, '/stats', { method: 'POST' })).status, 405);

    const www = await get(port, '/stats?x=1', { headers: { Host: 'www.animalbattlestats.com' } });
    assert.equal(www.status, 308);
    assert.equal(www.headers.location, 'https://animalbattlestats.com/stats?x=1');

    const echoed = JSON.parse((await get(port, '/healthz?headers=1', {
        headers: {
            Host: 'abs.onrender.com',
            'CF-Connecting-IP': '203.0.113.7',
            'X-Forwarded-For': '198.51.100.1',
            'X-Vercel-Forwarded-For': '192.0.2.1'
        }
    })).body);
    assert.equal(echoed.clientAddress, '203.0.113.7');
    assert.equal((await get(port, '/healthz?headers=1')).body, 'ok', 'header echo is only for the onrender.com host');

    const animal = await get(port, '/api/animals/orca');
    assert.equal(animal.status, 200);
    assert.equal(JSON.parse(animal.body).success, true);

    const badJson = await get(port, '/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{oops'
    });
    assert.equal(badJson.status, 400);
    const tooBig = await get(port, '/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(6 * 1024 * 1024) }
    });
    assert.equal(tooBig.status, 413);
});
