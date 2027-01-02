'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const { FIRST, roundOf } = require('../astro/src/lib/zoom.mjs');
const { unhide } = require('../astro/src/lib/again.mjs');
const { names } = require('../data/tongues/ja.json');
const opening = roundOf(FIRST, require('../data/zoom.json')).map(p => unhide(p.id));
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

async function fits(page, selector, visible = true) {
    const problems = await page.evaluate(({ selector, visible }) => {
        const errors = [];
        if (document.documentElement.scrollWidth > innerWidth || document.querySelector('.screen').scrollWidth > innerWidth) errors.push('page');
        for (const node of document.querySelectorAll(selector)) {
            const r = node.getBoundingClientRect();
            if (!r.width) continue;
            if (r.left < -1 || r.right > innerWidth + 1 || (visible && (r.top < -1 || r.bottom > innerHeight + 1))
                || node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 2) errors.push(node.outerHTML.slice(0, 100));
        }
        return errors;
    }, { selector, visible });
    assert.deepEqual(problems, [], selector);
}

async function compose(input) {
    await input.focus();
    const result = await input.evaluate(el => {
        const enter = fields => {
            const key = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...fields });
            if (fields.keyCode) Object.defineProperty(key, 'keyCode', { value: fields.keyCode });
            return !el.dispatchEvent(key);
        };
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        el.value = '牛蛙';
        el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: el.value }));
        const active = enter({ isComposing: true });
        el.form.requestSubmit();
        el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: el.value }));
        const justAfter = enter({});
        el.form.requestSubmit();
        return [active, justAfter, enter({ keyCode: 229 })];
    });
    assert.deepEqual(result, [true, true, true]);
    await input.page().waitForTimeout(80);
    assert.equal(await input.page().locator('[data-zoom]').getAttribute('data-phase'), 'ask');
    assert.equal(await input.inputValue(), '牛蛙');
}

async function shelf(page, here) {
    const nav = page.locator('[data-ja-shelf]');
    await nav.scrollIntoViewIfNeeded();
    const links = await nav.locator('a').evaluateAll(nodes => nodes.map(a => a.pathname));
    const expected = ['/ja/extreme-diff', '/ja/most-mid', '/ja/one-ton', '/ja/could-you-beat-it', '/ja/how-many-men', '/ja/wrong-size', '/ja/rare-spawn', '/ja/guess-the-animal'];
    assert.deepEqual(links, expected.filter(path => path !== here));
    assert.equal(await nav.locator('h2').textContent(), 'ほかのゲーム');
    await nav.locator('img').evaluateAll(nodes => Promise.all(nodes.map(img => img.decode())));
    await fits(page, '[data-ja-shelf] a, [data-ja-shelf] small, [data-ja-shelf] b', false);
}

async function end(page, path, again, send) {
    const post = page.locator('[data-end] .xd-x');
    await post.waitFor();
    assert.equal((await post.innerText()).trim(), 'ポスト'); // Safari's engine ends it with a new line
    assert.ok(await post.locator('svg').count());
    const params = new URL(await post.getAttribute('href')).searchParams;
    assert.ok(params.get('url').endsWith(path) || params.get('text').includes('animalbattlestats.com' + path));
    assert.equal(await page.locator(again).innerText(), 'もう一回');
    assert.equal(await page.locator(send).innerText(), '友だちに送る');
    await fits(page, again + ', ' + send + ', [data-end] .xd-x, [data-total]');
    const other = await page.locator(send).boundingBox();
    const x = await post.boundingBox();
    assert.ok(x.x + x.width <= other.x && Math.abs(other.y - x.y) < 2);
    await page.locator(send).click();
    await page.waitForFunction(() => window.copied);
    const url = await page.evaluate(() => window.copied.match(/https?:\/\/\S+/)[0]);
    assert.equal(new URL(url).pathname, path);
    assert.match(new URL(url).hash, /^#beat-\d+-[a-z0-9]+$/);
    await shelf(page, path);
    return { url, words: params.get('text') };
}

for (const [width, height] of [[390, 664], [390, 844], [320, 568], [360, 560]]) test('サイズ感。and 近すぎ。 ' + width + '×' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, hasTouch: true, isMobile: !safari, locale: 'ja-JP', reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null, google: true, roblox: true } } });
    });
    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copied = text; } } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    page.setDefaultTimeout(15000);
    const size = '/ja/wrong-size', zoom = '/ja/guess-the-animal';
    await page.goto(origin + size);
    await page.locator('[data-wrong-size][data-phase="ask"]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    assert.equal(await page.locator('[data-units]').innerText(), '175cm');
    for (let n = 0; n < 5; n++) {
        assert.equal(await page.locator('[data-count]').innerText(), '5問中' + (n + 1) + '問目');
        await fits(page, '.ws header, .ws h2, .ws-tag, [data-submit], [data-hint]');
        const stage = await page.locator('[data-stage]').boundingBox();
        const x = stage.x + stage.width / 2, y = stage.y + stage.height / 2;
        const animal = page.locator('[data-animal]');
        const before = await animal.evaluate(el => el.style.transform);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + (n === 1 || n === 4 ? -72 : 72), { steps: 6 });
        await page.mouse.up();
        await page.waitForFunction(old => document.querySelector('[data-animal]').style.transform !== old, before);
        await page.locator('[data-submit]').click();
        await page.locator('[data-wrong-size][data-phase="answer"]').waitFor();
        assert.match(await page.locator('[data-title]').innerText(), /\d(?:cm|mm|m)/);
        await fits(page, '.ws header, .ws h2, [data-hint], [data-next]');
        await page.locator('[data-next]').click();
    }
    const first = await end(page, size, '[data-again]', '[data-send]');
    assert.ok(first.words.startsWith('サイズ感。 '));
    assert.equal(await page.locator('[data-save]').isEnabled(), true);
    await page.locator('[data-ja-shelf] a[href="/ja/guess-the-animal"]').click();
    await page.locator('[data-zoom][data-phase="ask"]').waitFor();
    const input = page.locator('#zm-input');
    const selected = page.locator('#zm-list [aria-selected="true"]');
    for (const [i, slug] of opening.entries()) {
        await fits(page, '.zm-head, [data-look], [data-tell], [data-panic], #zm-input');
        if (!i) {
            await input.fill('きりん');
            assert.equal(await selected.getAttribute('data-slug'), 'giraffe');
            await input.press('Enter');
            await page.locator('[data-zoom][data-phase="ask"] [data-look]:has-text("6段階中2段階目")').waitFor();
            await compose(input);
        } else await input.fill(i === 4 ? 'レオパ' : names[slug].name);
        assert.equal(await selected.getAttribute('data-slug'), slug);
        await fits(page, '#zm-input, #zm-list li', false);
        await input.press('Enter');
        await page.locator('[data-zoom][data-phase="found"]').waitFor();
        assert.equal(await page.locator('[data-name]').innerText(), names[slug].name);
        await page.locator('[data-credit]:not(:empty)').waitFor();
        assert.match(await page.locator('[data-credit]').innerText(), /^写真：.+（トリミング）$/);
        await fits(page, '.zm-found h2, [data-next], .zm-two .btn');
        await page.locator('[data-next]').click();
    }
    const second = await end(page, zoom, '[data-more]', '[data-share]');
    assert.ok(second.words.startsWith('近すぎ。 480点（500点満点）'));
    for (const slug of opening) assert.ok(!second.words.includes(names[slug].name));
    for (const { url } of [first, second]) {
        await page.evaluate(() => localStorage.clear());
        await page.goto(url);
        await page.locator('[data-dare]:visible').waitFor();
        assert.match(await page.locator('[data-dare]').innerText(), /友だち/);
        await fits(page, '[data-dare], [data-submit], #zm-input');
    }
    for (const here of ['/ja', '/ja/rare-spawn', '/ja/extreme-diff']) {
        await page.goto(origin + here);
        await shelf(page, here);
        if (here === '/ja') await fits(page, '.fq-list :is(b, small)', false);
    }
    assert.deepEqual(errors, []);
});

// Here the local pages stand under the real address, because only there something is counted.
test('every Japanese game counts its visit, its own steps and a tap on the shelf', async t => {
    if (process.env.ORIGIN) return t.skip('needs the local pages');
    const live = 'https://animalbattlestats.com', sent = [];
    const context = await browser.newContext({
        viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: !safari, locale: 'ja-JP', reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(async () => { await context.unrouteAll({ behavior: 'ignoreErrors' }); await context.close(); });
    await context.exposeFunction('told', name => { sent.push(name); });
    await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, name) => { window.told(String(name)); return true; } });
        document.addEventListener('click', event => { if (event.target.closest?.('[data-ja-shelf]')) event.preventDefault(); });
    });
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== live) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.fulfill({ response: await route.fetch({ url: origin + url.pathname + url.search }) });
    });
    const beat = async page => {
        for (let i = 0; i < 12; i++) {
            await page.locator('[data-ja-beat][data-phase="ask"]').waitFor();
            await page.locator('[data-pick="no"]').click();
        }
    };
    const size = async page => {
        await page.locator('[data-wrong-size][data-phase="ask"]').waitFor();
        const stage = await page.locator('[data-stage]').boundingBox();
        const x = stage.x + stage.width / 2, y = stage.y + stage.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 72, { steps: 6 });
        await page.mouse.up();
        await page.locator('[data-submit]').click();
    };
    const zoom = async page => {
        await page.locator('[data-zoom][data-phase="ask"]').waitFor();
        await page.locator('#zm-input').fill('きりん');
        await page.locator('#zm-input').press('Enter');
    };
    const men = async page => {
        await page.locator('[data-pick]').first().click();
        await page.locator('form .btn-gold').click();
    };
    for (const [path, names, play] of [
        ['could-you-beat-it', ['came_ja_beat', 'ja_beat_finish ja_hand_000', 'ja_beat_p0', 'ja_beat_start'], beat], // (twelve times no)
        ['most-mid', ['came_ja_mid', 'ja_mid_start', 'ja_mid_more'], async page => {
            for (const slug of ['capybara', 'koala']) {
                await page.locator('[data-quick] [data-pick="' + slug + '"]').click();
                await page.locator('article[data-animal="' + slug + '"]').waitFor();
            }
        }],
        ['how-many-men', ['came_ja_men', 'ja_men_start'], men],
        ['wrong-size', ['came_ja_size', 'size_start_ja'], size],
        ['guess-the-animal', ['came_ja_zoom', 'zoom_start_ja'], zoom],
        ['rare-spawn', ['came_ja_rare'], () => {}]
    ]) {
        sent.length = 0;
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        await page.goto(live + '/ja/' + path);
        await play(page);
        await page.locator('[data-ja-shelf] a').first().evaluate(link => link.click());
        const all = [...names, 'ja_shelf'].sort(), ours = () => sent.filter(name => /(?:^|_)ja(?:_|$)/.test(name)).sort();
        for (let i = 0; i < 50 && ours().length < all.length; i++) await page.waitForTimeout(100);
        assert.deepEqual(ours(), all, path);
        await page.close();
    }
});
