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
    assert.equal(router.rewriteFor('/beat/some_user'), '/extreme-diff');
    assert.equal(router.rewriteFor('/league/k7m2x9p'), '/extreme-diff');
    assert.equal(router.rewriteFor('/rare-spawn/k7m2x9p'), '/rare-spawn');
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

test('a restart finishes what is still being answered, and only then stops', async (t) => {
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-restart-'));
    fs.writeFileSync(path.join(site, 'index.html'), '<h1>home</h1>');
    t.after(() => fs.rmSync(site, { recursive: true, force: true }));
    const port = await freePort();
    // Windows has no SIGTERM to catch, so the server gets the signal from its own process.
    const child = spawn(process.execPath, ['-e', "require('./server/standalone.js').start(); process.stdin.once('data', () => process.emit('SIGTERM'));"], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, PORT: String(port), ABS_STATIC_DIR: site, MONGODB_URI: 'mongodb://127.0.0.1:1/abs-synthetic', JWT_SECRET: 'synthetic-test-secret-0123456789abcdef' },
        stdio: ['pipe', 'ignore', 'inherit']
    });
    t.after(() => child.kill());
    const stopped = new Promise((resolve) => child.once('exit', (code) => resolve([code, Date.now()])));
    for (let attempt = 0; attempt < 100 && !await get(port, '/healthz').catch(() => null); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 100));

    // Somebody on a slow phone: half of what they send is on its way when the restart comes.
    const body = JSON.stringify({ q: 'lion vs tiger' });
    const answered = new Promise((resolve, reject) => {
        const request = http.request({ host: '127.0.0.1', port, path: '/api/search', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': body.length } }, (response) => {
            response.resume();
            response.on('end', () => resolve([response.statusCode, response.headers.connection, Date.now()]));
        });
        request.on('error', reject);
        request.write(body.slice(0, 5));
        setTimeout(() => child.stdin.write('stop'), 300);
        setTimeout(() => request.end(body.slice(5)), 1300);
    });
    await new Promise((resolve) => setTimeout(resolve, 900));
    assert.equal(child.exitCode, null, 'it waits');
    await assert.rejects(get(port, '/healthz'), 'nobody new comes in');
    const [status, , at] = await answered;
    assert.ok(status >= 200 && status < 500, `a whole answer, not a broken one: ${status}`);
    const [code, end] = await stopped;
    assert.equal(code, 0);
    assert.ok(end - at < 3000, `and it stops right after: ${end - at} ms`);
});

test('standalone server routes a built site', async (t) => {
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-standalone-'));
    const write = (relative, content) => {
        fs.mkdirSync(path.dirname(path.join(site, relative)), { recursive: true });
        fs.writeFileSync(path.join(site, relative), content);
    };
    write('index.html', '<h1>home</h1>');
    write('stats.html', '<h1>stats</h1>');
    write('stats/orca.html', '<h1>orca</h1>');
    const protectedPages = ['/login', '/embed', '/embedded', '/tier-list/feral-animal-survival'];
    const widgets = ['/embed/feral', '/embed/pixel-savannah', '/embed/savannah-life'];
    for (const page of [...protectedPages, ...widgets]) write(page.slice(1) + '.html', '<h1>page</h1>');
    const profilePage = '<head><title>Player profile</title></head><h1>profile</h1>';
    write('profile.html', profilePage);
    write('extreme-diff.html', '<head><title>Extreme Diff</title></head><h1>game</h1>');
    const compare = '<html lang="en"><head><title>Compare</title><meta property="og:title" content="Compare"><meta property="og:url" content="/compare"><meta property="og:image" content="default"><meta name="twitter:image" content="default"><meta name="twitter:description" content="Compare"></head><body><strong>Compare</strong></body></html>';
    write('compare.html', compare);
    write('data/animals-lite.json', JSON.stringify([
        { s: 'megalodon', n: 'Megalodon' }, { s: 'russian-tortoise', n: 'Russian Tortoise' },
        { s: 'bengal-tiger', n: 'Bengal Tiger', m: '/images/animals/bengal-tiger.png' },
        { s: 'polar-bear', n: 'Polar Bear', m: '/images/animals/polar-bear.png' },
        { s: 'grizzly-bear', n: 'Grizzly Bear', m: '/images/animals/grizzly-bear.png' },
        { s: 'gorilla', n: 'Gorilla', m: '/images/animals/gorilla.png' }
    ]));
    for (const asset of [...require('../server/matchup-card').artwork, ...require('../server/player-card').artwork, '/images/animals/bengal-tiger.png', '/images/animals/grizzly-bear.png', '/images/animals/gorilla.png', '/images/animals/polar-bear.png']) {
        write(asset, fs.readFileSync(path.join(__dirname, '..', asset)));
    }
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
    const guess = 'utm_source=video&utm_medium=short-address&utm_campaign=guess#guess';
    for (const query of ['', '?lang=fr&utm_source=other']) {
        const response = await get(port, '/guess' + query);
        assert.equal(response.status, 307);
        assert.equal(response.headers.location, '/extreme-diff?' + (query ? 'lang=fr&' : '') + guess);
    }
    const challenge = await get(port, '/vs?a=megalodon&b=russian-tortoise&na=3&nb=712346&arena=water&pick=b&challenge=1&utm_source=ignored');
    assert.equal(challenge.status, 200);
    assert.match(challenge.headers['cache-control'], /no-store/);
    assert.match(challenge.body, /property="og:title" content="3 Megalodons vs 712,346 Russian Tortoises in deep water"/);
    assert.match(challenge.body, /name="twitter:description" content="In deep water\./);
    assert.match(challenge.body, /nb=712346&amp;arena=water&amp;challenge=1&amp;pick=b/);
    assert.equal(challenge.body.split('</head>')[1], compare.split('</head>')[1]);
    assert.doesNotMatch(challenge.body, /ignored|%|wins|cannot fight/);
    const broken = await get(port, '/vs?challenge=1&a=human&b=missing');
    assert.match(broken.body, /Invalid challenge link/);
    for (const address of ['/compare', '/compare?a=human&b=megalodon']) assert.equal((await get(port, address)).body, compare);
    assert.match((await get(port, '/vs?a=human&b=megalodon')).body, /Human vs Megalodon/);
    const bare = await get(port, '/vs?a=human');
    assert.deepEqual([bare.status, bare.headers.location], [307, '/compare?a=human']);
    const base = '/vs?a=grizzly-bear&b=gorilla&nb=';
    const card = n => `/matchup-card/v5/grizzly-bear/1/gorilla/${n}/neutral.jpg`;
    const jpeg = new Map();
    for (const n of [2, 3, 2]) {
        const html = (await get(port, base + n)).body;
        assert.ok(html.includes(`Grizzly Bear vs ${n} Gorillas`));
        for (const key of ['twitter:image', 'og:image']) {
            assert.ok(html.includes(`"${key}" content="https://animalbattlestats.com${card(n)}"`));
        }
        const response = await fetch(`http://127.0.0.1:${port}${card(n)}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'image/jpeg');
        assert.match(response.headers.get('cache-control'), /public/);
        const bytes = Buffer.from(await response.arrayBuffer());
        const decoded = await require('@napi-rs/canvas').loadImage(bytes);
        assert.deepEqual([decoded.width, decoded.height], [1200, 630]);
        if (jpeg.has(n)) assert.ok(jpeg.get(n).equals(bytes));
        jpeg.set(n, bytes);
    }
    assert.ok(!jpeg.get(2).equals(jpeg.get(3)));
    for (const before of ['v1', 'v2', 'v3', 'v4']) {
        const previous = await fetch(`http://127.0.0.1:${port}${card(2).replace('/v5/', `/${before}/`)}`);
        assert.equal(previous.status, 200);
        assert.ok(jpeg.get(2).equals(Buffer.from(await previous.arrayBuffer())));
    }
    assert.equal((await get(port, card(2).replace('/v5/', '/v6/'))).status, 404);
    for (const invalid of ['0', '01', '1000001', '2&nb=3', '1.5', '2&arena=sky', '2&challenge=1&pick=unknown']) {
        assert.doesNotMatch((await get(port, base + invalid)).body, /matchup-card/);
    }
    for (const invalid of [card(0), card(1000001), card(2).replace('gorilla', 'missing'), card(2) + '?pick=b']) {
        const response = await get(port, invalid);
        assert.equal(response.status, 404);
        assert.match(response.headers['cache-control'], /no-store/);
    }
    assert.equal((await get(port, '/stats/orca')).body, '<h1>orca</h1>');
    assert.equal((await get(port, '/stats')).body, '<h1>stats</h1>');
    const profile = await get(port, '/profile/somebody?d=3');
    assert.match(profile.body, /property="og:image" content="https:\/\/animalbattlestats\.com\/player-card\/somebody\.jpg\?d=3"/);
    assert.ok(profile.body.endsWith('</head><h1>profile</h1>'));
    assert.match(profile.headers['cache-control'], /no-store/);
    assert.equal((await get(port, '/profile')).body, profilePage);
    const beat = await get(port, '/beat/somebody?d=3');
    assert.match(beat.body, /property="og:image" content="https:\/\/animalbattlestats\.com\/player-card\/somebody\/3\.jpg"/);
    assert.ok(beat.body.endsWith('</head><h1>game</h1>'));
    const guest = await get(port, '/score/305?d=7');
    assert.equal(guest.status, 200);
    assert.match(guest.headers['x-robots-tag'], /noindex/);
    assert.ok(guest.body.includes('/score-card/305/7.jpg') && guest.body.endsWith('</head><h1>game</h1>'));
    const extra = await get(port, '/score/412?s=1234');
    assert.ok(extra.body.includes('/score/412?s=1234') && extra.body.includes('/score-card/412.jpg'));
    const take = await get(port, '/take/gorilla');
    assert.equal(take.status, 200);
    assert.match(take.headers['x-robots-tag'], /noindex/);
    assert.ok(take.body.includes('#take-gorilla.f') && take.body.includes('/take-card/gorilla.jpg') && take.body.endsWith('</head><h1>game</h1>'));
    const gorilla = await get(port, '/take-card/gorilla.jpg');
    assert.deepEqual([gorilla.status, gorilla.headers['content-type'], gorilla.headers['cache-control']], [200, 'image/jpeg', 'public, max-age=604800']);
    assert.ok(gorilla.body.length > 1000);
    for (const nobody of ['orca', 'dragon', '']) {
        const reply = await get(port, '/take/' + nobody);
        assert.deepEqual([reply.status, reply.headers.location], [302, '/extreme-diff'], nobody);
        assert.equal((await get(port, '/take-card/' + nobody + '.jpg')).status, 404, nobody);
    }
    const card412 = await get(port, '/score-card/412.jpg');
    assert.equal(card412.status, 200);
    assert.equal(card412.headers['content-type'], 'image/jpeg');
    assert.ok(card412.body.length > 1000);
    for (const invalid of ['/score/701', '/score/007', '/score/abc', '/score/', '/score-card/701/1.jpg', '/score-card/007/1.jpg',
        '/score-card/305/0.jpg', '/score-card/305/01.jpg', '/score-card/305/99999.jpg', '/score-card/305/7.png']) {
        assert.equal((await get(port, invalid)).status, 404, invalid);
    }
    const picture = '/score-card/305/7.jpg';
    const jpg = await get(port, picture);
    assert.equal(jpg.status, 200);
    assert.equal(jpg.headers['content-type'], 'image/jpeg');
    assert.equal(jpg.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.ok(jpg.body.length > 1000);
    const head = await get(port, picture, { method: 'HEAD' });
    assert.deepEqual([head.status, head.body, head.headers['content-length']], [200, '', jpg.headers['content-length']]);
    assert.equal((await get(port, picture, { method: 'POST' })).status, 405);
    // Without a name it's the short address of the game about animals you could beat.
    const short = await get(port, '/beat');
    assert.deepEqual([short.status, short.headers.location], [307, '/animals-i-could-beat-in-a-fight']);
    for (const invalid of ['/player-card/somebody/99999.jpg', '/player-card/ab.jpg', '/player-card/some_user/0.jpg', '/player-card/some_user/x.jpg', '/player-card/a.b.jpg', '/player-card/some_user.png', '/player-card/%2e%2e.jpg']) {
        const response = await get(port, invalid);
        assert.equal(response.status, 404, invalid);
        assert.match(response.headers['cache-control'], /no-store/);
    }
    assert.equal((await get(port, '/player-card/somebody.jpg', { method: 'POST' })).status, 405);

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
    const health = await get(port, '/healthz?build=1');
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body).indexes, 'missing', 'this server has no reachable database');
    assert.equal((await get(port, '/healthz')).body, 'ok');
    assert.equal((await get(port, '/stats')).headers['x-frame-options'], 'DENY');
    for (const page of ['/', ...protectedPages, ...widgets]) {
        const { status, headers } = await get(port, page);
        assert.equal(status, 200, page);
        assert.equal(headers['x-frame-options'], widgets.includes(page) ? undefined : 'DENY', page);
        assert.equal(headers['content-security-policy'], widgets.includes(page) ? 'frame-ancestors *' : undefined, page);
        assert.equal(headers['x-content-type-options'], 'nosniff', page);
    }
    assert.equal((await get(port, '/stats', { method: 'POST' })).status, 405);

    const www = await get(port, '/stats?x=1', { headers: { Host: 'www.animalbattlestats.com' } });
    assert.equal(www.status, 308);
    assert.equal(www.headers.location, 'https://animalbattlestats.com/stats?x=1');

    // Our own pages come straight here once Cloudflare's share of the day is used up. Nobody else's may.
    const ours = { Host: 'abs.onrender.com', Origin: 'https://animalbattlestats.com' };
    const may = await get(port, '/api/auth?action=signup', { method: 'OPTIONS', headers: { ...ours, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-clock,x-zone' } });
    assert.deepEqual([may.status, may.headers['access-control-allow-origin'], may.headers['access-control-max-age']], [204, 'https://animalbattlestats.com', '86400']);
    for (const name of ['Authorization', 'Content-Type', 'X-Clock', 'X-Extreme', 'X-Zone']) assert.ok(may.headers['access-control-allow-headers'].split(', ').includes(name), name);
    const brief = await get(port, '/api/animals/orca', { headers: ours });
    assert.equal(brief.headers['access-control-expose-headers'], 'Date, X-Game-Day');
    assert.equal(brief.headers['access-control-allow-origin'], 'https://animalbattlestats.com');
    for (const name of ['access-control-allow-credentials', 'access-control-allow-methods', 'access-control-allow-headers', 'x-frame-options', 'x-robots-tag', 'strict-transport-security']) assert.equal(brief.headers[name], undefined, name);
    assert.ok((await get(port, '/api/animals/orca')).headers['x-frame-options'], 'everybody else gets them as before');
    const answers = await get(port, '/api/tally?said=0');
    assert.deepEqual(JSON.parse(answers.body), { day: 0, rounds: 0, said: [{}, {}, {}, {}, {}, {}, {}] });
    assert.equal((await get(port, '/api/tally?said=99999')).status, 404, 'a day that is not over');
    assert.deepEqual(JSON.parse((await get(port, '/api/tally')).body), { waiting: {} });
    assert.equal((await get(port, '/api/tally?copy=')).status, 404, 'only for the stream\'s key');
    assert.equal((await get(port, '/api/tally?copy=', { headers: { Authorization: 'Bearer ' + '0'.repeat(48) } })).status, 404);
    const stranger = await get(port, '/api/auth?action=me', { headers: { Host: 'abs.onrender.com', Origin: 'https://example.com' } });
    assert.deepEqual([stranger.headers['access-control-expose-headers'], stranger.headers['access-control-allow-origin']], [undefined, 'https://animalbattlestats.com']);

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
