'use strict';

// Run against a built site. Use actual type sizes and positions, not DOM order.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { LEFT } = require('./page-errors');

let server, browser, origin;
before(async () => {
    server = http.createServer(pagesOnly);
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, locale, saved, width = 390) {
    const page = await browser.newPage({ locale, viewport: { width, height: 800 }, serviceWorkers: 'block' });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.addInitScript(choice => {
        const observer = new MutationObserver(() => {
            if (!document.body) return;
            window.usBeforeBodyPaint = document.documentElement.classList.contains('us-units');
            observer.disconnect();
        });
        observer.observe(document, { childList: true, subtree: true });
        if (choice === 'blocked') Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } });
        else if (choice) localStorage.setItem('abs.matchup.units', choice);
    }, saved);
    return { page, errors };
}

async function checkWeight(page, expected) {
    assert.equal(await page.evaluate(() => window.usBeforeBodyPaint), expected.endsWith('lb'));
    await page.evaluate(() => document.fonts.ready);
    const values = await page.locator('.quick:visible .q-weight dd .units > span').evaluateAll(nodes => nodes.map(node => {
        const { x, y, bottom } = node.getBoundingClientRect();
        return { text: node.textContent, size: parseFloat(getComputedStyle(node).fontSize), x, y, bottom };
    }));
    assert.deepEqual(values.map(v => v.text), ['550 kg', '1,213 lb']);
    const [big, small] = values.sort((a, b) => b.size - a.size);
    assert.equal(big.text, expected);
    assert.ok(big.size > small.size && (big.bottom <= small.y + 1 || big.x < small.x));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

for (const [locale, saved, expected] of [
    ['en-US', null, '1,213 lb'], ['en-GB', null, '550 kg'], ['en-US', 'metric', '550 kg'], ['en-US', 'blocked', '1,213 lb']
]) test(locale + ' with ' + saved + ' storage', async t => {
    const { page, errors } = await open(t, locale, saved);
    await page.goto(origin + '/stats/moose');
    await checkWeight(page, expected);
    assert.deepEqual(errors, []);
});

test('the matchup switch changes the page and survives navigation', async t => {
    const { page } = await open(t, 'en-US', null);
    await page.goto(origin + '/compare/polar-bear-vs-grizzly-bear');
    await page.getByRole('button', { name: 'Switch to kg and km/h' }).click();
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('us-units')), false);
    await page.goto(origin + '/stats/moose');
    await checkWeight(page, '550 kg');
    await page.goto(origin + '/animal-size-comparison');
    await page.locator('[data-unit-btn="m"][aria-pressed="true"]').waitFor();
    await page.locator('[data-unit-btn="ft"]').click();
    await page.locator('[data-unit-btn="ft"][aria-pressed="true"]').waitFor();
});

for (const width of [320, 390, 1280]) test('long weights fit at ' + width, async t => {
    const { page } = await open(t, 'en-US', null, width);
    await page.goto(origin + '/stats/moose');
    await checkWeight(page, '1,213 lb');
    for (const slug of ['african-elephant', 'blue-whale']) {
        await page.goto(origin + '/stats/' + slug);
        await page.evaluate(() => document.fonts.ready);
        const fits = await page.locator('.quick:visible .q-weight dd').evaluate(tile => {
            const us = tile.querySelector('.units > :last-child');
            const box = tile.closest('.q-weight').getBoundingClientRect();
            return us.textContent.endsWith('US tons') && us.getBoundingClientRect().right <= box.right &&
                us.scrollWidth <= us.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
        });
        assert.ok(fits, slug);
    }
});
