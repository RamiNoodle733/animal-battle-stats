'use strict';

// The list of all animals (/rankings, /stats and the pages under them): sorted, filtered and searched it shows the right animals in
// the right order, although only the ones near the screen are touched, and a tap answers before the list moves. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/rankings-list.test.js      BROWSER=webkit is Safari's engine, ORIGIN=<address> asks a server that runs already.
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

async function open(t, at) {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: safari ? undefined : true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.continue().catch(() => {});
    });
    await page.goto(origin + at);
    await page.waitForFunction(() => { const list = document.querySelector('[data-db]'); return list && !('win' in list.dataset); });
    return page;
}

const everybody = (page) => page.evaluate(() => [...document.querySelectorAll('[data-rows] > tr[data-slug]')].map((row) => ({ slug: row.dataset.slug, name: row.querySelector('.c-name b').textContent.toLowerCase(), sci: row.dataset.sci, group: row.dataset.group, tier: row.dataset.tier, rank: Number(row.dataset.rank), attack: Number(row.querySelector('.c-stat[data-col=attack]').style.getPropertyValue('--v')), speed: Number(row.dataset.speed) })));
const inTable = (page) => page.evaluate(() => [...document.querySelectorAll('[data-rows] > tr[data-slug]:not([hidden])')].map((row) => ({ slug: row.dataset.slug, place: Number(row.querySelector('.c-rank').textContent), medal: row.dataset.pos || '' })));
const inCards = (page) => page.evaluate(() => [...document.querySelectorAll('[data-cards] a')].map((card) => card.getAttribute('href').split('/').pop()));
const by = (key) => (a, b) => b[key] - a[key] || a.rank - b.rank;
// The first ones of the list `want`, each with its place, and no other animal.
async function shows(page, want, what) {
    // The list follows a tap one picture later, and its first rows are often the same before and after: only all of them together
    // tell whether the tap has been carried out.
    await page.waitForFunction((slugs) => { const rows = [...document.querySelectorAll('[data-rows] > tr[data-slug]:not([hidden])')]; return rows.length >= Math.min(slugs.length, 20) && rows.every((row, at) => row.dataset.slug === slugs[at]); }, want.map(({ slug }) => slug)).catch(() => {});
    const now = await inTable(page);
    assert.ok(now.length >= Math.min(want.length, 20), `${what}: only ${now.length}`);
    assert.deepEqual(now, want.slice(0, now.length).map(({ slug }, index) => ({ slug, place: index + 1, medal: index < 3 ? String(index + 1) : '' })), what);
}
async function toTheEnd(page, count) {
    for (let step = 0; step < 40 && await count() !== true; step += 1) {
        await page.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); const box = document.querySelector('[data-scroll]'); box.scrollTop = box.scrollHeight; });
        await page.waitForTimeout(120);
    }
}

test('sorted, filtered and searched, the list shows the right animals in the right order', async (t) => {
    const page = await open(t, '/rankings/toughest');
    const all = await everybody(page);
    assert.ok(all.length > 300);
    assert.equal(await page.locator('[data-rank-by="defense"]').getAttribute('aria-pressed'), 'true');
    await shows(page, all, 'by defense as it opens');
    await page.locator('[data-rank-by="attack"]').tap();
    const strongest = [...all].sort(by('attack'));
    await shows(page, strongest, 'by attack');
    assert.equal(await page.locator('[data-rank-by="attack"]').getAttribute('aria-pressed'), 'true');
    assert.match(page.url(), /sort=attack/);
    await toTheEnd(page, async () => (await inTable(page)).length === all.length);
    await shows(page, strongest, 'by attack, down to the last one');
    assert.equal((await inTable(page)).length, all.length);
    const tier = page.locator('button[data-tier="S"]');
    await tier.scrollIntoViewIfNeeded();
    await tier.tap();
    const best = strongest.filter((animal) => animal.tier === 'S');
    await shows(page, best, 'tier S by attack');
    await page.waitForFunction((text) => document.querySelector('[data-db] [data-count]').textContent === text, `${best.length} of ${all.length}`);
    await tier.tap();
    await page.locator('button[data-group="birds"], button[data-group]:text-is("Birds")').first().tap();
    await shows(page, strongest.filter((animal) => /^birds?$/.test(animal.group)), 'birds by attack');
    await page.locator('button[data-group="all"]').tap();
    await page.locator('[data-db] [data-q]').fill('gecko');
    await shows(page, strongest.filter((animal) => animal.name.includes('gecko') || animal.sci.includes('gecko')), 'geckos');
    await page.locator('[data-db] [data-q]').fill('no such animal');
    await page.locator('[data-reset]').tap();
    await shows(page, strongest, 'everybody again');
    assert.deepEqual(page.wrong, []);
});

test('as cards: the same animals in the same order, and back', async (t) => {
    const page = await open(t, '/rankings?sort=speed');
    const all = await everybody(page);
    const fastest = [...all].sort(by('speed'));
    await shows(page, fastest, 'an address that asks for the fastest');
    await page.locator('[data-view-btn="cards"]').tap();
    await page.locator('[data-cards] a').first().waitFor();
    const first = await inCards(page);
    assert.ok(first.length >= 20 && first.length < all.length, `${first.length} cards`);
    assert.deepEqual(first, fastest.slice(0, first.length).map(({ slug }) => slug));
    await toTheEnd(page, async () => (await inCards(page)).length === all.length);
    assert.deepEqual(await inCards(page), fastest.map(({ slug }) => slug));
    await page.locator('[data-view-btn="table"]').scrollIntoViewIfNeeded();
    await page.locator('[data-view-btn="table"]').tap();
    await shows(page, fastest, 'the table again');
    assert.deepEqual(page.wrong, []);
});

test('a tap moves only the animals near the screen, and the button answers first', { skip: safari && 'counted in Chrome' }, async (t) => {
    const page = await open(t, '/rankings');
    await page.evaluate(() => {
        window.moved = 0;
        window.order = [];
        const body = document.querySelector('[data-rows]');
        new MutationObserver((records) => { for (const record of records) window.moved += record.addedNodes.length; if (window.order.at(-1) !== 'list') window.order.push('list'); }).observe(body, { childList: true });
        const chip = document.querySelector('[data-rank-by="attack"]');
        new MutationObserver(() => window.order.push('button')).observe(chip, { attributes: true, attributeFilter: ['aria-pressed'] });
        const frame = () => { if (window.order.at(-1) === 'button') window.order.push('picture'); requestAnimationFrame(frame); };
        requestAnimationFrame(frame);
    });
    await page.locator('[data-rank-by="attack"]').tap();
    await page.waitForFunction(() => window.order.includes('list'));
    assert.deepEqual(await page.evaluate(() => window.order), ['button', 'picture', 'list']);
    const moved = await page.evaluate(() => window.moved);
    t.diagnostic(`${moved} rows moved`);
    assert.ok(moved > 10 && moved < 130, `${moved} rows moved`);
});
