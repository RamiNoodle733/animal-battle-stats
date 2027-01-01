'use strict';

// node --test scripts/vote-game.test.js after building. No account, live API or system clipboard.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const animals = require('../dist/data/animals-lite.json');
const server = http.createServer(require('./pages-only'));
const { LEFT } = require('./page-errors');
let browser, origin;
before(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server.close(); });

async function visit(t, url, height = 664, motion = 'reduce') {
    const context = await browser.newContext({ viewport: { width: 390, height }, isMobile: true, hasTouch: true,
        locale: 'en-US', reducedMotion: motion, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    await page.addInitScript(() => {
        window.copies = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copies.push(text); } } });
    });
    page.asks = 0;
    await context.route('**/*', async route => {
        const address = new URL(route.request().url());
        if (address.origin !== origin) return route.abort();
        if (!address.pathname.startsWith('/api/')) return route.continue();
        let data = {};
        if (address.pathname === '/api/rankings') {
            data = animals.map(({ n, s }) => ({ animal: { name: n, _id: s }, upvotes: 0, downvotes: 0 }));
        }
        if (address.pathname === '/api/battles') {
            page.asks++;
            if (page.hold) await page.hold;
            data = { animal1Votes: 62, animal2Votes: 37 };
        }
        return route.fulfill({ json: { success: true, data } });
    });
    await page.goto(origin + url);
    return page;
}

async function state(page, name) {
    await page.waitForSelector(`[data-vote-page][data-state="${name}"]`);
    assert.equal(await page.locator('[data-vote-page] [data-next], .vt-stage button:disabled:visible').count(), 0);
    assert.equal(await page.locator('[data-skip]').isVisible(), name === 'pick');
    assert.equal(await page.locator('[data-share]').isVisible(), name === 'result');
}

for (const height of [664, 844]) {
    test(`390x${height}: one double tap, one vote, immediate next pair and return visit`, async t => {
        const page = await visit(t, '/vote?m=siberian-tiger-vs-african-lion', height, height === 664 ? 'reduce' : 'no-preference');
        await state(page, 'pick');
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('[data-you]').isVisible(), false);
        const cards = page.locator('[data-side]');
        const first = await cards.locator('[data-name]').allTextContents();
        assert.equal(await cards.count(), 2);
        for (const card of await cards.all()) {
            const name = await card.locator('[data-name]').textContent();
            assert.equal(await card.getAttribute('aria-label'), name);
            const box = await card.boundingBox();
            assert.ok(box.y >= 0 && box.y + box.height <= (await page.locator('.dock').boundingBox()).y);
        }
        let release;
        page.hold = new Promise(resolve => { release = resolve; });
        try {
            await cards.first().evaluate(button => { button.click(); button.click(); });
            await state(page, 'busy');
            assert.equal(await cards.locator('.vt-check:visible').count(), 1);
        } finally { release(); }
        await state(page, 'result');
        await page.waitForFunction(() => document.querySelector('[data-pct-n]').textContent === '63%');
        assert.deepEqual(await cards.locator('[data-pct-n]').allTextContents(), ['63%', '37%']);
        assert.equal(await page.locator('[data-you]').isVisible(), true);
        assert.equal(await page.locator('[data-guest]').isVisible(), true);
        const share = await page.locator('[data-share]').boundingBox();
        assert.ok(share.y + share.height <= (await page.locator('.dock').boundingBox()).y);
        if (height === 664) await cards.last().tap();
        else await page.locator('[data-result]').tap();
        await page.waitForSelector('[data-state="pick"] [data-skip]', { timeout: 1000 });
        await state(page, 'pick');
        assert.equal(page.asks, 1);
        assert.notDeepEqual(await cards.locator('[data-name]').allTextContents(), first);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-pending-votes')).length), 1);
        await page.locator('[data-skip]').tap();
        assert.equal(await page.textContent('[data-row]'), '1 in a row');
        await page.reload();
        await state(page, 'pick');
        assert.equal(await page.locator('[data-you]').isVisible(), true);
        assert.equal(await page.locator('[data-row]').isVisible(), false);
        assert.equal(await page.textContent('[data-stat-votes]'), '1');
    });
}

test('rank votes show both shares, announce the first vote and advance on their own', async t => {
    const page = await visit(t, '/vote?mode=rank&a=gorilla');
    await state(page, 'pick');
    await page.locator('[data-rank="down"]').press('Space');
    await state(page, 'result');
    assert.deepEqual(await page.locator('[data-rank] [data-pct-n]').allTextContents(), ['0%', '100%']);
    assert.match(await page.textContent('[data-result]'), /first to vote/);
    await page.waitForSelector('[data-state="pick"] [data-skip]', { timeout: 6500 });
    assert.notEqual(await page.textContent('[data-one-name]'), 'Gorilla');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.rank), 'down');
});

for (const language of ['en', 'de']) {
    test(`both copy targets keep every character of every ${language} command`, async t => {
        const page = await visit(t, '/fight?lang=' + language);
        await page.waitForFunction(() => document.querySelector('[data-example]').textContent.length > 5);
        for (const row of await page.locator('.cf-bots').all()) {
            const full = await row.locator('[data-line]').textContent();
            assert.equal(full.includes('lang=de&'), language === 'de');
            for (const target of ['[data-preview]', '[data-copy]']) {
                const before = await page.evaluate(() => window.copies.length);
                await row.locator(target).tap();
                await page.waitForFunction(n => window.copies.length === n + 1, before);
                await row.locator('[data-copy].copied svg').waitFor();
                assert.equal(await page.evaluate(() => window.copies.at(-1)), full);
            }
            await row.locator('summary').tap();
            assert.equal(await row.locator('[data-line]').isVisible(), true);
            assert.equal(await row.locator('[data-line]').evaluate(node => getComputedStyle(node).userSelect), 'text');
        }
        await page.waitForFunction(() => !document.querySelector('[data-copy].copied'), null, { timeout: 3000 });
        assert.equal(await page.evaluate(() => window.copies.length), 6);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
}
