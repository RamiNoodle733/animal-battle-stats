'use strict';

// Run against dist or ORIGIN, with BROWSER=webkit for Safari’s engine.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const boards = require('../data/boards.json');
const { FIRST, roundOf } = require('../astro/src/lib/common-spawn.mjs');

let origin, server, browser;
const safari = process.env.BROWSER === 'webkit';
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, path = '/common-spawn', width = 390, height = 844) {
    const phone = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone && !safari ? true : undefined, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) errors.push(error.message); });
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    page.loads = [];
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, data: { user: null } } });
        if (url.pathname === '/data/boards.json') page.loads.push(url.pathname);
        return route.continue();
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } }, configurable: true });
    });
    await page.clock.install();
    await page.goto(origin + path);
    await page.locator('[data-common] [data-ask]').waitFor();
    return page;
}
const part = (page, name) => page.locator('[data-common] [data-' + name + ']');
const text = (page, name) => part(page, name).textContent();
const field = (page) => page.locator('[data-common] input');
const waitForText = (page, name, words) => page.waitForFunction(([key, want]) => document.querySelector('[data-common] [data-' + key + ']').textContent.includes(want), [name, words]);
async function say(page, word, button = false) {
    await field(page).fill(word);
    if (button) await page.locator('[data-common] form button').click();
    else await field(page).press('Enter');
    await page.waitForFunction(() => !document.querySelector('[data-common] input').value);
}
async function fits(page) {
    const look = () => page.locator('[data-common] :is([data-ask], [data-clock], [data-misses], [data-lines] li, input, form button)').evaluateAll((items) => items.map((item) => {
        const { top, left, bottom, right, width, height } = item.getBoundingClientRect();
        return width > 0 && height > 0 && top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth;
    }));
    // The fonts and a new size take a moment on a busy machine. What counts is where everything ends up.
    let shown = await look();
    for (let i = 0; i < 30 && !(shown.length === 15 && shown.every(Boolean)); i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        shown = await look();
    }
    assert.deepEqual(shown, Array(15).fill(true));
    assert.equal(await page.evaluate(() => window.scrollY + document.querySelector('.screen').scrollTop), 0);
}
test('the same three boards for a friend, misses, a repeat, a timeout and another round', async (t) => {
    const page = await open(t);
    assert.equal(await text(page, 'ask'), 'Farm animals');
    assert.equal(await part(page, 'lines').locator('li').count(), 10);
    assert.deepEqual(page.loads, []);
    await field(page).focus();
    await page.clock.fastForward(61000);
    assert.equal(await text(page, 'clock'), '60', 'focus alone never starts the clock');
    await say(page, 'horse');
    assert.equal(await text(page, 'count'), '1 of 10');
    const horse = part(page, 'lines').locator('li').nth(2);
    assert.equal(await horse.textContent(), '3Horse');
    assert.equal(await horse.locator('img').count(), 1);
    await say(page, 'horses', true);
    assert.match(await text(page, 'says'), /already/);
    await say(page, 'blorptonk');
    assert.match(await text(page, 'says'), /Check the spelling/);
    await say(page, 'human');
    assert.equal(await text(page, 'says'), 'nice try.');
    await say(page, 'pig');
    assert.match(await text(page, 'says'), /^No pigs/);
    assert.equal(await part(page, 'misses').locator('.miss').count(), 0);
    await say(page, 'mule');
    assert.match(await text(page, 'says'), /Mule fits, but it’s number 11/);
    await say(page, 'dog');
    assert.equal(await text(page, 'says'), 'Dog fits, but it isn’t in the top ten.');
    assert.equal(await part(page, 'misses').locator('.miss').count(), 0);
    await say(page, 'wolf');
    assert.match(await text(page, 'says'), /on this list/);
    await say(page, 'lion');
    await say(page, 'whale');
    assert.equal(await part(page, 'misses').locator('.miss').count(), 3);
    assert.equal(await part(page, 'lines').locator('.left').count(), 9);
    assert.match(await text(page, 'says'), /you forgot the goose/);
    await part(page, 'next').click();
    await waitForText(page, 'ask', boards.stripes.question);
    await say(page, 'snake');
    assert.equal(await text(page, 'says'), 'Snake fits, but it isn’t in the top ten.');
    assert.equal(await part(page, 'misses').locator('.miss').count(), 0);
    await page.clock.fastForward(61000);
    await part(page, 'next').waitFor();
    assert.equal(await part(page, 'lines').locator('.left').count(), 10);
    await part(page, 'next').click();
    await waitForText(page, 'ask', boards.extinct.question);
    await say(page, 'dodo');
    assert.equal(await text(page, 'count'), '1 of 10');
    for (const word of ['cat', 'dog', 'lion']) await say(page, word);
    await part(page, 'next').click();
    assert.equal(await text(page, 'total'), '2 of 30');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-common-best')), '2');
    assert.match(await text(page, 'forgot'), /^You missed the cow\./);
    await part(page, 'share').click();
    await page.waitForFunction(() => window.copied);
    const url = await page.evaluate(() => window.copied.split('\n').at(-1));
    assert.equal(url, origin + '/common-spawn#beat-2-' + FIRST);
    const friend = await open(t, url.slice(origin.length));
    assert.equal(await text(friend, 'intro'), 'A friend found 2 of 30. Beat that.');
    assert.equal(await text(friend, 'ask'), 'Farm animals');
    await part(page, 'again').click();
    await field(page).waitFor();
    assert.equal(await text(page, 'count'), '0 of 10');
});
test('the first letter starts the timer, and a full board can end it early', async (t) => {
    const page = await open(t, '/common-spawn#beat-22-k7m2x', 1366, 768);
    await waitForText(page, 'ask', boards[roundOf('k7m2x')[0]].question);
    assert.equal(await text(page, 'intro'), 'A friend found 22 of 30. Beat that.');
    await field(page).fill('c');
    await page.clock.fastForward(2000);
    assert.ok(Number(await text(page, 'clock')) < 60);
    await fits(page);
    for (const [name] of boards.anybird.top) await say(page, name);
    assert.equal(await text(page, 'says'), 'Full board.');
    assert.equal(await text(page, 'count'), '10 of 10');
    assert.equal(await part(page, 'last').locator('img').isVisible(), true);
});
test('only covered lines get hints at 20 seconds, with two letters on a letter board', async (t) => {
    for (const [id, path] of [['farm', '/common-spawn'], ['k', '/common-spawn#beat-0-22283']]) {
        const page = await open(t, path, 320, 650);
        await waitForText(page, 'ask', boards[id].question);
        await field(page).focus();
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
        await field(page).fill('a');
        const hints = part(page, 'lines').locator('[data-hint]');
        await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load().catch(() => {}))).then(() => {})); // the question is lower in the font that comes first
        const before = await part(page, 'lines').boundingBox();
        await page.clock.fastForward(39900);
        assert.equal(await text(page, 'clock'), '21');
        assert.equal(await hints.count(), 0);
        await page.clock.fastForward(100);
        assert.equal(await text(page, 'clock'), '20');
        assert.deepEqual(await hints.evaluateAll((rows) => rows.map((row) => row.dataset.hint)),
            boards[id].top.map(([name]) => name.slice(0, id === 'k' ? 2 : 1)));
        assert.equal(await text(page, 'notice'), 'First letters are showing.');
        assert.deepEqual(await part(page, 'lines').boundingBox(), before);
        assert.equal(await hints.first().evaluate((line) => getComputedStyle(line).animationName), 'none');
        await page.clock.resume();
        await say(page, id === 'k' ? 'orca' : 'horse');
        assert.equal(await hints.count(), 9);
        assert.equal(await part(page, 'lines').locator('.found[data-hint]').count(), 0);
        await page.clock.fastForward(1000);
        assert.equal(await hints.count(), 9);
    }
});
test('a long name fits its line at 320 pixels', async (t) => {
    const page = await open(t, '/common-spawn#beat-0-22353', 320, 650);
    await waitForText(page, 'ask', boards.catbreed.question);
    await say(page, 'Norwegian Forest Cat');
    const label = part(page, 'lines').locator('.found span');
    assert.equal(await label.textContent(), 'Norwegian Forest Cat');
    assert.ok(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.offsetHeight <= el.parentElement.clientHeight && parseFloat(getComputedStyle(el).fontSize) >= 12));
});
test('all ten lines stay put with the phone keyboard open', async (t) => {
    const page = await open(t);
    await field(page).focus();
    for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 380 });
        await fits(page);
        await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load().catch(() => {}))).then(() => {}));
        const before = await field(page).boundingBox();
        await say(page, ({ 390: 'horse', 360: 'turkey', 320: 'cow' })[width]);
        assert.deepEqual(await field(page).boundingBox(), before);
        await fits(page);
    }
});
test('one board in the comparison page, without saving a score', async (t) => {
    const page = await open(t, '/games-like-krillion/opposite', 360, 740);
    assert.equal(await text(page, 'ask'), 'Animals with stripes');
    await say(page, 'tiger');
    assert.equal(await text(page, 'count'), '1 of 10');
    await page.clock.fastForward(41000);
    assert.equal(await part(page, 'lines').locator('[data-hint]').count(), 9);
    assert.equal(await part(page, 'lines').locator('.found[data-hint]').count(), 0);
    await page.clock.fastForward(21000);
    await part(page, 'lines').locator('.left').first().waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-common-best')), null);
    assert.equal(await page.locator('[data-common] a[href="/common-spawn"]').isVisible(), true);
});
