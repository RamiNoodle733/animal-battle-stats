'use strict';

// After npm run build, run node scripts/compare-startup.test.js (CHROME_CHANNEL=chrome for installed Chrome).
// Uses the local production handler. No API calls, system clipboard or outside requests.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { loadImage } = require('@napi-rs/canvas');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { LEFT } = require('./page-errors');

const pair = '/compare?a=grizzly-bear&b=gorilla';
const link = pair + '&nb=2';
const reverse = '/compare?a=gorilla&b=grizzly-bear&na=2';
const hyenas = '/compare?a=hyena&b=african-lion&na=3&challenge=1&pick=b';
const cap = '/compare?a=russian-tortoise&b=megalodon&na=1000000&arena=water&challenge=1';
// What the page sends to a friend. Opened, it goes on as /compare (server/challenge-preview.js).
const sent = route => route.replace('/compare?', '/vs?');
const proof = process.env.ABS_COMPARE_PROOF;
if (proof) fs.mkdirSync(proof, { recursive: true });
const shot = (page, name) => proof && page.screenshot({ path: path.join(proof, name + '.jpg'), quality: 84 });

async function serve(t) {
    const server = http.createServer(pagesOnly);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    return `http://127.0.0.1:${server.address().port}`;
}

test('scriptless previews and first paint agree on both sides, quantities and terrain', async t => {
    const base = await serve(t);
    const site = 'https://animalbattlestats.com';
    const cards = new Map();
    for (const [id, route, label, card] of [
        ['two', link, 'Grizzly Bear vs 2 Gorillas', 'grizzly-bear/1/gorilla/2/neutral'],
        ['reverse', reverse, '2 Gorillas vs Grizzly Bear', 'gorilla/2/grizzly-bear/1/neutral'],
        ['three', hyenas, '3 Hyenas vs African Lion', 'hyena/3/african-lion/1/neutral'],
        ['single', pair, 'Grizzly Bear vs Gorilla', 'grizzly-bear/1/gorilla/1/neutral'],
        ['limit', cap, '1,000,000 Russian Tortoises vs Megalodon in deep water', 'russian-tortoise/1000000/megalodon/1/water'],
        ['reply', hyenas.replace('pick=b', 'pick=a'), '3 Hyenas vs African Lion', 'hyena/3/african-lion/1/neutral']
    ]) {
        const response = await fetch(base + sent(route) + '&utm_source=drop_me', { headers: { 'User-Agent': 'Twitterbot/1.0' } });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.match(response.headers.get('x-robots-tag'), /noindex/);
        const html = await response.text();
        const meta = key => html.match(new RegExp(`(?:property|name)="${key}" content="([^"]+)"`))?.[1].replaceAll('&amp;', '&');
        assert.ok(html.includes(`<link rel="canonical" href="${site}/compare">`));
        assert.equal(meta('og:url'), site + sent(route));
        assert.equal(meta('twitter:card'), 'summary_large_image');
        assert.equal(meta('og:image:width'), '1200');
        assert.equal(meta('og:image:height'), '630');
        assert.match(meta('robots'), /noindex/);
        assert.ok(html.includes(`<strong>${label}</strong>`));
        for (const key of ['twitter', 'og']) {
            assert.equal(meta(key + ':title'), label);
            assert.equal(meta(key + ':image:alt'), label);
            assert.equal(meta(key + ':image'), site + '/matchup-card/v5/' + card + '.jpg');
            assert.doesNotMatch(meta(key + ':description'), /%|wins|won|picked|drop_me/);
        }
        const image = await fetch(base + new URL(meta('og:image')).pathname);
        assert.equal(image.status, 200);
        assert.equal(image.headers.get('content-type'), 'image/jpeg');
        const bytes = Buffer.from(await image.arrayBuffer());
        const decoded = await loadImage(bytes);
        assert.deepEqual([decoded.width, decoded.height], [1200, 630]);
        cards.set(id, bytes);
        if (proof) {
            fs.writeFileSync(path.join(proof, id + '.html'), html);
            fs.writeFileSync(path.join(proof, id + '.jpg'), bytes);
        }
        t.diagnostic(`${label} · ${image.status} JPEG · ${bytes.length} bytes`);
    }
    assert.ok(cards.get('three').equals(cards.get('reply')), 'the pick must not affect the image');
    assert.ok(!cards.get('two').equals(cards.get('single')));
    assert.ok(!cards.get('two').equals(cards.get('reverse')));
    for (const invalid of ['0', '01', '1000001', '-1', '1.1', '1&b=lion', '2&nb=4', '3&challenge=1&pick=x', '2&arena=bad']) {
        const html = await (await fetch(base + sent(pair) + '&nb=' + invalid)).text();
        assert.doesNotMatch(html, /matchup-card\/v/);
    }
    assert.equal((await fetch(base + '/matchup-card/v1/grizzly-bear/1/gorilla/1000001/neutral.jpg')).status, 404);
    assert.equal((await fetch(base + sent(link).replaceAll('&', '&amp;'))).url, base + sent(link));
    // /compare is the same plain file for everybody, whatever stands behind it, and no server has to answer it.
    const plain = await (await fetch(base + '/compare')).text();
    assert.doesNotMatch(plain.split('</head>')[0], /noindex/);
    for (const route of [pair, hyenas, cap]) assert.equal(await (await fetch(base + route)).text(), plain);
    for (const rest of ['', '?random', '?a=gorilla']) assert.equal((await fetch(base + '/vs' + rest)).url, base + '/compare' + rest);
});

async function guests(t) {
    const base = await serve(t);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const problems = [];

    async function guest(width, javaScriptEnabled = true) {
        const mobile = width < 600;
        const page = await browser.newPage({
            viewport: { width, height: mobile ? 844 : 768 }, isMobile: mobile,
            hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: 'block', javaScriptEnabled
        });
        page.on('pageerror', error => { if (!LEFT.test(error.message)) problems.push(error.message); });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
            Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        });
        page.setDefaultTimeout(15000);
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.pathname === '/api/battles' && route.request().method() !== 'GET') problems.push('guest vote');
            return url.origin === base && !url.pathname.startsWith('/api/') && route.request().method() === 'GET'
                ? route.continue() : route.fulfill({ status: 401, json: { success: false } });
        });
        return page;
    }

    t.after(() => assert.deepEqual(problems, []));
    return { base, guest };
}

test('the linked verdict stays sealed until the guest fights', async t => {
    const { base, guest } = await guests(t);
    const page = await guest(390);
    const response = await page.goto(base + '/vs?a=hyena&b=kangal&challenge=1&pick=b');
    assert.equal(page.url(), base + '/compare?a=hyena&b=kangal&challenge=1&pick=b');
    assert.match(await response.text(), /The Hyena wins 81 of 100 fights against the Kangal on neutral ground\./);
    await page.waitForFunction(() => document.querySelector('#matchup-start').hidden && document.querySelector('[data-friend-side=a]').offsetWidth);
    assert.equal(await page.locator('[data-vs].is-sealed').count(), 1);
    assert.equal(await page.locator('[data-winner]:visible, [data-chance-a]:visible, [data-verdict-text]:visible').count(), 0);
    assert.doesNotMatch(await page.locator('#main').innerText(), /81 of 100 fights|Hyena wins this matchup/i);
    await page.locator('[data-friend-side=a]').evaluate((button) => button.click());
    await page.waitForFunction(() => document.querySelector('[data-vs].has-fought:not(.is-sealed)'));
    assert.equal(await page.locator('[data-winner]:visible').textContent(), 'Hyena');
    assert.deepEqual(await page.locator('[data-chance-a]:visible, [data-chance-b]:visible').allTextContents(), ['81%', '19%']);
    await page.locator('[data-ctab=verdict]').evaluate((button) => button.click());
    await page.waitForFunction(() => document.querySelector('[data-verdict-text]').offsetWidth);
    assert.match(await page.locator('[data-verdict-text]').innerText(), /Hyena wins this matchup 81%/);
});

test('the loading art and playable teams agree for five hippos, edits and reversed sides', async t => {
    const { base, guest } = await guests(t);
    const page = await guest(390);
    for (const [side, pair] of [
        ['a', 'a=hippopotamus&b=african-elephant&na=5'],
        ['b', 'a=african-elephant&b=hippopotamus&nb=5']
    ]) {
        await page.goto(base + '/vs?' + pair + '&challenge=1&pick=' + side);
        await page.locator('[data-friend-side=a]').waitFor();
        const intro = page.locator('.intro-team');
        const fighters = page.locator('[data-f-art]');
        const layout = nodes => nodes.map(el => [el.querySelectorAll('img').length, el.classList.contains('mirror')]);
        const expected = side === 'a' ? [[5, false], [1, false]] : [[1, true], [5, true]];
        assert.deepEqual(await intro.evaluateAll(layout), expected);
        assert.deepEqual(await fighters.evaluateAll(layout), expected);
        const art = page.locator(`[data-side=${side}] [data-f-art] img`);
        for (const n of [4, 5, 6, 7, 1000000, 2, 1]) {
            await page.locator(`[data-count=${side}]`).fill(String(n));
            await page.keyboard.press('Enter');
            assert.equal(await art.count(), Math.min(n, 30));
            if (n >= 4 && n <= 6) {
                const boxes = await art.evaluateAll(images => images.map(img => img.getBoundingClientRect().toJSON()));
                // Each one can be counted: its middle is a good step away from everybody else's.
                const middle = b => [b.left + b.width / 2, b.top + b.height / 2];
                for (const [i, box] of boxes.entries()) {
                    assert.ok(box.width > 0 && box.height > 0);
                    assert.ok(boxes.slice(i + 1).every(b => Math.abs(middle(b)[0] - middle(box)[0]) > box.width * 0.3 ||
                        Math.abs(middle(b)[1] - middle(box)[1]) > box.height * 0.3));
                }
            }
        }
    }
});

test('the first visible result accepts one minus tap and seals the next land fight', async t => {
    const { base, guest } = await guests(t);
    const match = (a, b) => base + '/compare?a=gray-wolf&b=hyena&na=' + a + '&nb=' + b + '&arena=land';
    const challenge = (a, b) => match(a, b) + '&challenge=1';
    const rounds = [[6, 3, 'a', '53%', '47%'], [5, 3, 'b', '45%', '55%'], [5, 2, 'a', '62%', '38%']];
    for (const [pick, motion] of [['a', 'no-preference'], ['b', 'reduce']]) {
        const page = await guest(390);
        await page.emulateMedia({ reducedMotion: motion });
        await page.goto(challenge(6, 3) + '&pick=b');
        await page.locator('[data-friend-side=a]').waitFor();
        const counts = () => page.locator('[data-count]').evaluateAll(nodes => nodes.map(n => Number(n.value)));
        const minus = side => page.locator('[data-count-box=' + side + '] [data-count-step="-1"]');
        await page.evaluate(() => {
            window.changes = 0;
            document.addEventListener('abs:matchup', () => window.changes++);
        });
        for (const [i, [a, b, winner, left, right]] of rounds.entries()) {
            const url = challenge(a, b) + (i ? '' : '&pick=b');
            assert.equal(page.url(), url);
            assert.deepEqual(await counts(), [a, b]);
            assert.equal(await page.getAttribute('[data-arena=land]', 'aria-pressed'), 'true');
            assert.equal(await page.locator('[data-vs].is-sealed').count(), 1);
            assert.equal(await page.locator('[data-friend-side]:visible').count(), 2);
            if (i) {
                assert.doesNotMatch(await page.textContent('[data-challenge-note]'), /picked|won/i);
                await page.tap('[data-reply]');
                assert.equal(await page.evaluate(() => window.copied), sent(url));
            }
            await page.tap('[data-friend-side=' + pick + ']');
            // Use the actual screen position. A locator tap could retry until the lock ends.
            const box = await minus(winner).boundingBox();
            const tap = ({ x, y, width, height }) => page.touchscreen.tap(x + width / 2, y + height / 2);
            await page.waitForFunction(() => document.querySelectorAll('[data-count-box][inert]').length === 2);
            await tap(box);
            assert.deepEqual(await counts(), [a, b]);
            assert.equal(page.url(), url);
            assert.equal(await page.evaluate(() => window.changes), i);
            const shown = await page.waitForFunction(side => {
                if (!document.querySelector('[data-side=' + side + '].winner')) return false;
                const get = s => document.querySelector(s).textContent.trim();
                return {
                    time: performance.now(), banner: get('[data-announcer]'),
                    clear: document.querySelector('[data-announcer]').getBoundingClientRect().bottom <
                        document.querySelector('[data-chance-a]').getBoundingClientRect().top,
                    odds: [get('[data-chance-a]'), get('[data-chance-b]')],
                    button: get('[data-fight] span'), locked: !!document.querySelector('[data-count-box][inert], .is-fighting, [data-fight]:disabled')
                };
            }, winner, { timeout: 25000 });
            const result = await shown.jsonValue();
            // The arena has made room for the result, so the button has moved. Without motion that takes one more frame.
            if (i < 2) await tap(await minus(winner).evaluate(button => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(button.getBoundingClientRect().toJSON()))))));
            assert.match(result.banner, /win/i);
            assert.equal(result.clear, true, 'the banner must leave the result and buttons visible');
            assert.deepEqual(result.odds, [left, right]);
            assert.equal(result.button, 'Fight again');
            assert.equal(result.locked, false);
            if (i < 2) {
                await page.waitForFunction(changes => window.changes > changes, i); // under a finger one picture later
                const ms = await page.evaluate(start => Math.round(performance.now() - start), result.time);
                assert.deepEqual(await counts(), rounds[i + 1].slice(0, 2));
                assert.equal(await page.evaluate(() => window.changes), i + 1);
                assert.equal(await page.textContent('[data-announcer]'), '');
                assert.equal(await page.locator('.winner,.ko,[data-add-one]:visible,.result-next:visible').count(), 0);
                assert.equal(await page.textContent('[data-fight] span'), 'Fight');
                t.diagnostic(pick + ' · ' + a + ' vs ' + b + ' · ' + result.odds.join('–') + ' · changed once in ' + ms + ' ms');
                if (pick === 'a') await shot(page, 'bench-' + (i + 1));
            } else {
                await page.waitForTimeout(350);
                if (pick === 'a') await shot(page, 'bench-final');
                await page.locator('[data-announcer] .big').waitFor({ state: 'detached' });
                assert.equal(await page.locator('[data-add-one]:visible').count(), 1);
                assert.deepEqual(await counts(), [5, 2]);
                await page.tap('[data-reply]');
                assert.equal(await page.evaluate(() => window.copied), sent(url) + '&pick=' + pick);
                t.diagnostic(pick + ' · 5 vs 2 · ' + result.odds.join('–') + ' · ' + motion);
            }
        }
        await page.close();
    }

    const ordinary = await guest(390);
    await ordinary.goto(match(6, 3));
    await ordinary.tap('[data-fight]');
    await ordinary.waitForFunction(() => document.querySelector('[data-side=a].winner'));
    await ordinary.tap('[data-count-box=a] [data-count-step="-1"]');
    await ordinary.waitForFunction(url => location.href === url, match(5, 3));
    assert.equal(await ordinary.locator('[data-friend-round]:visible').count(), 0);
    await ordinary.tap('[data-fight]');
    await ordinary.locator('[data-side=b].winner').waitFor();
    assert.equal(await ordinary.textContent('[data-chance-b]'), '55%');
    assert.equal(await ordinary.textContent('[data-fight] span'), 'Fight again');
    await ordinary.close();
});

test('unpicked rematch offers one-tap sharing or an explicit side for a fresh guest', async t => {
    const { base, guest } = await guests(t);
    const match = n => base + '/compare?a=gray-wolf&b=hyena&na=' + n + '&nb=3&arena=land&challenge=1';
    const link = match(5);
    async function receive(url, side, width) {
        assert.equal(url, sent(link) + (side ? '&pick=' + side : ''));
        const friend = await guest(390);
        await friend.goto(url);
        await friend.locator('[data-friend-side=a]').waitFor();
        assert.equal(friend.url(), url.replace('/vs?', '/compare?'));
        assert.deepEqual(await friend.locator('[data-friend-side]').allTextContents(), ['5 Gray Wolves', '3 Hyenas']);
        assert.equal(await friend.getAttribute('[data-arena=land]', 'aria-pressed'), 'true');
        assert.equal(await friend.locator('[data-vs].is-sealed').count(), 1);
        assert.equal(await friend.locator('[data-chance-a]:visible, [data-winner]:visible, .winner, [data-include-pick]:visible').count(), 0);
        const note = await friend.textContent('[data-challenge-note]');
        assert.equal(note, side ? 'Your friend picked ' + (side === 'a' ? '5 Gray Wolves' : '3 Hyenas') + '. Who wins?' : 'Friend challenge · Who wins?');
        await shot(friend, 'received-' + width + '-' + (side || 'none'));
        await friend.close();
    }

    for (const width of [390, 320]) {
        const sender = await guest(width);
        const native = width === 320;
        if (native) {
            await sender.setViewportSize({ width, height: 568 });
            await sender.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async data => {
                if (window.cancel) throw new DOMException('Cancelled', 'AbortError');
                if (window.unavailable) throw new Error('Cannot share');
                window.sent = data;
            } }));
        }
        await sender.goto(match(6) + '&pick=b');
        await sender.tap('[data-friend-side=b]');
        await sender.locator('[data-side=a].winner').waitFor();
        assert.equal(await sender.isVisible('[data-include-pick]'), false);
        await sender.tap('[data-count-box=a] [data-count-step="-1"]');
        await sender.waitForFunction(url => location.href === url, link);
        await sender.tap('[data-fight]');
        await sender.locator('[data-side=b].winner').waitFor();
        assert.equal(await sender.textContent('[data-chance-b]'), '55%');
        const action = native ? 'Share' : 'Copy';
        assert.equal(await sender.textContent('[data-reply]'), action + ' without a pick');
        assert.equal(await sender.textContent('[data-include-pick]'), action + ' with a pick');
        const fits = nodes => nodes.every(el => {
            const r = el.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 44 &&
                el.scrollWidth <= el.clientWidth + 1 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
        await sender.locator('[data-announcer] .big').waitFor({ state: 'detached' });
        await shot(sender, 'options-' + width);
        assert.ok(await sender.locator('[data-add-one], [data-reply], [data-include-pick]').evaluateAll(fits));
        await sender.tap('[data-reply]');
        assert.equal(await sender.locator('dialog[open]').count(), 0);
        const outgoing = () => sender.evaluate(() => window.sent?.url || window.copied);
        await receive(await outgoing(), null, width);

        await sender.tap('[data-include-pick]');
        const dialog = sender.getByRole('dialog', { name: 'Pick a side' });
        await dialog.waitFor();
        assert.deepEqual(await dialog.locator('[data-ss-pick]').allTextContents(), ['5 Gray Wolves', '3 Hyenas']);
        assert.ok(await dialog.locator('[data-ss-pick]').evaluateAll(fits));
        assert.equal(await dialog.locator('[data-ss-copy]:visible, [data-ss-challenge]:visible').count(), 0);
        await shot(sender, 'picker-' + width);
        if (native) {
            await sender.evaluate(() => { window.cancel = true; window.sent = null; });
            await sender.tap('[data-ss-pick=b]');
            assert.equal(await outgoing(), undefined);
            assert.ok(await dialog.isVisible());
            await sender.evaluate(() => { window.cancel = false; });
        }
        // A deliberate losing pick proves that neither the winner nor the old pick is assumed.
        const side = native ? 'a' : 'b';
        await sender.tap('[data-ss-pick=' + side + ']');
        await receive(await outgoing(), side, width);
        if (native) {
            assert.doesNotMatch(await sender.evaluate(() => window.sent.text), /won|%|winner/i);
            await dialog.waitFor({ state: 'hidden' });
            await sender.evaluate(() => { window.unavailable = true; window.sent = null; });
            await sender.tap('[data-include-pick]');
            await sender.tap('[data-ss-pick=b]');
            assert.equal(await outgoing(), sent(link) + '&pick=b');
        }
        await sender.keyboard.press('Escape');
        assert.equal(await sender.evaluate(() => document.activeElement.hasAttribute('data-include-pick')), true);
        assert.equal(sender.url(), link);
        await sender.tap('[data-reply]');
        assert.equal(await outgoing(), sent(link));
        await sender.tap('[data-share-open]');
        await sender.locator('[data-ss-copy]:visible').waitFor();
        await sender.keyboard.press('Escape');
        await sender.tap('[data-friend-round] [data-add-one]');
        await sender.locator('[data-include-pick]').waitFor({ state: 'hidden' });
        await sender.tap('[data-friend-side=a]');
        await sender.locator('[data-add-one]').waitFor();
        assert.equal(await sender.textContent('[data-reply]'), action + ' my pick');
        await sender.tap('[data-reply]');
        assert.equal(await outgoing(), sent(match(6)) + '&pick=a');
        await sender.close();
        t.diagnostic(width + 'px · unpicked and explicit ' + side + ' opened sealed on land, picked rematch preserved');
    }
});

test('Copy link and native sharing give a second guest the exact fight shown to crawlers', async t => {
    const { base, guest } = await guests(t);
    const sender = await guest(390);
    const friend = await guest(390);
    await sender.addInitScript(() => {
        // A phone that could share an attachment must still send a URL on the Link tab.
        Object.defineProperty(navigator, 'canShare', { value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.shared = data; } });
    });
    for (const [id, start, expected, names, counts] of [
        ['two', pair, link + '&challenge=1', ['Grizzly Bear', 'Gorilla'], ['1', '2']],
        ['reverse', reverse, reverse + '&challenge=1', ['Gorilla', 'Grizzly Bear'], ['2', '1']],
        ['limit', cap, cap, ['Russian Tortoise', 'Megalodon'], ['1000000', '1']],
        ['single', '/compare/grizzly-bear-vs-gorilla', pair + '&challenge=1', ['Grizzly Bear', 'Gorilla'], ['1', '1']]
    ]) {
        await sender.goto(base + start);
        if (id === 'two') {
            await sender.locator('[data-count-box=b] [data-count-step="1"]').tap();
            await sender.waitForFunction(() => document.querySelector('[data-count=b]').value === '2');
        }
        if (id === 'single') assert.equal(await sender.locator('link[rel=canonical]').getAttribute('href'), 'https://animalbattlestats.com' + start);
        await sender.locator('[data-share-open]').tap();
        const picture = sender.locator('[data-ss-img]');
        await picture.evaluate(img => img.decode());
        assert.equal(await picture.evaluate(img => img.naturalWidth), 1200);
        await shot(sender, 'share-' + id);
        await sender.locator('[data-ss-copy]').tap();
        const url = await sender.evaluate(() => window.copied);
        assert.equal(url, base + sent(expected));
        await sender.locator('[data-ss-share]').tap();
        const shared = await sender.evaluate(() => window.shared);
        assert.equal(shared.url, url);
        assert.equal(shared.files, undefined);
        assert.equal(shared.title, await picture.getAttribute('alt'));
        assert.doesNotMatch(shared.text, /%|won|picked|draw|winner/i);

        const response = await fetch(url, { headers: { 'User-Agent': 'Twitterbot/1.0' } });
        assert.equal(response.status, 200);
        const head = (await response.text()).split('</head>')[0];
        const image = 'https://animalbattlestats.com' + (await picture.getAttribute('src'));
        for (const key of ['og', 'twitter']) {
            assert.ok(head.includes(`"${key}:image" content="${image}"`));
            assert.ok(head.includes(`"${key}:title" content="${shared.title}"`));
        }
        await friend.goto(url);
        await friend.locator('[data-vs].is-sealed').waitFor();
        assert.deepEqual(await friend.locator('[data-f-name]').allTextContents(), names);
        assert.deepEqual(await friend.locator('[data-count]').evaluateAll(els => els.map(el => el.value)), counts);
        const arena = new URL(url).searchParams.get('arena') || 'neutral';
        assert.equal(await friend.locator('[data-arena][aria-pressed=true]').getAttribute('data-arena'), arena);
        if (id === 'limit') {
            assert.equal(await friend.locator('[data-arena-note]').isVisible(), false);
            await friend.evaluate(() => document.fonts.ready);
            assert.ok(await friend.locator('[data-count=a], .side-a [data-f-link]').evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth)));
        }
        await shot(friend, 'received-' + id);
        t.diagnostic(`${shared.title} · exact copy and native URL · same image, names, counts and arena`);
    }

    // Rendering or native sharing can fail independently of copying the fight.
    await sender.route('**/matchup-card/**', route => route.fulfill({ status: 503 }));
    await sender.goto(base + link);
    await sender.locator('[data-share-open]').tap();
    await sender.locator('[data-ss-img]:not([src])').waitFor({ state: 'attached' });
    assert.equal(await sender.locator('[data-ss-wait]').textContent(), 'Grizzly Bear vs 2 Gorillas');
    await sender.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); } }));
    await sender.locator('[data-ss-share]').tap();
    assert.equal(await sender.evaluate(() => window.copied), undefined);
    await sender.evaluate(() => Object.defineProperty(navigator, 'share', { value: async () => { throw new Error('Unavailable'); } }));
    await sender.locator('[data-ss-share]').tap();
    assert.equal(await sender.evaluate(() => window.copied), base + sent(link) + '&challenge=1');
    await sender.evaluate(() => {
        navigator.clipboard.writeText = async () => { throw new Error('Clipboard blocked'); };
        window.prompt = (_, value) => { window.manual = value; };
    });
    await sender.locator('[data-ss-copy]').tap();
    assert.equal(await sender.evaluate(() => window.manual), base + sent(link) + '&challenge=1');
    t.diagnostic('Image unavailable, native share cancellation, share fallback and blocked clipboard passed');
});

test('a guest can open, play, reply and send a new sealed fight on phone and desktop', async t => {
    const { base, guest } = await guests(t);
    const reader = await guest(390, false);
    await reader.goto(base + sent(hyenas));
    assert.match(await reader.locator('#main').innerText(), /3 Hyenas vs African Lion/i);
    assert.equal(await reader.locator('.intro-team:first-child img').count(), 3);
    assert.ok(await reader.locator('.intro-pair img').evaluateAll(list => list.every(img => img.naturalWidth > 0)));
    assert.equal(await reader.locator('[data-vs]').isVisible(), false);
    await shot(reader, 'no-js');
    await reader.close();

    for (const width of [390, 1366]) {
        const page = await guest(width);
        const find = selector => page.locator(selector);
        const gate = Promise.withResolvers();
        await page.route('**/data/animals-lite.json', async route => { await gate.promise; await route.continue(); });
        await page.addInitScript(() => {
            window.badFrames = [];
            function sample() {
                const screen = document.querySelector('[data-vs]');
                if (screen?.getClientRects().length) {
                    const names = [...screen.querySelectorAll('[data-f-name]')].map(el => el.textContent);
                    const art = [...screen.querySelectorAll('[data-f-art] img')].map(el => el.currentSrc);
                    if (names.join('|') !== 'Grizzly Bear|Gorilla' || art.some(src => /african-lion|siberian-tiger/.test(src))) {
                        window.badFrames.push({ names, art });
                    }
                }
                requestAnimationFrame(sample);
            }
            requestAnimationFrame(sample);
        });
        const requested = page.waitForRequest('**/data/animals-lite.json');
        await page.goto(base + sent(link), { waitUntil: 'domcontentloaded' });
        await requested;
        await page.waitForTimeout(1000);
        await shot(page, 'opening-' + width);
        assert.match(await find('#main').innerText(), /Grizzly Bear vs 2 Gorillas/i);
        assert.doesNotMatch(await find('#main').ariaSnapshot(), /African Lion|Siberian Tiger|Share|Fight now|Roblox|\d+%/i);
        assert.equal(await find('#main :is(button, a, input):visible').count(), 0);
        gate.resolve();
        await find('[data-fight]').waitFor();
        assert.deepEqual(await find('[data-count]').evaluateAll(nodes => nodes.map(n => n.value)), ['1', '2']);
        assert.equal(await find('[data-vs-band]').isVisible(), true);
        assert.equal(await find('[data-vs-band]').getAttribute('href'), '/extreme-diff');
        assert.equal(await find('[data-vs].is-sealed').count(), 1);
        await find('[data-share-open]').click();
        await find('[data-ss-pick="b"]').click();
        const copy = await page.evaluate(() => window.copied);
        assert.doesNotMatch(copy, /lion|tiger|%|won/i);
        assert.ok(copy.endsWith(base + sent(link) + '&challenge=1&pick=b'));
        await page.keyboard.press('Escape');
        await find('[data-fight]').click();
        await find('[data-fight]').filter({ hasText: 'Fight again' }).waitFor();
        assert.deepEqual(await page.evaluate(() => window.badFrames), []);
        await page.close();

        const friend = await guest(width);
        await friend.goto(copy.split(' ').at(-1));
        await friend.locator('[data-friend-side=a]').waitFor();
        assert.match(await friend.locator('[data-challenge-note]').innerText(), /2 Gorillas/i);
        assert.equal(await friend.locator('[data-vs].is-sealed').count(), 1);
        await friend.locator('[data-friend-side=a]').click();
        await friend.locator('[data-add-one]').waitFor();
        await friend.locator('.wb-vs, .result-daily').filter({ hasText: /Who barely beats an? .+\?/, visible: true }).first().waitFor();
        assert.equal(await friend.locator('.result-quiz').count(), 0);
        assert.equal(await friend.locator('[data-vs-band]').isVisible(), false);
        await friend.evaluate(() => document.documentElement.classList.remove('daily-new')); // today's is played
        await friend.locator('.result-daily').waitFor();
        assert.equal(await friend.locator('.wb-vs').isVisible(), false);
        await shot(friend, 'result-' + width);
        await friend.locator('[data-reply]').click();
        assert.equal(await friend.evaluate(() => window.copied), base + sent(link) + '&challenge=1&pick=a');
        await friend.locator('[data-share-open]').click();
        await friend.locator('[data-ss-copy]').click();
        const sheet = await friend.evaluate(() => window.copied);
        assert.doesNotMatch(sheet, /won|draw|%|winner/i);
        assert.equal(sheet, base + sent(link) + '&challenge=1&pick=a');
        await friend.keyboard.press('Escape');
        await friend.locator('[data-add-one]').click();
        const next = base + pair + '&nb=3&challenge=1';
        assert.equal(friend.url(), next);
        assert.match(await friend.locator('[data-reply]').innerText(), /copy rematch/i);
        await shot(friend, 'rematch-' + width);
        await friend.locator('[data-reply]').click();
        assert.equal(await friend.evaluate(() => window.copied), sent(next));
        const recipient = await guest(width);
        await recipient.goto(next);
        await recipient.locator('[data-friend-side=b]').waitFor();
        assert.equal(await recipient.locator('[data-count=b]').inputValue(), '3');
        assert.equal(await recipient.locator('[data-reveal-btn]').isVisible(), false);
        assert.doesNotMatch(await recipient.locator('[data-challenge-note]').innerText(), /picked|won/i);
        await recipient.locator('[data-ctab=verdict]').click();
        assert.doesNotMatch(await recipient.locator('[data-cpane=verdict]').ariaSnapshot(), /%|wins this/i);
        await recipient.locator('[data-friend-side=b]').click();
        await recipient.locator('[data-add-one]').waitFor();
        assert.match(await recipient.locator('[data-challenge-note]').innerText(), /3 Gorillas won/i);
        await recipient.close();
        await friend.close();
        t.diagnostic(width + 'px · delayed opening, exact pick reply and unpicked 1 vs 3 rematch passed');
    }

    const page = await guest(390);
    await page.goto(base + pair, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-fight]').waitFor();
    const play = page.locator('[data-vs-band]');
    assert.equal(await play.locator('b').textContent(), 'Name an animal that barely wins');
    assert.equal(await play.getAttribute('href'), '/extreme-diff');
    await page.locator('[data-fight]').click();
    await page.locator('[data-fight]').filter({ hasText: 'Fight again' }).waitFor();
    assert.equal(await play.isVisible(), false);
    await page.locator('[data-share-open]').click();
    await page.locator('[data-ss-copy]').click();
    assert.equal(await page.evaluate(() => window.copied), base + sent(pair) + '&challenge=1');
    await page.locator('[data-format="face-off"]').click();
    await page.locator('[data-ss-save][download]').waitFor();
    assert.equal(await page.locator('[data-ss-copy]').textContent(), 'Copy result');
    await page.locator('[data-ss-copy]').click();
    assert.match(await page.evaluate(() => window.copied), /won the fight/);
    assert.doesNotMatch(await page.evaluate(() => window.copied), /challenge=1/);
    await page.locator('[data-format="link"]').click();
    await page.locator('[data-ss-copy]').click();
    assert.equal(await page.evaluate(() => window.copied), base + sent(pair) + '&challenge=1');
    await page.keyboard.press('Escape');
    await page.locator('[data-count-box=b] [data-count-step="1"]').click();
    assert.equal(page.url(), base + link);
    assert.equal(await play.isVisible(), true);
    assert.equal(await page.locator('[data-friend-round]').isVisible(), false);
    await page.locator('[data-reveal-btn]').waitFor();
    for (const invalid of [link + '&challenge=1&pick=x', pair + '&nb=1000001', pair + '&na=0', link + '&nb=4', '/compare?a=missing&b=gorilla']) {
        await page.goto(base + invalid);
        await page.locator('#matchup-start a[href="/compare"]').waitFor();
        assert.equal(await page.locator('[data-vs]').isVisible(), false);
    }
    await page.goto(base + cap);
    await page.locator('[data-friend-side=a]').waitFor();
    assert.equal(await page.locator('[data-count=a]').inputValue(), '1000000');
    await page.locator('[data-friend-side=a]').click();
    await page.locator('[data-add-one]').waitFor();
    assert.equal(await page.locator('[data-arena-note]').isVisible(), true);
    await page.locator('[data-add-one]').click();
    const afterCap = new URL(page.url());
    assert.equal(afterCap.searchParams.get('challenge'), '1');
    assert.notEqual(page.url(), base + cap);
    for (const key of ['na', 'nb']) assert.ok(Number(afterCap.searchParams.get(key) || 1) <= 1000000);
    await page.goto(base + hyenas);
    await page.locator('[data-friend-side=a]').waitFor();
    assert.match(await page.locator('[data-challenge-note]').innerText(), /African Lion/i);
    assert.match(await page.locator('[data-friend-side=a]').innerText(), /3 Hyenas/i);
    await shot(page, 'hyenas');
    await page.locator('[data-friend-side=a]').click();
    await page.locator('[data-add-one]').waitFor();
    await page.locator('[data-count=a]').fill('6');
    await page.locator('[data-count=a]').press('Enter');
    await page.locator('[data-arena=water]').click();
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.shared = data; } }));
    await page.locator('[data-reply]').click();
    const shared = await page.evaluate(() => window.shared);
    assert.equal(shared.url, base + '/vs?a=hyena&b=african-lion&na=6&arena=water&challenge=1');
    assert.doesNotMatch(shared.text, /won|draw|%|winner/i);
    assert.match(shared.text, /6 Hyenas vs African Lion in deep water/);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async () => { throw new DOMException('Cancelled', 'AbortError'); } }));
    await page.locator('[data-reply]').click();
    assert.equal(await page.evaluate(() => window.copied), undefined);
    // A link out of somebody's HTML, and what Google is told about a single fight.
    await page.goto(base + link.replaceAll('&', '&amp;'));
    await page.locator('[data-fight]').waitFor();
    assert.equal(page.url(), base + link);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex, follow');
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://animalbattlestats.com/compare');
    await page.goto(base + '/compare?animal=gorilla');
    await page.locator('[data-fight]').waitFor();
    assert.equal(await page.locator('[data-side=a] [data-f-name]').textContent(), 'Gorilla');
    t.diagnostic('Normal result sharing, single-animal links, invalid inputs, count limit, edited water challenge and native cancellation passed');
    await page.route('**/data/animals-lite.json', route => route.abort());
    await page.goto(base + link);
    await page.locator('#matchup-start a:visible').waitFor();
    assert.match(await page.locator('#main').innerText(), /Could not load/);
    assert.equal(await page.locator('[data-fight]').isVisible(), false);
    await page.goto(base + '/compare');
    assert.deepEqual(await page.locator('[data-f-name]:visible').allTextContents(), ['African Lion', 'Siberian Tiger']);
});

// Google measures how long a phone takes to answer a tap here (Interaction to Next Paint, 414 ms in December 2026, when
// 200 is good). It was slow because single taps restyled every element on the screen. This counts elements and not
// milliseconds, so a busy computer can't fail it.
// On a phone the buttons are there a moment before the script and the animals are. A tap in between used to do nothing.
test('a tap from before the animals are here counts', async t => {
    const { base, guest } = await guests(t);
    const matchup = base + '/compare/siberian-tiger-vs-african-lion';
    const started = page => page.locator('.vs.is-fighting').waitFor();
    for (const [late, button] of [['**/_astro/*.js', '[data-fight]'], ['**/data/animals-lite.json', '[data-fight]'], ['**/data/animals-lite.json', '[data-vote-side=b]']]) {
        const page = await guest(390);
        let come;
        const wait = new Promise(resolve => { come = resolve; });
        await page.route(late, async route => { await wait; await route.continue(); });
        await page.goto(matchup, { waitUntil: 'commit' });
        await page.tap(button);
        assert.equal(await page.locator(button + '.is-waiting').count(), 1, late + ': the tap shows on ' + button);
        await page.waitForTimeout(300);
        assert.equal(await page.locator('.vs.is-fighting').count(), 0);
        come();
        await started(page);
        assert.equal(await page.locator('.is-waiting').count(), 0);
        if (button !== '[data-fight]') assert.equal(await page.locator(button + '.picked').count(), 1);
        await page.close();
    }
    // They don't come at all: the page says so, and the next tap asks again.
    const page = await guest(390);
    let lost = true;
    await page.route('**/data/animals-lite.json', route => lost ? route.abort() : route.continue());
    await page.goto(matchup, { waitUntil: 'commit' });
    await page.tap('[data-fight]');
    await page.getByText('Could not load the animals').waitFor();
    assert.equal(await page.locator('.is-waiting').count(), 0);
    lost = false;
    await page.tap('[data-fight]');
    await started(page);
});

test('a tap on a phone restyles only what it changes', async t => {
    const { base, guest } = await guests(t);
    const page = await guest(390);
    const cdp = await page.context().newCDPSession(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(base + '/compare/siberian-tiger-vs-african-lion');
    await page.waitForFunction(() => document.querySelector('[data-pk-grid]').getAttribute('aria-busy') !== 'true');
    await page.waitForTimeout(1200);
    const all = await page.evaluate(() => document.querySelectorAll('.vs *').length);
    const most = async (name, act, wait = 350) => {
        const events = [];
        const collect = ({ value }) => events.push(...value);
        cdp.on('Tracing.dataCollected', collect);
        await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline'], excludedCategories: ['*'] } });
        await act();
        await page.waitForTimeout(wait);
        const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
        await cdp.send('Tracing.end');
        await done;
        cdp.off('Tracing.dataCollected', collect);
        const counts = events.filter(event => event.name === 'UpdateLayoutTree').map(event => event.args?.elementCount || 0);
        const top = Math.max(0, ...counts);
        t.diagnostic(name + ': ' + top + ' of ' + all + ' elements');
        return top;
    };
    const list = page.locator('[data-picker]');
    assert.ok(await most('open the list', async () => { await page.tap('[data-pick=a]'); await list.waitFor(); }) < 260);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.pk-card').length), 36, 'the rest of the cards follow');
    const chosen = await list.locator('.pk-card b').nth(4).textContent();
    // The bars have ten segments each, and all of them are looked at once when an animal changes.
    assert.ok(await most('choose', () => list.locator('.pk-card').nth(4).tap()) < 330);
    assert.equal(await list.isVisible(), false);
    assert.equal(await page.textContent('[data-side=a] [data-f-name]'), chosen);
    // GitHub's machines count 91 to 120 here, depending on what falls into one frame. The whole page would be 600.
    assert.ok(await most('fight', () => page.tap('[data-fight]')) < 180);
    const cdpHold = async type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x: 195, y: 250 }] : [] });
    assert.ok(await most('hold to speed up', () => cdpHold('touchStart')) < 60);
    assert.equal(await page.locator('.vs.is-fast').count(), 1);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.hp i')).transitionDuration.split(',')[0]), '0.1125s');
    assert.ok(await most('let go', () => cdpHold('touchEnd')) < 60);
    assert.equal(await page.locator('.vs.is-fast').count(), 0);
    await page.locator('.fighter.winner, .fighter.draw').first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(600);
    assert.ok(await most('hide the chance', () => page.tap('[data-hide-chance]')) < 60);
    assert.ok(await most('show it', () => page.tap('[data-reveal-btn]')) < 90);
    const search = page.locator('#search-dialog');
    assert.ok(await most('open the search', async () => { await page.tap('[data-open-search]'); await search.waitFor(); }) < 160);
    // A tap beside the window closes it, and what lies under that spot isn't pressed.
    const under = await page.locator('.dock a').first().boundingBox();
    const address = page.url();
    await page.touchscreen.tap(under.x + under.width / 2, under.y + under.height / 2);
    await search.waitFor({ state: 'hidden' });
    await page.waitForTimeout(400);
    assert.equal(page.url(), address);
    await page.tap('[data-open-search]');
    await search.waitFor();
    await page.keyboard.press('Escape');
    await search.waitFor({ state: 'hidden' });
});

// Building the sound engine holds a phone up for 30 to 400 ms. It once began while the finger was still down, so the tap
// itself waited for it, and scrolling a page was enough to start it.
test('a finger sees its tap before the work behind it starts, a mouse sets it off at once', async t => {
    const { base, guest } = await guests(t);
    const page = await guest(390);
    for (const [how, expected] of [['tap', ['pressed', 'picture', 'fight']], ['click', ['fight']]]) {
        await page.goto(base + '/compare/siberian-tiger-vs-african-lion');
        await page.waitForFunction(() => document.querySelector('[data-pk-grid]').getAttribute('aria-busy') !== 'true');
        await page.evaluate(() => {
            window.order = [];
            const root = document.querySelector('[data-vs]');
            new MutationObserver(records => records.forEach(({ target }) => {
                const now = target === root ? root.classList.contains('is-fighting') && 'fight' : target.classList.contains('is-pressed') && 'pressed';
                if (now && window.order.at(-1) !== now) window.order.push(now);
            })).observe(root, { subtree: true, attributes: true, attributeFilter: ['class'] });
            const frame = () => { if (window.order.at(-1) === 'pressed') window.order.push('picture'); requestAnimationFrame(frame); };
            requestAnimationFrame(frame);
        });
        await page[how]('[data-vote-side=a]', { force: true });
        await page.waitForFunction(() => window.order.includes('fight'));
        assert.deepEqual(await page.evaluate(() => window.order), expected, how);
        assert.equal(await page.locator('.is-pressed').count(), 0);
    }
});
test('the sound engine waits until the first tap is over, and a scroll never starts it', async t => {
    const { base, guest } = await guests(t);
    const page = await guest(390);
    const cdp = await page.context().newCDPSession(page);
    await page.addInitScript(() => {
        window.engines = 0;
        const Real = window.AudioContext;
        window.AudioContext = class extends Real { constructor(...all) { super(...all); window.engines += 1; } };
    });
    await page.goto(base + '/collection');
    await page.waitForTimeout(600);
    const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const engines = () => page.evaluate(() => window.engines);
    await finger('touchStart', 380, 700);
    for (let y = 660; y >= 260; y -= 40) await finger('touchMove', 380, y);
    await page.waitForTimeout(150); // the finger rests before it lets go: while a page still rolls, a tap only stops it
    await finger('touchMove', 380, 259);
    await finger('touchEnd');
    await page.waitForFunction(() => scrollY > 150);
    await page.waitForTimeout(700);
    assert.equal(await engines(), 0, 'a scroll');
    const button = await page.locator('.hud [data-open-search]').boundingBox();
    await finger('touchStart', button.x + button.width / 2, button.y + button.height / 2);
    await page.waitForTimeout(250);
    assert.equal(await engines(), 0, 'while the finger is down');
    await finger('touchEnd');
    await page.waitForFunction(() => window.engines === 1);
    assert.ok(await page.locator('#search-dialog').isVisible());
    await page.waitForFunction(() => document.querySelectorAll('[data-search-results] a').length === 12);
});

// With long names and big groups, on narrow phones, the result line once ran under the Hide button.
test('the result line never runs under Hide', async t => {
    const base = await serve(t);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
    t.after(() => browser.close());
    await Promise.all([320, 360, 390, 430, 768, 1366].map(async width => {
        const context = await browser.newContext({ baseURL: base, serviceWorkers: 'block', viewport: { width, height: 760 }, isMobile: width < 760, hasTouch: width < 760 });
        await context.route(url => url.hostname !== '127.0.0.1', route => route.abort());
        await context.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 401, contentType: 'application/json', body: '{"success":false}' }));
        const page = await context.newPage();
        for (const fight of ['a=africanized-honey-bee&b=african-lion&na=1000000&nb=1', 'a=gray-wolf&b=african-lion&na=9&nb=1', 'a=american-pit-bull-terrier&b=mexican-red-knee-tarantula&na=1000&nb=1', 'a=siberian-tiger&b=african-lion']) {
            await page.goto(`/compare?${fight}`, { waitUntil: 'load' });
            await page.waitForTimeout(700);
            await page.evaluate(() => document.querySelector('[data-reveal-btn]').click());
            await page.waitForTimeout(350);
            const seen = await page.evaluate(() => {
                const line = document.querySelector('.verdict-line');
                const hide = document.querySelector('.rehide-btn').getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(line);
                const under = [...range.getClientRects()].some(box => box.width && box.right > hide.left + 1 && box.left < hide.right && box.bottom > hide.top + 1 && box.top < hide.bottom - 1);
                return { under, cut: line.scrollWidth > line.clientWidth + 1 };
            });
            assert.deepEqual(seen, { under: false, cut: false }, `${width} px: ${fight}`);
        }
        await context.close();
    }));
});

test('the Extreme Diff band fits, follows the fighter and keeps both secret days out of the link', async t => {
    const { base, guest } = await guests(t);
    const { dayNumber, dayStart, deal, secretOn } = await import('../astro/src/lib/extreme-diff.mjs');
    const pools = require('../data/extreme-diff-fighters.json');
    const route = '/compare/siberian-tiger-vs-african-lion';
    const html = await (await fetch(base + route)).text();
    const built = dayNumber(Number(html.match(/midnight\s*=\s*(\d+)/)[1]));
    const days = Array.from({ length: 100 }, (_, i) => built + i);
    const open = days.find(day => !['siberian-tiger', 'african-lion', 'electric-eel', 'gorilla'].some(s => secretOn(day, pools).has(s)));
    const secret = days.slice(1).find(day => deal(day, pools).some(({ slug }) => slug === 'siberian-tiger'));
    assert.ok(Number.isInteger(open) && Number.isInteger(secret));
    const noon = day => dayStart(day) + 43200000;
    const check = async (page, text, href, numbers = false) => {
        const band = page.locator('[data-vs-band]');
        if (numbers) await page.locator('[data-men]').waitFor();
        await band.locator('b').filter({ hasText: text }).waitFor({ state: numbers ? 'attached' : 'visible' });
        assert.equal(await band.isVisible(), !numbers);
        assert.equal(await band.locator('b').textContent(), text);
        assert.equal(await band.locator('small').textContent(), 'Play Extreme Diff');
        assert.equal(await band.getAttribute('href'), href);
        assert.equal(await band.getAttribute('target'), null);
    };
    for (const [width, height] of [[320, 568], [390, 844], [1280, 720], [1920, 1080]]) {
        const page = await guest(width);
        await page.setViewportSize({ width, height });
        await page.clock.setFixedTime(noon(open));
        await page.goto(base + route);
        await check(page, 'Who barely beats a Siberian Tiger?', '/extreme-diff#siberian-tiger');
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => {
            const band = document.querySelector('[data-vs-band]');
            const label = band.querySelector('b');
            const box = band.getBoundingClientRect();
            const original = label.textContent;
            const fits = ['Saltwater Crocodile', 'Greater Short-Horned Lizard', 'Leatherback Sea Turtle underwater'].every(name => {
                label.textContent = 'Who barely beats a ' + name + '?';
                const rect = label.getBoundingClientRect();
                return rect.height <= 2 * parseFloat(getComputedStyle(label).lineHeight) + 1 && label.scrollWidth <= label.clientWidth + 1
                    && rect.left >= box.left && rect.right <= box.right && rect.top >= box.top && band.querySelector('small').getBoundingClientRect().bottom <= box.bottom;
            });
            label.textContent = original;
            const visible = selector => {
                const element = document.querySelector(selector);
                const { left, top, width, height, bottom } = element.getBoundingClientRect();
                return bottom <= innerHeight && element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
            };
            const first = ['[data-vs-band]', '[data-ctab=tape]', '[data-ctab=verdict]', '[data-ctab=talk]', '.call-head b', '[data-vote-side=a]', '[data-vote-side=b]'].filter(selector => !visible(selector));
            for (const side of ['.side-a', '.side-b']) {
                const image = document.querySelector(side + ' [data-f-art] img').getBoundingClientRect();
                if (!image.width || !image.height || image.bottom > box.top || image.top < 0) first.push(side);
            }
            return { fits, height: box.height, first };
        });
        assert.ok(layout.fits, width + 'px long questions');
        assert.equal(layout.height, width < 901 ? 50 : height <= 820 ? 44 : 46);
        if (width === 390) {
            assert.deepEqual(layout.first, []);
            await page.locator('[data-pick=a]').click();
            await page.locator('[data-pk-q]').fill('Electric Eel');
            await page.locator('[data-pk-slug=electric-eel]').click();
            await check(page, 'Who barely beats an Electric Eel underwater?', '/extreme-diff#electric-eel');
            await page.goto(base + '/compare/human-vs-gorilla');
            await check(page, 'Who barely beats a Gorilla?', '/extreme-diff#gorilla', true);
            await page.goto(base + '/compare/human-vs-african-elephant');
            await check(page, 'Name an animal that barely wins', '/extreme-diff', true);
            for (const day of [secret - 1, secret]) {
                await page.clock.setFixedTime(noon(day));
                await page.goto(base + route);
                await check(page, 'Name an animal that barely wins', '/extreme-diff');
            }
        }
        await page.close();
    }
});
