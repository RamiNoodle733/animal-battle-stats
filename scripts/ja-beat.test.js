'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { FIRST, bravest, post } = require('../astro/src/lib/ja-beat.mjs');
const { POLL } = require('../astro/src/lib/beat.mjs');
const { LEFT } = require('./page-errors');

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
after(async () => { await browser?.close(); server?.close(); });

// YouGov's page has the whole number for these. The line names the strongest animal somebody picked, and stays away if it's another one.
const sourced = ['goose', 'gorilla', 'african-elephant', 'african-lion', 'grizzly-bear'];
const pollFor = played => {
    const asked = bravest(played).find(a => a.poll);
    return asked && sourced.includes(asked.s) ? `アメリカ人の${asked.poll.percent}%が「素手で${asked.poll.name}に勝てる」と回答。（YouGov、2021年）` : null;
};

async function fits(page, playing) {
    const issues = await page.evaluate(play => {
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth || document.querySelector('.screen').scrollWidth > innerWidth + 1) problems.push('page');
        const selector = '.hud, .jb .btn, .jb h1, .jb-tags b, .jb [data-says], .jb p, .jb-note, .jb [data-poll], .jb li, .jb .phrase, .jb [data-stamp], .jb-verdict strong';
        for (const node of document.querySelectorAll(selector)) {
            const r = node.getBoundingClientRect();
            if (!r.width) continue;
            if (r.left < -1 || r.right > innerWidth + 1 || (play && node.closest('[data-play]') && (r.top < -1 || r.bottom > innerHeight + 1)) ||
                // The speech bubble's tail hangs out below.
                node.scrollWidth > node.clientWidth + 2 || (!node.matches('[data-says]') && node.scrollHeight > node.clientHeight + 2)) problems.push(node.outerHTML.slice(0, 90));
        }
        if (play) {
            const stage = document.querySelector('.jb-stage').getBoundingClientRect();
            for (const node of document.querySelectorAll('[data-you], [data-them], [data-says]')) {
                // The two figures can still be entering. Check their resting boxes.
                const top = node.offsetTop, left = node.offsetLeft;
                if (!node.offsetHeight || !node.offsetWidth || top < -1 || left < -1 ||
                    top + node.offsetHeight > stage.height || left + node.offsetWidth > stage.width) problems.push(node.tagName);
            }
        }
        return problems;
    }, playing);
    assert.deepEqual(issues, []);
}

for (const [width, height] of [[390, 664], [390, 844], [320, 568], [360, 560]]) test('勝てる気がする。 ' + width + '×' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: height === 664 ? 'no-preference' : 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    let reads = 0;
    const full = height === 664 || height === 568;
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/tally' && route.request().method() === 'GET') {
            reads++;
            if (url.search !== '?beat') errors.push('asks for more than its own numbers: ' + url.search);
            if (height === 844) return route.fulfill({ status: 503 });
            return route.fulfill({ json: { days: full ? { a: { ja_beat_p40: 44, ja_beat_p50: 4 }, b: { ja_beat_p0: 4, ja_beat_p100: 8 } } : {} } });
        }
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        document.addEventListener('click', event => {
            const link = event.target.closest('.xd-x');
            if (link) { event.preventDefault(); window.intent = link.href; }
        });
    });
    await page.goto(origin + '/ja/could-you-beat-it');
    const find = s => page.locator(s);
    const pool = await find('[data-ja-beat]').evaluate(node => JSON.parse(node.dataset.pool));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await find('[data-you]').getAttribute('src'), '/images/human/human.svg');
    assert.deepEqual(await find('[data-pick]').allTextContents(), ['勝てる気がする', '無理']);
    for (const lap of [0, 1]) {
        const played = [];
        for (let i = 0; i < 12; i++) {
            await find('[data-ja-beat][data-phase="ask"]').waitFor();
            assert.equal(await find('[data-progress]').textContent(), i + 1 + '/12');
            const name = await find('[data-name]').textContent();
            const animal = pool.find(a => a.n === name);
            assert.ok(animal && !played.some(r => r.animal.s === animal.s));
            if (!lap) assert.equal(animal.s, FIRST[i]);
            else assert.ok(!FIRST.includes(animal.s));
            await find('[data-photo] img').evaluate(img => img.decode());
            await fits(page, true);
            const yes = Boolean(lap) || [0, 5, 9, 11].includes(i);
            played.push({ animal, yes });
            const button = find(yes ? '[data-pick="yes"]' : '[data-pick="no"]');
            const before = await find('[data-says]').textContent();
            await button.tap();
            assert.equal(await find('[data-ja-beat]').getAttribute('data-phase'), 'reply');
            assert.notEqual(await find('[data-says]').textContent(), before);
            if (!i) await button.evaluate(el => el.click()); // a second tap must not skip the next animal
            if (i < 9) assert.equal(reads, lap); // asked at the tenth answer, once a visit
        }
        await find('[data-again]').waitFor();
        await find('[data-stamp]').waitFor();
        await find('[data-stamp]').evaluate(seal => Promise.all(seal.getAnimations().map(a => a.finished)));
        const hard = played.filter(r => r.animal.wins < 50);
        const over = hard.filter(r => r.yes);
        const percent = Math.round(100 * over.length / hard.length);
        assert.equal(await find('[data-total]').textContent(), String(percent));
        assert.equal(await find('[data-count]').textContent(), '勝てない' + hard.length + '匹のうち、' + over.length + '匹に勝てる気がしていました。');
        const rows = find('[data-rows] li');
        assert.equal(await rows.count(), 12);
        assert.deepEqual(await find('[data-rows] li:has(small) b').allTextContents(), over.map(r => r.animal.n));
        const sorted = [...over, ...played.filter(r => !over.includes(r))];
        assert.deepEqual(await rows.locator('b').allTextContents(), sorted.map(r => r.animal.n));
        assert.deepEqual(await rows.locator('strong').allTextContents(), sorted.map(r => '100回戦って' + r.animal.wins + '勝'));
        assert.deepEqual(await rows.locator('span').allTextContents(), sorted.map(r => r.yes ? '勝てる気がする' : '無理'));
        await rows.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
        const line = pollFor(played);
        if (full) {
            await find('[data-compare]').waitFor();
            assert.equal(await find('[data-compare]').textContent(), 'あなたより過信している人は、100人中' + (lap ? 0 : 20) + '人。');
            assert.ok(await find('[data-poll]').isHidden());
        } else if (line) {
            await find('[data-poll]').waitFor();
            assert.equal(await find('[data-poll]').textContent(), line);
            if (!lap) assert.equal(line, 'アメリカ人の8%が「素手でゾウに勝てる」と回答。（YouGov、2021年）');
            assert.equal(await find('[data-poll]').getAttribute('href'), POLL.link);
            assert.ok(await find('[data-compare]').isHidden());
        } else for (const part of ['[data-compare]', '[data-poll]']) assert.ok(await find(part).isHidden());
        assert.equal(reads, 1);
        await fits(page, false);
        const link = find('.ja-share .xd-x');
        assert.equal((await link.innerText()).trim(), 'ポスト'); // Safari's engine ends it with a new line
        assert.equal(await link.locator('svg').count(), 1);
        await link.tap();
        const intent = new URL(await page.evaluate(() => window.intent));
        assert.equal(intent.origin, 'https://x.com');
        assert.ok(intent.searchParams.get('text').startsWith(post(played) + '\n'));
        assert.ok(intent.searchParams.get('url').endsWith('/ja/could-you-beat-it') || intent.searchParams.get('text').includes('/ja/could-you-beat-it'));
        await find('[data-share]').tap();
        assert.deepEqual(await page.evaluate(() => window.sent), { text: post(played), url: page.url() });
        if (!lap) await find('[data-again]').tap();
    }
    assert.deepEqual(errors, []);
});

test('勝てる気がする。: an answer that comes after the next round has begun says nothing there', async t => {
    const context = await browser.newContext({
        viewport: { width: 390, height: 664 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true, isMobile: !safari, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    let answer;
    await context.route('**/api/**', route => new URL(route.request().url()).search === '?beat'
        ? new Promise(done => { answer = () => route.fulfill({ json: { days: {} } }).then(done, done); })
        : route.fulfill({ json: { success: true, data: { user: null } } }));
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(origin + '/ja/could-you-beat-it');
    for (let i = 0; i < 12; i++) {
        await page.locator('[data-ja-beat][data-phase="ask"]').waitFor();
        await page.locator('[data-pick="yes"]').click();
    }
    await page.locator('[data-again]').click();
    await page.locator('[data-ja-beat][data-phase="ask"]').waitFor();
    await answer();
    await page.waitForTimeout(300);
    assert.deepEqual(await page.locator('[data-compare], [data-poll]').evaluateAll(lines => lines.map(line => line.hidden)), [true, true]);
});
