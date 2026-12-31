'use strict';

// "Make your own" on /tier-list in a real browser, on a phone and a laptop. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/tier-maker.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { ASKS, LETTERS, between, linkOf } = require('../astro/src/lib/my-tiers.mjs');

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

// Is it on the first screen, above the bar at the bottom?
const inReach = (page, selector) => page.evaluate((what) => { const box = document.querySelector(what).getBoundingClientRect(), dock = document.querySelector('.dock')?.getBoundingClientRect(); return box.height >= 36 && box.top >= 0 && box.bottom <= (dock?.height ? dock.top : innerHeight) + 1; }, selector);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `tiers-${called}${safari ? '-safari' : ''}.png`) }); };
const text = async (page, selector) => (await page.locator(selector).first().textContent()).replace(/\s+/g, ' ').trim();
const strongest = ASKS[0].animals;

async function open(t, hash = '', { width = 390, height = 664, motion = 'reduce', early = false } = {}) {
    let come;
    const held = new Promise((resolve) => { come = resolve; });
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch && !safari ? true : undefined, hasTouch: touch, reducedMotion: motion, serviceWorkers: 'block', acceptDownloads: true });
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
    await page.goto(`${origin}/tier-list${hash}`, { waitUntil: early ? 'commit' : 'load' });
    page.come = come;
    return page;
}
const board = (page) => page.evaluate(() => [...document.querySelectorAll('[data-row]')].map((row) => [...row.children].map((item) => item.dataset.slug)));
const ready = (page) => page.waitForFunction(() => document.querySelector('[data-photo] img')?.srcset && document.querySelector('[data-hint]').textContent && document.querySelector('[data-maker]').checkVisibility());
const phase = (page, want) => page.waitForFunction((now) => document.querySelector('[data-maker]').dataset.phase === now, want);
// Each animal into its tier, with a tap on the row.
async function sort(page, tiers) {
    for (const tier of tiers) {
        const before = (await board(page)).flat().length;
        await page.locator(`[data-tier="${tier}"]`).click();
        await page.waitForFunction((count) => document.querySelectorAll('[data-row] li').length === count, before + 1);
        await page.waitForTimeout(150); // two taps at once are one
    }
}

test('from the tier list to a list of your own: tap, undo, skip, done, and it is still there tomorrow', async (t) => {
    const page = await open(t);
    assert.ok(await page.locator('[data-maker]').isHidden());
    await page.locator('.tl-make').click();
    await ready(page);
    assert.ok(await page.locator('.tiers').isHidden() && page.url().endsWith('/tier-list#make'));
    assert.ok(await page.locator('[data-done]').isDisabled());
    await photo(page, 'open');
    await sort(page, [0, 1]);
    await page.locator('[data-undo]').click();
    assert.deepEqual(await board(page), [[strongest[0]], [], [], [], [], []]);
    await sort(page, [5]);
    await page.locator('[data-skip]').click();
    await sort(page, [2, 3, 3, 4]);
    assert.equal(await text(page, '[data-hint]'), '7 of 19');
    await photo(page, 'some');
    await sort(page, [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    await phase(page, 'done');
    const mine = await board(page);
    assert.equal(mine.flat().length, 19);
    assert.ok(!mine.flat().includes(strongest[2]), 'the skipped one stays off');
    assert.equal(new URL(page.url()).hash, linkOf('strongest', mine), 'the address is the list');
    assert.equal(await text(page, '[data-title]'), 'My strongest animals');
    assert.ok(await inReach(page, '[data-share]') && await inReach(page, '[data-save]'), 'sending it is in reach');
    // The one on top, and what to do with it.
    assert.equal(await page.locator('[data-one]').getAttribute('href'), `/extreme-diff#${strongest[0]}`);
    assert.equal(await text(page, '[data-one] em'), 'Who beats it in a fight?');
    // Our own list stands on the same page.
    const ours = await page.evaluate(() => [...document.querySelectorAll('.tier-board .tier-row')].map((row) => [...row.querySelectorAll('a.tchip')].map((link) => link.pathname.split('/').pop())));
    const { same, both, apart } = between(mine, ours);
    assert.equal(both, 19);
    assert.equal(await text(page, '[data-numbers] b'), `Our ranking agrees with you on ${same} of 19.`);
    assert.deepEqual(await page.locator('[data-numbers] a').evaluateAll((links) => links.map((link) => link.pathname.split('/').pop())), apart.map(({ slug }) => slug));
    await photo(page, 'done');
    await page.locator('[data-share]').click();
    const [sent] = await page.evaluate(() => window.copied);
    assert.ok(sent.startsWith('my strongest animals, S to F\nS: ') && sent.endsWith(`what would you change?\n${origin}/tier-list${linkOf('strongest', mine)}`), sent);
    await page.reload();
    await phase(page, 'done');
    assert.deepEqual(await board(page), mine);
    // Back to everybody's list, and another question is another list.
    await page.locator('[data-close]').click();
    assert.ok(await page.locator('.tiers').isVisible() && await page.locator('[data-maker]').isHidden() && !page.url().includes('#'));
    await page.locator('.tl-make').click();
    await phase(page, 'done');
    await page.locator('[data-ask="cutest"]').click();
    await phase(page, 'play');
    assert.deepEqual(await board(page), LETTERS.map(() => []));
    assert.equal(await text(page, '[data-name]'), 'Red Panda');
    await page.locator('[data-ask="strongest"]').click();
    await phase(page, 'done');
    assert.deepEqual(await board(page), mine);
    assert.deepEqual(page.wrong, []);
});

test('the picture: 1080 × 1350, whatever is on it', async (t) => {
    const page = await open(t, '#make-scariest');
    await ready(page);
    await sort(page, [0, 0, 5]);
    await page.locator('[data-done]').click();
    await phase(page, 'done');
    let file;
    for (let tries = 0; !file && tries < 20; tries += 1) {
        const come = page.waitForEvent('download', { timeout: 700 }).catch(() => null);
        await page.locator('[data-save]').click();
        file = await come;
    }
    assert.equal(file.suggestedFilename(), 'my-animal-tier-list.jpg');
    const kept = path.join(process.env.SHOTS || require('node:os').tmpdir(), 'tiers-picture.jpg');
    await file.saveAs(kept);
    const bytes = fs.readFileSync(kept), size = await page.evaluate(async (base) => { const img = new Image(); img.src = `data:image/jpeg;base64,${base}`; await img.decode(); return [img.naturalWidth, img.naturalHeight]; }, bytes.toString('base64'));
    assert.deepEqual(size, [1080, 1350]);
    assert.ok(bytes.length > 60_000, `${bytes.length} bytes: there are photos on it`);
    // Ten more go on with the same list: here with the ones that were still to come.
    await page.locator('[data-more]').click();
    await phase(page, 'play');
    assert.equal(await text(page, '[data-hint]'), '4 of 20');
    assert.deepEqual(page.wrong, []);
});

test('a hand can carry them: from the stage into a tier, to another one, and back out', async (t) => {
    const page = await open(t, '#make', { width: 1366, height: 768 });
    await ready(page);
    const middle = async (selector) => { const box = await page.locator(selector).first().boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
    const carry = async (from, [x, y]) => { await page.mouse.move(...await middle(from)); await page.mouse.down(); await page.mouse.move(x - 30, y, { steps: 4 }); await page.mouse.move(x, y, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(180); };
    const [one, two, three] = strongest;
    await carry('[data-photo] img', await middle('[data-tier="1"]'));
    await carry('[data-photo] img', await middle('[data-tier="1"]'));
    assert.deepEqual((await board(page))[1], [one, two]);
    // In front of the first one.
    const [x, y] = await middle(`[data-slug="${one}"]`);
    await carry('[data-photo] img', [x - 20, y]);
    assert.deepEqual((await board(page))[1], [three, one, two]);
    await carry(`[data-slug="${one}"]`, await middle('[data-tier="4"]'));
    assert.deepEqual(await board(page), [[], [three, two], [], [], [one], []]);
    await photo(page, 'laptop');
    // Dropped anywhere else, it stays; dropped on the stage, it's the next one again.
    await carry(`[data-slug="${one}"]`, [700, 20]);
    assert.deepEqual(await board(page), [[], [three, two], [], [], [one], []]);
    await carry(`[data-slug="${one}"]`, await middle('[data-stage]'));
    assert.deepEqual(await board(page), [[], [three, two], [], [], [], []]);
    assert.equal(await text(page, '[data-name]'), 'African Lion');
    await page.keyboard.press('s');
    await page.waitForTimeout(180);
    await page.keyboard.press('6');
    assert.deepEqual(await board(page), [[one], [three, two], [], [], [], [strongest[3]]]);
    assert.deepEqual(page.wrong, []);
});

test('a friend’s link: their list, then yours with the same animals, then what you disagree on', async (t) => {
    const theirs = [['koala'], ['orca', 'goose'], [], ['hyena'], [], ['red-panda']];
    const page = await open(t, linkOf('coolest', theirs));
    await phase(page, 'theirs');
    assert.equal(await text(page, '[data-title]'), 'A friend’s coolest animals');
    assert.deepEqual(await board(page), theirs);
    assert.ok(await inReach(page, '[data-mine]') && await inReach(page, '[data-close]'));
    await photo(page, 'friend');
    await page.locator('[data-mine]').click();
    await phase(page, 'play');
    assert.equal(await page.locator('[data-ask="coolest"]').getAttribute('aria-pressed'), 'true');
    const place = { koala: 0, orca: 1, goose: 5, hyena: 3, 'red-panda': 0 };
    for (let count = 0; count < 5; count += 1) {
        const slug = await page.evaluate(() => /\/v\/(.+)-[0-9a-f]{10}-\d+\.webp/.exec(document.querySelector('[data-photo] img').src)[1]);
        await sort(page, [place[slug]]);
    }
    await phase(page, 'done');
    assert.equal(await text(page, '[data-friend] b'), 'You and your friend agree on 3 of 5.');
    assert.match(await text(page, '[data-friend]'), /Red Panda\. You: S\. Your friend: F\. ?Goose\. You: F\. Your friend: A\.$/);
    assert.ok(await page.locator('[data-numbers]').isHidden(), 'how cool they are isn’t a number');
    assert.deepEqual(page.wrong, []);
});

test('any other animal, by its name', async (t) => {
    const page = await open(t, '#make');
    await ready(page);
    await page.locator('[data-add]').click();
    await page.locator('[data-find]').fill('axolo');
    await page.waitForFunction(() => document.querySelector('[data-found] [data-in]')?.dataset.in === 'axolotl');
    await photo(page, 'find');
    await page.locator('[data-find]').press('Enter');
    assert.ok(await page.locator('[data-finder]').isHidden());
    assert.equal(await text(page, '[data-name]'), 'Axolotl');
    await sort(page, [5]);
    assert.equal(await text(page, '[data-name]'), 'African Lion', 'the others go on');
    // Somebody who is on it already comes out again.
    await page.locator('[data-add]').click();
    await page.locator('[data-find]').fill('axolotl');
    await page.locator('[data-in="axolotl"]').click();
    assert.deepEqual((await board(page)).flat(), []);
    await page.locator('[data-add]').click();
    await page.locator('[data-find]').fill('qqqq');
    await page.waitForFunction(() => /don’t have/.test(document.querySelector('[data-found]').textContent));
    await page.locator('[data-shut]').click();
    assert.ok(await page.locator('[data-finder]').isHidden());
    assert.deepEqual(page.wrong, []);
});

test('a tap before the page is ready counts, and movement ends where it should', async (t) => {
    const page = await open(t, '#make', { early: true, motion: 'no-preference' });
    await page.locator('[data-tier="2"] > button').click();
    assert.equal(await page.locator('[data-tier="2"] > button.is-waiting').count(), 1, 'the tap shows on its button');
    page.come();
    await page.waitForFunction(() => document.querySelectorAll('[data-row="2"] li:not(.wait)').length === 1);
    assert.deepEqual(await board(page), [[], [], [strongest[0]], [], [], []]);
    await page.waitForFunction(() => !document.querySelector('.tm-fly'));
    assert.deepEqual(page.wrong, []);
});

test('all six tiers and both buttons are on the first screen everywhere', async (t) => {
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [320, 568], [412, 780], [820, 1106], [1366, 650], [1366, 768]]) {
        const page = await open(t, '#make', { width, height });
        await ready(page);
        const now = await page.evaluate(() => {
            const dock = document.querySelector('.dock')?.getBoundingClientRect(), box = (selector) => document.querySelector(selector).getBoundingClientRect();
            return { press: Math.round(box('[data-press]').bottom), board: Math.round(box('[data-board]').bottom), room: Math.round(dock?.height ? dock.top : innerHeight), stage: Math.round(box('[data-stage]').height), wide: document.documentElement.scrollWidth };
        });
        assert.ok(Math.max(now.press, now.board) <= now.room && now.stage >= 110 && now.wide <= width, `${width}×${height}: ${JSON.stringify(now)}`);
        assert.deepEqual(page.wrong, []);
    }
});
