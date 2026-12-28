'use strict';

// Every search box knows the other names of an animal ("mountain lion") and forgives a wrong letter ("girafe"):
// after npm run build, CHROME_CHANNEL=chrome node scripts/animal-names-search.test.js
const { test, before, after } = require('node:test');
const http = require('node:http');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');

let server, browser, origin = process.env.ORIGIN;
before(async () => {
    if (!origin) {
        server = http.createServer(pagesOnly);
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, address) {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => { const url = new URL(route.request().url()); return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort(); });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin + address);
    return page;
}
// What somebody types, and the animal that has to come first.
const TYPED = [['mountain lion', 'cougar'], ['killer whale', 'orca'], ['brown bear', 'grizzly-bear'], ['girafe', 'giraffe'], ['chimpanze', 'chimpanzee'], ['lion', null], ['polar', 'polar-bear'], ['spotted hy', 'hyena'], ['giant pacific octopus', 'octopus']];
const first = (page, selector, slug) => page.waitForFunction(([all, wanted]) => { const one = [...document.querySelectorAll(all)].find((each) => each.offsetParent); return one && (one.dataset.slug || one.dataset.pkSlug || one.getAttribute('href')?.split('/').at(-1)) === wanted; }, [selector, slug]);

test('the search in the header', async (t) => {
    const page = await open(t, '/games');
    await page.locator('[data-open-search]').first().tap();
    const box = page.locator('[data-search-input]'), rows = '[data-search-results] a';
    for (const [typed, slug] of TYPED) {
        await box.fill(typed);
        if (slug) await first(page, rows, slug); else await page.locator(rows).first().waitFor();
    }
    await box.fill('killer whale vs great white');
    await page.waitForFunction(() => document.querySelector('[data-search-results] .sr-vs')?.getAttribute('href') === '/compare?a=orca&b=great-white-shark');
    await box.fill('xqzw');
    await page.locator('.search-empty').waitFor();
});

test('the list of all animals', async (t) => {
    const page = await open(t, '/stats');
    for (const [typed, slug] of TYPED) {
        await page.locator('[data-q]').fill(typed);
        if (slug) await first(page, '[data-rows] [data-slug]', slug);
    }
    await page.locator('[data-q]').fill('xqzw');
    await page.locator('[data-empty]:not([hidden])').waitFor();
});

test('the fighters on Versus', async (t) => {
    const page = await open(t, '/compare');
    await page.locator('[data-pick="a"]').first().tap();
    for (const [typed, slug] of TYPED) {
        await page.locator('[data-pk-q]').fill(typed);
        if (slug) await first(page, '[data-pk-grid] [data-pk-slug]', slug);
    }
    await page.locator('[data-pk-q]').fill('xqzw');
    await page.waitForFunction(() => /No matching/.test(document.querySelector('[data-pk-grid]').textContent));
});
