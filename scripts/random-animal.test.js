'use strict';

// /random-animal-generator, played in a real browser: after npm run build, CHROME_CHANNEL=chrome node scripts/random-animal.test.js
// SHOTS=<folder> keeps photos of it, ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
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

const list = async () => (await fetch(`${origin}/data/random-animals.json`)).json();
async function open(t, address, { width = 390, height = 664, motion = 'reduce' } = {}) {
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.wrong = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    page.setDefaultTimeout(10000);
    await page.goto(origin + address);
    return page;
}
const slugs = (page) => page.locator('.ra-animal').evaluateAll((all) => all.map((one) => one.dataset.slug));
// Presses, and waits until every animal on the stage is another one than before.
async function press(page, what = '[data-new]') {
    const old = await page.locator('.ra-animal').first().elementHandle();
    // The gold button breathes, so it never counts as still. The others are scrolled out from under the bar like a finger would.
    await page.locator(what).click({ force: what === '[data-new]' });
    await page.waitForFunction((gone) => !gone.isConnected, old);
    return slugs(page);
}
const photo = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `random-${name}.png`) }); };

test('the button brings a new animal every time, and never one that was just there', async (t) => {
    const page = await open(t, '/random-animal-generator');
    const all = new Map((await list()).map((animal) => [animal.s, animal]));
    const more = await (await fetch(`${origin}/data/more-facts.json`)).json();
    assert.deepEqual(await slugs(page), ['snow-leopard'], 'an animal is there before anybody presses');
    assert.deepEqual(await page.locator('[data-two] li').allTextContents(), more['snow-leopard'], 'with three facts');
    await photo(page, 'phone-open');
    const seen = new Set(['snow-leopard']);
    for (let turn = 0; turn < 25; turn += 1) {
        const [slug] = await press(page);
        assert.ok(!seen.has(slug), `${slug} came twice in ${turn + 1} turns`);
        seen.add(slug);
        const animal = all.get(slug);
        assert.equal(await page.locator('.ra-name').textContent(), animal.n);
        assert.equal(await page.locator('.ra-animal').evaluate((one) => getComputedStyle(one).borderRadius), '16px', 'it looks like the first one');
        assert.equal(await page.locator('.ra-fact').textContent(), animal.f);
        assert.ok(await page.locator('.ra-pic img').evaluate((img) => img.decode().then(() => img.naturalWidth > 100)), `${slug} has its picture`);
        assert.equal(await page.locator('[data-stats]').getAttribute('href'), `/stats/${slug}`);
        // The next step with it: the daily game's question, or a fight where that game doesn't have it.
        assert.deepEqual([await page.locator('[data-barely]').isVisible(), await page.locator('[data-fight]').isVisible()], [Boolean(animal.d), !animal.d], slug);
        const next = page.locator(animal.d ? '[data-barely]' : '[data-fight]');
        assert.equal(await next.getAttribute('href'), animal.d ? `/extreme-diff#${slug}` : `/compare?a=${slug}`);
        assert.deepEqual(await page.locator('[data-two] li').allTextContents(), more[slug], `${slug}: three facts in all`);
    }
    await photo(page, 'phone-one');
    assert.deepEqual(page.wrong, []);
});

test('two can fight, and more fill the stage', async (t) => {
    const page = await open(t, '/random-animal-generator');
    for (const count of [4, 6, 2]) {
        const now = await press(page, `[data-count-btn="${count}"]`);
        assert.equal(new Set(now).size, count);
        assert.equal(await page.locator('[data-fight]').isVisible(), count === 2);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${count}: nothing sticks out`);
        await photo(page, `phone-${count}`);
    }
    const [one, two] = await slugs(page);
    await page.locator('[data-fight]').click();
    await page.waitForURL((url) => url.pathname === '/compare' && url.searchParams.get('a') === one && url.searchParams.get('b') === two);
    assert.deepEqual(page.wrong, []);
});

test('a hidden name stays hidden until somebody taps the animal', async (t) => {
    const page = await open(t, '/random-animal-generator/predators');
    const all = new Map((await list()).map((animal) => [animal.s, animal]));
    await press(page, '[data-hide]');
    const [slug] = await press(page);
    const stage = page.locator('[data-animals]');
    assert.ok(all.get(slug).in.includes('predators'), slug);
    assert.equal(await page.locator('.ra-name').count(), 0);
    assert.ok(!(await stage.innerHTML()).includes(`>${all.get(slug).n}<`) && !(await stage.locator('.ra-pic img').getAttribute('alt')).includes(all.get(slug).n));
    assert.equal(await page.locator('[data-stats], [data-barely], [data-fight], [data-two]').evaluateAll((all) => all.some((one) => one.offsetParent)), false, 'the links and the facts would say who it is');
    await photo(page, 'phone-hidden');
    await page.locator('.ra-animal').click({ position: { x: 40, y: 60 } });
    assert.equal(await page.locator('.ra-name').textContent(), all.get(slug).n);
    assert.ok(await page.locator('[data-stats]').isVisible() && await page.locator(all.get(slug).d ? '[data-barely]' : '[data-fight]').isVisible(), 'now they can come');
    assert.deepEqual(page.wrong, []);
});

test('the button is on the first screen of every phone, whatever comes', async (t) => {
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [320, 568], [412, 780], [1366, 768]]) {
        const page = await open(t, '/random-animal-generator/sea', { width, height });
        for (const count of [1, 2, 6]) {
            if (count > 1) await press(page, `[data-count-btn="${count}"]`);
            await page.evaluate(() => scrollTo(0, 0));
            const at = await page.evaluate(() => {
                const dock = document.querySelector('.dock')?.getBoundingClientRect();
                return { button: Math.round(document.querySelector('[data-new]').getBoundingClientRect().bottom), room: Math.round(dock?.height ? dock.top : innerHeight), wide: document.documentElement.scrollWidth };
            });
            assert.ok(at.button <= at.room && at.wide <= width, `${width}×${height}, ${count}: ${JSON.stringify(at)}`);
        }
        if (width === 375 || width === 1366) { await press(page, '[data-count-btn="1"]'); await photo(page, `${width}-one`); }
        assert.deepEqual(page.wrong, []);
    }
});

test('the facts page puts the fact in front, one animal at a time', async (t) => {
    const page = await open(t, '/random-animal-facts');
    const all = new Map((await list()).map((animal) => [animal.s, animal]));
    const more = await (await fetch(`${origin}/data/more-facts.json`)).json();
    const chosen = await page.locator('.ra-kinds [aria-current]').evaluate((link) => { const box = link.getBoundingClientRect(); return [link.textContent, box.left >= 0 && box.right <= innerWidth]; });
    assert.deepEqual(chosen, ['Facts', true], 'the chosen page is in view in the row');
    await photo(page, 'facts-open');
    for (let turn = 0; turn < 4; turn += 1) {
        const [slug] = await press(page);
        const fact = await page.locator('.ra-fact').textContent();
        assert.ok([all.get(slug).f, ...more[slug]].includes(fact), `${slug}: ${fact}`);
        const size = (name) => page.locator(name).evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
        assert.ok(await size('.ra-fact') >= 19, 'the fact is easy to read');
        assert.equal(await page.locator('[data-stats]').getAttribute('href'), `/stats/${slug}`);
        assert.ok(await page.evaluate(() => document.querySelector('.ra-words').getBoundingClientRect().bottom <= document.querySelector('.ra-stage').getBoundingClientRect().bottom + 1), `${slug}: the whole fact is on the stage`);
    }
    assert.equal(await page.locator('[data-count-btn]').count(), 0);
    await photo(page, 'facts-one');
    assert.deepEqual(page.wrong, []);
});

test('without a connection it says so, and the next press works again', async (t) => {
    const page = await open(t, '/random-animal-generator/birds');
    const none = (route) => route.abort();
    await page.reload(); // the list may have come already
    await page.route('**/data/random-animals.json', none);
    await page.reload();
    await page.locator('[data-new]').click({ force: true });
    await page.locator('[data-oops]').waitFor();
    await page.unroute('**/data/random-animals.json', none);
    assert.notDeepEqual(await press(page), ['bald-eagle']);
    assert.equal(await page.locator('[data-oops]').isVisible(), false);
});

test('with movement on, a heavy animal and a light one both land where they belong', async (t) => {
    const page = await open(t, '/random-animal-generator/land', { width: 1366, height: 768, motion: 'no-preference' });
    for (let turn = 0; turn < 3; turn += 1) {
        await press(page);
        await page.waitForFunction(() => document.querySelector('.ra-animal').getAnimations({ subtree: true }).every((move) => move.playState === 'finished'));
        const at = await page.evaluate(() => { const box = (name) => document.querySelector(name).getBoundingClientRect(); const pic = box('.ra-pic img'), stage = box('.ra-stage'); return pic.top >= stage.top - 1 && pic.bottom <= stage.bottom + 1 && getComputedStyle(document.querySelector('.ra-words')).opacity === '1'; });
        assert.ok(at);
    }
    // Pressing faster than anything can land leaves one animal, not a pile.
    for (let tap = 0; tap < 6; tap += 1) await page.locator('[data-new]').click({ force: true, delay: 5 });
    await page.waitForTimeout(900);
    assert.equal((await slugs(page)).length, 1);
    assert.deepEqual(page.wrong, []);
});
