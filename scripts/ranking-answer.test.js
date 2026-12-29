'use strict';

// ORIGIN can point to an existing site. With no ORIGIN, use the local static pages.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');

let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

for (const slug of ['strongest', 'strongest-bite', 'fastest']) {
    for (const [width, height] of [[390, 844], [320, 568], [768, 1024], [1366, 768]]) {
        test(slug + ' at ' + width + ' x ' + height, async (t) => {
            const context = await browser.newContext({
                viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760,
                serviceWorkers: 'block', reducedMotion: 'reduce'
            });
            t.after(() => context.close());
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
            await page.route(/google-analytics|googletagmanager|\/api\//, (route) => route.abort());
            await page.goto(new URL('/rankings/' + slug, origin).href);
            await page.evaluate(() => document.fonts.ready);
            const article = page.locator('.ranking-answer');
            const tiles = article.locator('.ra-tiles > *');
            assert.equal(await tiles.count(), 4);
            const layout = await tiles.evaluateAll((items) => {
                const boxes = items.map((item) => item.getBoundingClientRect());
                const top = document.querySelector('.hud').getBoundingClientRect().bottom;
                const bottom = document.querySelector('.dock').getBoundingClientRect().top || innerHeight;
                return {
                    across: boxes.filter((box) => box.top === boxes[0].top).length,
                    visible: boxes.slice(0, 2).every((box) => box.top >= top && box.bottom <= bottom),
                    images: items.every((item) => item.querySelector('img')?.naturalWidth > 0)
                };
            });
            assert.equal(layout.across, width >= 860 ? 4 : 2);
            if (width === 390) assert.ok(layout.visible, 'both first answers fit between the header and dock');
            assert.ok(layout.images, 'all four photos loaded');

            const clipped = await article.evaluate((root) => {
                const bad = [];
                const screen = root.closest('main');
                if (document.documentElement.scrollWidth > innerWidth || screen.scrollWidth > screen.clientWidth) bad.push('page');
                const credits = root.querySelector('details');
                if (credits) credits.open = true;
                for (const el of root.querySelectorAll('*')) {
                    if (!el.clientWidth || !el.clientHeight || el.closest('thead') || el.matches('.ra-pictures')) continue;
                    const bounds = el.getBoundingClientRect();
                    if (!el.closest('.ra-pictures') && (bounds.left < -1 || bounds.right > innerWidth + 1)) bad.push(el.tagName + ' outside page');
                    // Only what holds words itself. The headline font's own box is a little higher than its tight lines.
                    const says = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
                    const spare = 1 + .25 * parseFloat(getComputedStyle(el).fontSize);
                    if (says && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + spare)) {
                        bad.push(el.tagName + ' ' + el.textContent.trim().slice(0, 45));
                    }
                }
                return bad;
            });
            assert.deepEqual(clipped, []);
            if (slug === 'strongest-bite') {
                const rows = article.locator('tbody tr');
                assert.ok(await rows.count() > 0);
                if (width === 320) {
                    const unreadable = await rows.evaluateAll((rows) => rows.filter((row) => {
                        const cells = [...row.cells];
                        const boxes = cells.map((cell) => cell.getBoundingClientRect());
                        const [place, animal, n, lb, basis, position, source] = cells;
                        return cells.length !== 7 || !place.textContent || !animal.querySelector('a') ||
                            !n.textContent.endsWith(' N') || !lb.textContent.endsWith(' lb') ||
                            !/^(measured|estimated)$/.test(basis.textContent) || !position.textContent || !source.querySelector('a') ||
                            cells.some((cell) => parseFloat(getComputedStyle(cell).fontSize) < 12) ||
                            boxes.some((box) => box.left < 0 || box.right > innerWidth || !box.width) ||
                            Math.max(...boxes.slice(0, 4).map((box) => box.bottom)) > Math.min(...boxes.slice(4).map((box) => box.top)) + 1 ||
                            row.getBoundingClientRect().height > 90;
                    }).map((row) => row.cells[1].textContent.trim()));
                    assert.deepEqual(unreadable, []);
                }
            }
            const links = article.locator('a[href^="#"]');
            if (slug !== 'strongest-bite') assert.ok(await links.count() >= 3);
            for (const link of await links.all()) {
                const hash = await link.getAttribute('href');
                await link.click();
                await page.waitForFunction((hash) => {
                    const heading = document.getElementById(hash.slice(1));
                    if (location.hash !== hash || heading?.tagName !== 'H2') return false;
                    const box = heading.getBoundingClientRect();
                    return box.top >= document.querySelector('.hud').getBoundingClientRect().bottom &&
                        box.bottom <= (document.querySelector('.dock').getBoundingClientRect().top || innerHeight);
                }, hash);
            }
            assert.deepEqual(errors, []);
        });
    }
}
