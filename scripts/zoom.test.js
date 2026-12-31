'use strict';

// /guess-the-animal (Way Too Close) in a real browser, on a phone and a laptop. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/zoom.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const cardUnder = require('./on-roblox-card');
const photos = require('../data/zoom.json');
const { unhide } = require('../astro/src/lib/again.mjs');
const { FIRST, LOOKS, PHOTOS, WORTH, fileOf, roundFrom, roundOf } = require('../astro/src/lib/zoom.mjs');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin, animals;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    animals = new Map((await (await fetch(`${origin}/data/animals-lite.json`)).json()).map((animal) => [animal.s, animal]));
});
after(async () => { await browser?.close(); server?.close(); });

const PHONE = { width: 390, height: 664 };
const LAPTOP = { width: 1366, height: 768 };
const HOME = '/guess-the-animal';
const part = (page, name) => page.locator(`[data-${name}]`).first();
const text = async (page, name) => (await part(page, name).textContent()).trim();
const phase = (page, want) => page.waitForFunction((name) => document.querySelector('[data-zoom]').dataset.phase === name, want);
const shot = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `zoom-${called}${safari ? '-safari' : ''}.png`) }); };

// Nothing ever reaches a real server.
async function open(t, { size = PHONE, address = HOME, motion = 'reduce', context: old = null } = {}) {
    const touch = size.width < 760;
    const context = old || await browser.newContext({ viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, serviceWorkers: 'block' });
    if (!old) {
        t.after(() => context.close());
        await context.route('**/*', (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            return url.pathname.startsWith('/api/') ? route.fulfill({ status: 503, json: { success: false } }) : route.continue();
        });
        await context.addInitScript(() => {
            window.copied = [];
            Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
        });
    }
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    await page.goto(`${origin}${address}`);
    await page.waitForFunction(() => ['ask', 'end'].includes(document.querySelector('[data-zoom]').dataset.phase));
    return page;
}
async function guess(page, slug) {
    const { n } = animals.get(slug);
    await part(page, 'input').fill(n);
    // The one that is called just that is always on top.
    await page.waitForFunction((called) => document.querySelector('[data-list] li')?.textContent.includes(called), n);
    await page.locator('[data-list] li').first().click();
}
const wrongFor = (slug) => ['gorilla', 'goose', 'african-lion', 'octopus', 'king-cobra', 'zebra', 'moose'].filter((other) => other !== slug && animals.has(other));
const press = (page, name) => part(page, name).evaluate((button) => button.click()); // it moves
const showing = (page) => page.evaluate(() => [...document.querySelectorAll('[data-view] img')].filter((image) => !image.hidden).map((image) => new URL(image.src).pathname));
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out at the side');

test('a whole round on a phone: found at once, found later, sent, given up, and the score', async (t) => {
    const page = await open(t);
    const round = roundOf(FIRST, photos);
    const slugs = round.map(({ id }) => unhide(id));
    const file = (at, look) => fileOf(round[at], look);
    assert.deepEqual([await text(page, 'count'), await text(page, 'worth'), await text(page, 'look')], [`Photo 1 of ${PHOTOS}`, '+100', `Look 1 of ${LOOKS}`]);
    assert.deepEqual(await showing(page), [file(0, 1)]);
    await fits(page);
    await shot(page, 'phone-start');

    await guess(page, slugs[0]);
    await phase(page, 'found');
    assert.equal(await text(page, 'name'), animals.get(slugs[0]).n);
    assert.equal(await text(page, 'says'), 'First look! +100');
    assert.deepEqual(await showing(page), [file(0, LOOKS)], 'the camera is all the way back');
    await page.waitForFunction(() => /^Photo: .+, cropped$/.test(document.querySelector('[data-credit]').textContent));
    assert.equal(await part(page, 'beat').getAttribute('href'), `/extreme-diff#${slugs[0]}`);
    await press(page, 'send');
    await page.waitForFunction(() => window.copied.length === 1);
    assert.equal(await page.evaluate(() => window.copied[0]), `What animal is this? I got it on look 1.\n${origin}${HOME}/${round[0].id}`);
    await fits(page);
    await shot(page, 'phone-found');

    // One wrong guess, one look without a guess, and then the right one
    await press(page, 'next');
    await phase(page, 'ask');
    const [wrong] = wrongFor(slugs[1]);
    await guess(page, wrong);
    await page.waitForFunction(() => document.querySelector('[data-worth]').textContent === '+80');
    await phase(page, 'ask');
    assert.deepEqual(await showing(page), [file(1, 2)]);
    assert.match(await text(page, 'tell'), new RegExp(`^(Not an? ${animals.get(wrong).n}\\. What is it\\?|So close\\..*)$`));
    assert.equal(await text(page, 'tries'), animals.get(wrong).n);
    await press(page, 'panic');
    await page.waitForFunction(() => document.querySelector('[data-worth]').textContent === '+60');
    await phase(page, 'ask');
    assert.equal(await text(page, 'tries'), animals.get(wrong).n, 'a look without a guess is no wrong guess');
    await guess(page, slugs[1]);
    await phase(page, 'found');
    assert.equal(await text(page, 'says'), 'Got it on look 3. +60');

    // Nobody knows the third one
    await press(page, 'next');
    for (let look = 1; look <= LOOKS; look += 1) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'worth'), `+${WORTH[look - 1]}`);
        assert.equal(await text(page, 'panic'), look < LOOKS ? 'Zoom out' : 'Give up');
        await press(page, 'panic');
        await page.waitForFunction((now) => { const { phase: at } = document.querySelector('[data-zoom]').dataset; return at === 'found' || document.querySelector('[data-worth]').textContent !== now; }, `+${WORTH[look - 1]}`);
    }
    await phase(page, 'found');
    assert.equal(await text(page, 'says'), 'It got away. +0');
    for (const at of [3, 4]) {
        await press(page, 'next');
        await phase(page, 'ask');
        await guess(page, slugs[at]);
        await phase(page, 'found');
    }
    assert.equal(await text(page, 'next'), 'See your score');
    await press(page, 'next');
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), '360');
    assert.deepEqual(await page.locator('[data-tiles] strong').allTextContents(), ['+100', '+60', '+0', '+100', '+100']);
    assert.deepEqual(await page.locator('[data-tiles] b').allTextContents(), slugs.map((slug) => animals.get(slug).n));
    assert.equal(await page.locator('[data-three-game]:visible').count(), 3, 'the three daily games come next');
    await cardUnder(page, 'Enough animals?', 'zoom');
    await fits(page);
    await shot(page, 'phone-end');
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 2);
    assert.equal(await page.evaluate(() => window.copied[1]), `Way Too Close: 360 of 500\n🟩🟨⬛🟩🟩\nYou get the same photos. Can you beat it?\n${origin}${HOME}/${round[0].id}#beat-360-${FIRST}`);

    // Five more: none of the ones this phone had
    await press(page, 'more');
    await phase(page, 'ask');
    const next = JSON.parse(await page.evaluate(() => localStorage.getItem('abs-zoom')));
    assert.notEqual(next.code, FIRST);
    assert.equal(next.best, 360);
    assert.deepEqual(roundOf(next.code, photos).filter(({ id }) => round.some((old) => old.id === id)), []);
    assert.deepEqual(page.wrong, []);
});

test('a reload goes on where it was', async (t) => {
    const page = await open(t);
    const round = roundOf(FIRST, photos);
    await guess(page, unhide(round[0].id));
    await phase(page, 'found');
    await press(page, 'next');
    await phase(page, 'ask');
    await press(page, 'panic');
    await page.waitForFunction(() => document.querySelector('[data-worth]').textContent === '+80');
    await phase(page, 'ask');
    await page.reload();
    await phase(page, 'ask');
    assert.deepEqual([await text(page, 'count'), await text(page, 'worth')], [`Photo 2 of ${PHOTOS}`, '+80']);
    assert.deepEqual(await showing(page), [fileOf(round[1], 2)]);
    assert.deepEqual(page.wrong, []);
});

test('a friend gets the same five, and hears who was better', async (t) => {
    const round = roundOf('k7m2x', photos);
    const page = await open(t, { address: `${HOME}/${round[0].id}#beat-240-k7m2x` });
    assert.match(await text(page, 'dare'), /^A friend got 240 of 500 with these 5 photos\./);
    assert.equal(new URL(page.url()).pathname, HOME, 'the next one who gets this address starts fresh');
    for (const { id } of round) {
        await phase(page, 'ask');
        await guess(page, unhide(id));
        await phase(page, 'found');
        await press(page, 'next');
    }
    await phase(page, 'end');
    assert.equal(await text(page, 'dared'), 'You beat your friend, 500 to 240.');
    assert.deepEqual(page.wrong, []);
});

test('one photo from a friend: its own page starts with it, also in the middle of another round', async (t) => {
    const page = await open(t);
    const own = photos.find((photo) => !roundOf(FIRST, photos).some((old) => old.id === photo.id));
    const { id } = own;
    const second = await open(t, { context: page.context(), address: `${HOME}/${id}` });
    assert.deepEqual(await showing(second), [`/images/zoom/${id}/1.webp`]);
    assert.equal(JSON.parse(await second.evaluate(() => localStorage.getItem('abs-zoom'))).code, roundFrom(id, photos));
    assert.deepEqual([...page.wrong, ...second.wrong], []);
});

test('on a laptop, with all its motion: typed, sent with Enter, and everything on one screen', async (t) => {
    const page = await open(t, { size: LAPTOP, motion: 'no-preference' });
    const [own] = roundOf(FIRST, photos);
    const { id } = own;
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('[data-input]')), true, 'ready to type');
    const [wrong] = wrongFor(unhide(id));
    await part(page, 'input').fill(animals.get(wrong).n);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-worth]').textContent === '+80');
    await phase(page, 'ask');
    await shot(page, 'laptop-second');
    await part(page, 'input').fill(animals.get(unhide(id)).n);
    await page.keyboard.press('Enter');
    await phase(page, 'found');
    assert.deepEqual(await showing(page), [fileOf(own, LOOKS)]);
    const low = await part(page, 'next').evaluate((button) => button.getBoundingClientRect().bottom);
    assert.ok(low < LAPTOP.height, `Next photo ends at ${low}`);
    await fits(page);
    await shot(page, 'laptop-found');
    assert.deepEqual(page.wrong, []);
});
