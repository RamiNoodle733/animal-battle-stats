'use strict';

// Run against a built site. Resume at fight seven, then play through the real verdict and save.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { answers, canFight, deal } = require('../astro/src/lib/extreme-diff.mjs');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { FIRST } = require('../astro/src/lib/week.mjs');
const { dayNumber } = require('../lib/game-day.mjs');
const { LEFT } = require('./page-errors');
const day = dayNumber(FIRST);
const dist = path.resolve('dist');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json',
    '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
let browser, server, origin, picks;

before(async () => {
    const animals = JSON.parse(fs.readFileSync(path.join(dist, 'data/animals-lite.json'), 'utf8'));
    const models = Object.fromEntries(['land', 'water'].map(arena => [arena,
        new Map(animals.filter(a => canFight(a, arena)).map(a => [a.s, toModel(a)]))]));
    picks = answers(require('../js/battle-engine.js'), models, deal(day, require('../data/extreme-diff-fighters.json')))
        .slice(0, 6).map(p => p.slug);
    server = http.createServer((req, res) => {
        const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = [name, name + '.html', name + 'index.html'].map(f => path.join(dist, f))
            .find(f => f.startsWith(dist + path.sep) && fs.statSync(f, { throwIfNoEntry: false })?.isFile());
        if (!file) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function finish(t, width, reducedMotion = 'no-preference', place = 2) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true, reducedMotion });
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.clock.install({ time: FIRST + 12 * 3600000 });
    await page.addInitScript(({ day, picks }) => {
        const key = 'abs-extreme-diff-' + day;
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ picks }));
        window.beats = [];
        new MutationObserver(records => {
            for (const record of records) {
                const value = record.target.dataset.prize;
                if (window.beats.at(-1) !== value) window.beats.push(value);
            }
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-prize'] });
    }, { day, picks });
    await page.route('**/api/**', route => {
        const req = route.request();
        const action = new URL(req.url()).searchParams.get('action');
        const top = Array.from({ length: place + 1 }, (_, i) => ({
            place: i + 1, score: 700 - i, you: i + 1 === place, username: 'team' + i, name: 'team' + i
        }));
        const fixtures = {
            me: { user: null }, providers: {},
            world: { day, players: place, finished: place + 1, best: 700, top,
                mine: req.method() === 'POST' ? { place, guest: true, score: 699 } : null },
            week: { week: { began: true }, xp: 110, place: 1, rows: [
                { rank: 1, you: true, rankedXp: 110 }, { rank: 2, username: 'team2', rankedXp: 100 }
            ] }
        };
        const data = fixtures[action];
        return route.fulfill({ status: data ? 200 : 503, json: { success: Boolean(data), data } });
    });
    await page.goto(origin + '/extreme-diff');
    // The seventh fight starts the optional download. Let it arrive in real time
    // before jumping the page clock past its half-second deadline.
    const warm = reducedMotion !== 'reduce' && page.waitForRequest('**/images/ui/prize/medal-1.webp');
    await page.locator('[data-play]:enabled').tap({ force: true });
    await page.waitForSelector('[data-phase="pick"]');
    if (warm) await warm;
    await page.locator('[data-panic]').dispatchEvent('click');
    await page.clock.runFor(9000);
    await page.locator('[data-next]').tap();
    await page.waitForSelector('[data-phase="over"]');
    await page.waitForSelector('[data-pay="guest"]');
    return page;
}

async function settled(page) {
    await page.waitForSelector('[data-prize="done"]');
    assert.equal(await page.locator('canvas.prize-coins').count(), 0);
    assert.equal(await page.locator('[data-strip] li').count(), 7);
    const score = await page.evaluate(day => JSON.parse(localStorage.getItem('abs-extreme-diff-' + day)).score, day);
    assert.equal(await page.textContent('[data-total]'), String(score));
    assert.equal(await page.textContent('[data-pay-coins]'), String(200 + score));
    assert.equal(await page.locator('[data-strip] li[style*="background"]').count(), 0);
    await page.waitForSelector('[data-place] a');
    await page.waitForSelector('[data-week-place] .is-me');
    const outside = await page.evaluate(() => {
        const targets = '.xd-result, .xd-actions, .xd-place, .xd-purse, .xd-level, .xd-strip, .wb-list li, .week-place li, .place-medal';
        return [...document.querySelectorAll(targets)].filter(el => {
            const box = el.getBoundingClientRect();
            return box.width && (box.left < -1 || box.right > innerWidth + 1);
        }).map(el => el.className);
    });
    assert.deepEqual(outside, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

for (const width of [320, 375, 768, 1366]) {
    test('guest result fits ' + width + 'px and ends cleanly', { timeout: 60000 }, async t => {
        const page = await finish(t, width);
        await page.waitForSelector('canvas.prize-coins');
        assert.equal(await page.locator('canvas.prize-coins').count(), 1);
        if (width === 320) await page.locator('[data-total]').tap();
        else if (width === 768) await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        else await page.clock.runFor(5000);
        assert.equal(await page.getAttribute('[data-extreme]', 'data-prize'), 'done');
        await settled(page);
        const order = await page.evaluate(() => window.beats);
        assert.deepEqual(order, width === 320 || width === 768 ? ['square', 'coins', 'done']
            : ['square', 'coins', 'place', 'impact', 'rows', 'level', 'done']);
        assert.match(await page.getAttribute('[data-place] img', 'src'), /medal-2\.webp$/);
        assert.equal(await page.locator('[data-best-rows] .place-medal').count(), 3);
        if (width === 375) {
            await page.reload();
            await settled(page);
            assert.deepEqual(await page.evaluate(() => window.beats), ['done']);
        }
    });
}

test('less motion is immediate and fourth place gets words alone', async t => {
    const page = await finish(t, 375, 'reduce', 4);
    await settled(page);
    assert.deepEqual(await page.evaluate(() => window.beats), ['done']);
    assert.equal(await page.locator('[data-place] img').count(), 0);
    assert.match(await page.textContent('[data-place]'), /4th place is yours/);
});

test('the guest extra pays once and its limit stays in place when skipped', { timeout: 90000 }, async t => {
    const page = await finish(t, 375);
    await page.locator('[data-total]').tap();
    await settled(page);
    const daily = Number(await page.textContent('[data-pay-coins]'));
    await page.locator('[data-again]').tap();
    for (let fight = 0; fight < 7; fight++) {
        await page.waitForSelector('[data-phase="pick"]');
        await page.locator('[data-panic]').dispatchEvent('click');
        await page.clock.runFor(9000);
        await page.locator('[data-next]').tap();
    }
    await page.waitForSelector('canvas.prize-coins');
    const wall = page.locator('.xd-result [data-limit]');
    await wall.waitFor({ state: 'visible' });
    const position = await wall.evaluate(el => el.offsetTop);
    await page.locator('[data-total]').tap();
    assert.equal(await page.locator('canvas.prize-coins').count(), 0);
    assert.equal(await page.textContent('[data-pay-coins]'), String(daily + 50));
    assert.equal(await wall.evaluate(el => el.offsetTop), position);
    assert.ok(await page.locator('[data-again]').isHidden());
    assert.ok(await page.locator('[data-place]').isHidden());
});
