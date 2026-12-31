'use strict';

// /animal-wheel in a real browser, on a phone and a laptop. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/animal-wheel.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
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

const list = async () => new Map((await (await fetch(`${origin}/data/random-animals.json`)).json()).map((animal) => [animal.s, animal]));
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `wheel-${called}${safari ? '-safari' : ''}.png`) }); };

async function open(t, hash = '', { width = 390, height = 664, motion = 'reduce', early = false } = {}) {
    let come;
    const held = new Promise((resolve) => { come = resolve; });
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch && !safari ? true : undefined, hasTouch: touch, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
        if (early && /^\/_astro\/.*\.js$/.test(url.pathname)) return held.then(() => route.continue()).catch(() => {});
        return route.continue();
    });
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    page.on('response', (answer) => { if (answer.status() === 404) page.wrong.push(`404 ${answer.url()}`); });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    await page.goto(`${origin}/animal-wheel${hash}`, { waitUntil: early ? 'commit' : 'load' });
    page.come = come;
    return page;
}
const onIt = (page) => page.locator('[data-disc] li').evaluateAll((all) => all.map((one) => one.dataset.slug));
// The one whose picture is nearest to the pointer, measured on the screen.
const atPointer = (page) => page.evaluate(() => {
    const tip = document.querySelector('[data-pointer]').getBoundingClientRect();
    const far = (item) => { const box = item.querySelector('img').getBoundingClientRect(); return Math.hypot(box.left + box.width / 2 - tip.left - tip.width / 2, box.top + box.height / 2 - tip.bottom); };
    return [...document.querySelectorAll('[data-disc] li')].sort((a, b) => far(a) - far(b))[0].dataset.slug;
});
async function spin(page) {
    await page.evaluate(() => { document.querySelector('[data-got]').dataset.slug = ''; });
    // The gold button breathes, so it never counts as still.
    await page.locator('[data-spin]').evaluate((button) => button.click());
    await page.waitForFunction(() => document.querySelector('[data-got]').dataset.slug && document.querySelector('[data-wheel]').dataset.state === 'got');
    return page.locator('[data-got]').getAttribute('data-slug');
}

test('a spin picks an animal: its photo, its weight, three facts and one thing to do with it', async (t) => {
    const page = await open(t);
    const all = await list();
    const more = await (await fetch(`${origin}/data/more-facts.json`)).json();
    assert.equal((await onIt(page)).length, 12);
    assert.ok(await page.locator('[data-disc] img').evaluateAll((pictures) => Promise.all(pictures.map((img) => img.decode().then(() => img.naturalWidth > 100))).then((good) => good.every(Boolean))), 'twelve photos are on it');
    await photo(page, 'open');
    const seen = new Set();
    for (let turn = 0; turn < 14; turn += 1) {
        const slug = await spin(page);
        const animal = all.get(slug);
        assert.ok(!seen.has(slug), `${slug} came twice in ${turn + 1} spins`);
        seen.add(slug);
        assert.equal(await atPointer(page), slug, 'the pointer shows the animal it says');
        assert.equal(await page.locator('[data-name]').textContent(), animal.n);
        assert.equal(await page.locator('[data-fact]').textContent(), animal.f);
        assert.deepEqual(await page.locator('.aw-more [data-facts] li').allTextContents(), more[slug]);
        assert.ok(await page.locator('[data-pic] img').evaluate((img) => img.decode().then(() => img.naturalWidth > 100)), slug);
        const next = page.locator('[data-next]');
        assert.deepEqual([await next.getAttribute('href'), await next.textContent()], [animal.d ? `/extreme-diff#${slug}` : `/compare?a=${slug}`, 'Who beats it in a fight?']);
        assert.equal(await page.locator('[data-stats]').getAttribute('href'), `/stats/${slug}`);
    }
    await photo(page, 'got');
    assert.equal(await page.locator('[data-had-list] li').count(), 14);
    await page.locator('[data-back]').click();
    assert.ok(await page.locator('[data-had]').isHidden());
    assert.deepEqual(page.wrong, []);
});

test('it really turns: the button names whoever is at the pointer, and a second tap makes it quick', async (t) => {
    const page = await open(t, '', { motion: 'no-preference' });
    const all = await list();
    await page.locator('[data-spin]').evaluate((button) => button.click());
    // Once around, however few pictures a second this machine draws.
    const name = await (await page.waitForFunction(() => Number(/rotate\(([\d.]+)deg/.exec(document.querySelector('[data-disc]').style.transform)?.[1]) > 360 && document.querySelector('[data-label]').textContent)).jsonValue();
    assert.ok([...all.values()].some((animal) => animal.n === name), name);
    await photo(page, 'turning');
    const start = Date.now();
    await page.locator('[data-spin]').evaluate((button) => button.click());
    await page.waitForFunction(() => document.querySelector('.is-it'));
    const slug = await page.locator('.is-it').getAttribute('data-slug');
    assert.equal(await atPointer(page), slug);
    await page.waitForFunction(() => document.querySelector('[data-wheel]').dataset.state === 'got');
    assert.ok(safari || Date.now() - start < 3200, 'the second tap hurries it'); // GitHub draws Safari without a graphics card
    assert.equal(await page.locator('[data-got]').getAttribute('data-slug'), slug);
    assert.deepEqual(page.wrong, []);
});

test('one kind only, also from a link', async (t) => {
    const all = await list();
    const page = await open(t, '#birds');
    await page.waitForFunction(() => document.querySelector('[data-kind="birds"]').getAttribute('aria-pressed') === 'true');
    for (const slug of [...await onIt(page), await spin(page), ...await onIt(page)]) assert.ok(all.get(slug).in.includes('birds'), slug);
    await page.locator('[data-kind="sea"]').click();
    await page.waitForFunction(() => document.querySelector('[data-wheel]').dataset.state === 'ready' && location.hash === '#sea');
    for (const slug of [...await onIt(page), await spin(page), ...await onIt(page)]) assert.ok(all.get(slug).in.includes('sea'), slug);
    assert.deepEqual(page.wrong, []);
});

test('your own wheel: type, spin until everybody had a turn, send the link', async (t) => {
    const page = await open(t);
    for (const [typed, slug] of [['lion', 'african-lion'], ['orca', 'orca'], ['koala', 'koala']]) {
        await page.locator('[data-find]').fill(typed);
        await page.waitForFunction((want) => document.querySelector('[data-found] [data-in]')?.dataset.in === want, slug);
        if (slug === 'orca') await page.locator('[data-find]').press('Enter'); else await page.locator(`[data-in="${slug}"]`).click();
        await page.waitForFunction((want) => document.querySelector(`[data-own-list] [data-out="${want}"]`), slug);
    }
    assert.deepEqual(await onIt(page), ['african-lion', 'orca', 'koala']);
    await photo(page, 'own');
    const had = [await spin(page), await spin(page), await spin(page)];
    assert.deepEqual([...had].sort(), ['african-lion', 'koala', 'orca'], 'each of them once');
    assert.ok(['african-lion', 'koala', 'orca'].includes(await spin(page)), 'then they start over');
    await page.locator('[data-share]').click();
    const [link] = await page.evaluate(() => window.copied);
    assert.equal(link, `${origin}/animal-wheel#own=african-lion,orca,koala`);
    const other = await open(t, new URL(link).hash);
    await other.waitForFunction(() => document.querySelectorAll('[data-disc] li').length === 3);
    assert.deepEqual(await onIt(other), ['african-lion', 'orca', 'koala']);
    // Taken off again: with one left there is no wheel to spin.
    for (const slug of ['orca', 'koala']) await page.locator(`[data-out="${slug}"]`).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-disc] li').length === 12);
    assert.deepEqual([page.wrong, other.wrong], [[], []]);
});

test('a finger can push the wheel, and a tap before the page is ready counts', async (t) => {
    const page = await open(t, '', { width: 1366, height: 768 });
    const box = await page.locator('[data-spot]').boundingBox();
    await page.mouse.move(box.x + box.width * .8, box.y + box.height * .3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .85, box.y + box.height * .5, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('[data-wheel]').dataset.state === 'got');
    await photo(page, 'laptop');
    const early = await open(t, '', { early: true });
    await early.locator('[data-spin]').evaluate((button) => button.click());
    assert.equal(await early.locator('[data-spin].is-waiting').count(), 1, 'the tap shows on its button');
    early.come();
    await early.waitForFunction(() => document.querySelector('[data-wheel]').dataset.state === 'got');
    assert.deepEqual([page.wrong, early.wrong], [[], []]);
});

test('the button is on the first screen everywhere, before and after a spin', async (t) => {
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [320, 568], [412, 780], [820, 1106], [1366, 650], [1366, 768]]) {
        const page = await open(t, '', { width, height });
        const at = () => page.evaluate(() => {
            const dock = document.querySelector('.dock')?.getBoundingClientRect();
            return { button: Math.round(document.querySelector('[data-spin]').getBoundingClientRect().bottom), room: Math.round(dock?.height ? dock.top : innerHeight), wide: document.documentElement.scrollWidth };
        });
        for (const when of ['before', 'after']) {
            if (when === 'after') { await spin(page); await page.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await page.evaluate(() => scrollTo(0, 0)); }
            const now = await at();
            assert.ok(now.button <= now.room && now.wide <= width, `${width}×${height} ${when}: ${JSON.stringify(now)}`);
        }
        assert.deepEqual(page.wrong, []);
    }
});
