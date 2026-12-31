'use strict';

// Dedicated CI checkout with OPEN enabled. No live requests or account writes.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { DRIVE, FROM, NAME, OPEN } = require('../astro/src/lib/heard.mjs');
const { dayStart } = require('../lib/game-day.mjs');
const { questionsOn, roundOf, payFor } = require('../astro/src/lib/rare-day.mjs');
const { ASKS } = require('../astro/src/lib/rare-daily.mjs');
const { replay } = require('../lib/rare');
const plan = require('../data/rare-days.json');
const ladders = require('../data/rare/ladders.json');
const { LEFT } = require('./page-errors');
const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    if (!OPEN) return;
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await (safari ? webkit : chromium).launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function setup(t, width) {
    const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : 844 },
        timezoneId: 'UTC', reducedMotion: 'reduce', hasTouch: true, isMobile: !safari, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    await page.clock.setFixedTime(new Date(dayStart(FROM) + 15 * 3600000));
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = url.searchParams.get('action');
        const data = action === 'me' ? { user: null } : action === 'providers' ? { google: true, roblox: true } : null;
        return route.fulfill({ status: data ? 200 : 503, json: { success: Boolean(data), data } });
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', {
        configurable: true, value: async value => { window.sent = value; }
    }));
    return page;
}
const item = (page, name) => page.locator('[data-' + name + ']').first();
const text = (page, name) => item(page, name).textContent();
async function start(page, address) {
    await page.goto(origin + '/rare-spawn' + address);
    await item(page, 'play').waitFor();
    const bounds = await item(page, 'play').boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height && bounds.height >= 44);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // Switching the fragment can keep the last completed trip in the hidden recap.
    assert.equal(await page.locator('[data-stops] li:visible').count(), 0);
}
function names(ids) {
    const used = new Set();
    return ids.map(id => {
        const [name] = ladders[id].find(([name]) => !used.has(name));
        used.add(name);
        return name;
    });
}
async function play(page, ids, pause = false) {
    await item(page, 'play').click();
    const typed = names(ids);
    for (const [i, id] of ids.entries()) {
        await item(page, 'text').waitFor();
        assert.equal(await text(page, 'ask'), ASKS[id][0]);
        await item(page, 'text').fill(typed[i]);
        await page.keyboard.press('Enter');
        await item(page, 'result').waitFor();
        if (pause && i === 2) {
            await page.reload();
            await item(page, 'play').waitFor();
            assert.equal(await text(page, 'play'), 'Go on with question 4');
            await item(page, 'play').click();
        } else await item(page, 'next').click();
    }
    await item(page, 'total').waitFor();
    assert.equal(await page.locator('[data-stops] li').count(), 7);
    assert.ok(await page.evaluate(() => document.querySelector('[data-rare]').scrollWidth <= innerWidth));
    await item(page, 'share').click();
    const shared = await page.evaluate(() => window.sent);
    assert.ok(shared.text.includes(NAME));
    assert.ok(!typed.some(name => shared.text.includes(name + ' +')));
    return shared;
}

// Where everything on the first screen stands
const places = page => page.evaluate(() => {
    const box = name => { const { left, top, width, height } = document.querySelector(name).getBoundingClientRect(); return [left, top, width, height]; };
    const moved = el => { const { a, e, f } = new DOMMatrix(getComputedStyle(el).transform); return [a * 100, e, f]; };
    return [...box('.rr-start h1'), ...box('[data-play]'), ...box('[data-jeep]'), ...moved(document.querySelector('[data-map]')), ...[...document.querySelectorAll('.rr-edge')].flatMap(moved)];
});
test('the first screen stands before any script has come, and nothing moves when they do', { skip: !OPEN }, async t => {
    for (const [width, height, link] of [[320, 568, ''], [390, 844, ''], [390, 844, '#beat-312-8'], [844, 390, ''], [1366, 768, '']]) {
        const seen = [];
        for (const scripts of [false, true]) {
            const page = await setup(t, width);
            await page.setViewportSize({ width, height });
            if (!scripts) await page.route('**/_astro/*.js', route => route.abort());
            await start(page, link);
            await page.waitForFunction(ready => ready ? document.querySelector('[data-number]').textContent && document.querySelector('[data-signs]').children.length
                : document.querySelector('[data-first]').naturalWidth && document.querySelector('[data-car]').naturalWidth, scripts);
            await page.evaluate(() => document.fonts.ready.then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))));
            seen.push(await places(page));
        }
        seen[0].forEach((value, i) => assert.ok(Math.abs(value - seen[1][i]) <= 1, width + 'x' + height + link + ': ' + JSON.stringify(seen)));
    }
});

test('what stands on the first screen comes before the rest of the road', { skip: !OPEN }, async t => {
    const page = await setup(t, 390);
    const asked = new Set();
    let open;
    const gate = new Promise(resolve => { open = resolve; });
    await page.route(/\/road\/\d\d\.webp|road-strip|credits\.json/, async route => {
        const name = new URL(route.request().url()).pathname.split('/').pop();
        asked.add(name);
        if (/^0[0-2]/.test(name)) await gate;
        await route.continue();
    });
    await page.goto(origin + '/rare-spawn', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelectorAll('[data-map] img').length === 4); // three pieces over the small picture
    await page.waitForTimeout(500);
    assert.deepEqual([...asked].sort(), ['00.webp', '01.webp', '02.webp']);
    open();
    await page.waitForFunction(() => !document.querySelector('[data-first]'));
    for (const name of ['03.webp', '05.webp', 'road-strip.webp', 'credits.json']) {
        for (let i = 0; i < 40 && !asked.has(name); i++) await page.waitForTimeout(50);
        assert.ok(asked.has(name), name);
    }
});

test('a tap on the button before the scripts are there starts the round when they come', { skip: !OPEN }, async t => {
    const page = await setup(t, 390);
    let open;
    const gate = new Promise(resolve => { open = resolve; });
    await page.route('**/_astro/*.js', async route => { await gate; await route.continue(); });
    await page.goto(origin + '/rare-spawn', { waitUntil: 'commit' });
    await item(page, 'play').tap();
    assert.ok(await item(page, 'play').evaluate(button => button.classList.contains('is-waiting')));
    assert.equal(await page.locator('[data-rare]').getAttribute('data-phase'), 'start');
    open();
    await item(page, 'text').waitFor();
    assert.equal(await page.locator('[data-rare]').getAttribute('data-phase'), 'ask');
});

test('the two signs show the real scores, and rotating mid-question keeps the input in reach', { skip: !OPEN }, async t => {
    const page = await setup(t, 390);
    await page.setViewportSize({ width: 1920, height: 991 });
    await start(page, '');
    const signs = page.locator('[data-signs] li:visible');
    await signs.first().waitFor();
    assert.deepEqual(await signs.locator('b').allTextContents(), ['Lion', 'Numbat']);
    assert.deepEqual(await signs.locator('strong').allTextContents(), ['+26', '+63']);
    await item(page, 'play').click();
    const first = await text(page, 'ask');
    for (const [width, height] of [[844, 390], [390, 400], [320, 300]]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(() => {
            const r = document.querySelector('[data-text]').getBoundingClientRect();
            return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
        });
        assert.equal(await text(page, 'ask'), first);
    }
});

for (const width of [320, 390]) {
    test('Home, Games and the menu open the daily road at ' + width, { skip: !OPEN }, async t => {
        const page = await setup(t, width);
        for (const [path, tile] of [['/', '.mm'], ['/games', '.gh-rare'], ['/', '#more-sheet a']]) {
            await page.goto(origin + path);
            const menu = tile.startsWith('#');
            if (menu) await page.locator('[data-sheet-toggle][aria-controls="more-sheet"]:visible').first().tap();
            const link = page.locator(tile + '[href="/rare-spawn"]');
            await link.waitFor();
            assert.ok((await link.textContent()).includes(NAME));
            if (!menu) assert.ok(await link.locator('img[src*="/images/road/"]').count());
            await link.tap();
            await page.waitForURL(origin + '/rare-spawn');
            await item(page, 'play').waitFor();
            assert.equal(await text(page, 'play'), 'Drive');
            assert.equal(await page.locator('[data-drive] h1').textContent(), NAME);
        }
    });
    test('daily drive, resume, pay and challenge at ' + width, { skip: !OPEN }, async t => {
        const page = await setup(t, width);
        await start(page, '#beat-200-' + FROM);
        assert.match(await text(page, 'dare'), /200 miles/);
        assert.equal(await item(page, 'renamed').isVisible(), false);
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'drive-' + width + '-' + safari + '.png') });
        const ids = questionsOn(FROM, plan);
        const sent = await play(page, ids, true);
        const { points } = replay({ day: FROM, typed: names(ids) });
        assert.equal(await text(page, 'total'), String(points));
        assert.equal(sent.url, origin + '/rare-spawn#beat-' + points + '-' + FROM);
        assert.match(await text(page, 'until'), /next 7 come in 9h/);
        await item(page, 'pay-coins').waitFor();
        assert.equal(await text(page, 'pay-coins'), String(payFor(points, 1).coins));
        assert.equal(await text(page, 'pay-xp'), payFor(points, 1).xp + ' XP');
        assert.match(await item(page, 'more').getAttribute('class'), /btn-gold/);
        assert.doesNotMatch(await item(page, 'share').getAttribute('class'), /btn-gold/);
        await page.reload();
        await item(page, 'total').waitFor();
        assert.equal(await text(page, 'total'), String(points));
    });
    test('past challenges stay in points and future questions stay hidden at ' + width, { skip: !OPEN }, async t => {
        const page = await setup(t, width);
        await start(page, '#beat-135-' + (DRIVE - 1));
        assert.match(await text(page, 'dare'), /135 points/);
        const sent = await play(page, questionsOn(DRIVE - 1, plan));
        assert.equal(await text(page, 'unit'), 'points');
        assert.ok(sent.url.endsWith('-' + (DRIVE - 1)));
        assert.ok(await item(page, 'pay-coins').isHidden());
        assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => /^abs-rare-\d/.test(key))), false);
        await start(page, '#beat-250-' + (FROM + 1));
        assert.ok(await item(page, 'dare').isHidden());
        await item(page, 'play').click();
        assert.equal(await text(page, 'ask'), ASKS[questionsOn(FROM, plan)[0]][0]);
    });
    test('old and new deals, untimed best and returning player at ' + width, { skip: !OPEN }, async t => {
        const page = await setup(t, width);
        await page.addInitScript(() => localStorage.setItem('abs-rare-best', '1'));
        for (const code of ['k7m2x', 'mk7m2x']) {
            const unit = code.length === 5 ? 'points' : 'miles';
            await start(page, '/unlimited#beat-100-' + code);
            assert.equal(await item(page, 'renamed').isVisible(), true);
            assert.ok((await text(page, 'dare')).includes('100 ' + unit));
            await item(page, 'no-timer').check();
            const ids = roundOf(code, plan);
            const sent = await play(page, ids);
            assert.equal(await text(page, 'unit'), unit);
            assert.equal(await text(page, 'total'), String(replay({ day: FROM, typed: names(ids) }, code).points));
            assert.ok(sent.url.endsWith('-' + code));
            assert.match(sent.text, /no timer.*best/);
            assert.match(await item(page, 'more').getAttribute('class'), /btn-gold/);
            assert.equal(await page.evaluate(() => localStorage.getItem('abs-rare-best')), '1');
        }
        await start(page, '/unlimited');
        assert.equal(await item(page, 'renamed').isVisible(), false);
        await item(page, 'play').click();
        await item(page, 'skip').click();
        await item(page, 'result').waitFor();
        assert.equal(await text(page, 'name'), 'Skipped.');
    });
}
