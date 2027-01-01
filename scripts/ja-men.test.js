'use strict';

// Use the built page and local assets. Neither sharing path can leave this server.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { FIRST, number, score, post } = require('../astro/src/lib/ja-men.mjs');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN; // the local preview
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(page, button) {
    await page.locator(button).waitFor({ state: 'visible' });
    const errors = await page.evaluate(() => {
        const issues = [];
        const frame = document.querySelector('.screen');
        if (document.documentElement.scrollWidth > innerWidth || frame.scrollWidth > innerWidth + 1) issues.push('screen');
        const selectors = '.hud, .men .btn, .men h1, .men .xd-hud, .men .xd-name, .men input, .men-result p, .men table, .men th, .men td, .men form p';
        for (const node of document.querySelectorAll(selectors)) {
            const r = node.getBoundingClientRect();
            if (!r.width) continue;
            if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 ||
                node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2) {
                issues.push(`${node.outerHTML.slice(0, 90)} ${node.scrollWidth}x${node.scrollHeight} in ${node.clientWidth}x${node.clientHeight}, at ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
            }
        }
        return issues;
    });
    assert.deepEqual(errors, []);
}

for (const [width, height] of [[390, 664], [390, 844], [320, 568], [360, 560]]) test('何人必要？ ' + width + '×' + height, async t => {
    const still = height !== 664;
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: still ? 'reduce' : 'no-preference', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
    });
    await page.goto(origin + '/ja/how-many-men');
    const find = selector => page.locator(selector);
    const input = find('#men-input');
    const go = 'form .btn-gold';
    const pool = await find('[data-ja-men]').evaluate(el => JSON.parse(el.dataset.pool));
    await page.evaluate(() => document.fonts.ready);
    await fits(page, go);
    assert.equal(await find('[data-side="you"] img').count(), 1);
    assert.equal(await find('[data-tag="you"] b').innerText(), '人間 ×?');
    assert.equal(await find('[data-pick]').count(), 6);
    await input.fill('０あ');
    assert.ok(await find(go).isDisabled());
    // As many people stand there as were typed.
    const people = () => find('[data-side="you"] img').getAttribute('src');
    const alone = await people();
    await input.fill('64');
    await page.waitForFunction(src => document.querySelector('[data-side="you"] img').getAttribute('src') !== src, alone);
    assert.equal(decodeURIComponent(await people()).split('<use ').length - 1, 64);
    await input.fill('');
    await page.waitForFunction(src => document.querySelector('[data-side="you"] img').getAttribute('src') === new URL(src, location.href).href || document.querySelector('[data-side="you"] img').getAttribute('src') === src, alone);
    const sound = find('[data-sound-toggle]');
    const pressed = await sound.getAttribute('aria-pressed');
    await sound.tap();
    assert.notEqual(await sound.getAttribute('aria-pressed'), pressed);
    await sound.tap();

    for (const lap of [0, 1]) {
        const seen = new Set();
        const played = [];
        for (let i = 0; i < 5; i++) {
            await fits(page, go);
            const name = await find('[data-name]').innerText();
            const animal = pool.find(a => a.n === name);
            assert.ok(animal && !seen.has(animal.s));
            seen.add(animal.s);
            if (!lap) assert.equal(animal.s, FIRST[i]);
            else {
                assert.ok(!FIRST.includes(animal.s));
                if (!i) assert.ok(animal.need < 20);
                if (i === 4) assert.ok(animal.need >= 300);
            }
            await find('[data-side="them"] img').evaluate(img => img.decode());
            const pick = lap ? 999999 : [100, 100, animal.need, 1, 5000][i];
            const outcome = score(animal, pick);
            played.push(outcome);
            if (!lap && (i === 1 || i === 4)) {
                await find('[data-pick="' + pick + '"]').tap();
                assert.equal(await input.inputValue(), String(pick));
                await find(go).tap();
            } else {
                await input.fill(!lap && !i ? '１００' : String(pick));
                assert.equal(await input.inputValue(), String(pick));
                await input.press('Enter');
            }
            if (lap || i) await find('[data-skip]').tap();
            await fits(page, '[data-next]');
            assert.equal(await find('[data-points]').innerText(), outcome.points + '点');
            assert.equal(await find('[data-needed]').innerText(), number(animal.need));
            assert.equal(await find('[data-hp-you]').innerText(), outcome.end === 'win' ? String(outcome.hp) : '0');
            if (outcome.end === 'loss' && pick * 10 >= animal.need * 7) {
                assert.equal(await find('[data-short]').innerText(), 'あと' + number(animal.need - pick) + '人いれば勝てた。');
            } else assert.equal(await find('[data-short]').textContent(), '');
            await find('[data-next]').tap();
        }
        await fits(page, '[data-again]');
        assert.equal(await find('tbody img').count(), 5);
        assert.equal(await find('[data-total]').innerText(), String(played.reduce((sum, r) => sum + r.points, 0)));
        const link = find('.men-share .xd-x');
        assert.equal((await link.innerText()).trim(), 'ポスト'); // Safari's engine ends it with a new line
        assert.equal(await link.locator('svg').count(), 1);
        const intent = new URL(await link.getAttribute('href'));
        assert.ok(intent.searchParams.get('text').startsWith(post(played) + '\n'));
        assert.ok(intent.searchParams.get('url').endsWith('/ja/how-many-men') || intent.searchParams.get('text').includes('/ja/how-many-men'));
        await find('[data-share]').tap();
        assert.deepEqual(await page.evaluate(() => window.sent), { text: post(played), url: page.url() });
        if (!lap) await find('[data-again]').tap();
    }
    assert.deepEqual(errors, []);
});
