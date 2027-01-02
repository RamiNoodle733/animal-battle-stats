'use strict';

// The edge script (edge/worker.mjs) must treat a request the way the standalone
// host does, and the standalone host must take a visitor's address and location
// from the edge only when the shared secret matches.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const SECRET = 'synthetic-edge-secret-0123456789abcdefghijklmn';
const SITE = 'https://animalbattlestats.com';

let loaded;
function edge() {
    loaded ??= import('../edge/worker.mjs');
    return loaded;
}

// A visitor's request as Cloudflare hands it to the script.
function visit(pathname, { method = 'GET', headers = {}, body, cf, site = SITE } = {}) {
    const request = new Request(`${site}${pathname}`, { method, headers, body });
    if (cf) Object.defineProperty(request, 'cf', { value: cf });
    return request;
}

// The built site, as the ASSETS binding answers for it (not_found_handling
// "none": a file that is not there is an empty 404, and /404 is 404.html).
function builtSite(pages = { '/profile': '<h1>profile</h1>', '/community': '<h1>community</h1>', '/404': '<h1>missing</h1>' }) {
    const calls = [];
    return {
        calls,
        async fetch(request) {
            const { pathname } = new URL(request.url);
            calls.push(`${request.method} ${pathname}`);
            if (!Object.hasOwn(pages, pathname)) return new Response(null, { status: 404 });
            return new Response(request.method === 'HEAD' ? null : pages[pathname], {
                status: 200,
                headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"page"' }
            });
        }
    };
}

// A stand-in backend that reports what reached it.
async function fakeBackend(t) {
    const seen = [];
    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
            const record = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') };
            seen.push(record);
            if (req.url.startsWith('/api/auth')) {
                res.writeHead(302, {
                    Location: 'https://accounts.example/authorize?client_id=synthetic',
                    'Set-Cookie': ['abs_state=one; Path=/; HttpOnly', 'abs_other=two; Path=/api/auth; HttpOnly']
                });
                res.end();
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-Frame-Options': 'DENY' });
            res.end(JSON.stringify(record));
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return { origin: `http://127.0.0.1:${server.address().port}`, seen };
}

function freePort() {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

test('Clip queries transform only the head, without forwarding visitor input or sharing validators', async () => {
    const { handle } = await edge();
    const page = '<head><title>Play</title><meta property="og:image" content="default"></head><body>Play</body>';
    const env = { ASSETS: builtSite({ '/clip-quiz': page }) };
    async function read(query) {
        const response = await handle(visit('/clip-quiz' + query, { headers: { 'If-None-Match': '"page"', Range: 'bytes=1-3' } }), env);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('etag'), null);
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.match(response.headers.get('x-robots-tag'), /noindex/);
        const html = await response.text();
        assert.ok(html.endsWith('</head><body>Play</body>'));
        return html;
    }
    const tuna = await read('?clip=04');
    assert.ok(tuna.includes(SITE + '/clip-quiz?clip=04'));
    assert.match(tuna, /Six geese or one tuna\?/);
    for (const alias of ['4', 'TUNA', 'quiz-tuna', '%30%34']) assert.equal(await read('?clip=' + alias + '&share=secret'), tuna);
    for (const invalid of ['', '?clip=', '?clip=004', '?clip=02', '?clip=04&clip=04', '?clip=%3Cscript%3E', '?clip=__proto__']) {
        assert.equal(await read(invalid), page);
    }
    assert.doesNotMatch(await read('?clip=06'), /cobra/i);
    assert.doesNotMatch(await read('?clip=10'), /hyena/i);
    assert.equal(await read('?clip=04'), tuna);
    assert.ok(env.ASSETS.calls.every(call => call === 'GET /clip-quiz'));
});

test('a profile link gets its picture at the edge, and the picture comes from the backend', async (t) => {
    const { handle } = await edge();
    const { origin, seen } = await fakeBackend(t);
    const page = '<head><title>Player profile</title><meta property="og:image" content="default"></head><body>Page</body>';
    const env = { ASSETS: builtSite({ '/profile': page, '/extreme-diff': page, '/rare-spawn': page, '/round': page }), ABS_ORIGIN: origin };
    const response = await handle(visit('/profile/some_user?d=37', { headers: { 'If-None-Match': '"page"', Range: 'bytes=1-3' } }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('etag'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const html = await response.text();
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}/player-card/some_user.jpg?d=37">`));
    assert.ok(html.endsWith('</head><body>Page</body>'));
    // A challenge link opens the game, with the score of its day in the picture.
    const beat = await handle(visit('/beat/some_user?d=37'), env);
    assert.equal(beat.status, 200);
    assert.match(beat.headers.get('cache-control'), /no-store/);
    assert.ok((await beat.text()).includes(`<meta property="og:image" content="${SITE}/player-card/some_user/37.jpg">`));
    assert.equal(env.ASSETS.calls.at(-1), 'GET /extreme-diff');
    const guest = await handle(visit('/score/305?d=7'), env);
    assert.equal(guest.status, 200);
    assert.match(guest.headers.get('x-robots-tag'), /noindex/);
    assert.ok((await guest.text()).includes(SITE + '/score-card/305/7.jpg'));
    assert.equal(env.ASSETS.calls.at(-1), 'GET /extreme-diff');
    for (const bad of ['007', '701', 'abc', '']) assert.equal((await handle(visit('/score/' + bad), env)).status, 404);
    assert.equal((await handle(visit('/score-card/305/7.jpg'), env)).status, 200);
    assert.equal(seen.pop().url, '/score-card/305/7.jpg');
    const extra = await handle(visit('/score/412?s=1234-honey-badger'), env);
    assert.ok((await extra.text()).includes(SITE + '/score-card/412.jpg'));
    assert.equal((await handle(visit('/score-card/412.jpg'), env)).status, 200);
    assert.equal(seen.pop().url, '/score-card/412.jpg');
    // Whoever holds an animal sends a link of its own, and one that nobody can hold opens the game.
    const take = await handle(visit('/take/ostrich?lang=de', { headers: { 'If-None-Match': '"page"' } }), env);
    assert.equal(take.status, 200);
    assert.match(take.headers.get('x-robots-tag'), /noindex/);
    assert.match(take.headers.get('cache-control'), /no-store/);
    const taken = await take.text();
    assert.ok(taken.startsWith('<head><script>history.replaceState(') && taken.includes('#take-ostrich.f'));
    assert.ok(taken.includes(`<meta property="og:image" content="${SITE}/take-card/ostrich.jpg">`));
    assert.equal(env.ASSETS.calls.at(-1), 'GET /extreme-diff');
    const before = env.ASSETS.calls.length;
    for (const nobody of ['orca', 'dragon', '', 'ostrich/x']) {
        const reply = await handle(visit('/take/' + nobody), env);
        assert.deepEqual([reply.status, reply.headers.get('location')], [302, '/extreme-diff'], nobody);
    }
    assert.equal(env.ASSETS.calls.length, before);
    assert.equal((await handle(visit('/take-card/ostrich.jpg'), env)).status, 200);
    assert.equal(seen.pop().url, '/take-card/ostrich.jpg');
    // So does a link to a friends' league, with its table in the picture, which the backend draws.
    const league = await handle(visit('/league/k7m2x9p?d=5&n=3'), env);
    assert.equal(league.status, 200);
    assert.match(league.headers.get('x-robots-tag'), /noindex/);
    assert.ok((await league.text()).includes(`<meta property="og:image" content="${SITE}/league-card/k7m2x9p.jpg?d=5&amp;n=3">`));
    assert.equal(env.ASSETS.calls.at(-1), 'GET /extreme-diff');
    // Your own profile is the page as it was built.
    assert.equal(seen.length, 0);
    const custom = await handle(visit('/round/k7m2x9p'), env);
    assert.equal(custom.status, 200);
    assert.match(custom.headers.get('x-robots-tag'), /noindex/);
    assert.ok((await custom.text()).includes(SITE + '/round-card/k7m2x9p.jpg'));
    assert.equal(env.ASSETS.calls.at(-1), 'GET /round');
    assert.equal((await handle(visit('/round-card/k7m2x9p.jpg'), env)).status, 200);
    assert.equal(seen.pop().url, '/round-card/k7m2x9p.jpg');
    // The same league in Rare Spawn.
    const rare = await handle(visit('/rare-spawn/k7m2x9p'), env);
    assert.equal(rare.status, 200);
    assert.match(rare.headers.get('x-robots-tag'), /noindex/);
    assert.ok((await rare.text()).includes(`<meta property="og:image" content="${SITE}${require('../astro/src/lib/heard.mjs').PICTURE}">`));
    assert.equal((await handle(visit('/league-card/k7m2x9p.jpg?d=5&n=3'), env)).status, 200);
    assert.equal(seen.pop().url, '/league-card/k7m2x9p.jpg?d=5&n=3');
    assert.equal((await handle(visit('/player-card/some_user.jpg?d=37'), env)).status, 200);
    assert.equal((await handle(visit('/player-card/some_user/37.jpg'), env)).status, 200);
    assert.deepEqual(seen.map((record) => record.url), ['/player-card/some_user.jpg?d=37', '/player-card/some_user/37.jpg']);
});

test('a fight somebody sends brings both animals and their picture, and goes on under /compare', async (t) => {
    const { handle } = await edge();
    const page = '<head><title>Compare</title><meta name="robots" content="index"><meta property="og:title" content="Compare"><meta name="twitter:image" content="default"></head>';
    const assets = builtSite({
        '/compare': page,
        '/data/animals-lite.json': JSON.stringify([{ s: 'grizzly-bear', n: 'Grizzly Bear' }, { s: 'gorilla', n: 'Gorilla' }])
    });
    const backend = await fakeBackend(t);
    const env = { ASSETS: assets, ABS_ORIGIN: backend.origin };
    const url = '/vs?a=grizzly-bear&b=gorilla&nb=';
    for (const n of [2, 3, 2]) {
        const response = await handle(visit(url + n, { headers: { 'If-None-Match': '"page"' } }), env);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('etag'), null);
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.match(response.headers.get('x-robots-tag'), /noindex/);
        const html = await response.text();
        assert.ok(html.includes(`content="Grizzly Bear vs ${n} Gorillas"`));
        assert.match(html, /^<head><script>history\.replaceState\(history\.state,'','\/compare'\+location\.search\+location\.hash\)<\/script>/);
        assert.ok(html.includes(`content="${SITE}/matchup-card/v5/grizzly-bear/1/gorilla/${n}/neutral.jpg"`));
    }
    assert.equal(backend.seen.length, 0);
    for (const rest of ['', '?random=1', '?a=gorilla']) {
        const plain = await handle(visit('/vs' + rest), env);
        assert.deepEqual([plain.status, plain.headers.get('location')], [307, '/compare' + rest]);
    }
    const copied = await handle(visit(url.replaceAll('&', '&amp;') + '2'), env);
    assert.equal(copied.headers.get('location'), url + '2');
    for (const version of ['v1', 'v2', 'v3', 'v4']) {
        const path = `/matchup-card/${version}/grizzly-bear/1/gorilla/2/neutral.jpg`;
        await handle(visit(path), env);
        assert.equal(backend.seen.at(-1).url, path);
    }
});

test('vercel.json redirects answer at the edge and keep the query', async () => {
    const { handle } = await edge();
    const env = { ASSETS: builtSite(), ABS_ORIGIN: 'http://127.0.0.1:1', ABS_EDGE_SECRET: SECRET };
    const location = async (pathname) => {
        const response = await handle(visit(pathname), env);
        return [response.status, response.headers.get('location')];
    };

    assert.deepEqual(await location('/battle?a=lion&b=tiger'), [308, '/compare?a=lion&b=tiger']);
    assert.deepEqual(await location('/battlepoints'), [307, '/profile']);
    const guess = 'utm_source=video&utm_medium=short-address&utm_campaign=guess#guess';
    assert.deepEqual(await location('/guess'), [307, '/extreme-diff?' + guess]);
    assert.deepEqual(await location('/guess?lang=fr&utm_campaign=other'), [307, '/extreme-diff?lang=fr&' + guess]);
    for (const [short, page] of [['feral', 'feral-animal-survival'], ['savannahlife', 'savannah-life'], ['pixelsavannah', 'pixel-savannah']]) {
        const there = [307, '/tier-list/' + page + '?utm_source=video&utm_medium=short-address&utm_campaign=' + short];
        for (const typed of [short, short.toUpperCase(), short[0].toUpperCase() + short.slice(1)]) assert.deepEqual(await location('/' + typed), there);
    }
    assert.deepEqual(await location('/SavannahLife?lang=de'), [307, '/tier-list/savannah-life?lang=de&utm_source=video&utm_medium=short-address&utm_campaign=savannahlife']);
    for (const typed of ['/100men', '/100MEN', '/100Men']) assert.deepEqual(await location(typed), [307, '/compare/human-vs-gorilla?na=100&utm_source=video&utm_medium=short-address&utm_campaign=100men']);
    assert.deepEqual(await location('/methodology?from=nav'), [308, '/about?from=nav#model']);
    assert.deepEqual(await location('/compare/bald-eagle-vs-pelican?utm=x'), [308, '/compare?utm=x&a=bald-eagle&b=pelican']);
    assert.deepEqual(await location('/compare/bald-eagle-vs-pelican?a=other'), [308, '/compare?a=bald-eagle&b=pelican']);
    assert.deepEqual(await location('/favicon.ico'), [307, '/images/favicon-32.png']);

    const response = await handle(visit('/app'), env);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=63072000');
    assert.deepEqual(env.ASSETS.calls, [], 'a redirect needs no built file');
});

test('an address with no built file loses its trailing slash or .html, and stays on the site', async () => {
    const { handle, localPath } = await edge();
    const env = { ASSETS: builtSite(), ABS_ORIGIN: 'http://127.0.0.1:1' };
    const location = async (pathname) => (await handle(visit(pathname), env)).headers.get('location');

    assert.equal(await location('/nope/'), '/nope');
    assert.equal(await location('/nope/?x=1'), '/nope?x=1');
    assert.equal(await location('/nope.html?x=1'), '/nope?x=1');
    assert.equal(await location('/folder/index.html'), '/folder');
    assert.equal(await location('/profile/somebody/'), '/profile/somebody');
    assert.equal((await handle(visit('/nope/'), env)).status, 308);

    // "//host" in a Location header would send the browser to another site.
    assert.equal(await location('//example.org/'), '/example.org');
    assert.equal(await location('///example.org/page.html'), '/example.org/page');
    assert.equal(localPath('//example.org'), '/example.org');
    assert.equal(localPath('/stats/orca'), '/stats/orca');
});

test('profile and community links serve the built page, anything else the 404 page', async () => {
    const { handle } = await edge();
    const env = { ASSETS: builtSite(), ABS_ORIGIN: 'http://127.0.0.1:1' };

    const profile = await handle(visit('/profile/some_user?tab=wins'), env);
    assert.equal(profile.status, 200);
    assert.equal(await profile.text(), '<h1>profile</h1>');
    assert.equal(profile.headers.get('x-frame-options'), 'DENY');
    assert.equal((await handle(visit('/community/talk'), env)).status, 200);
    assert.deepEqual(env.ASSETS.calls, ['GET /profile', 'GET /community']);
    assert.equal((await handle(visit('/profile/some_user', { method: 'HEAD' }), env)).status, 200);

    const post = await handle(visit('/profile/some_user', { method: 'POST', body: 'x' }), env);
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');

    const missing = await handle(visit('/profile/a/b', { headers: { 'If-None-Match': '"page"' } }), env);
    assert.equal(missing.status, 404, 'the 404 page is fetched fresh, whatever the browser has stored');
    assert.equal(await missing.text(), '<h1>missing</h1>');
    assert.match(missing.headers.get('content-type'), /^text\/html/);
    assert.equal(missing.headers.get('etag'), null);
    const headOnly = await handle(visit('/nothing-here', { method: 'HEAD' }), env);
    assert.equal(headOnly.status, 404);
    assert.equal(await headOnly.text(), '');
    const noPage = await handle(visit('/nothing-here'), { ...env, ASSETS: builtSite({}) });
    assert.equal(noPage.status, 404);
    assert.equal(await noPage.text(), 'Not found');

    // vercel.json caches /images/* for a year. A picture that is not there must
    // not be remembered as missing for a year.
    const picture = await handle(visit('/images/animals/not-there.webp'), env);
    assert.equal(picture.status, 404);
    assert.equal(picture.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
    assert.equal(picture.headers.get('x-content-type-options'), 'nosniff');

    const posted = await handle(visit('/wp-login.php', { method: 'POST', body: 'x' }), env);
    assert.equal(posted.status, 404);
});

test('video and sound are sent to the picture host, which can send a file in pieces', async () => {
    const { handle } = await edge();
    const mediaHost = 'https://pictures.example/site';
    const env = { ASSETS: builtSite(), ABS_ORIGIN: 'http://127.0.0.1:1', ABS_MEDIA_ORIGIN: `${mediaHost}/` };

    const trailer = await handle(visit('/images/games/some-game/trailer.mp4?v=2', { headers: { Range: 'bytes=0-1' } }), env);
    assert.equal(trailer.status, 302);
    assert.equal(trailer.headers.get('location'), `${mediaHost}/images/games/some-game/trailer.mp4?v=2`);
    assert.equal(trailer.headers.get('cache-control'), 'public, max-age=86400', 'not the year /images/* gets');
    assert.equal(trailer.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await handle(visit('/images/sounds/roar.MP3', { method: 'HEAD' }), env)).status, 302);
    assert.deepEqual(env.ASSETS.calls, [], 'no built file is looked up for them');

    // The picture host copies /images only; a picture is a built file, never redirected.
    assert.equal((await handle(visit('/videos/clip.mp4'), env)).status, 404);
    assert.equal((await handle(visit('/images/animals/not-there.webp'), env)).status, 404);
    // Without a picture host there is nowhere to send the visitor.
    for (const unset of [undefined, '', 'http://pictures.example', 'pictures.example']) {
        assert.equal((await handle(visit('/images/games/some-game/trailer.mp4'), { ...env, ABS_MEDIA_ORIGIN: unset })).status, 404, String(unset));
    }
});

test('a miss through both Workers reaches the site once, with validators, range and method intact', async t => {
    const { handle } = await edge();
    const { default: pictures } = await import('../edge/pictures.mjs');
    const headers = { Range: 'bytes=5-8', 'If-Range': '"part"', 'If-None-Match': '"old"', 'If-Modified-Since': 'Mon, 01 Jan 2024 00:00:00 GMT' };
    const calls = [], forwarded = [];
    const env = { ASSETS: builtSite(), PICTURES: { fetch(request) {
        calls.push(request);
        if (calls.length > 2) throw new Error('cycle');
        return pictures.fetch(request, env);
    } } };
    t.mock.method(globalThis, 'fetch', request => {
        forwarded.push(request);
        return handle(request, env);
    });
    for (const method of ['GET', 'HEAD']) {
        const request = visit('/images/absent.webp?v=1', { headers, method });
        const response = await handle(request, env);
        assert.equal(response.status, 404);
        assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
        assert.equal(await response.text(), method === 'HEAD' ? '' : '<h1>missing</h1>');
        const passed = forwarded.at(-1);
        assert.equal(passed.method, method);
        assert.equal(passed.url, request.url);
        assert.equal(passed.redirect, 'manual');
        assert.equal(passed.headers.get('x-abs-picture'), 'miss');
        for (const [name, value] of Object.entries(headers)) assert.equal(passed.headers.get(name), value);
        assert.ok(!request.headers.has('x-abs-picture'));
    }
    await handle(visit('/images/no.webp', { headers: { 'x-abs-picture': '' } }), env);
    await handle(visit('/images/no.webp', { method: 'POST' }), env);
    assert.equal(calls.length, 2);
    assert.equal(forwarded.length, 2);
});

test('a Route miss can still use a rolled-back site’s local picture', async t => {
    const { default: pictures } = await import('../edge/pictures.mjs');
    const rollback = new Response('old bytes', { status: 206, headers: { 'Content-Range': 'bytes 0-8/40' } });
    const site = t.mock.method(globalThis, 'fetch', async () => rollback);
    const result = await pictures.fetch(visit('/images/retired.webp', { headers: { Range: 'bytes=0-8' } }), {});
    assert.equal(result, rollback);
    assert.equal(site.mock.callCount(), 1);
    assert.equal(site.mock.calls[0].arguments[0].headers.get('x-abs-picture'), 'miss');
});

test('the service preserves partial, conditional and HEAD answers, and falls back when it throws', async () => {
    const { handle } = await edge();
    const env = { ASSETS: builtSite() };
    for (const [method, status] of [['GET', 206], ['GET', 304], ['HEAD', 200]]) {
        const request = visit('/images/one.webp', { site: 'https://abs-site.example.workers.dev', method,
            headers: { Range: 'bytes=0-2', 'If-None-Match': '"old"' } });
        const result = new Response(status === 206 ? 'abc' : null, { status, headers: { 'x-abs-pictures': '1', ETag: '"new"' } });
        env.PICTURES = { fetch(incoming) { assert.equal(incoming, request); return result; } };
        assert.equal(await handle(request, env), result);
    }
    env.PICTURES = { async fetch() { throw new Error('offline'); } };
    const missing = await handle(visit('/images/one.webp'), env);
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), '<h1>missing</h1>');
});

test('both Workers redirect media directly, and a failed pass to the site is never cached', async t => {
    const { handle } = await edge();
    const { default: pictures } = await import('../edge/pictures.mjs');
    const down = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
    const env = { ABS_MEDIA_ORIGIN: 'https://media.example/site/', PICTURES: { fetch: down } };
    for (const file of ['games/trailer.mp4', 'sound.ogg']) {
        const request = visit(`/images/${file}?v=1`, { method: 'HEAD', headers: { Range: 'bytes=0-3' } });
        const site = await handle(request, env);
        const route = await pictures.fetch(request, env);
        assert.equal(route.status, 302);
        assert.equal(route.headers.get('location'), `https://media.example/site/images/${file}?v=1`);
        assert.deepEqual([...route.headers], [...site.headers]);
    }
    assert.equal(down.mock.callCount(), 0);
    const unavailable = await pictures.fetch(visit('/images/lion/whole.mp4'), env);
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('cache-control'), 'no-store');
    assert.equal(down.mock.callCount(), 1);
});

test('split assets still support old photo sizes and private daily clues without recursive probes', async t => {
    const { handle } = await edge();
    const { default: pictures } = await import('../edge/pictures.mjs');
    const { dayNumber } = await import('../astro/src/lib/extreme-diff-day.mjs');
    const middle = '/images/animals/v/orca-aaaaaaaaaa-512.webp';
    const ASSETS = builtSite({ '/data/animals-lite.json': JSON.stringify([{ s: 'orca', i: middle, m: middle }]) });
    const tried = [];
    const env = { ASSETS, PICTURES: { fetch(request) {
        const file = new URL(request.url).pathname;
        tried.push(file);
        if (tried.length > 4) throw new Error('cycle');
        if (file === middle || file.startsWith('/images/zoom/')) {
            return new Response(request.method === 'HEAD' ? null : 'clue', { headers: { ETag: '"hidden"' } });
        }
        return pictures.fetch(request, env);
    } } };
    t.mock.method(globalThis, 'fetch', request => handle(request, env));
    const old = await pictures.fetch(visit('/images/animals/v/orca-0123456789-960.webp'), env);
    assert.equal(old.status, 302);
    assert.equal(old.headers.get('location'), middle);
    assert.deepEqual(tried, [middle.replace('512', '960'), middle]);
    const clue = await handle(visit(`/api/next/${dayNumber(Date.now())}/1.webp`), env);
    assert.equal(await clue.text(), 'clue');
    assert.equal(clue.headers.get('etag'), null);
});

test('a photo under an address of before gives today’s photo of the same animal', async () => {
    const { handle } = await edge();
    const now = (slug, width) => `/images/animals/v/${slug}-aaaaaaaaaa-${width}.webp`;
    const ASSETS = builtSite({
        '/data/animals-lite.json': JSON.stringify([{ s: 'orca', i: now('orca', 128), m: now('orca', 512) }, { s: 'polar-bear', i: now('polar-bear', 128), m: now('polar-bear', 256) }]),
        [now('orca', 256)]: 'photo', [now('orca', 512)]: 'photo', [now('polar-bear', 256)]: 'photo', '/404': '<h1>missing</h1>'
    });
    const ask = async (pathname, options) => { const answer = await handle(visit(pathname, options), { ASSETS }); return [answer.status, answer.headers.get('location')]; };
    assert.deepEqual(await ask('/images/animals/v/orca-0123456789-256.webp'), [302, now('orca', 256)]);
    assert.deepEqual(await ask('/images/animals/v/orca-0123456789-960.webp'), [302, now('orca', 512)], 'not in that size: the middle one');
    assert.deepEqual(await ask('/images/animals/v/polar-bear-0123456789-256.webp', { method: 'HEAD' }), [302, now('polar-bear', 256)]);
    // Never in a circle, and nothing for an animal we don't have.
    assert.deepEqual(await ask(now('polar-bear', 960)), [302, now('polar-bear', 256)]);
    for (const nobody of ['/images/animals/v/unicorn-0123456789-256.webp', '/images/animals/v/orca-xyz-256.webp', '/images/animals/v/orca.webp']) assert.equal((await ask(nobody))[0], 404, nobody);
    assert.equal(ASSETS.calls.filter((call) => call === 'GET /data/animals-lite.json').length, 1, 'the list is read once');
});

test('the optional timer asks the backend for /healthz and never throws', async (t) => {
    const worker = (await edge()).default;
    const backend = await fakeBackend(t);
    const waiting = [];
    const ctx = { waitUntil: (promise) => waiting.push(promise) };
    t.mock.method(console, 'log', () => {});
    t.mock.method(console, 'error', () => {});

    await worker.scheduled({}, { ABS_ORIGIN: `${backend.origin}/`, ABS_EDGE_SECRET: SECRET }, ctx);
    await Promise.all(waiting);
    assert.deepEqual(backend.seen.map((request) => `${request.method} ${request.url}`), ['GET /healthz']);
    assert.equal(backend.seen[0].headers['x-abs-edge-secret'], undefined, 'a health check carries no secret');

    // A backend that is down, or no backend address, is logged and nothing more.
    await worker.scheduled({}, { ABS_ORIGIN: 'http://127.0.0.1:1' }, ctx);
    await worker.scheduled({}, {}, ctx);
    await assert.doesNotReject(Promise.all(waiting));
});

test('the workers.dev address is marked noindex', async () => {
    const { handle } = await edge();
    const env = { ASSETS: builtSite(), ABS_ORIGIN: 'http://127.0.0.1:1' };
    const staging = await handle(visit('/nope', { site: 'https://abs-site.example.workers.dev' }), env);
    assert.equal(staging.headers.get('x-robots-tag'), 'noindex');
    assert.equal((await handle(visit('/nope'), env)).headers.get('x-robots-tag'), null);
});

test('the API, the retired activity address and on-demand matchups reach the backend as asked', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const env = { ASSETS: builtSite(), ABS_ORIGIN: `${backend.origin}/`, ABS_EDGE_SECRET: SECRET };
    const reached = async (pathname, options) => {
        const response = await handle(visit(pathname, options), env);
        assert.equal(response.status, 200, pathname);
        return response.json();
    };

    const vote = await reached('/api/votes?kind=fight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: 'abs_auth_token=synthetic', Origin: SITE },
        body: JSON.stringify({ winner: 'orca' })
    });
    assert.equal(vote.method, 'POST');
    assert.equal(vote.url, '/api/votes?kind=fight');
    assert.equal(vote.body, '{"winner":"orca"}');
    assert.equal(vote.headers.cookie, 'abs_auth_token=synthetic');
    assert.equal(vote.headers.origin, SITE);
    assert.equal(vote.headers['content-type'], 'application/json');

    assert.equal((await reached('/api/admin/analytics')).url, '/api/admin/analytics');
    assert.equal((await reached('/api/cron/geolocation-repair')).url, '/api/cron/geolocation-repair');
    assert.equal((await reached('/site-activity_xV4PFzoF89/feed')).url, '/site-activity_xV4PFzoF89/feed');
    assert.equal((await reached('/compare/lion-vs-tiger?ref=share')).url, '/compare/lion-vs-tiger?ref=share');
    assert.equal((await reached('/api/no-such-thing')).url, '/api/no-such-thing');
    assert.equal((await reached('/healthz?edge=1')).url, '/healthz?edge=1');
    assert.deepEqual(env.ASSETS.calls, [], 'none of these is a built file');
});

test('the backend is told who the visitor is, and a visitor cannot say it for itself', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const forged = {
        'CF-Connecting-IP': '203.0.113.9',
        'X-ABS-Edge-Secret': 'a-guess',
        'X-ABS-Client-IP': '192.0.2.1',
        'X-ABS-Client-Country': 'ZZ',
        'X-ABS-Client-City': 'Nowhere',
        'X-ABS-Anything': 'else'
    };
    const cf = { country: 'BR', regionCode: 'SP', city: 'São Paulo' };

    const told = await (await handle(visit('/api/stats', { headers: forged, cf }), {
        ASSETS: builtSite(), ABS_ORIGIN: backend.origin, ABS_EDGE_SECRET: SECRET
    })).json();
    assert.equal(told.headers['x-abs-edge-secret'], SECRET);
    assert.equal(told.headers['x-abs-client-ip'], '203.0.113.9');
    assert.equal(told.headers['x-abs-client-country'], 'BR');
    assert.equal(told.headers['x-abs-client-region'], 'SP');
    assert.equal(told.headers['x-abs-client-city'], 'S%C3%A3o%20Paulo');
    assert.equal(told.headers['x-abs-anything'], undefined);

    // No location known: nothing is made up.
    const bare = await (await handle(visit('/api/stats', { headers: forged }), {
        ASSETS: builtSite(), ABS_ORIGIN: backend.origin, ABS_EDGE_SECRET: SECRET
    })).json();
    assert.equal(bare.headers['x-abs-client-ip'], '203.0.113.9');
    assert.equal(bare.headers['x-abs-client-country'], undefined);
    assert.equal(bare.headers['x-abs-client-city'], undefined);

    // Without the secret the script vouches for nothing, and still drops the forgeries.
    const unsigned = await (await handle(visit('/api/stats', { headers: forged, cf }), {
        ASSETS: builtSite(), ABS_ORIGIN: backend.origin
    })).json();
    assert.deepEqual(Object.keys(unsigned.headers).filter((name) => name.startsWith('x-abs-')), []);
});

test('backend answers pass through whole: status, cookies and redirects', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const env = { ASSETS: builtSite(), ABS_ORIGIN: backend.origin, ABS_EDGE_SECRET: SECRET };

    const signIn = await handle(visit('/api/auth?action=google'), env);
    assert.equal(signIn.status, 302, 'the redirect is for the browser, the script does not follow it');
    assert.equal(signIn.headers.get('location'), 'https://accounts.example/authorize?client_id=synthetic');
    assert.deepEqual(signIn.headers.getSetCookie(), ['abs_state=one; Path=/; HttpOnly', 'abs_other=two; Path=/api/auth; HttpOnly']);
});

test('a backend that cannot be reached gives a clear answer, not a crash', async (t) => {
    const worker = await edge();
    const logged = t.mock.method(console, 'error', () => {});
    const closed = await freePort();
    const down = await worker.handle(visit('/api/stats'), { ASSETS: builtSite(), ABS_ORIGIN: `http://127.0.0.1:${closed}` });
    assert.equal(down.status, 502);
    assert.equal(down.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await down.json(), { success: false, error: 'The server did not answer. Try again in a minute.' });

    const unset = await worker.handle(visit('/api/stats'), { ASSETS: builtSite() });
    assert.equal(unset.status, 503);
    assert.equal((await unset.json()).success, false);

    const broken = { fetch: async () => { throw new Error('assets are down'); } };
    const failed = await worker.default.fetch(visit('/nope'), { ASSETS: broken, ABS_ORIGIN: 'http://127.0.0.1:1' });
    assert.equal(failed.status, 500);
    assert.equal(logged.mock.callCount(), 3, 'each failure is logged for the Cloudflare dashboard');
});

function get(port, pathname, { method = 'GET', headers = {} } = {}) {
    return new Promise((resolve, reject) => {
        const request = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (response) => {
            let text = '';
            response.on('data', (chunk) => { text += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: text }));
        });
        request.on('error', reject);
        request.end();
    });
}

async function standalone(t, edgeSecret) {
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-edge-'));
    for (const [name, content] of Object.entries({ 'index.html': '<h1>home</h1>', '404.html': '<h1>missing</h1>' })) {
        fs.writeFileSync(path.join(site, name), content);
    }
    t.after(() => fs.rmSync(site, { recursive: true, force: true }));
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'standalone.js')], {
        env: {
            ...process.env,
            PORT: String(port),
            ABS_STATIC_DIR: site,
            ABS_MEDIA_ORIGIN: '',
            ABS_CANONICAL_HOST: 'animalbattlestats.com',
            ABS_CLIENT_IP_HEADER: 'cf-connecting-ip',
            ABS_EDGE_SECRET: edgeSecret,
            MONGODB_URI: 'mongodb://127.0.0.1:1/abs-synthetic',
            JWT_SECRET: 'synthetic-test-secret-0123456789abcdef'
        },
        stdio: 'ignore'
    });
    t.after(() => child.kill());
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const up = await get(port, '/healthz').catch(() => null);
        if (up && up.status === 200) return port;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('standalone server did not start');
}

test('the standalone host takes the visitor from the edge only with the secret', async (t) => {
    const { handle } = await edge();
    const port = await standalone(t, SECRET);
    const env = { ASSETS: builtSite(), ABS_ORIGIN: `http://127.0.0.1:${port}`, ABS_EDGE_SECRET: SECRET };
    const cf = { country: 'BR', regionCode: 'SP', city: 'São Paulo' };

    // Through the edge: the visitor Cloudflare saw, with the city and region.
    const through = await handle(visit('/healthz?edge=1', { headers: { 'CF-Connecting-IP': '203.0.113.9' }, cf }), env);
    // The app is told the host the visitor asked for, not the backend's own
    // address, which is the one the Worker calls.
    assert.deepEqual(await through.json(), {
        edge: true, host: 'animalbattlestats.com', clientAddress: '203.0.113.9', country: 'BR', region: 'SP', city: 'São Paulo'
    });

    // An edge with the wrong secret, or none, is just another caller.
    for (const secret of ['synthetic-edge-secret-0123456789abcdefghijklmX', '']) {
        const other = await handle(visit('/healthz?edge=1', { headers: { 'CF-Connecting-IP': '203.0.113.9' }, cf }), { ...env, ABS_EDGE_SECRET: secret });
        assert.deepEqual(await other.json(), { edge: false });
    }

    // Straight to the host with forged headers: ignored, removed, never echoed.
    const forged = {
        Host: 'abs.onrender.com',
        'CF-Connecting-IP': '198.51.100.7',
        'CF-IPCountry': 'DE',
        'X-ABS-Client-IP': '192.0.2.1',
        'X-ABS-Client-Country': 'BR',
        'X-ABS-Client-City': 'Nowhere',
        'X-ABS-Edge-Secret': 'a-guess-that-is-long-enough-0123456789abcdef'
    };
    assert.deepEqual(JSON.parse((await get(port, '/healthz?edge=1', { headers: forged })).body), { edge: false });
    const echoed = JSON.parse((await get(port, '/healthz?headers=1', { headers: forged })).body);
    assert.equal(echoed.clientAddress, '198.51.100.7');
    assert.deepEqual(Object.keys(echoed.received).filter((name) => name.startsWith('x-abs-')), []);

    // The real secret is not echoed either, and with it the address must still be an address.
    const signed = { ...forged, 'X-ABS-Edge-Secret': SECRET, 'X-ABS-Client-IP': 'not-an-address' };
    const trusted = JSON.parse((await get(port, '/healthz?edge=1', { headers: signed })).body);
    assert.equal(trusted.edge, true);
    assert.equal(trusted.clientAddress, '198.51.100.7', 'falls back to the address the proxy reported');
    assert.equal(trusted.city, 'Nowhere');

    // Behind the edge the host answers for the canonical site: no noindex for the
    // onrender.com address, no www redirect.
    const direct = await get(port, '/api/animals/orca', { headers: { Host: 'abs.onrender.com' } });
    assert.equal(direct.headers['x-robots-tag'], 'noindex');
    const viaEdge = await get(port, '/api/animals/orca', { headers: { Host: 'abs.onrender.com', 'X-ABS-Edge-Secret': SECRET } });
    assert.equal(viaEdge.status, 200);
    assert.equal(viaEdge.headers['x-robots-tag'], undefined);
    assert.equal((await get(port, '/healthz', { headers: { Host: 'www.animalbattlestats.com' } })).status, 308);
    assert.equal((await get(port, '/healthz', { headers: { Host: 'www.animalbattlestats.com', 'X-ABS-Edge-Secret': SECRET } })).status, 200);

    // Crawlers find that address in our pages' code. A page is at the real one, and only the Worker gets it from here.
    for (const [at, to] of [['/stats/orca?x=1', '/stats/orca?x=1'], ['/', '/'], ['//example.com/a', '/example.com/a']]) {
        const page = await get(port, at, { headers: { Host: 'abs.onrender.com' } });
        assert.deepEqual([page.status, page.headers.location], [308, 'https://animalbattlestats.com' + to], at);
    }
    assert.notEqual((await get(port, '/stats/orca', { headers: { Host: 'abs.onrender.com', 'X-ABS-Edge-Secret': SECRET } })).status, 308);
    assert.equal((await get(port, '/healthz', { headers: { Host: 'abs.onrender.com' } })).body, 'ok');

    // A real API call through the edge.
    const animal = await handle(visit('/api/animals/orca', { headers: { 'CF-Connecting-IP': '203.0.113.9' }, cf }), env);
    assert.equal(animal.status, 200);
    assert.equal((await animal.json()).success, true);
    assert.equal(animal.headers.get('x-frame-options'), 'DENY');
});

test('a short edge secret is no secret: the host ignores it', async (t) => {
    const port = await standalone(t, 'too-short');
    const answer = await get(port, '/healthz?edge=1', { headers: { 'X-ABS-Edge-Secret': 'too-short', 'X-ABS-Client-IP': '192.0.2.1' } });
    assert.deepEqual(JSON.parse(answer.body), { edge: false });
});

test('the daily reminder never reaches the backend', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const env = { ABS_ORIGIN: backend.origin, ASSETS: builtSite(), REMIND: { fetch: async (request) => new Response(`${request.method} ${new URL(request.url).pathname}`) } };
    assert.equal(await (await handle(visit('/api/remind'), env)).text(), 'GET /api/remind');
    assert.equal(await (await handle(visit('/api/remind', { method: 'POST', body: '{}' }), env)).text(), 'POST /api/remind');
    // Without its Worker the page hears no and offers the calendar.
    assert.equal((await handle(visit('/api/remind'), { ...env, REMIND: undefined })).status, 503);
    assert.equal(backend.seen.length, 0);
});

test('whether our own stream is on never reaches the backend, and without its Worker it isn’t', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const env = { ABS_ORIGIN: backend.origin, ASSETS: builtSite(), LIVE: { fetch: async (request) => new Response(new URL(request.url).pathname) } };
    assert.equal(await (await handle(visit('/api/live'), env)).text(), '/api/live');
    const none = await handle(visit('/api/live'), { ...env, LIVE: undefined });
    assert.deepEqual([none.status, await none.json()], [200, {}]);
    assert.equal(backend.seen.length, 0);
});

test('our own counter never reaches the backend, and without its Worker nothing is counted', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const env = { ABS_ORIGIN: backend.origin, ASSETS: builtSite(), PARTY: { fetch: async (request) => new Response(`${request.method} ${new URL(request.url).pathname} ${await request.text()}`) } };
    assert.equal(await (await handle(visit('/api/tally', { method: 'POST', body: 'rare_start' }), env)).text(), 'POST /api/tally rare_start');
    assert.equal((await handle(visit('/api/tally'), { ...env, PARTY: undefined })).status, 503);
    // The parties of Don't Wake the Lion live in the same Worker.
    assert.equal(await (await handle(visit('/api/party/40721'), env)).text(), 'GET /api/party/40721 ');
    assert.equal((await handle(visit('/api/party'), { ...env, PARTY: undefined })).status, 503);
    assert.equal(backend.seen.length, 0);
});

test('our Worker counts what it takes, and only it can say how much that was', async () => {
    const { default: worker } = await edge();
    const taken = [];
    const env = { ABS_ORIGIN: 'http://127.0.0.1:1', ASSETS: builtSite(), PARTY: { fetch: async (request) => { taken.push(`${request.method} ${request.headers.get('X-Taken')}`); return new Response(null, { status: 204 }); } } };
    const send = (path, init) => worker.fetch(visit(path, init), env, { waitUntil() {} });
    // Whatever the other tests in this file took goes out first.
    while (!taken.length) await send('/no-such-page');
    taken.length = 0;
    for (let i = 0; i < 12; i += 1) await send('/api/auth?action=me');
    for (let i = 0; i < 5; i += 1) await send('/no-such-page');
    await send('/api/auth?action=' + 'x'.repeat(300));
    await send('/api/tally', { method: 'POST', body: 'rare_start', headers: { 'X-Taken': 'me=99999' } });
    assert.deepEqual(taken, ['POST null'], 'a visitor can\'t say it');
    await send('/matchup-card/v5/lion/1/tiger/1/neutral.jpg');
    assert.deepEqual(taken, ['POST null', 'POST me=12&page=5&api=1&tally=1&card=1']);
});

test('a room for You vs. your chat never reaches the backend', async (t) => {
    const { handle } = await edge();
    const backend = await fakeBackend(t);
    const passed = [];
    const env = { ABS_ORIGIN: backend.origin, ASSETS: builtSite(), ROOMS: { fetch: async (request) => { passed.push(`${request.method} ${new URL(request.url).pathname}`); return new Response('room'); } } };
    assert.equal(await (await handle(visit('/api/room', { method: 'POST' }), env)).text(), 'room');
    assert.equal(await (await handle(visit('/api/room/40721', { headers: { Upgrade: 'websocket' } }), env)).text(), 'room');
    assert.deepEqual(passed, ['POST /api/room', 'GET /api/room/40721']);
    // Without the rooms' Worker the page hears no, and the site goes on.
    assert.equal((await handle(visit('/api/room', { method: 'POST' }), { ...env, ROOMS: undefined })).status, 503);
    assert.equal(backend.seen.length, 0);
    await handle(visit('/api/rooms-of-something-else'), env);
    assert.equal(backend.seen.length, 1);
});
