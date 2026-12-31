'use strict';

// On a phone a page's buttons are there one to three seconds before its scripts are. A tap in between waits, shows on its
// button and counts (the small script in the head of layouts/Base.astro). After npm run build:
//   CHROME_CHANNEL=chrome node scripts/early-tap.test.js      BROWSER=webkit is Safari's engine, ORIGIN=<address> asks a server that runs already.
// Versus and the bracket need the list of animals too: compare-startup.test.js and animal-bracket.test.js look at those.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

// The page with its scripts held back until come() is called.
async function open(t, at) {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: safari ? undefined : true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    const wait = new Promise((resolve) => { page.come = resolve; });
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        if (/^\/_astro\/.*\.js$/.test(url.pathname)) await wait;
        return route.continue().catch(() => {});
    });
    await page.goto(origin + at, { waitUntil: 'commit' });
    return page;
}

// [page, the button, what must be there once the scripts are]
const PLACES = [
    ['/random-animal-generator', '[data-random] [data-new]', () => document.querySelector('[data-said]').textContent.trim()],
    ['/random-animal-generator', '[data-count-btn="2"]', () => document.querySelectorAll('[data-animals] > li').length === 2],
    ['/rankings/toughest', 'button[data-group]:text-is("Mammals")', () => document.querySelector('button[data-group][aria-pressed="true"]').textContent === 'Mammals'],
    ['/', '[data-open-search]', () => document.querySelector('#search-dialog').getClientRects().length > 0],
    ['/tier-list', '[data-sheet-toggle]:visible', () => [...document.querySelectorAll('[data-sheet-toggle]')].some((button) => button.getAttribute('aria-expanded') === 'true')]
];
for (const [at, button, done] of PLACES) {
    test(`${at}: an early tap on ${button} counts`, async (t) => {
        const page = await open(t, at);
        const place = page.locator(button).first();
        await place.click();
        assert.equal(await page.locator('.is-waiting').count(), 1, 'it shows on the button');
        await page.waitForTimeout(200);
        assert.ok(!(await page.evaluate(done)), 'nothing has happened yet');
        page.come();
        await page.waitForFunction(done);
        assert.equal(await page.locator('.is-waiting').count(), 0);
        assert.deepEqual(page.wrong, []);
    });
}

test('two early taps: only the last one counts, and links work as ever', async (t) => {
    const page = await open(t, '/random-animal-generator');
    await page.locator('[data-count-btn="2"]').click();
    await page.locator('[data-count-btn="4"]').click();
    assert.equal(await page.locator('.is-waiting').count(), 1);
    page.come();
    await page.waitForFunction(() => document.querySelectorAll('[data-animals] > li').length === 4);
    const other = await open(t, '/random-animal-generator');
    await other.locator('.dock a[href="/vote"]').click();
    await other.waitForURL('**/vote', { waitUntil: 'commit' });
    other.come();
});

test('vote shows no empty choices, dead controls or empty history while scripts load', async t => {
    const page = await open(t, '/vote');
    const stage = page.locator('[data-vote-page]');
    await stage.waitFor();
    assert.equal(await stage.locator('.vt-stage button:visible, [data-you]:visible').count(), 0);
    page.come();
    await page.waitForSelector('[data-state="pick"] [data-side]');
    assert.equal(await stage.locator('[data-side]:visible').count(), 2);
    assert.equal(await stage.locator('[data-next], [data-you]:visible, button:visible:disabled').count(), 0);
    assert.deepEqual(page.wrong, []);
});
