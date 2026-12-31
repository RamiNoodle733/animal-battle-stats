'use strict';

// node --test scripts/clicks.test.js (BROWSER=webkit for Safari's engine)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { rows, animals } = require('../data/clicks.json');

let browser, server, origin;
test.before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch() :
        await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
test.after(async () => { await browser?.close(); server?.close(); });

async function fits(page) {
    assert.deepEqual(await page.evaluate(() => {
        const elements = document.querySelectorAll('html, main, .clicks, .clicks table, .clicks th, .clicks td');
        return Array.from(elements).filter(el => el.scrollWidth > el.clientWidth + 1 ||
            el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)
            .slice(0, 4).map(el => el.tagName);
    }), []);
}

for (const [width, height] of [[320, 568], [390, 844]]) {
    test('Find and sort mammals at ' + width + 'px', async t => {
        const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        t.after(() => page.close());
        page.setDefaultTimeout(10000);
        await page.route(/google-analytics|googletagmanager|\/api\//, route => route.abort());
        await page.goto(origin + '/clicks');
        await page.evaluate(() => document.fonts.ready);
        const search = page.locator('#clicks-search');
        const visible = page.locator('#clicks-rows tr:not([hidden])');
        const left = page.locator('.clicks th').nth(1);
        const counts = () => visible.evaluateAll(items => items.map(row => Number(row.dataset.left)));
        await search.waitFor();
        assert.equal(await visible.count(), 40);
        await fits(page);

        const tigers = rows.filter(row => /tiger/i.test(row.name)).map(row => row.name);
        assert.ok(tigers.length);
        for (const term of ['tiger', 'TÍGER']) {
            await search.fill(term);
            assert.deepEqual(await visible.locator('a').allTextContents(), tigers);
        }
        await search.fill('');
        const ordered = rows.map(row => row.left).sort((a, b) => a - b);
        await left.locator('button').tap();
        assert.equal(await left.getAttribute('aria-sort'), 'ascending');
        assert.deepEqual(await counts(), ordered.slice(0, 40));
        await left.locator('button').tap();
        assert.equal(await left.getAttribute('aria-sort'), 'descending');
        assert.equal(await page.locator('.clicks [aria-sort]').count(), 1);
        const all = page.getByRole('button', { name: 'Show all ' + animals, exact: true });
        await all.tap();
        assert.equal(await visible.count(), animals);
        assert.deepEqual(await counts(), ordered.reverse());
        await fits(page);
    });
}
