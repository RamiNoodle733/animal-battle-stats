'use strict';

// "Live on YouTube now", while our own stream is on (docs/live-line.md). After npm run build:
//   CHROME_CHANNEL=chrome node scripts/live-now.test.js      ORIGIN=<address> asks a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const STREAM = 'https://www.youtube.com/watch?v=test_stream';
const BEFORE = Date.parse('2026-12-25T05:30Z'); // half an hour too early, on the same day of the game
const DURING = Date.parse('2026-12-25T20:00Z'); // Friday, 2 PM Central
const UNTIL = Date.parse('2026-12-26T00:43Z');
const AFTER = Date.parse('2027-04-01T05:00Z'); // the days in lib/live-hours.mjs are over
const PHONE = [390, 664];
const COMPUTER = [1366, 768];
const DAY = 3; // of the daily game at that time
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

// The page at a moment, and what the site says about the stream. `page.asked`: how often it was asked.
async function open(t, at, { now = DURING, stream = { link: STREAM, until: UNTIL }, size = PHONE, script = '', running = false } = {}) {
    const phone = size[0] < 760;
    const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    Object.assign(page, { asked: 0, stream, wrong: [] });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/api/live') { page.asked += 1; return route.fulfill({ json: { build: 'test', ...page.stream } }); }
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.continue().catch(() => {});
    });
    if (running) await page.clock.install({ time: now }); else await page.clock.setFixedTime(now);
    if (script) await page.addInitScript(script);
    await page.goto(origin + at);
    return page;
}
const live = (page) => page.waitForFunction(() => document.documentElement.classList.contains('is-live-now'));
const seen = (page, look) => page.locator(`.live-now.is-${look}:visible`).count();
const box = (page, selector) => page.locator(selector).first().evaluate((node) => { const { x, y, width, height } = node.getBoundingClientRect(); return { x, y, width, height }; });
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function photo(page, name) {
    if (!process.env.SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(process.env.SHOTS, `live-now ${name}.png`) });
}

test('outside its days, and on the pages the stream shows, no page asks and nothing stands there', async (t) => {
    for (const [at, now] of [['/', BEFORE], ['/compare/polar-bear-vs-siberian-tiger', AFTER], ['/vs-chat', DURING], ['/join', DURING]]) {
        const page = await open(t, at, { now });
        await page.waitForTimeout(1200);
        assert.equal(await page.locator('.live-now:visible').count(), 0, at);
        assert.equal(page.asked, 0, at);
    }
    const quiet = await open(t, '/', { stream: {} });
    await quiet.waitForTimeout(1200);
    assert.equal(quiet.asked, 1);
    assert.equal(await quiet.locator('.live-now:visible').count(), 0, 'the stream isn’t on');
});

test('on the home page the line takes the place of words, and nothing below it moves away', async (t) => {
    for (const [name, size] of [['phone', PHONE], ['small phone', [320, 568]], ['computer', COMPUTER]]) {
        const without = await open(t, '/', { size, now: BEFORE });
        await without.evaluate(() => document.fonts.ready);
        const was = await box(without, '.games');
        const page = await open(t, '/', { size });
        await live(page);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await seen(page, 'bar'), 1, name);
        assert.equal(await page.locator('.live-now.is-bar').getAttribute('href'), STREAM);
        assert.match(await page.locator('.live-now.is-bar').textContent(), /Live on YouTube now\s*Type an animal in the chat and play against the computer\s*Watch live/);
        assert.ok(Math.abs((await box(page, '.games')).y - was.y) <= 24, `${name}: the games moved from ${was.y} to ${(await box(page, '.games')).y}`);
        assert.equal(await seen(page, 'chip'), 0, `${name}: once on a screen is enough`);
        assert.ok(await sideways(page) <= 0, name);
        assert.ok(await page.locator('h1').count() === 1, 'the page keeps its name');
        await photo(page, `home ${name}`);
        assert.deepEqual(page.wrong, []);
    }
});

test('on Versus its button stands exactly where the Extreme Diff band was', async (t) => {
    for (const [name, size] of [['phone', PHONE], ['computer', COMPUTER]]) {
        const without = await open(t, '/compare/polar-bear-vs-siberian-tiger', { size, now: BEFORE });
        await without.evaluate(() => document.fonts.ready);
        const was = await box(without, '[data-vs-band]');
        const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', { size });
        await live(page);
        await page.evaluate(() => document.fonts.ready);
        const is = await box(page, '.live-now.is-button');
        for (const side of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(is[side] - was[side]) <= 2, `${name}, ${side}: ${was[side]} is ${is[side]}`);
        assert.equal(await page.locator('[data-vs-band]:visible').count(), 0);
        assert.equal(await page.locator('.live-now.is-button').getAttribute('href'), STREAM);
        assert.equal(await seen(page, 'chip'), 1);
        await photo(page, `Versus ${name}`);
        assert.deepEqual(page.wrong, []);
    }
});

test('it stands under the daily game’s score, in English only, and never makes the header too wide', async (t) => {
    const script = `localStorage.setItem('abs-extreme-diff-${DAY}', JSON.stringify({ picks: Array(7).fill(null) }));`;
    const page = await open(t, '/extreme-diff?lang=en', { script });
    await live(page);
    await page.locator('[data-screen="over"]:visible').waitFor();
    assert.equal(await seen(page, 'bar'), 1);
    await page.locator('.live-now.is-bar').scrollIntoViewIfNeeded();
    await photo(page, 'score phone');
    const german = await open(t, '/extreme-diff?lang=de', { script });
    await live(german);
    await german.locator('[data-screen="over"]:visible').waitFor();
    assert.equal(await german.locator('.live-now:visible').count(), 0, 'the stream speaks English');
    // A streak, a long time ago signed in, and the smallest phone.
    for (const width of [320, 360, 390, 430, 768, 1024, 1280]) {
        const full = await open(t, '/compare/polar-bear-vs-siberian-tiger', { size: [width, 700], script: `localStorage.setItem('abs:in', '1');` });
        await live(full);
        await full.evaluate(() => { const streak = document.querySelector('[data-hud-streak]'); streak.hidden = false; streak.querySelector('b').textContent = '128'; document.dispatchEvent(new Event('visibilitychange')); });
        await full.waitForTimeout(400);
        assert.ok(await full.evaluate(() => { const header = document.querySelector('.hud'); return header.scrollWidth <= header.clientWidth; }), `${width} px wide`);
        assert.ok(await sideways(full) <= 0, `${width} px wide`);
    }
});

test('it goes away when the stream ends, or when somebody switches it off', async (t) => {
    const ended = await open(t, '/', { now: UNTIL - 60 * 1000, running: true });
    await live(ended);
    await ended.clock.runFor(61 * 1000);
    await ended.waitForFunction(() => !document.documentElement.classList.contains('is-live-now'));
    const off = await open(t, '/', { running: true });
    await live(off);
    off.stream = {};
    await off.clock.runFor(3 * 60 * 1000 + 500);
    await off.waitForFunction(() => !document.documentElement.classList.contains('is-live-now'));
    assert.equal(await off.locator('.live-now:visible').count(), 0);
    assert.equal(await off.locator('.intro').evaluate((node) => getComputedStyle(node).position), 'static', 'what stood there is back');
});
