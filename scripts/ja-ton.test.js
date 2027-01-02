'use strict';

// Run against dist with Chromium and BROWSER=webkit. No live shares or account writes.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { names } = require('../data/tongues/ja.json');
const more = require('../data/tongues/more/ja.json');
const { deal } = require('../astro/src/lib/one-ton.mjs');
const { say } = require('../astro/src/lib/ja-ton.mjs');
const { LEFT } = require('./page-errors');
const safari = process.env.BROWSER === 'webkit';
const name = s => (names[s] || more[s]).name;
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
after(async () => { await browser?.close(); server?.close(); });

async function fits(page, end = false) {
    const problems = await page.evaluate(done => {
        const errors = [];
        if (document.documentElement.scrollWidth > innerWidth || document.querySelector('.screen').scrollWidth > innerWidth + 1) errors.push('page');
        const check = done ? '[data-total], .jt-last img, .jt-last b, [data-tip], [data-buy], [data-best], [data-again], .xd-x, [data-share]'
            : '[data-left], .hp, [data-lives], [data-stage], [data-foe] img, [data-name], [data-input], [type="submit"], [data-hint]';
        for (const selector of check.split(', ')) {
            const node = document.querySelector('.jt ' + selector);
            if (selector === '[data-buy]' && node.hidden) continue; // only when a smaller animal beat a bigger one
            const r = node.getBoundingClientRect();
            if (!r.width || !r.height || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 ||
                // The bar's steel rim stands four pixels outside on purpose.
                (selector !== '.hp' && (node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2))) errors.push([selector, r.toJSON()]);
        }
        for (const el of document.querySelectorAll('.jt .phrase, .jt [data-list] li')) {
            const r = el.getBoundingClientRect();
            if (r.width && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)) errors.push(el.textContent);
        }
        return errors;
    }, end);
    assert.deepEqual(problems, []);
}

for (const [width, height] of [[390, 664], [390, 844], [320, 568], [360, 560]]) test('Japanese One Ton ' + width + 'x' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: height === 664 ? 'no-preference' : 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    // Day 12 in Tokyo while it is still day 11 UTC.
    await page.clock.setFixedTime(new Date('2027-01-02T16:00:00Z'));
    const errors = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname.includes('auth') || url.pathname.includes('game-record')) errors.push(url.pathname);
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        document.addEventListener('click', event => {
            const link = event.target.closest('.xd-x');
            if (link) { event.preventDefault(); window.intent = link.href; }
        });
    });
    const find = selector => page.locator('.jt ' + selector);
    const ask = () => page.locator('.jt[data-phase="ask"]').waitFor();
    const type = async (s, word = name(s)) => {
        await find('[data-input]').fill(word);
        const row = find('[data-slug="' + s + '"]');
        await row.waitFor();
        await row.locator('img').evaluate(img => img.decode());
        // With the keyboard the arena gets small one frame later. A finger comes long after that, a fast machine doesn't.
        await page.waitForFunction(() => !document.querySelector('.jt.typing') || document.querySelector('.jt-arena').offsetHeight < 130);
        assert.match(await row.textContent(), /\d kg/);
        return row;
    };
    const address = origin + '/ja/one-ton';
    await page.goto(address);
    await ask();
    await page.evaluate(() => document.fonts.ready);
    await find('[data-foe] img').evaluate(img => img.decode());
    assert.equal(await find('[data-left]').textContent(), '1,000');
    assert.equal(await find('[data-foe] img').getAttribute('alt'), name(deal(12)[0]));
    await fits(page);
    const refuse = async (s, reason) => {
        const row = await type(s);
        assert.equal(await row.getAttribute('aria-disabled'), 'true');
        assert.ok((await row.textContent()).includes(say(reason)));
        // A greyed-out row never counts as "enabled", a thumb taps it all the same.
        await row.tap({ force: true });
        await ask();
    };
    await refuse('orca', 'Not on land');
    await refuse('african-elephant', 'Too heavy now');
    await refuse(deal(12)[0], 'Already here');
    assert.equal(await find('[data-left]').textContent(), '1,000');
    const order = ['dobermann', 'house-cat', 'red-fox', 'gray-wolf', 'cheetah', 'leopard', 'mosquito', 'ladybug', 'syrian-hamster'];
    for (const [i, s] of order.entries()) {
        if (i === 1) await refuse(order[0], 'Already used');
        const row = await type(s, i === 0 ? 'どーべるまん' : i === 1 ? '家猫' : name(s));
        if (!i) await find('[type="submit"]').tap();
        else if (i === 1) await find('[data-input]').press('Enter');
        else await row.tap();
        if (i === 0 || i === 6) {
            await find('[data-verdict]').waitFor();
            assert.equal(await find('[data-verdict] strong').textContent(), say(i ? 'Loss' : 'Win'));
        } else {
            await page.locator('.jt[data-phase="fight"]').waitFor();
            if (i % 2) await page.keyboard.press('Enter');
            else await find('.jt-arena').tap();
        }
        if (i + 1 === order.length) break;
        await ask();
        assert.equal(await find('[data-used] li').count(), i + 1);
        assert.equal(await find('[data-used] li:first-child img').getAttribute('alt'), name(s));
        assert.equal(await find('[data-lives] .gone').count(), Math.max(0, i - 5));
        if (i === 4) {
            await page.reload();
            await ask();
            assert.equal(await find('[data-left]').textContent(), '849');
            assert.equal(await find('[data-stage]').textContent(), say('Opponent {n}', { n: 6 }));
            await fits(page);
        }
    }
    await find('[data-again]').waitFor();
    await find('.jt-last img').evaluate(img => img.decode());
    await fits(page, true);
    assert.equal(await find('[data-total]').textContent(), '6');
    assert.equal(await find('.jt-last b').textContent(), name(deal(12)[6]));
    assert.match(await find('[data-tip]').textContent(), /kg/);
    const post = find('.xd-x');
    assert.equal(await post.locator('svg').count(), 1);
    const [x, friend] = await Promise.all([post.boundingBox(), find('[data-share]').boundingBox()]);
    assert.ok(Math.abs(x.y - friend.y) < 2 && x.x + x.width <= friend.x);
    await post.tap();
    const intent = new URL(await page.evaluate(() => window.intent));
    assert.equal(intent.origin, 'https://x.com');
    assert.ok(intent.searchParams.get('text').includes(say('{n} wins with one ton.', { n: 6 })));
    assert.ok([...intent.searchParams.values()].join(' ').includes('/ja/one-ton'));
    await find('[data-share]').tap();
    const url = await page.evaluate(() => window.sent.url);
    assert.equal(url, address + '#beat-6-12');
    // A configured film owns the URL field. The challenge then travels in the text.
    const target = 'https://animalbattlestats.com/ja/one-ton' + new URL(url).hash;
    assert.ok(intent.searchParams.get('url') === target || intent.searchParams.get('text').split('\n').includes(target));
    // A late tap from the last fight doesn't count, so the button waits 0.4 seconds.
    await page.waitForTimeout(400);
    await find('[data-again]').tap();
    await ask();
    assert.equal(await find('[data-left]').textContent(), '1,000');
    assert.equal(await find('[data-used] li').count(), 0);
    await page.goto(url);
    await find('[data-goal]').waitFor();
    await ask();
    assert.equal(await find('[data-goal]').textContent(), say('Beat {n} wins', { n: 6 }));
    assert.equal(await find('[data-foe] img').getAttribute('alt'), name(deal(12)[0]));
    await fits(page);
    await (await type(order[0])).tap();
    await ask();
    assert.equal(await find('[data-foe] img').getAttribute('alt'), name(deal(12)[1]));
    await page.goto(address);
    await find('[data-again]').waitFor();
    assert.equal(await find('[data-best]').textContent(), say('Best on this device, {n} wins', { n: 6 }));
    assert.deepEqual(errors, []);
});
