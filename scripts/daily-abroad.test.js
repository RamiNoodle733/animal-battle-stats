'use strict';

// Somebody in Japan opens the daily game from a link on X, plays, and posts the result there. Nothing leaves this machine.
// node --test scripts/daily-abroad.test.js   (BROWSER=webkit for Safari's engine, ORIGIN=… for a page that is already up)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
const PICKS = ['african-lion', 'gray-wolf', 'polar-bear', 'leopard', 'cheetah', 'jaguar', 'moose'];
let server, origin, browser;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, at, { locale = 'ja-JP', width = 390, height = 664, played = false } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale, timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    context.setDefaultTimeout(20000);
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        return url.pathname.startsWith('/api/') ? route.fulfill({ status: 401, json: { success: false } }) : route.continue();
    });
    if (played) await context.addInitScript(([day, picks]) => { try { localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify({ picks, score: 91, startedAt: null })); } catch { /* an empty page */ } }, [tokyo(), PICKS]);
    const page = await context.newPage();
    page.wrong = [];
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    await page.goto(origin + at, { waitUntil: 'load' });
    return page;
}
// The day in Tokyo, where this phone is.
const tokyo = () => Math.floor((Date.now() + 9 * 3600000 - Date.UTC(2026, 11, 22)) / 86400000);

test('the link opens the game itself in Japanese, and a name in kana or kanji finds the animal', async (t) => {
    const page = await open(t, '/ja/extreme-diff');
    await page.locator('[data-play]:not([disabled])').tap();
    const input = page.locator('[data-input]');
    await input.waitFor();
    assert.equal(new URL(page.url()).pathname, '/ja/extreme-diff', 'whoever copies the address shares the Japanese page');
    for (const [typed, name] of [['らいおん', 'アフリカライオン'], ['虎', 'アムールトラ'], ['クマ', 'ホッキョクグマ']]) {
        await input.fill(typed);
        await page.waitForFunction((want) => document.querySelector('[data-list] button, [data-list] li')?.textContent.includes(want), name);
    }
    const seen = await page.locator('[data-extreme]').innerText();
    assert.doesNotMatch(seen, /\b(barely|Type|Send|weight|points?)\b/i);
    assert.deepEqual(page.wrong, []);
});

for (const [width, height] of [[390, 664], [320, 568]]) test(`${width} x ${height}: a finished round goes on X in one tap`, async (t) => {
    const page = await open(t, '/ja/extreme-diff', { width, height, played: true });
    const post = page.locator('.xd-x'), friend = page.locator('[data-share]');
    await post.waitFor();
    const link = new URL(await post.getAttribute('href'));
    assert.equal(link.origin + link.pathname, 'https://x.com/intent/tweet');
    const text = link.searchParams.get('text'), to = link.searchParams.get('url'), game = 'animalbattlestats.com/ja/extreme-diff';
    // The link is the game, or our film on X, and then the game's address is the last line of the words (scripts/post-on-x.js).
    assert.ok(to === 'https://' + game || (/^https:\/\/x\.com\/\w+\/status\/\d+$/.test(to) && text.trimEnd().endsWith('\n' + game)), `${to}\n${text}`);
    const score = await page.locator('[data-total]').textContent();
    assert.ok(text.includes(`7回答えて${score}点`), text);
    assert.ok(text.includes(`${tokyo() + 1}日目`), text);
    assert.doesNotMatch(text, /ライオン|オオカミ|ヒョウ/, 'it gives an answer away');
    assert.equal(await post.getAttribute('target'), '_blank');
    const [one, other] = [await post.boundingBox(), await friend.boundingBox()];
    assert.ok(Math.abs(one.y - other.y) < 2 && one.x + one.width <= other.x && one.height >= 44 && other.height >= 44, JSON.stringify([one, other]));
    assert.ok(one.y + one.height < height - 50, 'the button is not on the first screen');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width);
    assert.deepEqual(page.wrong, []);
});

test('the address chooses the language, and only Japanese has the button for X', async (t) => {
    const german = await open(t, '/de/extreme-diff', { locale: 'en-US', played: true });
    await german.locator('[data-share]').waitFor();
    assert.match(await german.locator('[data-again]').innerText(), /[a-zäöü]/i);
    assert.equal(await german.locator('[data-extreme]').getAttribute('lang'), 'de');
    assert.equal(await german.locator('.xd-x').count(), 0);
    const list = await open(t, '/ja');
    const door = await list.locator('.fq-door').boundingBox();
    assert.ok(door.y + door.height < 560, 'the way to the game is not on the first screen of /ja');
    await list.locator('.fq-door').tap();
    await list.waitForURL('**/ja/extreme-diff');
});
