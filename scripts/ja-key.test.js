'use strict';

// After the static build, in Chromium and WebKit. Only the local site is reachable.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const { dayStart } = require('../lib/game-day.mjs');
const { questionsOn } = require('../astro/src/lib/rare-day.mjs');
const { makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const { milesOf } = require('../astro/src/lib/rare-scale.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const best = require('../data/rare/abroad/ja/best.json');
const lines = require('../data/rare/abroad/road/ja.json');
const rules = makeTongue('ja', game, game.count);
const yesterday = game.plan.first, today = yesterday + 1;
const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

for (const [width, height] of [[320, 568], [390, 844]]) test('Japanese answer review and return to play at ' + width, async t => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    let loads = 0;
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/data/rare/ja/best.json') loads++;
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.clock.setFixedTime(new Date(dayStart(today) + 4 * 3600000));
    const key = page.locator('.rr-start nav [data-key]');
    const ready = page.locator('[data-number]:not(:empty)');
    const dialog = page.locator('.ja-records[open]');
    await page.goto(origin + '/ja/rare-spawn');
    await ready.waitFor();
    assert.equal(await key.isVisible(), false);
    const ids = questionsOn(yesterday, game.plan);
    const picks = ids.map((id, i) => {
        const [name, looks, photo] = best[id][0];
        return i ? { name, looks, photo, points: milesOf(looks) } : null;
    });
    await page.evaluate(({ day, picks }) => {
        localStorage.setItem('abs-rare-ja-' + day, JSON.stringify({ typed: picks.map(p => p?.name || null), picks }));
    }, { day: yesterday, picks });
    await page.reload();
    await ready.waitFor();
    assert.equal(await key.textContent(), lines['Yesterday’s answers']);
    assert.ok((await key.boundingBox()).height >= 44);
    assert.ok(await key.evaluate(el => el === el.parentElement.firstElementChild &&
        [...el.parentElement.children].every(a => a.offsetTop === el.offsetTop)));
    assert.equal(loads, 0);
    await key.tap();
    await dialog.waitFor();
    assert.equal(await dialog.locator('h2').textContent(), lines['Yesterday’s answers']);
    const rows = dialog.locator('.ja-key > li');
    assert.equal(await rows.count(), 7);
    assert.deepEqual(await rows.locator('h3').allTextContents(), ids.map(id => rules.askOf(id)[0]));
    assert.ok((await rows.first().locator('p').textContent()).includes(lines['No answer'] + ' 0km'));
    assert.ok((await rows.nth(1).locator('p').textContent()).includes(picks[1].name));
    assert.equal(await rows.locator('img').count(), 21);
    await rows.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.ok(await rows.evaluateAll(items => items.every(item => {
        const pics = [...item.querySelectorAll('img')];
        return pics.length === 3 && pics.every(img => img.naturalWidth && img.offsetTop === pics[0].offsetTop);
    })));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.screen, .rr-start nav, dialog[open], .ja-key li, .ja-key ul b')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement === document.querySelector('[data-key]'));
    await key.tap();
    const play = dialog.locator('.btn-gold[data-key-play]');
    assert.equal(await play.textContent(), lines['Play today’s 7']);
    await play.tap();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(loads, 1);
    const used = new Set();
    for (const id of questionsOn(today, game.plan)) {
        const input = page.locator('[data-text]');
        await input.waitFor();
        assert.equal(await page.locator('.rs-ask [data-ask]').textContent(), rules.askOf(id)[0]);
        const [name] = best[id].find(([one]) => !used.has(one));
        used.add(name);
        await input.fill(name);
        await input.press('Enter');
        await page.locator('[data-result]').waitFor();
        await page.locator('[data-next]:visible').tap();
    }
    const follow = page.locator('.rr-follow');
    await follow.waitFor();
    assert.equal(await follow.locator('span').textContent(), lines['Today’s answers come out at midnight. We post them on X.']);
    // A friend's link of a day they have played never brings the same seven again.
    await page.goto(origin + '/ja/rare-spawn#beat-100-' + yesterday);
    await page.locator('[data-rare][data-phase=end]').waitFor();
    assert.equal(await page.locator('[data-number]').textContent(), '2');
    assert.deepEqual(errors, []);
});

for (const way of ['the button', 'coming back']) test('over midnight a result stays while somebody looks at it, and ' + way + ' opens the new day', async t => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    const number = page.locator('[data-number]'), more = page.locator('[data-more]'), phase = name => page.locator('[data-rare][data-phase=' + name + ']').waitFor();
    // Two minutes before midnight in Japan, over a friend's link of that day
    await page.clock.install({ time: Date.UTC(2026, 11, 22 + today) - 9 * 3600000 - 120000 });
    await page.goto(origin + '/ja/rare-spawn#beat-516-' + yesterday);
    await phase('start');
    await page.evaluate(day => {
        const typed = Array(7).fill(null);
        localStorage.setItem('abs-rare-ja-' + day, JSON.stringify({ typed, picks: typed, saved: true }));
    }, yesterday);
    await page.reload();
    await phase('end');
    assert.equal(await number.textContent(), '1');
    const again = await more.textContent(), today7 = game.lines['Play today’s {n}'].replace('{n}', 7);
    assert.notEqual(again, today7);
    await page.clock.fastForward(240000);
    await more.getByText(today7).waitFor();
    assert.equal(await page.locator('[data-rare]').getAttribute('data-phase'), 'end', 'nobody loses what they are reading');
    assert.equal(await page.locator('[data-until]').isVisible(), false);
    assert.ok(await more.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (way === 'the button') await more.tap();
    else await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phase('start');
    await page.waitForFunction(() => document.querySelector('[data-number]').textContent === '2');
    assert.equal(await page.locator('[data-dare]').isVisible(), false, 'the friend’s seven are the ones they have played');
});
