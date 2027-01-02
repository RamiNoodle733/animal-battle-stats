'use strict';

// Run against the static site or ORIGIN. No payment link, provider or external request can leave this fixture.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const { dayStart } = require('../lib/game-day.mjs');
const { makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const best = require('../data/rare/abroad/ja/best.json');
const ladders = require('../data/rare/abroad/ja/ladders.json');
const words = require('../data/vip/ja.json');
const { askOf } = makeTongue('ja', game, game.count);
const questions = new Map(Object.keys(best).map(id => [askOf(id)[0], id]));
const safari = process.env.BROWSER === 'webkit';
const offers = [{ plan: 'month', price: '$2.99' }, { plan: 'forever', price: '$4.99', first: 100, later: '$9.99' },
    { plan: 'friends', price: '$14.99', each: '$3.75' }];
let origin, server, browser;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    origin = new URL(origin).origin;
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

async function play(page) {
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    if (!page.url().endsWith('/unlimited')) await page.locator('[data-number]:not(:empty)').waitFor();
    await page.locator('[data-play]:visible').first().tap();
    const used = new Set();
    for (let i = 0; i < 7; i++) {
        const input = page.locator('[data-text]');
        await input.waitFor();
        const question = (await page.locator('.rs-ask [data-ask]').textContent()).trim();
        const id = questions.get(question);
        assert.ok(id, question);
        const [name] = [...ladders[id], ...best[id]].find(([name]) => !used.has(name));
        used.add(name);
        await input.fill(name);
        await input.press('Enter');
        await page.locator('[data-result]').waitFor();
        await page.locator('[data-next]:visible').tap();
    }
    await page.locator('.rr-end .xd-x').waitFor();
    await page.locator('[data-answers]').waitFor();
}

async function fits(page) {
    const overflow = await page.evaluate(() => [...document.querySelectorAll(
        'html, .screen, .rr-end, [data-answers], dialog[open], .ja-key > li, .ja-key-offer, [data-membership], .plan, .price, [data-checkout]'
    )].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => [el.className || el.tagName, el.scrollWidth, el.clientWidth]));
    assert.deepEqual(overflow, []);
}

for (const [width, height] of [[320, 568], [390, 664]]) test('answers to Japanese checkout and back at ' + width + 'px and 130% text', async t => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => ctx.close());
    await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.setProperty('font-size', '130%', 'important');
    }));
    const errors = [], shop = [];
    let user = null, closed = false;
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = url.searchParams.get('action');
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (action === 'providers') return reply({ vipMonth: offers[0].price });
        if (action === 'name') return route.fulfill({ json: { success: true, free: true, ideas: ['River321'] } });
        if (action === 'signup') user = { id: 'fixture', username: 'River321', level: 3, xp: 5, xpToNext: 10,
            battlePoints: 10, hasPassword: true, economy: {}, createdAt: '2026-12-25T00:00:00Z' };
        if (action === 'me' || action === 'signup') return reply({ user });
        if (action === 'vip') {
            const plan = url.searchParams.get('plan');
            shop.push(plan || (url.searchParams.has('paid') ? 'paid' : 'offers'));
            if (closed) return reply({ closed: true, offers: [] });
            if (url.searchParams.has('paid')) return reply({ mine: true, number: 22 });
            if (plan) return reply({ link: '#mock-payment' });
            return reply({ offers });
        }
        return reply({});
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await page.clock.setFixedTime(new Date(dayStart(game.plan.first + 1) + 4 * 3600000));
    const button = page.locator('[data-answers]'), dialog = page.locator('.ja-records[open]');
    const rows = dialog.locator('.ja-key > li');
    const price = words['Get VIP for {price}'].replace('{price}', offers[0].price);
    await page.goto(origin + '/ja/rare-spawn');
    assert.equal(await button.isVisible(), false);
    await play(page);
    await button.locator('small').waitFor();
    assert.equal(await button.locator('small').textContent(), words['Once for free']);
    assert.ok(await button.evaluate(el => el.previousElementSibling.classList.contains('xd-x') && el.offsetHeight >= 44));
    await fits(page);
    await button.tap();
    await dialog.locator('[data-get]', { hasText: price }).waitFor();
    assert.equal(await rows.count(), 7);
    assert.equal(await rows.locator('img').count(), 21);
    assert.ok((await dialog.textContent()).includes(words['That was your free look. With VIP you see them after every round.']));
    await fits(page);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await button.tap();
    await dialog.waitFor();
    assert.ok((await dialog.textContent()).includes(words['Today’s answers come out at midnight, free.']));
    await page.goto(origin + '/ja/rare-spawn/unlimited');
    await play(page);
    assert.equal(await button.locator('small').isVisible(), false);
    await button.tap();
    await dialog.locator('[data-get]', { hasText: price }).waitFor();
    const titles = await rows.locator('h3').allTextContents();
    assert.equal(titles.length, 7);
    assert.equal(await rows.locator('img').count(), 3);
    assert.equal(await rows.locator('.ja-locked > li').count(), 18);
    // The way to VIP is in sight before anybody scrolls, and a closed answer leads there too.
    const seen = await dialog.evaluate(el => { const box = el.getBoundingClientRect(), link = el.querySelector('[data-get]').getBoundingClientRect(); return el.scrollTop === 0 && link.top > box.top && link.bottom <= box.bottom + 1; });
    assert.ok(seen);
    assert.equal(await rows.locator('.ja-locked').evaluateAll(items => items.every(el => !el.textContent.trim() && !el.querySelector('[title], [alt], img, b'))), true);
    assert.ok(!(await dialog.textContent()).includes(words['Today’s answers come out at midnight, free.']));
    assert.deepEqual(shop, []);
    await fits(page);
    await rows.locator('.ja-locked').first().tap();
    await page.waitForURL(origin + '/ja/vip?plan=month&back=answers');
    const buy = page.locator('[data-checkout]');
    await buy.waitFor();
    assert.deepEqual(shop, ['offers']);
    assert.equal(await page.locator('.plan').count(), 3);
    assert.equal(await page.locator('.plan input:checked').inputValue(), 'month'); // the price they tapped
    assert.equal(await buy.textContent(), words['Get VIP for {price}'].replace('{price}', offers[0].price));
    const first = await page.locator('.plan .price').first().boundingBox();
    assert.ok(first.y > 0 && first.y + first.height <= height, JSON.stringify(first));
    await fits(page);
    await buy.tap();
    const signup = page.locator('dialog.ja-join[open] form');
    await signup.waitFor();
    assert.equal(await signup.locator('[name=username]').inputValue(), 'River321');
    assert.equal(await page.locator('[data-order]').textContent(), words['Make an account to get VIP. It stays on your account.']);
    await signup.locator('button[type=submit]').tap();
    await page.waitForURL(url => url.hash === '#mock-payment');
    assert.deepEqual(shop, ['offers', 'month']);
    Object.assign(user, { vip: true, vipNumber: 22 });
    await page.goto(origin + '/vip?paid=fixture', { waitUntil: 'commit' });
    await dialog.waitFor();
    assert.equal(new URL(page.url()).pathname, '/ja/rare-spawn/unlimited');
    assert.deepEqual(await rows.locator('h3').allTextContents(), titles);
    assert.equal(await rows.locator('img').count(), 21);
    assert.equal(await dialog.locator('[data-get]').count(), 0);
    assert.deepEqual(shop, ['offers', 'month', 'paid']);
    await dialog.locator('[data-close]').tap();
    await dialog.waitFor({ state: 'detached' });
    await page.locator('[data-player-chip].signed-in').tap();
    await dialog.locator('.prize-number', { hasText: 'VIP #22' }).waitFor();
    closed = true;
    for (const path of ['/vip', '/ja/vip']) {
        await page.goto(origin + path);
        await page.locator('[data-note]', { hasText: path === '/vip' ? 'VIP opens again' : words['9:00 in Japan'] }).waitFor();
        assert.equal(await page.locator('[data-offers] .price, [data-checkout]').count(), 0);
    }
    assert.deepEqual(errors, []);
});
