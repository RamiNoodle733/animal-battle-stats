'use strict';

// Several calls of a page go out as one request (astro/src/scripts/together.js) and the Worker takes them apart (edge/together.mjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const GLOBALS = ['location', 'navigator', 'window', 'document', 'fetch', 'localStorage'];
let pages = 0;
// The script in a page of its own: what it sends, and the page's own fetch and sendBeacon as it leaves them.
async function open(t, answer, { hostname = 'animalbattlestats.com', webdriver = false, game = true, taken = false, hash = '', marks = { 'abs:seen': '1' } } = {}) {
    const saved = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
    t.after(() => { for (const [name, was] of saved) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; });
    const sent = [], listeners = {};
    const real = async (to, options = {}) => {
        const { method = 'GET', body } = options;
        sent.push({ to, method, body: to === '/api/together' ? JSON.parse(body) : body });
        return answer(to, body, options);
    };
    const values = {
        location: { hostname, hash }, window: { fetch: real }, localStorage: marks,
        navigator: { webdriver, sendBeacon: (to, body) => { sent.push({ to, method: 'beacon', body: to === '/api/together' ? JSON.parse(body) : body }); return true; } },
        document: { hidden: false, addEventListener: (name, run) => { listeners[name] = run; }, querySelector: () => game || null }
    };
    values.window.addEventListener = (name, run) => { listeners[name] = run; };
    if (taken) Object.freeze(values.navigator);
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    await import(`../astro/src/scripts/together.js?${pages += 1}`);
    return { sent, fetch: globalThis.window.fetch, beacon: globalThis.navigator.sendBeacon, fire: (name) => listeners[name](), hide: () => { globalThis.document.hidden = true; listeners.visibilitychange(); } };
}
const told = /tally|notify|ping|visit/;
const line = ({ u, m }, i) => JSON.stringify({ i, s: 200, h: { 'x-game-day': '11' }, b: JSON.stringify({ asked: `${m} ${u}` }) }) + '\n';
const works = async (to, body) => new Response(JSON.parse(body).map((call, i) => (told.test(call.u) ? '' : line(call, i))).join(''));

test('what is asked in the same moment goes out once, with everything that was waiting, and each gets its own answer', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const page = await open(t, works);
    page.beacon('/api/tally', 'bears_seen');
    await page.fetch('/api/animals?action=notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"page":"/"}' });
    const [me, live] = [page.fetch('/api/auth?action=me', { headers: { 'X-Clock': '-540' } }), page.fetch('/api/live')];
    page.beacon('/api/tally', 'home_seen');
    assert.equal(page.sent.length, 0);
    t.mock.timers.tick(39);
    assert.equal(page.sent.length, 0);
    t.mock.timers.tick(1);
    const answer = await me;
    assert.deepEqual([answer.ok, answer.headers.get('X-Game-Day'), await answer.json()], [true, '11', { asked: 'GET /api/auth?action=me' }]);
    assert.deepEqual(await (await live).json(), { asked: 'GET /api/live' });
    assert.deepEqual(page.sent, [{ to: '/api/together', method: 'POST', body: [
        { m: 'POST', u: '/api/animals?action=notify', h: { 'Content-Type': 'application/json' }, b: '{"page":"/"}' },
        { m: 'GET', u: '/api/auth?action=me', h: { 'X-Clock': '-540' } }, { m: 'GET', u: '/api/live' },
        { m: 'POST', u: '/api/tally', b: 'bears_seen home_seen' }
    ] }]);
});

test('the Worker fallback keeps every word in packets of at most 24', async t => {
    const page = await open(t, works);
    page.beacon('/api/tally', 'home_seen');
    const words = Array(52).fill('share');
    page.beacon('/api/tally', words.join(' '));
    page.hide();
    const bodies = page.sent.flatMap(row => row.body.map(call => call.b));
    assert.ok(bodies.every(body => body.split(' ').length <= 24));
    assert.deepEqual(bodies.join(' ').split(' '), ['home_seen', ...words]);
});

test('a count waits for company a minute and a half at most, and whoever leaves takes everything along in one go', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const page = await open(t, works);
    page.beacon('/api/tally', 'puzzle_start');
    t.mock.timers.tick(89000);
    page.beacon('/api/tally', 'home_seen');
    assert.equal(page.sent.length, 0);
    t.mock.timers.tick(1000);
    assert.deepEqual(page.sent.map(({ body }) => body), [[{ m: 'POST', u: '/api/tally', b: 'puzzle_start home_seen' }]]);
    page.beacon('/api/tally', 'puzzle_finish');
    page.beacon('/api/animals?action=notify', { type: 'application/json', words: '{"type":"site_leave"}' });
    page.hide();
    assert.deepEqual(page.sent.slice(1), [{ to: '/api/together', method: 'beacon', body: [
        { m: 'POST', u: '/api/animals?action=notify', h: { 'Content-Type': 'application/json' }, b: '{"type":"site_leave"}' }, { m: 'POST', u: '/api/tally', b: 'puzzle_finish' }
    ] }]);
    // What the last listeners count while the page is hidden goes out at once, and a page that leaves without hiding sends it too.
    page.beacon('/api/tally', 'share');
    assert.equal(page.sent.length, 3);
    globalThis.document.hidden = false;
    page.beacon('/api/tally', 'sign_up');
    page.fire('load');
    page.fire('pagehide');
    assert.deepEqual(page.sent.slice(2).map(({ body }) => body[0].b), ['share', 'sign_up']);
    t.mock.timers.tick(60000);
    assert.equal(page.sent.length, 4);
});

test('a slow answer holds up nobody, and one that never comes fails like a lost connection', async (t) => {
    let write;
    const page = await open(t, async () => new Response(new ReadableStream({ start: (stream) => { write = stream; } })));
    const [me, world, live] = ['/api/auth?action=me', '/api/auth?action=world', '/api/live'].map((link) => page.fetch(link));
    while (!write) await new Promise((next) => setTimeout(next, 5));
    const words = new TextEncoder(), all = words.encode(line({ u: 'me', m: 'GET' }, 0) + JSON.stringify({ i: 2, s: 204 }) + '\n' + line({ u: 'Ō', m: 'GET' }, 1));
    // In pieces, and one of them ends in the middle of a letter.
    const cut = all.indexOf(0xc5) + 1;
    write.enqueue(all.slice(0, 20));
    write.enqueue(all.slice(20, cut));
    assert.deepEqual(await (await me).json(), { asked: 'GET me' });
    assert.equal((await live).status, 204);
    write.enqueue(all.slice(cut));
    assert.deepEqual(await (await world).json(), { asked: 'GET Ō' });
    const before = write, lost = page.fetch('/api/live');
    while (write === before) await new Promise((next) => setTimeout(next, 5));
    write.close();
    await assert.rejects(lost, TypeError);
});

test('the ways to sign in wait on the game, where only the last screen needs them, and come at once anywhere else', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    for (const game of [true, false]) {
        const page = await open(t, works, { game });
        const ways = page.fetch('/api/auth?action=providers');
        t.mock.timers.tick(150);
        assert.equal(page.sent.length, game ? 0 : 1);
        if (game) page.fetch('/api/auth?action=name&name=');
        t.mock.timers.tick(150);
        assert.equal((await ways).status, 200);
        assert.equal(page.sent.length, 1);
    }
});

test('somebody’s first page here, if it is the game, waits a moment for the game’s own question, and no other page does', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    for (const [who, wait] of [[{ marks: {} }, 400], [{ marks: { 'abs:tongue': 'ja' } }, 400], [{}, 40], [{ marks: { 'abs-extreme-diff-3': '{}' } }, 40], [{ marks: {}, hash: '#more' }, 40], [{ marks: {}, game: false }, 40]]) {
        const page = await open(t, works, who);
        const me = page.fetch('/api/auth?action=me');
        t.mock.timers.tick(wait - 1);
        const world = page.fetch('/api/auth?action=world');
        assert.equal(page.sent.length, 0);
        t.mock.timers.tick(1);
        assert.deepEqual(page.sent.map(({ body }) => body.length), [2], JSON.stringify(who));
        assert.deepEqual([(await me).status, (await world).status], [200, 200]);
        const again = page.fetch('/api/auth?action=me');
        t.mock.timers.tick(40);
        assert.equal((await again).status, 200);
    }
});

test('a sign that somebody is still here waits 25 seconds at most and takes the waiting counts along', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const page = await open(t, works);
    page.beacon('/api/tally', 'puzzle_start');
    await page.fetch('/api/community?action=ping', { method: 'POST', body: '{}' });
    t.mock.timers.tick(24999);
    assert.equal(page.sent.length, 0);
    t.mock.timers.tick(1);
    assert.deepEqual(page.sent.map(({ body }) => body.map(({ u, b }) => [u, b])), [[['/api/community?action=ping', '{}'], ['/api/tally', 'puzzle_start']]]);
});

test('a Worker that does not know it yet gets every call by itself, now and from then on', async (t) => {
    const page = await open(t, async (to) => (to === '/api/together' ? new Response('{}', { status: 404 }) : Response.json({ asked: to })));
    page.beacon('/api/tally', 'home_seen');
    const finish = 'rare_finish_ja*10 said_11_コアラ|||||| gap_アオイルカ gap_アオイロサメ';
    page.beacon('/api/tally', finish);
    const me = await page.fetch('/api/auth?action=me', { headers: { 'X-Clock': '0' } });
    assert.deepEqual(await me.json(), { asked: '/api/auth?action=me' });
    await page.fetch('/api/live');
    page.beacon('/api/tally', 'home_open');
    assert.deepEqual(page.sent.map(({ to, method, body }) => [to, method, typeof body === 'string' ? body : undefined]), [['/api/together', 'POST', undefined], ['/api/auth?action=me', 'GET', undefined],
        ['/api/tally', 'beacon', 'home_seen'], ['/api/tally', 'beacon', finish], ['/api/live', 'GET', undefined], ['/api/tally', 'beacon', 'home_open']]);
});

const BACKEND = 'https://animal-battle-stats.onrender.com';
// Cloudflare's own page once the day's 100,000 requests are gone.
const spent = () => new Response('<!doctype html><title>Error 1027</title>', { status: 429, headers: { 'Content-Type': 'text/html; charset=UTF-8' } });
const storage = (marks) => Object.defineProperties({ ...marks }, {
    getItem: { value(name) { return this[name] ?? null; } },
    setItem: { value(name, value) { this[name] = String(value); } },
    removeItem: { value(name) { delete this[name]; } }
});

test('with the day’s share used up a guest still gets an account, plays on with a key, and trades it for the cookie once the Worker is back', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 2, 12) });
    let over = true, asked = [];
    const answer = async (to, body, { headers, credentials }) => {
        asked.push([to, headers?.Authorization, credentials]);
        if (!to.startsWith(BACKEND)) return over ? spent() : Response.json({ success: true, data: { user: { username: 'lion_fan_7' } } });
        return Response.json({ success: true, data: { user: { username: 'lion_fan_7' }, token: 'k1' } }, { status: to.endsWith('=signup') ? 201 : 200 });
    };
    const marks = storage({ 'abs:tongue': 'ja' });
    const page = await open(t, answer, { marks });
    const made = await page.fetch('/api/auth?action=signup', { method: 'POST', credentials: 'same-origin', headers: { 'X-Clock': '-540' }, body: '{"username":"lion_fan_7"}' });
    assert.deepEqual([made.status, (await made.json()).data.user.username, marks.getItem('abs:key')], [201, 'lion_fan_7', 'k1']);
    marks.setItem('abs:in', '1'); // keepAsking in scripts/site.js
    assert.equal((await page.fetch('/api/auth?action=rare', { method: 'POST', credentials: 'same-origin', body: '{}' })).status, 200);
    assert.deepEqual(asked, [['/api/auth?action=signup', undefined, 'same-origin'], [BACKEND + '/api/auth?action=signup', undefined, 'omit'], [BACKEND + '/api/auth?action=rare', 'Bearer k1', 'omit']]);

    asked = [];
    const later = await open(t, answer, { marks });
    assert.equal((await (await later.fetch('/api/auth?action=me', { credentials: 'same-origin' })).json()).data.user.username, 'lion_fan_7');
    assert.deepEqual(asked, [['/api/auth?action=me', 'Bearer k1', 'same-origin'], [BACKEND + '/api/auth?action=me', 'Bearer k1', 'omit']]);

    // The same page is still open when the new day begins.
    [over, asked] = [false, []];
    t.mock.timers.setTime(Date.UTC(2027, 0, 3, 0, 0, 1));
    await later.fetch('/api/auth?action=rare', { method: 'POST', body: '{}' });
    assert.equal(marks.getItem('abs:key'), 'k1', 'only the answer to who somebody is brings the cookie');
    const next = await open(t, answer, { marks });
    await next.fetch('/api/auth?action=me', { credentials: 'same-origin' });
    assert.deepEqual(asked, [['/api/auth?action=rare', 'Bearer k1', undefined], ['/api/auth?action=me', 'Bearer k1', 'same-origin']]);
    assert.equal(marks.getItem('abs:key'), null);
    await (await open(t, works, { marks })).fetch('/api/auth?action=me');
});

test('past the Worker goes only who has nothing to lose there: no account from before, no limit of our own, nothing the Worker answers itself', async (t) => {
    const before = await open(t, async () => spent(), { marks: storage({ 'abs:in': '1' }) });
    for (const action of ['me', 'rare']) assert.equal((await before.fetch('/api/auth?action=' + action, action === 'me' ? {} : { method: 'POST', body: '{}' })).status, 429);
    assert.ok(before.sent.every(({ to }) => to.startsWith('/')), JSON.stringify(before.sent));
    await before.fetch('/api/auth?action=login', { method: 'POST', body: '{}' });
    assert.equal(before.sent.at(-1).to, BACKEND + '/api/auth?action=login', 'somebody who logs in gets in');

    const limited = await open(t, async () => Response.json({ success: false, error: 'Too many accounts from here today.' }, { status: 429 }), { marks: storage() });
    assert.equal((await (await limited.fetch('/api/auth?action=signup', { method: 'POST', body: '{}' })).json()).error, 'Too many accounts from here today.');
    assert.equal(limited.sent.length, 1);

    const marks = storage({ 'abs:in': '1', 'abs:key': 'k1' });
    const out = await open(t, async (to) => (to.startsWith(BACKEND) ? Response.json({ success: true }) : spent()), { marks });
    for (const to of ['/api/live', '/api/remind', '/api/room', '/api/next/12']) assert.equal((await out.fetch(to)).status, 429, to);
    assert.ok(out.sent.every(({ to }) => !to.startsWith(BACKEND)));
    await out.fetch('/api/auth?action=logout', { method: 'POST' });
    assert.equal(marks.getItem('abs:key'), null);
});

test('a day whose share is used up is asked once more past the Worker, a Worker that stumbles over it gets each call alone, and a lost connection fails like any other', async (t) => {
    const full = await open(t, async () => spent());
    full.beacon('/api/tally', 'home_seen');
    assert.equal((await full.fetch('/api/auth?action=me')).status, 429);
    assert.deepEqual(full.sent.map(({ to }) => to), ['/api/together', BACKEND + '/api/auth?action=me']);
    const broken = await open(t, async (to) => (to === '/api/together' ? new Response(null, { status: 503 }) : Response.json({ to })));
    for (const turn of [1, 2]) assert.deepEqual([await (await broken.fetch('/api/auth?action=me')).json(), broken.sent.length], [{ to: '/api/auth?action=me' }, turn + 1]);
    const page = await open(t, async () => { throw new TypeError('Failed to fetch'); });
    for (const to of ['/api/together', '/api/auth?action=me']) {
        await assert.rejects(page.fetch('/api/auth?action=me'), /Failed to fetch/);
        assert.equal(page.sent.at(-1).to, to, 'after a lost one each call goes alone');
    }
    const stop = new AbortController(), slow = (await open(t, () => new Promise(() => {}))).fetch('/api/auth?action=world', { signal: stop.signal });
    stop.abort();
    await assert.rejects(slow, { name: 'AbortError' });
});

test('whoever has put a sending function of their own in place for good keeps it, and everything still arrives', async (t) => {
    const page = await open(t, works, { taken: true });
    assert.equal((await page.fetch('/api/auth?action=me')).status, 200);
    page.beacon('/api/tally', 'rare_start');
    assert.deepEqual(page.sent.map(({ to, method }) => `${method} ${to}`), ['POST /api/together', 'beacon /api/tally']);
});

test('everything else goes out untouched: saving, signing up, logging out, other sites, tests and other addresses', async (t) => {
    const page = await open(t, async () => Response.json({}));
    await page.fetch('/api/auth?action=extreme', { method: 'POST', body: '{}' });
    await page.fetch('/api/auth?action=signup', { method: 'POST', body: '{}' });
    await page.fetch('/api/animals?action=notify', { method: 'POST', body: '{"type":"logout"}' });
    await page.fetch('/data/animals-lite.json');
    page.beacon('/api/tally', 'miss_cattle');
    page.beacon('https://www.google-analytics.com/g/collect', 'x');
    assert.ok(page.sent.length === 6 && page.sent.every(({ to }) => to !== '/api/together'));
    for (const other of [{ hostname: 'localhost' }, { hostname: 'extremediff.animalbattlestats.com' }, { webdriver: true }]) {
        const { sent, fetch } = await open(t, async () => Response.json({}), other);
        await fetch('/api/auth?action=me');
        assert.deepEqual(sent.map(({ to }) => to), ['/api/auth?action=me'], JSON.stringify(other));
    }
});

// ------------------------------------------------------------------ the Worker

const SITE = 'https://animalbattlestats.com';
async function worker(t) {
    const { handle } = await import('../edge/worker.mjs');
    const seen = [], counted = [], waiting = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (part) => { body += part; }).on('end', () => {
            seen.push({ method: req.method, url: req.url, headers: req.headers, body });
            if (req.url.includes('=visit')) return; // never answers
            res.writeHead(req.url.includes('=world') ? 503 : 200, { 'Content-Type': 'application/json', 'X-Game-Day': '11', 'X-Own': 'no', ...(req.url.includes('=me') && { 'Set-Cookie': ['abs_auth_token=new; HttpOnly', 'abs_other=1'] }) });
            res.end(JSON.stringify({ url: req.url }));
        });
    });
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const env = {
        ABS_ORIGIN: `http://127.0.0.1:${server.address().port}`, ABS_EDGE_SECRET: 'synthetic',
        LIVE: { fetch: async () => Response.json({ link: 'x' }) },
        PARTY: { fetch: async (request) => { counted.push([await request.text(), request.headers.get('cf-connecting-ip'), request.headers.get('origin')]); return new Response(null, { status: 204 }); } }
    };
    const post = (body, headers = {}) => {
        const request = new Request(SITE + '/api/together', { method: 'POST', headers: { Origin: SITE, 'cf-connecting-ip': '203.0.113.9', Cookie: 'abs_auth_token=old', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
        Object.defineProperty(request, 'cf', { value: { country: 'JP', city: 'Ōsaka' } });
        return handle(request, env, { waitUntil: (promise) => waiting.push(promise) });
    };
    return { post, seen, counted, waiting };
}

test('the Worker answers them all at once, as the same visitor, and does not wait for what nobody waits for', async (t) => {
    const { post, seen, counted, waiting } = await worker(t);
    const response = await post([
        { m: 'POST', u: '/api/community?action=visit', h: { 'Content-Type': 'application/json' }, b: '{}' },
        { m: 'GET', u: '/api/auth?action=me', h: { 'X-Clock': '-540', 'X-Extreme': '1', 'X-Abs-Client-Ip': '1.1.1.1', Cookie: 'abs_auth_token=stolen' } },
        { m: 'GET', u: '/api/live' },
        { m: 'POST', u: '/api/auth?action=world', h: { 'Content-Type': 'application/json' }, b: '{"day":11}' },
        { m: 'POST', u: '/api/tally', b: 'puzzle_start bears_seen' }
    ]);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    const lines = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.deepEqual(lines.map(({ i }) => i).sort(), [1, 2, 3]);
    const [me, live, world] = [1, 2, 3].map((place) => lines.find(({ i }) => i === place));
    assert.equal(me.s, 200);
    assert.equal(me.h['x-game-day'], '11');
    assert.ok(me.h.date && !('x-own' in me.h));
    assert.deepEqual([JSON.parse(me.b), JSON.parse(live.b), world.s], [{ url: '/api/auth?action=me' }, { link: 'x' }, 503]);
    assert.deepEqual(response.headers.getSetCookie(), ['abs_auth_token=new; HttpOnly', 'abs_other=1']);
    const asked = seen.find(({ url }) => url.includes('=me'));
    assert.deepEqual([asked.headers['x-abs-client-ip'], asked.headers['x-abs-client-country'], asked.headers['x-abs-client-city'], asked.headers['x-clock'], asked.headers['x-extreme'], asked.headers.cookie],
        ['203.0.113.9', 'JP', encodeURIComponent('Ōsaka'), '-540', '1', 'abs_auth_token=old']);
    assert.equal(seen.find(({ url }) => url.includes('=world')).body, '{"day":11}');
    assert.deepEqual([asked.headers.origin, seen.find(({ url }) => url.includes('=world')).headers.origin], [undefined, SITE]);
    assert.deepEqual(counted, [['puzzle_start bears_seen', '203.0.113.9', SITE]]);
    assert.ok(waiting.length); // the Worker stays awake for the visit
    assert.equal((await post([{ m: 'POST', u: '/api/tally', b: 'home_seen' }])).status, 204);
});

test('who somebody is comes first and alone, everything else when it is ready', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); // two answers a second apart would carry two times
    const { together } = await import('../edge/together.mjs');
    const open = {};
    // Six calls at once may wait for their answer there, so a count that stands first still goes last.
    const order = [];
    const count = [{ m: 'POST', u: '/api/tally', b: 'rare_start' }, { m: 'GET', u: '/api/auth?action=me' }];
    await together(new Request(SITE + '/api/together', { method: 'POST', body: JSON.stringify(count) }), {}, undefined, async (request) => { order.push(new URL(request.url).pathname); return new Response('{}'); });
    assert.deepEqual(order, ['/api/auth', '/api/tally']);
    const handle = (request) => new Promise((done) => { open[new URL(request.url).search || '/live'] = (...answer) => done(new Response(...answer)); });
    const calls = ['/api/auth?action=world', '/api/live', '/api/auth?action=me'].map((u) => ({ m: 'GET', u }));
    let response;
    const asked = together(new Request(SITE + '/api/together', { method: 'POST', body: JSON.stringify(calls) }), {}, undefined, handle).then((answer) => { response = answer; });
    await new Promise((next) => setTimeout(next, 20));
    open['/live']('{}');
    await new Promise((next) => setTimeout(next, 20));
    assert.equal(response, undefined);
    open['?action=me']('{"me":1}', { headers: { 'Set-Cookie': 'a=1', Date: 'x' } });
    await asked;
    assert.equal(response.headers.get('Set-Cookie'), 'a=1');
    const reader = response.body.getReader(), words = new TextDecoder();
    const first = [words.decode((await reader.read()).value), words.decode((await reader.read()).value)].map(JSON.parse);
    assert.deepEqual(first.map(({ i }) => i).sort(), [1, 2]);
    assert.ok(first.every(({ h }) => h.date), 'the page sets its clock by it');
    open['?action=world']('late', { status: 500 });
    assert.deepEqual(JSON.parse(words.decode((await reader.read()).value)), { i: 0, s: 500, h: { date: first[0].h.date === 'x' ? first[1].h.date : first[0].h.date, 'content-type': 'text/plain;charset=UTF-8' }, b: 'late' });
    assert.ok((await reader.read()).done);
});

test('it only takes what may go along, and only from our own pages', async (t) => {
    const { post, seen } = await worker(t);
    assert.equal((await post([{ m: 'GET', u: '/api/live' }], { Origin: 'https://other.example' })).status, 403);
    for (const bad of ['', '{}', '[]', 'null', '[null]', '[1]', 'x'.repeat(40000), Array.from({ length: 25 }, () => ({ m: 'GET', u: '/api/live' })),
        ...[['POST', '/api/auth?action=signup'], ['POST', '/api/auth?action=extreme'], ['GET', '/api/together'], ['GET', 'https://other.example/api/live'], ['GET', '//other.example/api/live'], ['DELETE', '/api/auth?action=me'], ['GET', '/api/backup-stream']]
            .map(([m, u]) => [{ m: 'GET', u: '/api/live' }, { m, u }])]) {
        assert.ok([400, 413].includes((await post(bad)).status), JSON.stringify(bad).slice(0, 90));
    }
    assert.equal(seen.length, 0);
});

test('the counter takes several names at once, leaves out what it does not know, and asks its table once', async () => {
    const { tally } = await import('../edge/tally.mjs');
    const written = [];
    const env = { TALLY: { idFromName: (name) => name, get: () => ({ fetch: async (_, { body }) => { written.push(JSON.parse(body)); return new Response(null, { status: 204 }); } }) } };
    const post = async (body) => (await tally(new Request(SITE + '/api/tally', { method: 'POST', body }), env)).status;
    assert.equal(await post('puzzle_start nothing_we_know came_feral'), 204);
    assert.deepEqual(written, [[['puzzle_start', 1], ['came_feral', 1]]]);
    assert.equal(await post('nothing_we_know'), 400);
    assert.equal(await post(Array(25).fill('puzzle_start').join(' ')), 400);
    assert.equal(written.length, 1);
});

const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const dist = join(__dirname, '..', 'dist');
test('it stands in the head of every kind of page, before every other script of ours', { skip: !existsSync(join(dist, 'index.html')) && 'dist/ not built' }, () => {
    for (const file of ['index', 'extreme-diff', 'ja/extreme-diff', 'compare', 'rare-spawn', 'tier-list/feral-animal-survival', 'community', '404']) {
        const html = readFileSync(join(dist, file + '.html'), 'utf8');
        const first = html.slice(html.indexOf('<script type="module"')).split('</script>')[0];
        const src = first.match(/src="([^"?]+)/)?.[1];
        assert.match(src ? readFileSync(join(dist, src), 'utf8') : first, /\/api\/together/, file);
        assert.ok(html.indexOf('<script type="module"') < html.indexOf('</head>'), file);
    }
});
