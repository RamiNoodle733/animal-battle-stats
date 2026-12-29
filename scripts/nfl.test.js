'use strict';

// After the static build. All API responses stay in this test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
let browser, server, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, suffix = '', count = 99, motion = 'reduce') {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: motion, serviceWorkers: 'block', hasTouch: true });
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/api/tally') return route.fulfill({ json: { nfl_bills: count } });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, data: { user: null } } });
        return route.continue();
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } }, configurable: true });
    });
    await page.goto(origin + '/nfl-mascots' + suffix);
    return page;
}

async function fits(page, selector) {
    await page.waitForTimeout(500); // the columns of the bracket move to a new width
    const bounds = await page.locator(selector).evaluate(root => {
        const bad = [...root.querySelectorAll('a, button')].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width && (rect.width < 43.9 || rect.height < 43.9 || rect.left < -0.5 || rect.right > innerWidth + 0.5);
        });
        return { overflow: root.scrollWidth > root.clientWidth + 1, bad: bad.map(node => node.outerHTML.slice(0, 100)) };
    });
    assert.deepEqual(bounds, { overflow: false, bad: [] });
}

test('a link to one team opens its season, and that is nobody\'s pick', async t => {
    const page = await open(t, '?team=Bills', 99, 'no-preference');
    await page.locator('[data-finish]').first().waitFor();
    assert.equal(await page.locator('[data-name]').textContent(), 'Buffalo Bills');
    assert.equal(await page.locator('[data-score]').textContent(), '15-0');
    assert.ok(await page.locator('[data-chooser]').isHidden());
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-nfl-day')), null);
    await page.locator('[data-again]').click();
    assert.ok(await page.locator('[data-chooser]').isVisible());
    assert.doesNotMatch(await page.locator('[data-intro]').textContent(), /sent you/);
    await page.locator('[data-team=lions]').click();
    assert.notEqual(await page.evaluate(() => localStorage.getItem('abs-nfl-day')), null);
    const other = await open(t, '?team=cowboys');
    assert.ok(await other.locator('[data-chooser]').isVisible());
});

test('all 16 fit, a shared link asks for a team, and a second season starts clean', async t => {
    const page = await open(t, '#lions');
    const text = selector => page.locator(selector).textContent();
    assert.equal(await text('[data-intro]'), 'A Lions fan sent you this: 11-4. Pick your team.');
    const teams = page.locator('[data-team]');
    const names = await teams.locator('b').allTextContents();
    assert.equal(names.length, 16);
    assert.deepEqual(names, [...names].sort());
    assert.ok(await teams.evaluateAll(nodes => nodes.every(node => {
        const box = node.getBoundingClientRect();
        const photo = node.querySelector('img');
        return box.top >= 0 && box.bottom <= innerHeight - 60 && photo.naturalWidth > 0;
    })));
    assert.equal(await page.locator('[data-fans]').isVisible(), false);
    await page.locator('[data-team=lions]').click();
    assert.equal(await text('[data-score]'), '11-4');
    assert.equal(await text('[data-place-label]'), '5th of 16');
    assert.equal(await text('[data-recap-label]'), 'The Bears beat them with 1 HP left.');
    assert.equal(await page.locator('[data-games] li:visible').count(), 15);
    assert.match(await text('[data-games] li:last-child'), /Bills/);
    await page.locator('[data-send]').click();
    assert.equal(await page.evaluate(() => window.copied), 'The Detroit Lions go 11-4 if the animals are real. What about your team?\n' + origin + '/nfl-mascots#lions');
    await page.locator('[data-again]').click();
    await page.locator('[data-team=dolphins]').click();
    assert.equal(await text('[data-ocean-label]'), 'Home games in the ocean: 2-0.');
    assert.equal(await text('[data-score]'), '0-15');
    assert.equal(await page.locator('[data-play] a').getAttribute('href'), '/nfl-mascots/bracket');
});

test('a tap finishes the running season, the table opens and the fan column appears at 100', async t => {
    const page = await open(t, '', 100, 'no-preference');
    await page.locator('[data-lead]').waitFor();
    assert.equal(await page.locator('[data-lead]').textContent(), 'Bills fans lead with 100.');
    await page.locator('[data-team=broncos]').click();
    assert.ok(await page.locator('[data-games] li:visible').count() < 15);
    await page.locator('[data-name]').click();
    assert.equal(await page.locator('[data-score]').textContent(), '8-6-1');
    await page.locator('[data-row=lions]').click();
    assert.equal(await page.locator('#games-lions li:visible').count(), 15);
    assert.ok(await page.locator('#games-lions a[href^="/compare/"]').count());
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page, '.nfl');
    }
    await page.locator('[data-again]').click();
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page, '.nfl');
        const columns = await page.locator('.teams').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
        assert.equal(columns, width < 768 ? 4 : 8);
    }
});

test('the playoffs take all 15 calls, explain both walkovers and save separately', async t => {
    const page = await open(t, '/bracket');
    const phase = value => page.waitForFunction(want => document.querySelector('[data-bracket]').dataset.phase === want, value);
    await phase('pick');
    assert.match(await page.locator('[data-side-pick="0"]').textContent(), /Bills.*Bison/);
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page, '[data-bracket]');
    }
    for (let i = 0; i < 15; i++) {
        if (i >= 12) await page.waitForFunction(want => document.querySelector('[data-where]').textContent === want, ['AFC final', 'NFC final', 'Super Bowl'][i - 12]);
        await page.locator('[data-side-pick="0"]').click();
        await page.waitForFunction(n => document.querySelector('[data-place="' + n + '"]').disabled === false, 16 + i);
    }
    await phase('ready');
    for (const next of ['rest', 'rest', 'rest', 'over']) {
        await page.locator('[data-go]').click();
        await phase(next);
    }
    assert.match(await page.locator('[data-line]').textContent(), /Bills win/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-bracket-nfl')).shown), 15);
    for (const [place, phrase] of [[16, 'dolphin'], [20, 'cardinal']]) {
        await page.locator('[data-place="' + place + '"]').click();
        await phase('over');
        assert.match(await page.locator('[data-said]').textContent(), new RegExp(phrase));
    }
});
