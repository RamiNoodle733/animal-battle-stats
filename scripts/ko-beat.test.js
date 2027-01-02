'use strict';

// Serve the build at its production origin, as in quiet-guest.test.js. Nothing leaves this machine.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { FIRST, beatGame, fill, comparison } = require('../astro/src/lib/ja-beat.mjs');
const copy = require('../data/tongues/small/ko-beat.json');
const { score } = beatGame(copy);
const { LEFT } = require('./page-errors');

const site = 'https://animalbattlestats.com', path = '/ko/could-you-beat-it';
const safari = process.env.BROWSER === 'webkit';
let browser, server, local;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    local = 'http://127.0.0.1:' + server.address().port;
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

async function fits(page, selector) {
    const issues = await page.evaluate(selector => {
        const bad = [];
        for (const node of document.querySelectorAll('html, .screen, .hud, .jb, .jb li, .jb-tags b, .jb h1, .jb .btn, .jb [data-says], .jb [data-stamp], .jb p')) {
            const box = node.getBoundingClientRect();
            if (box.width && (node.scrollWidth > node.clientWidth + 1 || box.left < -1 || box.right > innerWidth + 1)) bad.push(node.outerHTML.slice(0, 70));
        }
        for (const button of document.querySelectorAll('.jb .btn')) {
            if (!button.clientWidth) continue;
            const range = document.createRange(), walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
            const lines = [];
            while (walker.nextNode()) {
                if (!walker.currentNode.textContent.trim()) continue;
                range.selectNodeContents(walker.currentNode);
                lines.push(...range.getClientRects());
            }
            if (!lines.length || lines.some(r => r.bottom <= lines.at(-1).top)) bad.push(button.textContent);
        }
        for (const button of document.querySelectorAll(selector)) {
            const box = button.getBoundingClientRect();
            if (!box.width || box.top < 0 || box.bottom > innerHeight + 1) bad.push(button.textContent);
        }
        return bad;
    }, selector);
    assert.deepEqual(issues, []);
}

for (const [width, height] of [[390, 664], [320, 568]]) test('Korean guest plays twelve animals at ' + width, async t => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: !safari,
        locale: 'ko-KR', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const errors = [];
    await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        localStorage.setItem('abs:lot', '0.5'); // nine in ten report no arrival or game events
        const send = window.fetch.bind(window);
        navigator.sendBeacon = (url, body) => { send(url, { method: 'POST', body, keepalive: true }).catch(() => {}); return true; };
    });
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== site) return route.abort();
        if (url.pathname.startsWith('/api/')) {
            errors.push(url.pathname);
            return route.abort();
        }
        const answer = await fetch(local + url.pathname + url.search, { redirect: 'manual' });
        const headers = Object.fromEntries([...answer.headers].filter(([key]) => !/^(content-(length|encoding)|transfer-encoding)$/.test(key)));
        await route.fulfill({ status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) }).catch(() => {});
    });
    const page = await context.newPage();
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    page.setDefaultTimeout(12000);
    const find = selector => page.locator(selector);
    await page.goto(site + path);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await find('html').evaluate(node => getComputedStyle(node).direction), 'ltr');
    assert.equal(await find('.jb').evaluate(node => getComputedStyle(node).wordBreak), 'keep-all');
    assert.equal(await find('html').getAttribute('lang'), 'ko');
    assert.equal(await find('.brand').getAttribute('href'), '/');
    assert.equal(await find('[data-player-chip], [data-ja-shelf], nav, footer, [data-sheet-toggle]').count(), 0);
    assert.deepEqual(await find('[data-pick]').allTextContents(), [copy.yes, copy.no]);
    assert.ok((await find('[data-pick=yes]').boundingBox()).x < (await find('[data-pick=no]').boundingBox()).x);
    const { pool, counts } = await find('[data-arrival="ko_beat"]').evaluate(el => ({ pool: JSON.parse(el.dataset.pool), counts: JSON.parse(el.dataset.counts) }));
    assert.equal(pool.length, 84);
    const played = [];
    for (const [i, slug] of FIRST.entries()) {
        await find('[data-phase="ask"]').waitFor();
        const animal = pool.find(a => a.s === slug);
        assert.equal(await find('[data-progress]').textContent(), (i + 1) + '/12');
        assert.equal(await find('[data-progress]').getAttribute('dir'), 'ltr');
        assert.equal(await find('[data-name]').textContent(), animal.n);
        assert.equal(await find('[data-kg]').textContent(), fill(copy.kg, { n: animal.kg.toLocaleString('en-US') }));
        assert.equal(await find('[data-kg] bdi').count(), 0);
        assert.ok((await find('[data-you]').boundingBox()).x < (await find('[data-them]').boundingBox()).x);
        await fits(page, '[data-pick]');
        const yes = i % 2 === 0;
        played.push({ animal, yes });
        await find(yes ? '[data-pick=yes]' : '[data-pick=no]').tap();
    }
    await find('[data-stamp]').waitFor();
    const result = score(played);
    const above = comparison(counts.days, result.percent, counts.lang);
    assert.equal(await find('[data-total]').textContent(), String(result.percent));
    assert.equal(await find('.jb-verdict strong').getAttribute('dir'), 'ltr');
    assert.equal(await find('[data-compare]').textContent(), fill(counts.lang === 'ja' ? copy.compare : copy.compare_later, { n: above }));
    assert.equal(await find('[data-rows] li').count(), 12);
    assert.equal(await find('[data-stamp]').textContent(), result.stamp);
    assert.ok((await find('[data-rows] img').first().boundingBox()).x < width / 2);
    const gold = find('.ja-share .btn-gold.xd-x');
    assert.equal(await gold.getAttribute('data-content'), 'ko_beat');
    assert.equal((await gold.textContent()).trim(), copy.post);
    assert.ok((await gold.boundingBox()).x > (await find('[data-again]').boundingBox()).x);
    const params = new URL(await gold.getAttribute('href')).searchParams;
    const { post } = beatGame({ ...copy, share: { ...copy.share, compare: counts.lang === 'ja' ? undefined : copy.share.compare_later } });
    assert.ok(params.get('text').startsWith(post(played, above) + '\n'), params.get('text'));
    assert.ok(params.get('url') === site + path || params.get('text').includes(path));
    assert.equal(await find('[data-follow]').getAttribute('href'), 'https://x.com/intent/follow?screen_name=AnimalBattStats');
    assert.equal((await find('[data-share]').textContent()).trim(), copy.send);
    await fits(page, '[data-again], .xd-x, [data-share]');
    assert.deepEqual(errors, []);
});
