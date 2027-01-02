'use strict';

// After the static build. Keep X, the account and all counters local to the test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { questionsOn, roundOf } = require('../astro/src/lib/rare-day.mjs');
const { stepOf } = require('../astro/src/lib/rare-road.mjs');
const { plan, verdicts } = require('../data/rare/abroad/ar/game.json');
const ladders = require('../data/rare/abroad/ar/ladders.json');
const { rules } = require('./rare-calendar.mjs').edition('ar');
const lines = require('../data/rare/abroad/road/ar.json');
const { FILMS } = require('../data/films-on-x.mjs');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
const sizes = [[390, 664], [390, 844], [320, 568], [360, 560]];
const squares = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', legendary: '🟨' };
let server, browser, origin;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(page, selector, first = false) {
    await page.locator(selector).first().waitFor({ state: 'visible' });
    const problems = await page.evaluate(({ selector, first }) => {
        const errors = [];
        if (document.documentElement.scrollWidth > innerWidth || document.querySelector('.screen').scrollWidth > innerWidth) errors.push('page');
        for (const node of document.querySelectorAll(selector)) {
            const rect = node.getBoundingClientRect();
            if (!rect.width) continue;
            const text = document.createRange();
            text.selectNodeContents(node);
            const inside = text.getBoundingClientRect();
            if (rect.left < -1 || rect.right > innerWidth + 1 || (first && (rect.top < -1 || rect.bottom > innerHeight + 1))
                || (inside.width && (inside.left < rect.left - 2 || inside.right > rect.right + 2))
                || node.scrollWidth > node.clientWidth + 1) errors.push(node.outerHTML.slice(0, 100));
        }
        return errors;
    }, { selector, first });
    assert.deepEqual(problems, [], selector);
}

for (const [width, height] of sizes) test('Arabic road ' + width + '×' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', hasTouch: true,
        isMobile: !safari, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, ideas: ['River27'], data: { user: null, google: true, roblox: true } } });
    });
    await page.addInitScript(() => {
        localStorage.setItem('abs:lot', '0.7');
        Object.defineProperty(navigator, 'share', { configurable: true, value: async item => { window.sent = item; } });
    });
    await page.clock.setFixedTime(new Date(dayStart(plan.first) + 12 * 3600000));
    const button = key => page.locator('[data-' + key + ']');
    for (const more of [false, true]) {
        const challenge = 'mk7m2x';
        const path = '/ar/rare-spawn' + (more ? '/unlimited#beat-123-' + challenge : '');
        const ids = more ? roundOf(challenge, plan) : questionsOn(plan.first, plan);
        const used = new Set();
        let sum = 0, signs = '';
        await page.goto(origin + path);
        await page.locator(more ? '[data-dare]:visible' : '[data-number]:not(:empty)').waitFor();
        assert.equal(await button('play').textContent(), lines.Drive);
        await fits(page, '.rr-start h1, [data-play]', true);
        assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
        assert.equal(await page.locator('.rr-stage').evaluate(el => getComputedStyle(el).direction), 'ltr');
        await button('play').click();
        const input = button('text');
        let best = 0;
        for (const [i, id] of ids.entries()) {
            const [name, looks] = ladders[id].find(([word]) => !used.has(word));
            used.add(name);
            const distance = rules.pointsOf(looks);
            sum += distance;
            best = Math.max(best, distance);
            signs += squares[stepOf(distance).id];
            await fits(page, '[data-text], .rs-box button, .rs-ask h2', true);
            await input.fill(name);
            assert.equal(await input.evaluate(el => getComputedStyle(el).direction), 'rtl');
            if (i === 1) await page.locator('.rs-box button').click();
            else await input.press('Enter');
            await button('result').waitFor();
            assert.equal(await button('name').textContent(), name);
            assert.equal(await button('points').textContent(), '\u200e+' + distance + ' ' + lines.miles);
            await fits(page, '[data-next], [data-result] b, [data-signs] li:not([hidden]) b', true);
            await button('next').click();
        }
        const post = page.locator('.rr-end .xd-x.btn-gold');
        await post.waitFor();
        await fits(page, '.rr-end .xd-x, [data-more]', true);
        // X stands left of the next round, in one row (both measured in the same moment: the screen may still be settling).
        await page.waitForFunction(() => {
            const [next, pass] = ['.rr-end [data-more]', '.rr-end .xd-x'].map(one => document.querySelector(one).getBoundingClientRect());
            return Math.abs(next.y - pass.y) < 2 && pass.right <= next.x;
        });
        await fits(page, '[data-share], [data-stops] b, [data-follow]');
        assert.equal(await button('total').textContent(), String(sum));
        assert.equal(await button('unit').textContent(), lines.miles);
        // Read from the right: the number first, then its unit.
        const [number, unit] = await Promise.all([button('total'), button('unit')].map(part => part.boundingBox()));
        assert.ok(number.x >= unit.x + unit.width - 1, 'the unit stands before its number');
        assert.equal(await page.locator('[data-stops] li').count(), 7);
        assert.equal(await button('missing').isVisible(), false);
        assert.equal(await post.textContent(), lines.Post);
        assert.equal(await button('follow').getAttribute('href'), 'https://x.com/intent/follow?screen_name=AnimalBattStats');
        const intent = new URL(await post.getAttribute('href')).searchParams;
        const words = intent.get('text');
        assert.ok(words.includes(signs) && words.includes(String(sum)) && words.includes(String(best)));
        assert.ok(words.includes(verdicts[Math.min(4, Math.floor(sum / 140))]));
        await button('share').click();
        const sent = await page.evaluate(() => window.sent);
        assert.ok(sent.text.includes(lines['Never Heard Of It']) && sent.text.includes(signs));
        assert.equal(sent.url, origin + path.split('#')[0] + '#beat-' + sum + '-' + (more ? challenge : plan.first));
        assert.equal(intent.get('url'), FILMS.ar.rare || sent.url.replace(origin, 'https://animalbattlestats.com'));
        if (!more) {
            await page.locator('[data-player-chip].keep').waitFor();
            await button('rank').click();
            const box = page.locator('.ja-join[open]');
            await box.waitFor();
            assert.equal(await box.getAttribute('lang'), 'ar');
            assert.equal(await box.locator('input').first().evaluate(el => getComputedStyle(el).direction), 'ltr');
            assert.ok(await box.locator('[data-join-rank]').isVisible());
            await fits(page, '.ja-join h2, .ja-join button[type=submit]');
            await box.locator('[data-close]').first().click();
        }
    }
    assert.deepEqual(errors, []);
});
