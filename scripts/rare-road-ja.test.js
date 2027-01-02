'use strict';

// After the static build. Keep X, the account and all counters local to the test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { questionsOn, roundOf } = require('../astro/src/lib/rare-day.mjs');
const { milesOf, stepOf } = require('../astro/src/lib/rare-road.mjs');
const { plan, verdicts } = require('../data/rare/abroad/ja/game.json');
const ladders = require('../data/rare/abroad/ja/ladders.json');
const near = require('../data/rare/abroad/ja/near.json');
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

// Synthetic Enter does not trigger a native submit. Check cancellation as well as
// attempting a real implicit submit while the composition is still active.
async function compose(input, name) {
    await input.focus();
    const ignored = await input.evaluate((el, value) => {
        const enter = options => !el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...options }));
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        el.value = value;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: value }));
        el.form.requestSubmit();
        const active = enter({ isComposing: true });
        el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: value }));
        return [active, enter({})];
    }, name);
    assert.deepEqual(ignored, [true, true]);
    await input.page().waitForTimeout(75);
    assert.ok(await input.evaluate(el => {
        const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        Object.defineProperty(key, 'keyCode', { value: 229 });
        return !el.dispatchEvent(key);
    }));
    assert.equal(await input.inputValue(), name);
    assert.equal(await input.page().locator('[data-rare]').getAttribute('data-phase'), 'ask');
}

for (const [width, height] of sizes) test('初耳アニマル ' + width + '×' + height, async t => {
    const context = await browser.newContext({
        viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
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
        return route.fulfill({ json: { success: true, data: { user: null, google: true, roblox: true } } });
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async item => { window.sent = item; } });
    });
    await page.clock.setFixedTime(new Date(dayStart(plan.first) + 12 * 3600000));
    const button = key => page.locator('[data-' + key + ']');
    for (const more of [false, true]) {
        const challenge = 'mk7m2x';
        const path = '/ja/rare-spawn' + (more ? '/unlimited#beat-123-' + challenge : '');
        const ids = more ? roundOf(challenge, plan) : questionsOn(plan.first, plan);
        const used = new Set();
        let sum = 0, signs = '', told = null;
        await page.goto(origin + path);
        await page.locator(more ? '[data-dare]:visible' : '[data-number]:not(:empty)').waitFor();
        assert.equal(await button('play').textContent(), '出発');
        await fits(page, '.rr-start h1, [data-play]', true);
        await button('play').click();
        const input = button('text');
        let best = 0;
        for (const [i, id] of ids.entries()) {
            // Another of its names: both are on the card, a row each.
            const other = !more && id === 'frog';
            const [name, looks] = other ? ['アメフクラガエル', 1117] : ladders[id].find(([word]) => !used.has(word));
            used.add(name);
            const distance = milesOf(looks);
            sum += distance;
            best = Math.max(best, distance);
            signs += squares[stepOf(distance).id];
            await fits(page, '[data-text], .rs-box button, .rs-ask h2', true);
            if (more && i === 2) {
                // Nobody knows it, so nothing moves. At the end it stands in the reply under our film.
                await input.fill('ナイハズノドウブツ');
                await input.press('Enter');
                await page.waitForFunction(() => document.querySelector('[data-says]').textContent);
            }
            // An animal we know and the question doesn't want: it hears what that animal is, in one line.
            const part = id.split('+').find(one => near[one]);
            if (part && !told) {
                told = Object.entries(near[part]).sort((a, b) => b[1].length - a[1].length)[0];
                await input.fill(told[0]);
                await input.press('Enter');
                await page.waitForFunction(line => document.querySelector('[data-says]').textContent === line, told[1]);
                await fits(page, '[data-text], .rs-box button, .rs-ask h2, [data-says]', true);
            }
            if (!i) await compose(input, name);
            else await input.fill(name);
            if (i === 1) await page.locator('.rs-box button').click();
            else await input.press('Enter');
            await button('result').waitFor();
            assert.equal(await button('name').textContent(), name + (other ? '\n（フクラガエル）' : ''));
            if (other) assert.equal(await button('name').evaluate(node => Math.round(node.offsetHeight / parseFloat(getComputedStyle(node).fontSize))), 2);
            assert.equal(await button('points').textContent(), '+' + distance + 'km');
            await fits(page, '[data-next], [data-result] b, [data-signs] li:not([hidden]) b', true);
            await button('next').click();
        }
        await page.locator('.rr-end .xd-x').waitFor();
        await fits(page, '[data-share], [data-more], .rr-end .xd-x, [data-stops] b');
        assert.equal(await button('total').textContent(), String(sum));
        assert.equal(await button('unit').textContent(), 'km');
        assert.equal(await page.locator('[data-stops] li').count(), 7);
        const post = page.locator('.rr-end .xd-x');
        assert.equal(await post.textContent(), '結果をポスト');
        // A result is passed on only when the button is seen: it stands beside the next round, not under it.
        const [next, pass] = await Promise.all([button('more').boundingBox(), post.boundingBox()]);
        assert.ok(Math.abs(next.y - pass.y) < 2 && pass.x > next.x);
        const missing = page.locator('.rr-end [data-missing]');
        assert.equal(await missing.isVisible(), more, 'only after a name we don\u2019t have');
        if (more) {
            await fits(page, '.rr-missing a, .rr-missing small');
            assert.equal((await missing.locator('a').textContent()).trim(), '「ナイハズノドウブツ」がいない！');
            const reply = new URL(await missing.locator('a').getAttribute('href'));
            assert.match(reply.searchParams.get('in_reply_to'), /^\d{19}$/);
            assert.equal(reply.searchParams.get('text'), '「ナイハズノドウブツ」がいない！ #初耳アニマル');
        }
        const follow = page.locator('.rr-end [data-follow]');
        assert.equal(await follow.getAttribute('href'), 'https://x.com/intent/follow?screen_name=A2_OZOLL');
        assert.ok((await follow.boundingBox()).height >= 44);
        assert.equal(await post.locator('svg').count(), 1);
        const intent = new URL(await post.getAttribute('href'));
        assert.equal(intent.origin + intent.pathname, 'https://x.com/intent/tweet');
        const words = intent.searchParams.get('text');
        assert.ok(words.startsWith(more ? '#初耳アニマル：' : '#初耳アニマル 1日目：'));
        assert.ok(words.includes(sum + 'km走った（最長700km）\n' + signs + '\n'));
        assert.ok(words.includes('\n' + verdicts[Math.min(4, Math.floor(sum / 140))]));
        const rare = /しか読まれてない|一度も読まれてない|記事もない/.test(words);
        assert.equal(rare, best >= 90, 'show rarity without naming an answer on a replay');
        await button('share').click();
        const sent = await page.evaluate(() => window.sent);
        assert.ok(sent.text.startsWith('初耳アニマル') && sent.text.includes(signs));
        assert.equal(sent.url, origin + path.split('#')[0] + '#beat-' + sum + '-' + (more ? challenge : plan.first));
        const native = new URL(sent.url);
        const game = 'https://animalbattlestats.com' + native.pathname + native.hash;
        const { FILMS } = require('../data/films-on-x.mjs');
        const quoted = Boolean(FILMS.rare);
        if (quoted) assert.equal(intent.searchParams.get('url'), FILMS.rare);
        if (!quoted) assert.equal(intent.searchParams.get('url'), game);
        assert.deepEqual([...intent.searchParams.keys()].sort(), ['text', 'url']);
        assert.equal(intent.hash, '');
        const top = await button('top').isVisible() ? await button('top').textContent() : '';
        if (top) assert.match(top, /^今のところ上位\d+%$/);
        const detail = rare ? words.split('\n')[top ? 3 : 2] : '';
        if (rare) assert.match(detail, /^(?:ウィキペディアに記事もない|11月にウィキペディアで(?:一度も読まれてない|[1-9]\d{0,2}(?:,\d{3})*回しか読まれてない))動物の名前、知ってた。$/);
        const result = (more ? '#初耳アニマル' : '#初耳アニマル 1日目') + '：車が' + sum + 'km走った（最長700km）\n' + signs + '\n' + (top ? top + '\n' : '') + (rare ? detail + '\n' : '') + verdicts[Math.min(4, Math.floor(sum / 140))];
        assert.equal(words, result + (quoted ? '\n' + game : '') + '\n');
    }
    assert.deepEqual(errors, []);
});

test('a name it doesn’t have may be an animal by its sound: in Latin, in English or spelled another way', async t => {
    const context = await browser.newContext({
        viewport: { width: 320, height: 568 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], sounds = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.pathname.includes('/ja/sound/')) sounds.push(url.pathname);
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.clock.setFixedTime(new Date(dayStart(plan.first) + 12 * 3600000));
    await page.goto(origin + '/ja/rare-spawn');
    await page.locator('[data-number]:not(:empty)').waitFor();
    await page.locator('[data-play]').click();
    const input = page.locator('[data-text]'), says = page.locator('[data-says]'), name = page.locator('[data-name]');
    const send = async typed => { await input.fill(typed); await input.press('Enter'); };
    const ids = questionsOn(plan.first, plan);
    assert.deepEqual([ids[2], ids[4]], ['frog', 'squid+crab']);
    for (const id of [0, 1]) { await send(ladders[ids[id]][0][0]); await page.locator('[data-next]').click(); }
    assert.deepEqual(sounds, [], 'a name the book has needs no other list');
    // A genus nobody put into the book counts, with its Latin name below. Something that only sounds odd doesn't.
    await send('ナゾナゾモドキ');
    await page.waitForFunction(() => /見つからない/.test(document.querySelector('[data-says]').textContent));
    await send('マンティダクティルス');
    await page.locator('[data-result]').waitFor({ state: 'visible' });
    assert.equal(await name.textContent(), 'マンティダクティルス\n（Mantidactylus）');
    assert.match(await page.locator('[data-points]').textContent(), /100/);
    await fits(page, '[data-name]');
    await page.locator('[data-next]').click();
    await send(ladders[ids[3]][0][0]);
    await page.locator('[data-next]').click();
    // The Latin name of an animal it has is that animal, with its own distance.
    await send('パラリトデス');
    await page.locator('[data-result]').waitFor({ state: 'visible' });
    assert.equal(await name.textContent(), 'パラリトデス\n（タラバガニ）');
    const saved = await page.evaluate(day => JSON.parse(localStorage.getItem('abs-rare-ja-' + day)), plan.first);
    assert.deepEqual(saved.picks.slice(2).map(pick => pick && [pick.name, pick.hiddenId || '']).filter((pick, i) => i !== 1), [['マンティダクティルス', 'Mantidactylus'], ['タラバガニ', '']]);
    assert.ok(saved.picks[4].points < 100);
    // Nobody rides the same animal twice under two names.
    await page.locator('[data-next]').click();
    assert.equal(await says.count(), 1);
    assert.ok(sounds.length >= 2 && sounds.length <= 3, sounds.join());
    assert.deepEqual(errors, []);
});

test('a name it doesn’t know gets the nearest animal it does know, one tap away', async t => {
    const context = await browser.newContext({
        viewport: { width: 390, height: 664 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true,
        isMobile: !safari, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], lists = [];
    page.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/tails.json')) lists.push(url.pathname);
        if (url.pathname.endsWith('/names/y.json')) return route.fulfill({ status: 429, contentType: 'text/html', body: 'Error 1027' });
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    await page.clock.setFixedTime(new Date(dayStart(plan.first) + 12 * 3600000));
    await page.goto(origin + '/ja/rare-spawn');
    await page.locator('[data-number]:not(:empty)').waitFor();
    await page.locator('[data-play]').click();
    const input = page.locator('[data-text]'), offer = page.locator('.rs-offer'), says = page.locator('[data-says]');
    const send = async name => { await input.fill(name); await input.press('Enter'); };
    const ids = questionsOn(plan.first, plan);
    assert.equal(ids[1], 'wolf');
    await send(ladders[ids[0]][0][0]);
    await page.locator('[data-next]').click();
    assert.deepEqual(lists, [], 'nobody fetches the list before it’s needed');
    await send('シロガネオオカミ');
    await offer.waitFor();
    assert.equal(await offer.textContent(), '「オオカミ」なら走れる');
    assert.match(await says.textContent(), /^その名前、見つからない。/);
    await fits(page, '[data-text], .rs-box button, .rs-ask h2, .rs-offer', true);
    assert.ok((await offer.boundingBox()).height >= 44);
    // The next name takes the offer away, and one that looks like nothing we know gets none.
    await send('ナゾナゾモドキ');
    await page.waitForFunction(() => !document.querySelector('.rs-offer') && document.querySelector('[data-says]').textContent);
    await page.waitForTimeout(300);
    assert.equal(await offer.count(), 0);
    // No file begins like this, and the host has had too many questions today: an unknown name, not a lost connection.
    await says.evaluate(node => node.replaceChildren());
    await send('yqq');
    await page.waitForFunction(() => document.querySelector('[data-says]').textContent);
    assert.match(await says.textContent(), /^その名前、見つからない。/);
    // A name one question doesn't want isn't offered there: this dog is no wild one.
    await send('ナゾノチベタンマスティフ');
    await page.waitForTimeout(300);
    assert.equal(await offer.count(), 0);
    await send('シロガネオオカミ');
    await offer.click();
    await page.locator('[data-result]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-name]').textContent(), 'オオカミ');
    assert.equal(lists.length, 1);
    assert.deepEqual(errors, []);
});
