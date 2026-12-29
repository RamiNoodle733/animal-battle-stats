'use strict';

// These pages borrow the daily fights' arena and dress it their own way. The built page loads their style sheet before the daily
// game's or after it, as the builder likes, so nothing may hang on that: a page has to look the same with its own sheet last.
// After npm run build: CHROME_CHANNEL=chrome node --test scripts/style-order.test.js. ORIGIN=https://animalbattlestats.com looks there.
const assert = require('node:assert/strict');
const http = require('node:http');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');

let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(pagesOnly);
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

// The page, and a class that only its own sheet knows.
for (const [address, own] of [['/animal-bracket', '.ab-side'], ['/animals-i-could-beat-in-a-fight', '.bt-fly'], ['/animal-wheel', '.aw-disc'], ['/mystery-fighter', '.mf-row'], ['/vs-chat', '.vc-tally'], ['/join', '.jr-over'], ['/fight', '.cf-bots']]) {
    test(`${address} looks the same whichever style sheet comes first`, async (t) => {
        for (const viewport of [{ width: 390, height: 664 }, { width: 1366, height: 768 }]) {
            const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' });
            t.after(() => context.close());
            await context.route('**/*', (route) => { const url = new URL(route.request().url()); return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort(); });
            const page = await context.newPage();
            await page.goto(origin + address, { waitUntil: 'load' });
            if (address === '/fight') await page.locator('.cf-bots summary').first().click();
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(500);
            const { sheets, moved } = await page.evaluate((own) => {
                const mine = [...document.styleSheets].map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join('\n')).filter((text) => text.includes(own));
                const all = [...document.querySelectorAll('main *')].filter((one) => one.classList.length);
                const look = () => all.map((one) => { const style = getComputedStyle(one); return Object.fromEntries([...style].map((what) => [what, style.getPropertyValue(what)])); });
                const now = look(), last = document.head.appendChild(document.createElement('style'));
                last.textContent = mine.join('\n');
                const then = look(), moved = new Set();
                all.forEach((one, index) => { for (const what in now[index]) if (now[index][what] !== then[index][what]) moved.add(`.${[...one.classList].join('.')} ${what}: ${now[index][what]}, or ${then[index][what]}`); });
                return { sheets: mine.length, moved: [...moved].slice(0, 12) };
            }, own);
            assert.ok(sheets > 0, `no sheet has ${own}`);
            assert.deepEqual(moved, [], `${viewport.width} px wide`);
        }
    });
}
