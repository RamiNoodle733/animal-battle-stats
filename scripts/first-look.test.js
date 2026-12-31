'use strict';

const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { AGES } = require('../astro/src/lib/five.mjs');

let server, origin, browser;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

for (const width of [320, 390]) test('first visit at ' + width, { timeout: 60000 }, async t => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, timezoneId: 'UTC',
        hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    t.after(() => page.close());
    await page.clock.install({ time: Date.UTC(2026, 11, 24, 12) }); // day 3
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    async function visit(path) {
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => document.fonts.ready);
    }
    async function fits(selector, pattern) {
        const node = page.locator(selector);
        await node.waitFor({ state: 'visible' });
        assert.match(await node.textContent(), pattern);
        const box = await node.boundingBox();
        assert.ok(box.x >= -1 && box.x + box.width <= width + 1, selector);
        assert.ok(await node.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && parseFloat(getComputedStyle(el).fontSize) >= 12), selector);
    }

    await visit('/');
    await fits('.rbx-way small', new RegExp('Ages ' + AGES + '\\+'));
    await visit('/roblox-games');
    await fits('.five-go small >> nth=0', new RegExp('Ages ' + AGES));
    await visit('/roblox');
    await fits('.rbx-age', new RegExp('Ages ' + AGES + '\\+'));
    await visit('/stats/african-lion');
    await fits('.cb-num', /Overall #\d+\/\d+/);
    await fits('.quick.phone .quick-strength', /Attack [\d.]+\/100 · Attack rank #\d+/);

    for (const query of ['s=3', 'd=3']) {
        await visit('/score/412?' + query);
        await fits('[data-score-rule]', /7 fights\. Wins earn 100 − HP left.*1 HP = 100.*Otherwise 0/);
        assert.equal(await page.locator('[data-friend] strong').textContent(), '412');
        assert.equal(await page.locator('[data-answers] li, [data-rows] li').count(), 0);
        assert.equal(await page.locator('[data-pick]').isVisible(), false);
    }
    await page.locator('[data-play]:enabled').dispatchEvent('click');
    await fits('[data-panic-tip]', /PANIC! sends a random animal/);
    const field = page.locator('[data-input]');
    await field.tap();
    await page.setViewportSize({ width, height: 480 });
    await fits('[data-panic-tip]', /PANIC!/);
    const tip = page.locator('[data-panic-tip]');
    const box = await tip.boundingBox();
    assert.ok(box.y + box.height <= 480 && box.y >= (await field.boundingBox()).y);
    const size = () => field.evaluate(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]);
    const initial = await size();
    await field.fill('bear');
    await page.locator('[data-panic].btn-gold').waitFor();
    assert.ok(await tip.isHidden());
    assert.deepEqual(await size(), initial);
    await field.fill('');
    await tip.waitFor();
    await page.locator('[data-panic]').dispatchEvent('click');
    await fits('[data-fight-math]', /No win = 0 points|1 HP left = 100 points|HP left · 100 −/);
    await page.setViewportSize({ width, height: 844 });
    await page.locator('[data-next]').dispatchEvent('click');
    await field.waitFor();
    assert.ok(await tip.isHidden());
    // Keep only the first-pick flag. A day rolling out of storage must not bring the hint back.
    await page.evaluate(() => localStorage.removeItem('abs-extreme-diff-2'));
    await visit('/extreme-diff');
    await page.locator('[data-play]:enabled').dispatchEvent('click');
    await field.waitFor();
    assert.ok(await tip.isHidden());
    // A day-three loss, two perfect wins, then a win with exactly 3 HP.
    await page.evaluate(() => localStorage.setItem('abs-extreme-diff-2', JSON.stringify({
        picks: ['snowy-owl', 'proboscis-monkey', 'nautilus'], startedAt: null
    })));
    await visit('/extreme-diff');
    await page.locator('[data-play]:enabled').dispatchEvent('click');
    await field.fill('Bonobo');
    await page.locator('[data-list] [data-slug="bonobo"]').dispatchEvent('click');
    await fits('[data-fight-math]', /^3 HP left · 100 − 3 = 97 pts$/);
    await page.evaluate(() => localStorage.setItem('abs-extreme-diff-2', JSON.stringify({
        picks: ['snowy-owl', 'proboscis-monkey', 'nautilus', 'bonobo', 'hyena', 'hammerhead-shark', 'komodo-dragon'],
        startedAt: null, score: 533
    })));
    await visit('/extreme-diff');
    const points = ['0', '100', '100', '97', '45', '100', '91'];
    for (const [index, expected] of points.entries()) await fits('[data-kept] li >> nth=' + index, new RegExp('^\\s*' + expected + '\\s*$'));
    assert.equal(await page.locator('[data-total]').textContent(), '533');
    assert.equal(await page.locator('[data-rows] li').count(), 7);
});

test('the gold buttons can be read before their picture has come, and One Ton keeps the place of its first fight', { timeout: 60000 }, async t => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    t.after(() => page.close());
    let open;
    const scripts = new Promise(resolve => { open = resolve; });
    let held = false;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname.includes('btn-gold')) return route.abort();
        if (held && /^\/_astro\/.*\.js$/.test(url.pathname)) await scripts;
        return route.continue().catch(() => {}); // the page may have been left by now
    });
    for (const [path, button] of [['/', 'main .btn-gold'], ['/extreme-diff', '[data-play]'], ['/compare/siberian-tiger-vs-african-lion', '.call-pick']]) {
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        const gold = page.locator(button + ':visible').first();
        await gold.waitFor();
        assert.equal(await gold.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(226, 165, 32)', path);
    }
    held = true;
    await page.goto(origin + '/one-ton', { waitUntil: 'commit' });
    const faq = page.locator('.ton-faq');
    const top = () => faq.evaluate(el => el.getBoundingClientRect().top);
    await faq.waitFor();
    const before = await top();
    open();
    await page.locator('[data-ton] [data-playing]').waitFor();
    assert.ok(Math.abs(await top() - before) <= 20, before + ' before the first fight, ' + await top() + ' with it');
});
