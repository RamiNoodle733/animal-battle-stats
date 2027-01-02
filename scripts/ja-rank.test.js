'use strict';

// Run on the built site in Chromium and with BROWSER=webkit. All account and ranking replies stay in this test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const pages = require('./pages-only');
const { LEFT } = require('./page-errors');
const { replay } = require('../lib/rare');
const { SERVER } = require('../data/quiet-guests.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const ladders = require('../data/rare/abroad/ja/ladders.json');

const SITE = 'https://animalbattlestats.com', PAGE = '/ja/rare-spawn';
const safari = process.env.BROWSER === 'webkit';
let browser, server, local, together;
// Every question by the words on the page: an extra round may draw any of them, "bear or deer" too.
const idOf = new Map();
before(async () => {
    ({ together } = await import('../edge/together.mjs'));
    const { askOf } = (await import('../astro/src/lib/rare-abroad.mjs')).makeTongue('ja', game, game.count);
    for (const id of Object.keys(ladders)) idOf.set(askOf(id)[0].trim(), id);
    server = http.createServer(pages);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    local = 'http://127.0.0.1:' + server.address().port;
    const launch = { proxy: { server: 'http://127.0.0.1:9' } };
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? launch : {
        ...launch, channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined)
    });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

async function visit(t, width, height, member = true) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1' });
    t.after(() => ctx.close());
    ctx.setDefaultTimeout(25000);
    const wrong = [], calls = [], requests = [];
    const player = { id: 'p1', username: 'River', displayName: 'River', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, hasPassword: true,
        createdAt: '2026-12-24T12:00:00Z', economy: { rare: { played: 0, last: null, game: null } } };
    const gate = Promise.withResolvers();
    let board;
    async function api(request) {
        const params = new URL(request.url).searchParams;
        const action = params.get('action');
        calls.push(action);
        const reply = data => Response.json({ success: true, data });
        if (action === 'me') return reply({ user: member ? player : null });
        if (action === 'signup') { member = true; return reply({ user: player }); }
        if (action === 'rare-board') {
            assert.equal(params.get('tongue'), 'ja');
            assert.equal(params.get('day'), String(board.day));
            return reply(board);
        }
        if (action !== 'rare' && action !== 'daily-games') return reply({});
        const body = await request.json();
        const [sent] = body.games || body.rare;
        assert.equal(sent.tongue, 'ja');
        assert.ok(!('points' in sent));
        const { day, points, best, typed, picks } = replay(sent);
        const receipt = { day, tongue: 'ja', points, typed, picks, coins: 12, xp: 5, streak: 1, lines: [{ key: 'finish', coins: 12 }] };
        player.economy.rare = { day, last: day, played: 1, top: points, average: points, streak: 1, rarest: best, game: receipt };
        player.economy.extreme = { day, streak: 1, counted: false };
        const few = width === 320;
        board = { day, place: few ? 1 : 12, of: few ? 1 : 128, top: few ? [{ name: 'River', points, mine: true }]
            : Array.from({ length: 10 }, (_, i) => ({ name: i ? 'Runner' + i : 'LongRunnerNameThatMustFit', points: 700, mine: false })) };
        await gate.promise;
        return reply({ action: 'rare_spawn', days: [{ ...receipt, name: 'rare' }], coins: 12, xp: 5, progression: { level: 3, xp: 10, xpToNext: 15 }, wallet: 912, economy: player.economy, board });
    }
    await ctx.addInitScript(signed => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        localStorage['abs:lot'] = '0.5';
        if (signed) { localStorage['abs:in'] = '1'; localStorage['abs:seen'] = String(Date.now()); }
        const send = window.fetch.bind(window);
        navigator.sendBeacon = (url, body) => { send(url, { method: 'POST', body }).catch(() => {}); return true; };
    }, member);
    await ctx.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        // Our own server at its own address. What these pages ask there costs the Worker nothing, so it isn't in `requests`.
        if (url.origin === SERVER) {
            const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'authorization, content-type, x-clock, x-zone', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
            if (req.method() === 'OPTIONS' || url.pathname === '/api/tally') return route.fulfill({ status: 204, headers: cors });
            const own = await api(new Request(url, { method: req.method(), body: req.postData() || undefined, headers: req.headers() }));
            return route.fulfill({ status: own.status, headers: { ...cors, 'content-type': 'application/json' }, body: await own.text() }).catch(() => {});
        }
        if (url.origin !== SITE) return route.abort();
        let answer;
        if (!url.pathname.startsWith('/api/')) answer = await fetch(local + url.pathname + url.search, { redirect: 'manual' });
        else {
            requests.push(url.pathname);
            const request = new Request(url, { method: req.method(), body: req.postData() || undefined, headers: req.headers() });
            answer = url.pathname === '/api/together' ? await together(request, {}, undefined, api) : await api(request);
        }
        const headers = Object.fromEntries([...answer.headers].filter(([name]) => !/^(content-(encoding|length)|transfer-encoding)$/.test(name)));
        await route.fulfill({ status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) }).catch(() => {});
    });
    const page = await ctx.newPage();
    page.on('pageerror', error => { if (!LEFT.test(error.message)) wrong.push(error.message); });
    await page.goto(SITE + PAGE);
    await page.waitForFunction(who => window.ABS_AUTH === who, member ? 'user' : 'guest');
    return { page, calls, wrong, requests, player, release: gate.resolve };
}

async function round(page, more = false) {
    await page.locator(more ? '[data-more]:visible' : '[data-play]:visible').first().tap();
    const used = new Set();
    for (let i = 0; i < 7; ++i) {
        const input = page.locator('[data-text]');
        await input.waitFor();
        const title = (await page.locator('.rs-ask [data-ask]').textContent()).trim();
        assert.ok(idOf.has(title), title);
        const [name] = ladders[idOf.get(title)].find(([one]) => !used.has(one));
        used.add(name);
        await input.fill(name);
        await input.press('Enter');
        await page.locator('[data-result]').waitFor();
        await page.locator('[data-next]:visible').tap();
    }
    await page.locator('.rr-end .xd-x').waitFor();
}
const text = async node => (await node.textContent()).trim();
const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('dialog[open], .rr-end')].every(el => el.scrollWidth <= el.clientWidth + 1)));
const close = async box => { await box.locator('[data-close]').tap(); await box.waitFor({ state: 'hidden' }); };

for (const [width, height] of [[390, 664], [320, 568], [360, 560]]) {
    test(`Japanese records and the saved and returning rank at ${width} by ${height}`, async t => {
        const { page, calls, wrong, player, release } = await visit(t, width, height);
        const chip = page.locator('[data-player-chip].signed-in'), box = page.locator('.ja-records[open]');
        assert.equal(await chip.getAttribute('href'), '/profile');
        await chip.tap();
        assert.equal(await text(box.locator('h2')), 'マイ記録');
        assert.ok((await text(box)).includes('今日の7問を走ると、ここに記録が残ります。'));
        assert.equal(await box.locator('a').getAttribute('href'), '/profile');
        await fits(page);
        await close(box);
        await round(page);
        const plate = page.locator('.rr-rank'), share = page.locator('.rr-end [data-share]');
        await page.waitForFunction(() => document.querySelector('.rr-rank:disabled')?.offsetHeight > 0);
        const before = await share.boundingBox();
        release();
        const placed = plate.locator('strong', { hasText: '位' }); // the button stands there before the place does
        await placed.waitFor();
        const rect = await plate.boundingBox();
        assert.ok(rect.y >= 0 && rect.y + rect.height <= height, JSON.stringify(rect));
        assert.equal((await share.boundingBox()).y, before.y);
        assert.equal(await text(plate.locator('strong')), width === 320 ? 'いまのところ1位' : '12位');
        assert.equal(await text(plate.locator('small')), width === 320 ? '' : '128人中');
        await plate.tap();
        assert.equal(await text(box.locator('h2')), '今日のランキング');
        assert.equal(await box.locator('li').count(), width === 320 ? 1 : 11);
        assert.equal(await box.locator('.place-medal').count(), width === 320 ? 1 : 3);
        const mine = box.locator('[aria-current="true"]');
        assert.equal(await text(mine.locator('bdi')), 'River');
        assert.equal(await text(mine.locator('b')), player.economy.rare.top + 'km');
        assert.ok(!(await text(box)).includes(player.economy.rare.rarest[0]));
        await fits(page);
        await close(box);
        await chip.tap();
        await mine.waitFor();
        for (const line of ['連続日数', '走った回数', '最高記録', '平均', '一番レアだった動物', player.economy.rare.rarest[0], '912', '10 / 15 XP']) assert.ok((await text(box)).includes(line), line);
        await fits(page);
        await close(box);
        const ranks = () => calls.filter(action => action === 'rare' || action === 'rare-board');
        assert.deepEqual(ranks(), ['rare']);
        await page.reload();
        await placed.waitFor();
        await chip.tap();
        await mine.waitFor();
        await close(box);
        assert.deepEqual(ranks(), ['rare', 'rare-board']);
        await round(page, true);
        assert.ok(await plate.isHidden());
        assert.deepEqual(ranks(), ['rare', 'rare-board']);
        if (width === 390) {
            await page.goto(SITE + '/ja/wrong-size');
            await chip.waitFor();
            assert.deepEqual(ranks(), ['rare', 'rare-board']);
            await chip.tap();
            await mine.waitFor();
            await close(box);
            await chip.tap();
            await mine.waitFor();
            assert.deepEqual(ranks(), ['rare', 'rare-board', 'rare-board']);
        }
        assert.deepEqual(wrong, []);
    });
}

test('only the daily result promises a ranking, and the guest needs no API request', async t => {
    const { page, requests, wrong } = await visit(t, 390, 664, false);
    const chip = page.locator('[data-player-chip]'), box = page.locator('.ja-join[open]');
    for (const phase of ['start', 'day', 'extra']) {
        if (phase !== 'start') await round(page, phase === 'extra');
        const plate = page.locator('.rr-rank');
        assert.equal(await plate.isVisible(), phase === 'day');
        if (phase === 'day') {
            assert.equal(await text(plate), '今日のランキングに名前を載せる');
            const { y, height } = await plate.boundingBox();
            assert.ok(y + height <= 664, 'in sight without scrolling');
            await plate.tap();
        } else await chip.tap();
        await box.waitFor();
        assert.equal(await box.locator('[data-join-rank]').isVisible(), phase === 'day');
        if (phase === 'day') assert.equal(await text(box.locator('[data-join-rank]')), '今日のランキングにも名前が載ります。');
        await fits(page);
        await close(box);
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(wrong, []);
});

test('sign-up imports the guest result with its place, without a second request for it', async t => {
    const { page, release, calls, wrong } = await visit(t, 390, 664, false);
    await round(page);
    release();
    await page.locator('[data-player-chip]').tap();
    await page.locator('.ja-join[open] [type=submit]').tap();
    // (a guest sees the button too: what counts is the place on it)
    await page.locator('.rr-rank strong', { hasText: '位' }).waitFor();
    assert.equal(await text(page.locator('.rr-rank strong')), '12位');
    assert.deepEqual(calls.filter(action => ['rare', 'rare-board', 'daily-games'].includes(action)), ['daily-games']);
    assert.deepEqual(wrong, []);
});
