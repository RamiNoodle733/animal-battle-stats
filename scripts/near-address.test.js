'use strict';

// After npm run build: CHROME_CHANNEL=chrome node --test scripts/near-address.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { LEFT } = require('./page-errors');

let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

test('an address typed with a few letters off opens its page, and the visit begins there', async t => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    for (const [typed, place, words] of [
        ['/mystery%20-fighter', /^\/mystery-fighter$/, /mystery fighter/i],
        ['/teir-list/savvanha%20life', /^\/tier-list\/savannah-life$/, /savannah life/i],
        ['/fearl', /^\/tier-list\/feral-animal-survival\?utm_source=video&utm_medium=short-address&utm_campaign=feral$/, /feral/i],
        ['/stats/rhino', /^\/stats\/rhinoceros$/, /rhinoceros/i]
    ]) {
        const response = await page.goto(origin + typed, { waitUntil: 'commit' });
        assert.equal(response.status(), 404, typed);
        await page.waitForURL(url => place.test(url.href.slice(origin.length)), { waitUntil: 'load' });
        assert.match(await page.title(), words, typed);
        if (!typed.startsWith('/stats')) assert.equal(await page.evaluate(() => document.referrer), '', typed);
    }
    for (const typed of ['/bmV2ZXItaG', '/%']) {
        await page.goto(origin + typed, { waitUntil: 'load' }).catch(() => {});
        await page.waitForTimeout(600);
        if (typed !== '/%') assert.equal(await page.locator('h1').textContent(), 'This page wandered off');
        assert.ok(page.url().startsWith(origin + typed), page.url());
    }
});
