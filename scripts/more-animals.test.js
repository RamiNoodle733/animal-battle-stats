'use strict';

// BROWSER=webkit node --test scripts/more-animals.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const sharp = require('sharp');
const { MORE_SINCE } = require('../lib/extreme-roster.mjs');
const { startAt } = require('../lib/game-day.mjs');
const { saveKey } = require('../astro/src/lib/extreme-diff-day.mjs');

test('an early Duck answer waits for its photo list and finishes an extra on a phone', {
    skip: !fs.existsSync('dist/extreme-diff.html') && 'dist/ not built', timeout: 90000
}, async t => {
    const server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); server.closeAllConnections(); });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await require('playwright')[process.env.BROWSER || 'webkit'].launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce',
        hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: startAt(MORE_SINCE, 0) + 43200000 });
    await page.addInitScript(key => {
        localStorage.setItem(key, JSON.stringify({ picks: Array(7).fill(null), score: 0, saved: true }));
        localStorage.setItem('abs-sfx', 'off');
    }, saveKey(MORE_SINCE));
    // Before the photos land, stand in for just the pending files. Once Duck
    // exists, the same test must read and decode the real release assets.
    const list = require('../dist/data/animals-more.json');
    let duck = list.find(a => a.s === 'duck');
    const real = Boolean(duck);
    if (!duck) {
        const { compact, allowedNames } = await import('./more-animals/build-site.mjs');
        const profile = require('./more-animals/animals.json').find(a => a.name === 'Duck');
        duck = compact(profile, allowedNames(profile), { ar: 1, k: 1, f: 'left',
            i: '/images/animals/more/duck-test-128.webp', m: '/images/animals/more/duck-test-512.webp' });
    }
    const sample = await sharp({ create: { width: 128, height: 128, channels: 3, background: '#937236' } }).webp().toBuffer();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let requests = 0;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/data/animals-more.json') {
            requests++;
            await gate;
            if (!real) return route.fulfill({ json: [...list, duck] });
        }
        if (!real && [duck.i, duck.m].includes(url.pathname)) return route.fulfill({ contentType: 'image/webp', body: sample });
        return route.continue();
    });
    const phase = stage => page.locator('[data-extreme][data-phase="' + stage + '"]').waitFor({ timeout: 12000 });
    await page.goto(origin + '/extreme-diff#more', { waitUntil: 'domcontentloaded' });
    await phase('pick');
    assert.ok((await page.locator('[data-ask]').textContent()).trim());
    await page.fill('[data-input]', 'duck');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-extreme]').getAttribute('data-phase'), 'pick');
    release();
    await phase('verdict');
    assert.equal(requests, 1);
    const picture = page.locator('[data-side="you"] [data-art][data-slug="duck"]');
    assert.ok(await picture.isVisible());
    assert.ok(await picture.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    assert.match(await page.locator('[data-tag="you"]').textContent(), /Duck/);
    for (let i = 1; i < 7; i++) {
        await page.locator('[data-next]').click();
        await phase('pick');
        await page.locator('[data-panic]').click();
        await phase('verdict');
    }
    await page.locator('[data-next]').click();
    await phase('over');
    const recap = page.locator('[data-rows] li');
    assert.equal(await recap.count(), 7);
    assert.match(await recap.first().textContent(), /Duck/);
    assert.equal(await recap.first().locator('[href]').count(), 0);
    assert.ok(await recap.first().locator('img').first().evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-rounds')).some(r => r.r !== null && r.p[0] === 'duck')));
    assert.deepEqual(errors, []);
});
