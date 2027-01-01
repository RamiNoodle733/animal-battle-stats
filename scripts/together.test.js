'use strict';

// What a visit costs: the pages as on the real site, in a browser that isn't a robot's, and every request that reaches the server
// (astro/src/scripts/together.js, edge/together.mjs). All of it is answered here and the browser has no way out, so nothing is counted.
// node --test scripts/together.test.js   (BROWSER=webkit for Safari's engine)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const pages = require('./pages-only');
const { LEFT } = require('./page-errors');

const SITE = 'https://animalbattlestats.com';
const safari = process.env.BROWSER === 'webkit';
// Whoever can't get into a fight (a lion into the sea) leaves it to the next one.
const TYPED = ['lion', 'orca', 'tiger', 'great white', 'gorilla', 'crocodile', 'leopard', 'polar bear', 'rhino', 'hippo', 'walrus', 'eagle'];
let server, local, browser, together;
let reached = [];

// The answers a guest gets.
const day = (request) => Math.floor((Date.now() - 60000 * Number(request.headers.get('x-clock') || 0) - Date.UTC(2026, 11, 22)) / 86400000);
async function api(request) {
    const { pathname, searchParams } = new URL(request.url);
    const name = searchParams.get('action') || pathname;
    if (pathname === '/api/tally') return new Response(null, { status: 204 });
    const world = { day: day(request), finished: 1, players: 0, best: null, top: [], mine: request.method === 'POST' ? { place: 1, score: 300, below: 0, staff: false, guest: true } : null, next: null };
    if (name === 'world') await new Promise((done) => setTimeout(done, 400)); // the slowest of them
    const body = { me: { success: true, data: { user: null } }, world: { success: true, data: world }, providers: { success: true, data: { google: true, roblox: true, github: false, email: true } },
        name: { success: true, free: true, ideas: ['lion_fan_7'] }, '/api/live': {} }[name] || { success: true };
    return Response.json(body, { headers: { Date: new Date().toUTCString(), 'X-Game-Day': String(day(request)) } });
}

before(async () => {
    ({ together } = await import('../edge/together.mjs'));
    server = http.createServer(pages);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    local = `http://127.0.0.1:${server.address().port}`;
    const launch = { proxy: { server: 'http://127.0.0.1:9' } }; // nothing listens there
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? launch : { ...launch, channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

// One request of the page: its own files from here, and what it asks the server the way the Worker does it.
async function answer(url, asked) {
    if (!url.pathname.startsWith('/api/')) return fetch(local + url.pathname + url.search, { redirect: 'manual' });
    const body = asked.postData() || undefined, all = url.pathname === '/api/together';
    reached.push(all ? JSON.parse(body).map(({ m, u, b }) => ({ m, u, b })) : `${asked.method()} ${url.pathname}${url.search}`);
    const request = new Request(url, { method: asked.method(), headers: asked.headers(), body });
    return all ? together(request, {}, undefined, api) : api(request);
}

async function visit(t, at) {
    reached = [];
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1' });
    t.after(() => context.close());
    context.setDefaultTimeout(25000);
    await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        // A beacon can slip past a test, a request can't.
        const out = window.fetch.bind(window);
        navigator.sendBeacon = (to, body) => { out(to, { method: 'POST', body, keepalive: true }).catch(() => {}); return true; };
    });
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== SITE) return route.abort();
        const said = await answer(url, route.request());
        const headers = Object.fromEntries([...said.headers].filter(([name]) => !/^(content-(encoding|length)|transfer-encoding)$/.test(name)));
        await route.fulfill({ status: said.status, headers, body: Buffer.from(await said.arrayBuffer()) }).catch(() => {}); // the page is gone
    });
    const page = await context.newPage();
    page.wrong = [];
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    await page.goto(SITE + at, { waitUntil: 'load' });
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    return page;
}
// As a browser does it when somebody goes to another site.
const leave = (page) => page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    for (const [name, value] of [['hidden', true], ['visibilityState', 'hidden']]) Object.defineProperty(document, name, { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
});
const until = async (what, fits) => {
    for (let turn = 0; turn < 100; turn += 1) { if (fits()) return; await new Promise((done) => setTimeout(done, 100)); }
    assert.fail(`${what}: ${JSON.stringify(reached).slice(0, 3000)}`);
};
const parts = () => reached.flat().map(({ m, u, b }) => `${m} ${u.replace('?action=', ' ').replace(/^\/api\/\w+ /, '')}${u === '/api/tally' ? ' ' + b : ''}`);
const counted = () => reached.flat().filter(({ u }) => u === '/api/tally').flatMap(({ b }) => b.split(' '));

test('a look at the home page is two requests: one when it opens and one when somebody leaves', async (t) => {
    const page = await visit(t, '/');
    await page.waitForTimeout(1200);
    assert.ok(reached.every(Array.isArray), `went out alone: ${reached.filter((one) => !Array.isArray(one))}`);
    for (const asked of ['POST notify', 'POST visit', 'POST ping', 'GET me', 'GET /api/live']) assert.equal(parts().filter((part) => part === asked).length, 1, `${asked}: ${JSON.stringify(reached)}`);
    assert.equal(reached.length, 1, JSON.stringify(reached));
    await leave(page);
    await until('nobody said goodbye', () => /site_leave/.test(JSON.stringify(reached)));
    assert.equal(reached.length, 2, JSON.stringify(reached));
    assert.deepEqual(page.wrong, []);
});

// Three, and a fourth on a machine that needs longer than 400 ms to start the game.
test('a whole daily round is three requests, and nothing of it is missing or counted twice', async (t) => {
    const page = await visit(t, '/extreme-diff');
    await page.locator('[data-play]:not([disabled])').tap();
    const left = [...TYPED];
    for (let fight = 0; fight < 7; fight += 1) {
        await page.locator('[data-input]:visible').waitFor();
        for (const typed of [...left]) {
            // Typed again as long as nothing is found: while a fight is still coming in, the field is emptied once more.
            await page.waitForFunction((want) => {
                if ([...document.querySelectorAll('[data-list] li')].some((animal) => animal.textContent.toLowerCase().includes(want))) return true;
                const input = document.querySelector('[data-input]');
                input.value = want;
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }, typed, { polling: 250 }).catch(async () => assert.fail(`${typed} in fight ${fight + 1}: ${await page.locator('[data-extreme]').innerText()}`));
            const pick = page.locator('[data-list] li:not([aria-disabled])', { hasText: new RegExp(typed, 'i') }).first();
            if (!(await pick.count())) continue;
            left.splice(left.indexOf(typed), 1);
            await pick.tap();
            break;
        }
        await page.locator('[data-next]:visible').first().tap();
    }
    await until('the score never came', () => parts().includes('POST world'));
    await page.locator('[data-place] b').waitFor();
    await page.waitForTimeout(1500);
    t.diagnostic(`${reached.length} requests until the score: ${JSON.stringify(reached.map((one) => (Array.isArray(one) ? one.map(({ u, b }) => (u === '/api/tally' ? b : u.replace(/^.*action=/, ''))) : one)))}`);
    await leave(page);
    await until('nobody said goodbye', () => /site_leave/.test(JSON.stringify(reached)));
    assert.ok(reached.every(Array.isArray), `went out alone: ${reached.filter((one) => !Array.isArray(one))}`);
    assert.ok(reached.length <= 4, `${reached.length}: ${JSON.stringify(reached)}`);
    for (const once of ['POST visit', 'GET me', 'GET world', 'POST world']) assert.equal(parts().filter((part) => part === once).length, 1, once);
    for (const name of ['puzzle_start', 'puzzle_finish']) assert.equal(counted().filter((one) => one === name).length, 1, name);
    assert.deepEqual(page.wrong, []);
});
