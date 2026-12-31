'use strict';

// After the site build. ORIGIN can point to an existing server. Wait for each rendered state, including on software WebKit.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { FIRST, roundOf } = require('../astro/src/lib/wrong-size.mjs');
const { besideFor } = require('../astro/src/lib/line-up.mjs');
const photos = require('../data/photo-scale.json').animals;
const list = require('../data/wrong-size.json').map((s) => ({ s, ...photos[s] }));
const safari = process.env.BROWSER === 'webkit';
let browser, origin, server;

before(async () => {
    origin = process.env.ORIGIN?.replace(/\/$/, '');
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const part = (page, name) => page.locator(`[data-wrong-size] [data-${name}]`);
const phase = (page, value) => page.locator(`[data-wrong-size][data-phase="${value}"]`).waitFor({ state: 'visible' });
const text = (page, name) => part(page, name).innerText();
async function open(t, width, height, hash = '', motion = 'reduce') {
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch && !safari, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        return url.pathname.startsWith('/api/') ? route.fulfill({ status: 503, json: { success: false } }) : route.continue();
    });
    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value) => { window.copied = value; } }, configurable: true });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', (e) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(e.message)) errors.push(e.message); });
    t.after(() => assert.deepEqual(errors, []));
    await page.goto(origin + '/wrong-size' + hash);
    await phase(page, 'ask');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    return page;
}

// Read the actual silhouette widths, so this fails if only the stored number changes.
async function atSize(page, one, factor, node = 'animal') {
    const ref = besideFor([one]);
    await page.waitForFunction(({ s, expected, node }) => {
        const box = document.querySelector('[data-' + node + ']');
        const img = box.querySelector('img'), left = document.querySelector('[data-reference]');
        const ratio = box.getBoundingClientRect().width / left.getBoundingClientRect().width;
        return img.src.includes('/' + s + '-') && img.complete && img.naturalWidth && left.querySelector('img').naturalWidth && Math.abs(ratio / expected - 1) < .001;
    }, { s: one.s, expected: factor * one.w / ref.w, node });
}
async function fits(page) {
    const bad = await page.evaluate(() => {
        const root = document.querySelector('[data-wrong-size]');
        const rect = (el) => el.getBoundingClientRect();
        const top = rect(document.querySelector('.hud')).bottom;
        const bottom = rect(document.querySelector('.dock')).top || innerHeight;
        const names = ['title', 'hint', 'stage', 'animal', 'reference', 'ref-tag', 'animal-tag', 'minus', 'submit', 'plus', 'next'];
        const errors = names.filter((key) => {
            const el = root.querySelector('[data-' + key + ']');
            if (el.hidden) return false;
            const b = rect(el);
            return b.left < -1 || b.right > innerWidth + 1 || b.top < top - 1 || b.bottom > bottom + 1;
        });
        if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page width');
        return errors;
    });
    assert.deepEqual(bad, []);
}
const scroll = (page) => page.evaluate(() => [scrollY, document.querySelector('main').scrollTop]);

for (const [width, height] of [[390, 844], [360, 740], [320, 568], [1366, 768]]) {
    test(`the raccoon, stage, controls and answer fit at ${width} by ${height}`, async (t) => {
        const page = await open(t, width, height);
        assert.equal(await text(page, 'title'), 'This raccoon is the wrong size. Fix it.');
        assert.equal(await text(page, 'animal-tag'), 'Raccoon');
        assert.equal(await text(page, 'ref-name'), 'Person');
        assert.equal(await part(page, 'units').textContent(), '1.75 m / 5 ft 9 in');
        assert.equal(await text(page, 'hint'), 'drag up or down');
        await atSize(page, list[0], 6);
        await fits(page);
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `wrong-size-${width}.png`) });
        const stage = await part(page, 'stage').boundingBox();
        await part(page, 'submit').click();
        await phase(page, 'answer');
        await atSize(page, list[0], 1);
        await atSize(page, list[0], 6, 'ghost');
        assert.match(await part(page, 'title').textContent(), /^Raccoon: 27 cm tall \(10.6 in\)$/);
        assert.deepEqual(await part(page, 'stage').boundingBox(), stage);
        await fits(page);
    });
}

test('mouse drag, wheel, buttons and keys change the scale, then Enter lands the answer', async (t) => {
    const page = await open(t, 1366, 768, '', 'no-preference');
    const raccoon = list[0], before = await scroll(page);
    await page.mouse.move(640, 400);
    await page.mouse.down();
    await page.mouse.move(640, 310, { steps: 5 });
    await atSize(page, raccoon, 12);
    await page.mouse.move(640, 490, { steps: 5 });
    await page.mouse.up();
    await atSize(page, raccoon, 3);
    await page.mouse.wheel(0, -360);
    await atSize(page, raccoon, 6);
    assert.deepEqual(await scroll(page), before);
    assert.ok(await page.evaluate(() => document.body.classList.contains('on-air')));
    let value = 6;
    for (const [action, step] of [['minus', .97], ['plus', 1.03], ['ArrowDown', .98], ['ArrowRight', 1.02], ['Shift+ArrowUp', 1.1], ['Shift+ArrowLeft', .9]]) {
        if (action.includes('Arrow')) await page.keyboard.press(action);
        else await part(page, action).click();
        value *= step;
        await atSize(page, raccoon, value);
    }
    await page.keyboard.press('Enter');
    await phase(page, 'answer');
    await atSize(page, raccoon, value, 'ghost');
    await atSize(page, raccoon, 1);
    await page.keyboard.press('Enter');
    await phase(page, 'ask');
    await atSize(page, list[1], .25);
});

test('touch drag and pinch work both ways without scrolling', async (t) => {
    const page = await open(t, 390, 844);
    const before = await scroll(page);
    assert.equal(await part(page, 'stage').evaluate((el) => getComputedStyle(el).touchAction), 'none');
    // Chromium gives us native touch input. Playwright has no touch-drag API for WebKit.
    const cdp = safari ? null : await page.context().newCDPSession(page);
    const finger = async (type, points) => {
        if (cdp) return cdp.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
        await part(page, 'stage').evaluate((stage, { type, points }) => {
            const action = { Start: 'pointerdown', Move: 'pointermove', End: 'pointerup' }[type];
            const active = points.length ? points : [[0, 0], [0, 0]];
            active.forEach(([clientX, clientY], pointerId) => stage.dispatchEvent(new PointerEvent(action, { bubbles: true, pointerType: 'touch', pointerId, clientX, clientY, button: 0 })));
        }, { type, points });
    };
    await finger('Start', [[190, 410]]);
    await finger('Move', [[190, 320]]);
    await atSize(page, list[0], 12);
    await finger('Move', [[190, 500]]);
    await finger('End', []);
    await atSize(page, list[0], 3);
    await finger('Start', [[140, 400], [240, 400]]);
    await finger('Move', [[90, 400], [290, 400]]);
    await atSize(page, list[0], 6);
    await finger('Move', [[140, 400], [240, 400]]);
    await finger('End', []);
    await atSize(page, list[0], 3);
    assert.deepEqual(await scroll(page), before);
});

async function play(page, code, fixCat = false) {
    for (const [index, { one, factor }] of roundOf(code, list).entries()) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'count'), `${index + 1} of 5`);
        assert.equal(await text(page, 'ref-name'), besideFor([one]).name);
        await atSize(page, one, factor);
        if (fixCat && !index) {
            for (let i = 0; i < 17; i++) await page.keyboard.press('Shift+ArrowDown');
            await atSize(page, one, 6 * .9 ** 17);
        }
        await fits(page);
        await part(page, 'submit').click();
        await phase(page, 'answer');
        await atSize(page, one, 1);
        await atSize(page, one, fixCat && !index ? 6 * .9 ** 17 : factor, 'ghost');
        if (fixCat && !index) assert.equal(await text(page, 'total'), '+100 · 100 points');
        await fits(page);
        await part(page, 'next').click();
    }
    await phase(page, 'end');
    assert.equal(await part(page, 'results').locator('li').count(), 5);
}

test('five animals, a picture, a friend playing the same five, and another round', async (t) => {
    const page = await open(t, 360, 740);
    await play(page, FIRST);
    assert.equal(await text(page, 'total'), '0 of 500');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-wrong-size-best')), '0');
    await part(page, 'send').click();
    await page.waitForFunction(() => Boolean(window.copied));
    const copied = await page.evaluate(() => window.copied);
    assert.ok(copied.startsWith('I made a raccoon ') && copied.endsWith('0 of 500. Your turn: ' + origin + '/wrong-size#beat-0-' + FIRST));
    const [download] = await Promise.all([page.waitForEvent('download'), part(page, 'save').click()]);
    assert.equal(download.suggestedFilename(), 'wrong-size.jpg');
    const dimensions = await require('sharp')(await download.path()).metadata();
    assert.deepEqual([dimensions.width, dimensions.height], [1080, 1350]);
    await page.goto(copied.split(' ').at(-1));
    await phase(page, 'ask');
    assert.equal(await text(page, 'dare'), 'A friend got 0 of 500. Beat that.');
    await play(page, FIRST, true);
    assert.equal(await text(page, 'total'), '100 of 500');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-wrong-size-best')), '100');
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { value: ({ files }) => files[0] instanceof File, configurable: true });
        Object.defineProperty(navigator, 'share', { value: async ({ files, text, url }) => {
            window.sent = { type: files[0].type, size: files[0].size, text, url };
        }, configurable: true });
    });
    await part(page, 'send').click();
    await page.waitForFunction(() => Boolean(window.sent));
    const sent = await page.evaluate(() => window.sent);
    assert.equal(sent.type, 'image/jpeg');
    assert.ok(sent.size > 0 && sent.text.startsWith('I made a blue whale ') && sent.text.endsWith('100 of 500. Your turn:'));
    assert.equal(sent.url, origin + '/wrong-size#beat-100-' + FIRST);
    await part(page, 'again').click();
    await phase(page, 'ask');
    assert.ok(await part(page, 'dare').isHidden());
    await page.goto(origin + '/wrong-size#beat-347-k7m2x');
    await part(page, 'dare').waitFor({ state: 'visible' });
    await phase(page, 'ask');
    assert.equal(await text(page, 'dare'), 'A friend got 347 of 500. Beat that.');
    await play(page, 'k7m2x');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-wrong-size-best')), '100');
});
