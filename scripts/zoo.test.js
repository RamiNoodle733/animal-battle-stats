'use strict';

// Play the built pages using the production hostname, with every request intercepted locally.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { hide } = require('../astro/src/lib/again.mjs');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');
const live = 'https://animalbattlestats.com';
const home = live + '/zoo/potter-park';
const first = Date.parse('2026-12-28T12:00:00-06:00');
const misses = ['Giraffe', 'Zebra', 'Emu', 'Okapi', 'Raven', 'Alpaca'];
const sizes = [[375, 812], [320, 568], [1366, 768]];
const ready = '[data-input]:visible';
let server, browser, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, [width, height], options = {}) {
    const phone = width < 1000;
    const context = await browser.newContext({
        viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block',
        reducedMotion: phone ? 'reduce' : 'no-preference', timezoneId: 'America/Chicago', locale: 'en-US'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(() => assert.deepEqual(errors, []));
    page.setDefaultTimeout(10000);
    await page.clock.install({ time: options.time || first });
    await page.addInitScript(({ blocked, automated, fail, hidden }) => {
        if (!automated) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        if (blocked) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
        if (hidden && location.pathname.endsWith('/potter-park')) Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        window.events = [];
        window.sent = [];
        Object.defineProperties(navigator, {
            sendBeacon: { value(url, name) {
                if (fail) throw new Error('counter unavailable');
                window.events.push([url, name]);
                return true;
            } },
            share: { value: async (data) => { window.sent.push(data); } },
            clipboard: { value: { writeText: async (text) => { window.sent.push(text); } } }
        });
    }, { blocked: options.blocked, automated: options.automated, fail: options.fail, hidden: options.hidden });
    let photo = 0;
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== live || url.pathname.startsWith('/api/')) {
            errors.push(url.pathname);
            return route.abort();
        }
        if (url.pathname === '/guess-the-animal') return route.fulfill({ status: 204 });
        if (url.pathname.startsWith('/images/zoom/') && ++photo === 1) {
            if (options.broken) return route.abort();
            if (options.slow) await options.slow;
        }
        const response = await fetch(origin + url.pathname + url.search);
        const body = Buffer.from(await response.arrayBuffer());
        return route.fulfill({ body, status: response.status, contentType: response.headers.get('content-type') || undefined })
            .catch(() => { /* page already closed */ });
    });
    await oneByOne(page);
    await page.goto(home + (options.hash || ''), { waitUntil: 'domcontentloaded' });
    if (!options.slow && !options.broken) await page.waitForSelector(ready);
    return page;
}

async function guess(page, text) {
    const input = page.locator(ready);
    await input.fill(text);
    await page.locator('[role=option][aria-selected=true]').waitFor();
    await input.press('Enter');
    await page.waitForSelector(ready + ', [data-found]:visible, [data-retry]:visible');
}
async function result(page, words) {
    await page.waitForSelector('[data-found]:visible');
    assert.equal(await page.textContent('[data-score]'), words);
    assert.match(await page.textContent('[data-credit]'), /^Photo: .+, cropped$/);
    assert.ok((await page.textContent('[data-fact]')).length > 10);
    assert.match(await page.getAttribute('[data-view] img', 'src'), /\/6\.webp$/);
    assert.equal(await page.getAttribute('[data-on]', 'href'), '/guess-the-animal');
}
const events = (page) => page.evaluate(() => window.events);
const expected = (...steps) => steps.map((step) => ['/api/tally', 'zoo_' + step + '_potter_park']);
async function fits(page) {
    // The page takes a frame or two to follow the phone's keyboard.
    await page.waitForFunction(() => ['h1', '[data-frame]', '.field', 'input', 'button[type=submit]'].every((selector) => {
        const { x, y, right, bottom, height } = document.querySelector(selector).getBoundingClientRect();
        return x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight && height > 0;
    }) && document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5000 }).catch(() => assert.fail('name, photo and input fit'));
}

for (const size of sizes) {
    const label = size.join('x');
    test(label + ' five wrong, then right, send, return and go on', async (t) => {
        const page = await visit(t, size);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await fits(page);
        assert.equal(await page.getAttribute('[data-view] img', 'alt'), 'A close-up of an animal');
        await page.click(ready);
        if (size[0] < 760) {
            await page.setViewportSize({ width: size[0], height: size[1] - 300 });
            await page.waitForFunction(() => document.querySelector('main').classList.contains('typing'));
            await fits(page);
            await page.setViewportSize({ width: size[0], height: size[1] });
        }
        for (const [i, word] of misses.slice(0, 5).entries()) {
            await guess(page, word);
            assert.equal(await page.textContent('[data-look]'), 'Look ' + (i + 2) + ' of 6');
            assert.deepEqual(await page.locator('[data-tries] li').allTextContents(), misses.slice(0, i + 1));
            assert.ok((await page.getAttribute('[data-view] img', 'src')).endsWith('/' + (i + 2) + '.webp'));
        }
        await guess(page, "Pallas' cat");
        await result(page, 'You got it on the 6th look');
        assert.equal(await page.textContent('[data-answer]'), "It's a Pallas's cat!");
        const text = "Potter Park Zoo's close-up of the day: I got it on look 6. Can you?";
        for (let i = 0; i < 2; i++) await page.click('[data-send]');
        const sent = await page.evaluate(() => window.sent);
        assert.equal(sent.length, 2);
        assert.deepEqual(sent[0], size[0] < 760 ? { text, url: home } : text + '\n' + home);
        assert.deepEqual(await events(page), expected('open', 'guess', 'done', 'send'));
        await page.reload();
        await result(page, 'You got it on the 6th look');
        await page.click('[data-send]');
        await page.click('[data-on]');
        await page.click('[data-on]');
        assert.deepEqual(await events(page), expected('on'));
    });

    test(label + ' right at once, new local day, then never right', async (t) => {
        const page = await visit(t, size, { time: Date.parse('2026-12-28T23:57:00-06:00') });
        await guess(page, "Pallas's Cat");
        await result(page, 'You got it on the 1st look');
        await page.click('[data-send]');
        await page.clock.fastForward(181000);
        await page.waitForSelector(ready);
        assert.equal(await page.textContent('[data-date]'), 'December 29, 2026');
        assert.equal(await page.getAttribute('[data-view] img', 'src'), '/images/zoom/' + hide('gila-monster') + '/1.webp');
        for (const word of misses) await guess(page, word);
        await result(page, 'Now you know');
        await page.click('[data-send]');
        assert.deepEqual(await events(page), expected('open', 'guess', 'done', 'send', 'done', 'send'));
        assert.doesNotMatch(JSON.stringify(await page.evaluate(() => window.sent)), /gila|pallas/i);
    });

    test(label + ' blocked storage and a failed counter do not block play', async (t) => {
        for (const options of [{ blocked: true }, { fail: true }, { automated: true }]) {
            const page = await visit(t, size, options);
            await guess(page, "Pallas's cat");
            await result(page, 'You got it on the 1st look');
            await page.click('[data-send]');
            assert.deepEqual(await events(page), []);
        }
    });

    test(label + ' blank while slow and recoverable if missing', async (t) => {
        const { promise, resolve } = Promise.withResolvers();
        const page = await visit(t, size, { slow: promise });
        try {
            await page.clock.fastForward(5100);
            await page.waitForSelector('[data-retry]:visible');
            assert.equal(await page.locator('img').count(), 0);
            assert.equal(await page.isVisible(ready), false);
        } finally { resolve(); }
        await page.waitForSelector(ready);
        assert.deepEqual(await events(page), expected('open'));
        const broken = await visit(t, size, { broken: true });
        await broken.waitForSelector('[data-retry]:visible');
        assert.match(await broken.textContent('[data-loading]'), /didn't load/);
        await broken.click('[data-retry]');
        await guess(broken, "Pallas's Cat");
        await result(broken, 'You got it on the 1st look');
    });

    test(label + ' #us stays excluded across zoos', async (t) => {
        const page = await visit(t, size, { hash: '#us' });
        assert.equal(page.url(), home);
        await guess(page, "Pallas's cat");
        await page.click('[data-send]');
        assert.deepEqual(await events(page), []);
        await page.goto(live + '/zoo/sedgwick-county');
        await page.waitForSelector(ready);
        await page.clock.fastForward(6000);
        await guess(page, 'giant anteater');
        await result(page, 'You got it on the 1st look');
        assert.deepEqual(await events(page), []);
    });
}

test('hidden time never counts, five seconds in view do, and a second zoo has its own marks', async (t) => {
    const page = await visit(t, sizes[0], { hidden: true });
    await page.clock.fastForward(6000);
    assert.deepEqual(await events(page), []);
    await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { get: () => 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.fastForward(3000);
    assert.deepEqual(await events(page), []);
    await page.clock.fastForward(2200);
    assert.deepEqual(await events(page), expected('open'));
    await page.goto(live + '/zoo/akron');
    await guess(page, 'axolotl');
    await result(page, 'You got it on the 1st look');
    assert.deepEqual(await events(page), expected('open', 'guess', 'done').map(([url, what]) => [url, what.replace('potter_park', 'akron')]));
});

test('tablet tap on a zoo name after resuming an unfinished day', async (t) => {
    const page = await visit(t, [768, 1024], { time: Date.parse('2027-01-02T12:00:00-06:00') });
    await fits(page);
    await guess(page, 'Raven');
    await page.reload();
    await page.waitForSelector(ready);
    assert.equal(await page.textContent('[data-look]'), 'Look 2 of 6');
    await page.fill(ready, 'peafowl');
    await page.locator('[data-slug="peacock"]').tap();
    await result(page, 'You got it on the 2nd look');
    assert.deepEqual(await events(page), expected('done'));
});
