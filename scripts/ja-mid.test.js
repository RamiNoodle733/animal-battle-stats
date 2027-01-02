'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const copy = require('../data/tongues/small/ja-mid.json');
const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        assert.ok(require('node:fs').existsSync('dist/ja/most-mid.html'), 'Build the Japanese page first');
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(page, opening) {
    const issues = await page.evaluate(first => {
        const faults = [];
        const hud = document.querySelector('.hud').getBoundingClientRect();
        const paper = document.querySelector('.jm article').getBoundingClientRect();
        if (document.documentElement.scrollWidth > innerWidth || document.querySelector('.screen').scrollWidth > innerWidth + 1) faults.push('page');
        for (const node of document.querySelectorAll('.jm :is(h1, h2, h3, .btn, input, .jm-stage, .jm-winner, strong, label, .phrase, article, article > *, [data-stamp]), [data-ja-shelf] a')) {
            const r = node.getBoundingClientRect();
            if (!r.width) continue;
            const visible = first ? node.closest('[data-intro], .jm-ask') : node.closest('article');
            if (r.left < -1 || r.right > innerWidth + 1 || (visible && (r.top < hud.bottom - 1 || r.bottom > innerHeight + 1)) ||
                (node.closest('article') && (r.left < paper.left - 1 || r.right > paper.right + 1 || r.bottom > paper.bottom + 1)) ||
                // Big letters reach over their own line. Only a box that cuts them off hides something.
                node.scrollWidth > node.clientWidth + 2 ||
                (getComputedStyle(node).overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 2)) faults.push(node.outerHTML.slice(0, 90));
        }
        return faults;
    }, opening);
    assert.deepEqual(issues, []);
}

test('a tap shares the certificate JPEG or the original text and URL without file support', async t => {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, locale: 'ja-JP', hasTouch: true,
        isMobile: !safari, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, data: { user: null } } });
        return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.addInitScript(() => {
        window.shares = [];
        Object.defineProperty(navigator, 'share', { value: async data => { window.shares.push(data); } });
        Object.defineProperty(navigator, 'canShare', {
            configurable: true, value: data => Object.keys(data).length === 1 && data.files?.length === 1
        });
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        window.drawn = [];
        CanvasRenderingContext2D.prototype.drawImage = function (image, x, y, w, h) {
            window.drawn.push({ src: image.src, middle: (x + w / 2) / 900 });
            return drawImage.call(this, image, x, y, w, h);
        };
        // Wait for encoding without a fixed delay or an extra share tap.
        const toBlob = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
            return toBlob.call(this, blob => {
                done(blob);
                if (this.width === 900 && this.height === 1200) window.encoded = true;
            }, type, quality);
        };
    });
    const url = origin + '/ja/most-mid?animal=capybara';
    await page.goto(url);
    await page.waitForFunction(() => window.encoded);
    const share = page.locator('.jm [data-share]');
    await share.tap();
    const image = await page.evaluate(async () => {
        const [{ files, text, url }] = window.shares;
        const [file] = files;
        const src = URL.createObjectURL(file);
        try {
            const img = new Image();
            await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = src; });
            return {
                count: files.length, name: file.name, type: file.type, size: file.size,
                header: [...new Uint8Array(await file.slice(0, 3).arrayBuffer())],
                width: img.naturalWidth, height: img.naturalHeight, text, url
            };
        } finally { URL.revokeObjectURL(src); }
    });
    assert.equal(image.count, 1);
    assert.equal(image.name, 'heikindo.jpg');
    assert.equal(image.type, 'image/jpeg');
    assert.deepEqual(image.header, [255, 216, 255]);
    assert.deepEqual([image.width, image.height], [900, 1200]);
    assert.ok(image.size >= 60 * 1024 && image.size <= 600 * 1024, image.size + ' bytes');
    assert.ok(image.text.endsWith('\n' + url));
    assert.equal(image.url, undefined);
    // The photo stands where it stands on the page, beside the seal and not under it.
    const [shown, drawn] = await page.evaluate(() => {
        const paper = document.querySelector('.jm article').getBoundingClientRect(), photo = document.querySelector('.jm [data-photo]');
        const box = photo.getBoundingClientRect();
        return [(box.left + box.width / 2 - paper.left) / paper.width, window.drawn.find(one => one.src === photo.src).middle];
    });
    assert.ok(Math.abs(shown - drawn) < .01, shown + ' on the page, ' + drawn + ' in the picture');
    assert.equal(await page.locator('.jm canvas').count(), 0);
    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
    await share.tap();
    assert.equal(await page.evaluate(() => window.shares.length), 2);
    assert.deepEqual(await page.evaluate(() => window.shares[1]), { text: image.text.slice(0, -url.length - 1), url });
});

for (const [width, height] of [[390, 664], [390, 844], [320, 568], [360, 560]]) test(copy.title + ' ' + width + '×' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: height === 664 ? 'no-preference' : 'reduce', serviceWorkers: 'block'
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
        if (url.pathname === '/api/tally' && route.request().method() === 'GET') errors.push('asked for counts');
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        Object.defineProperty(navigator, 'canShare', { value: undefined });
        document.addEventListener('click', event => {
            const link = event.target.closest('.xd-x');
            if (link) { event.preventDefault(); window.intent = link.href; }
        });
    });
    const url = origin + '/ja/most-mid';
    const find = s => page.locator('.jm ' + s);
    const input = find('input');
    async function result(slug, record) {
        await find('article[data-animal="' + slug + '"] [data-stamp]').waitFor();
        await find('[data-photo]').evaluate(img => img.decode());
        await find('article').evaluate(async node => {
            await Promise.all(node.getAnimations({ subtree: true }).map(a => a.finished));
            for (const el of [node, node.querySelector('[data-stamp]')]) {
                const img = new Image();
                img.src = getComputedStyle(el).backgroundImage.split('"')[1];
                await img.decode();
            }
        });
        if (record) assert.equal(await find('[data-record]').textContent(), record);
        await fits(page, false);
    }
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    await find('.jm-winner').evaluate(img => img.decode());
    assert.ok(await find('article').isHidden());
    assert.ok(await input.isVisible());
    assert.equal(await find('[data-quick] button:visible').count(), 3);
    await fits(page, true);
    await input.fill('かぴばら');
    const pick = find('#jm-list button').first();
    await pick.locator('img').evaluate(img => img.decode());
    assert.equal(await pick.textContent(), 'カピバラ');
    await pick.tap();
    await result('capybara', '181勝162敗1分');
    assert.equal(await find('[data-total]').textContent(), '94');
    assert.ok(await find('[data-later]').isHidden());
    await find('.xd-x').tap();
    const intent = new URL(await page.evaluate(() => window.intent));
    assert.equal(intent.hostname, 'x.com');
    assert.match(intent.searchParams.get('text'), /カピバラ.*94%.*\n181勝162敗1分/);
    assert.ok([...intent.searchParams.values()].some(value => value.includes('/ja/most-mid?animal=capybara')));
    await find('[data-share]').tap();
    assert.equal(await page.evaluate(() => window.sent.url), url + '?animal=capybara');
    await find('[data-again]').tap();
    assert.equal(await input.inputValue(), '');
    assert.ok(await input.evaluate(el => el === document.activeElement));
    await input.fill('柴犬');
    await input.press('Enter');
    await result('shiba-inu', '165勝179敗1分');
    assert.ok(await find('[data-later]').isVisible());
    assert.match(await find('[data-rank]').textContent(), /346種中179位/);
    await page.goto(url + '?animal=koala');
    await result('koala', '124勝220敗');
    await find('[data-quick] [data-pick="house-cat"]').tap();
    await result('house-cat', '128勝216敗');
    assert.ok(await find('article').evaluate(node => node.getBoundingClientRect().bottom <= document.querySelector('.jm-ask').getBoundingClientRect().top));
    await input.fill('あるぱか');
    await input.press('Enter');
    await result('alpaca', '172勝172敗');
    assert.equal(await find('[data-total]').textContent(), '100');
    await find('.jm-table [data-pick="mosquito"]').tap();
    await result('mosquito', '0勝344敗');
    await page.goto(url + '?animal=belgian-malinois');
    await result('belgian-malinois');
    await page.goto(url + '?animal=wild-boar');
    await find('[data-quick]').waitFor();
    assert.ok(await find('article').isHidden());
    assert.deepEqual(errors, []);
});
