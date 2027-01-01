'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { LEFT } = require('./page-errors');

const gorilla = '/compare/human-vs-gorilla';
const row = '[data-men]';
const band = '[data-vs-band]';
let server, browser, origin;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, width = 390, height = 664, options = {}) {
    const context = await browser.newContext({
        baseURL: origin, viewport: { width, height }, isMobile: width < 901, hasTouch: true,
        serviceWorkers: 'block', reducedMotion: 'reduce', ...options
    });
    const errors = [];
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    return page;
}

async function ready(page) {
    await page.locator('[data-fight]:not([data-early])').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
}

async function result(page, count, side) {
    await page.locator('.vs.has-fought:not(.is-fighting)').waitFor();
    assert.equal(await page.locator('.side-a [data-count]').inputValue(), String(count));
    assert.equal(await page.locator(`.side-${side}.winner`).count(), 1);
    assert.equal(await page.locator(row).isVisible(), false);
    assert.ok(await page.locator('[data-pick-next]').isVisible());
}

for (const [width, height] of [[320, 568], [360, 560], [375, 553], [390, 664], [412, 780], [1366, 768], [780, 412]]) {
    test(`${width} x ${height}: four full targets in the original band, one tap fights`, async t => {
        const page = await open(t, width, height);
        await page.goto(gorilla);
        await ready(page);
        assert.deepEqual(await page.locator('[data-men] button').allTextContents(), ['25', '50', '100', '250']);
        assert.equal(await page.locator(band).isVisible(), false);
        assert.match(await page.locator(band).getAttribute('href'), /^\/extreme-diff/);
        const bounds = await page.locator(row).evaluate(group => {
            const rect = group.getBoundingClientRect();
            const cut = [...group.querySelectorAll('b, button')].filter(item => {
                const box = item.getBoundingClientRect();
                const text = document.createRange();
                text.selectNodeContents(item);
                const ink = text.getBoundingClientRect();
                return box.left < 0 || box.right > innerWidth + 1 || box.top < rect.top || box.bottom > rect.bottom + 1
                    || ink.left < box.left - 1 || ink.right > box.right + 1 || ink.top < box.top - 2 || ink.bottom > box.bottom + 2
                    || (item.matches('button') && (box.height < 44 || box.width < 44));
            }).map(item => item.textContent);
            return { cut, height: rect.height, overflow: document.documentElement.scrollWidth > innerWidth };
        });
        assert.deepEqual(bounds, { cut: [], height: width > 900 ? 44 : 50, overflow: false });
        await page.locator('[data-men] [value="100"]').tap();
        await result(page, 100, 'a');
        await page.goto(gorilla);
        await ready(page);
        await page.locator('[data-men] [value="25"]').tap();
        await result(page, 25, 'b');
        assert.equal(await page.locator('.side-a [data-more]').textContent(), 'Bring 64');
    });
}

test('a fighter change restores the link, live takes priority, and one man needs no row', async t => {
    const page = await open(t, 320, 568);
    for (const side of ['a', 'b']) {
        await page.goto(gorilla);
        await ready(page);
        await page.locator(`[data-pick=${side}]`).tap();
        await page.locator('[data-pk-q]').fill('Moose');
        await page.locator('[data-pk-slug=moose]').tap();
        await page.locator(band).waitFor();
        assert.equal(await page.locator(row).isVisible(), false);
    }
    await page.goto('/compare/human-vs-baboon');
    await ready(page);
    assert.equal(await page.locator(row).count(), 0);
    assert.ok(await page.locator(band).isVisible());
    await page.goto('/compare/human-vs-orca');
    await ready(page);
    assert.deepEqual(await page.locator('[data-men] button').allTextContents(), ['2,500', '5,000', '10,000', '25,000']);
    assert.ok(await page.locator(row).evaluate(group => [...group.children].every(item => item.scrollWidth <= item.clientWidth + 1)));
    await page.evaluate(() => document.documentElement.classList.add('is-live-now'));
    assert.ok(await page.locator('.vs-band [data-live-now]').isVisible());
    assert.equal(await page.locator(row).isVisible(), false);
    assert.equal(await page.locator(band).isVisible(), false);
});

test('keyboard starts the same fight with motion enabled', async t => {
    const page = await open(t, 1366, 768, { reducedMotion: 'no-preference' });
    await page.goto(gorilla);
    await ready(page);
    await page.locator('[data-men] [value="50"]').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('[data-men] :focus').getAttribute('value'), '100');
    await page.keyboard.press('Enter');
    await result(page, 100, 'a');
});

for (const hash of ['#human', '#watch-fight', '']) {
    test(`100 men with ${hash || 'no pick'}: only an explicit start, never on reload or back`, async t => {
        const page = await open(t);
        await page.addInitScript(() => {
            new MutationObserver(changes => {
                for (const change of changes) {
                    if (change.target.matches('[data-fight]') && change.oldValue === null) {
                        sessionStorage.starts = Number(sessionStorage.starts || 0) + 1;
                    }
                }
            }).observe(document, { subtree: true, attributes: true, attributeFilter: ['disabled'], attributeOldValue: true });
        });
        const check = async () => {
            await ready(page);
            assert.equal(new URL(page.url()).hash, '');
            assert.equal(await page.locator('.side-a [data-count]').inputValue(), '100');
            assert.equal(await page.evaluate(() => Number(sessionStorage.starts || 0)), hash ? 1 : 0);
            assert.equal(await page.locator('.vs.is-fighting').count(), 0);
        };
        await page.goto(gorilla + '?na=100' + hash);
        if (hash) await result(page, 100, 'a');
        await check();
        await page.reload();
        await check();
        await page.goto('/compare/human-vs-baboon');
        await page.goBack();
        await check();
    });
}

test('without scripts the link remains and the first question matches the search answer', async t => {
    const page = await open(t, 320, 568, { javaScriptEnabled: false });
    await page.goto(gorilla);
    assert.ok(await page.locator(band).isVisible());
    assert.equal(await page.locator(row).isVisible(), false);
    const question = 'Would 100 men beat a gorilla?';
    const answer = 'Usually. 100 average men, unarmed and fighting together, win 64 of 100 fights against one gorilla in the Animal Battle Stats model. 64 men are the fewest that are favoured.';
    const first = page.locator('[data-faq] details').first();
    assert.equal(await first.locator('summary').textContent(), question);
    assert.equal(await first.locator('p').textContent(), answer);
    const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent())['@graph'];
    const faq = graph.find(item => item['@type'] === 'FAQPage').mainEntity[0];
    assert.equal(faq.name, question);
    assert.equal(faq.acceptedAnswer.text, answer);
    assert.match(await page.locator('[data-faq] details', { hasText: 'Is there a 100 men vs 1 gorilla game?' }).locator('p').textContent(), /^Yes, this page is one: .+ Tap 25, 50, 100 or 250 men/);
});
