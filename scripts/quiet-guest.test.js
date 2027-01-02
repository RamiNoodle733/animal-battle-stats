'use strict';

// What the Japanese game costs on a day when a film brings thousands of guests (astro/src/scripts/quiet-guest.js, data/quiet-guests.mjs):
// twenty guests and two players with an account play a round, and every request that would wake our Worker is counted (`asked`), and apart from
// them what goes straight to our own server (`own`). The pages are the built ones under the real address, in a browser that isn't a robot's.
// Everything is answered here, so nothing is counted for real.
// node --test scripts/quiet-guest.test.js   (BROWSER=webkit for Safari's engine)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const pages = require('./pages-only');
const { LEFT } = require('./page-errors');
const { SERVER, SPEAKS_FOR } = require('../data/quiet-guests.mjs');
const { createRelay, toCounter } = require('../server/tally-relay');
const game = require('../data/rare/abroad/ja/game.json');
const ladders = require('../data/rare/abroad/ja/ladders.json');

const SITE = 'https://animalbattlestats.com', PAGE = '/ja/rare-spawn', TEN = SPEAKS_FOR[PAGE], SECRET = 'k'.repeat(40);
const safari = process.env.BROWSER === 'webkit';
let server, local, browser, together, tally;
const idOf = new Map(); // every question by the words on the page, whatever today's are
before(async () => {
    ({ together } = await import('../edge/together.mjs'));
    ({ tally } = await import('../edge/tally.mjs'));
    const { askOf } = (await import('../astro/src/lib/rare-abroad.mjs')).makeTongue('ja', game, game.count);
    for (const id of Object.keys(ladders)) idOf.set(askOf(id)[0].trim(), id);
    server = http.createServer(pages);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    local = `http://127.0.0.1:${server.address().port}`;
    const launch = { proxy: { server: 'http://127.0.0.1:9' } }; // nothing listens there
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? launch : { ...launch, channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

const USER = {
    id: 'p1', username: 'SleepyOtter', displayName: 'SleepyOtter', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, hasPassword: true, createdAt: '2026-12-24T12:00:00Z',
    economy: { rare: { day: 0, streak: 0, saving: false, best: 0, played: 0, top: 0, average: 0, rarest: null, last: null, game: null } }
};
// One visitor with a browser of their own. `sums` is what the real counter would have added up.
// `used`: Cloudflare's share of the day is used up. `down`: our own server doesn't answer either.
async function visitor(t, { lot = 0.5, member = false, used = false, down = false, sums = {}, path = PAGE } = {}) {
    const asked = [], own = [], share = { used, down };
    let signedIn = member;
    const env = { PUBLIC_ABS_VIP: 'on', ABS_EDGE_SECRET: SECRET, TALLY: { idFromName: (name) => name, get: () => ({ fetch: async (_, { body }) => { for (const [what, n] of JSON.parse(body)) sums[what] = (sums[what] || 0) + n; return new Response(null, { status: 204 }); } }) } };
    // Our own server sends the counts on, as it does for real.
    const relay = createRelay({ post: async (part) => {
        const sent = [];
        await toCounter('animalbattlestats.com', SECRET, async (to, init) => { sent.push(new Request(to, init)); return Response.json({ rows: part.rows.length }); })(part);
        return (await tally(sent[0], env)).ok;
    } });
    const api = async (request) => {
        const { pathname, searchParams } = new URL(request.url), action = searchParams.get('action');
        if (pathname === '/api/tally') return tally(request, env);
        if (action === 'signup') signedIn = true;
        const user = signedIn ? USER : null;
        if (action === 'game-record' && request.method === 'POST') return Response.json({ success: true, data: { kept: (await request.json()).rounds.map((_, i) => i), refused: [] } });
        const body = { me: { success: true, data: { user, ...(user && { token: 'key' }) } }, signup: { success: true, data: { user: USER, token: 'key' } }, providers: { success: true, data: { google: true, roblox: true, github: true, email: true } },
            name: { free: false, ideas: ['TinyOtter', 'SoloOtter'] }, league: { success: true, data: { leagues: [] } }, rare: { success: true, data: { action: 'rare_spawn', days: [], progression: { level: 3, xp: 5, xpToNext: 15 }, economy: USER.economy } } }[action] || { success: true };
        return Response.json(body);
    };
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: !safari, hasTouch: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1' });
    t.after(() => context.close());
    context.setDefaultTimeout(30000);
    await context.addInitScript(({ lot, member }) => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        // A beacon can slip past a test, a request can't.
        const out = window.fetch.bind(window);
        navigator.sendBeacon = (to, body) => { out(to, { method: 'POST', body, keepalive: true }).catch(() => {}); return true; };
        localStorage['abs:lot'] ||= String(lot);
        if (member) { localStorage['abs:in'] ||= '1'; localStorage['abs:seen'] ||= String(Date.now()); }
    }, { lot, member });
    await context.route('**/*', async (route) => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === SERVER) {
            const body = request.postData() || undefined, cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Clock, X-Extreme, X-Zone', 'Access-Control-Expose-Headers': 'Date, X-Game-Day' };
            if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            own.push(`${request.method()} ${url.pathname}${url.search}${url.pathname === '/api/tally' ? ' ' + body : ''}`);
            if (share.down) return route.abort();
            let answer;
            if (url.pathname === '/api/tally') {
                answer = new Response(null, { status: relay.take(body) });
                await relay.flush();
            } else {
                // It can't see the cookie there.
                const signed = request.headers().authorization === 'Bearer key', was = signedIn;
                signedIn = signed;
                answer = await api(new Request(url, { method: request.method(), headers: request.headers(), body }));
                signedIn = was || signedIn;
                // (server/tally-relay.js knows that nobody gets through)
                if (share.used && url.searchParams.get('action') === 'providers') answer = Response.json({ success: true, data: { google: false, roblox: false, github: false, email: true } });
            }
            return route.fulfill({ status: answer.status, headers: { ...Object.fromEntries(answer.headers), ...cors }, body: Buffer.from(await answer.arrayBuffer()) }).catch(() => {});
        }
        if (url.origin !== SITE) return route.abort();
        let answer;
        if (!url.pathname.startsWith('/api/')) answer = await fetch(local + url.pathname + url.search, { redirect: 'manual' });
        else {
            const body = request.postData() || undefined, all = url.pathname === '/api/together';
            asked.push(all ? JSON.parse(body).map(({ m, u, b }) => `${m} ${u.replace(/^.*action=/, '')}${u === '/api/tally' ? ' ' + b : ''}`).join(', ') : `${request.method()} ${url.pathname}${url.search}`);
            if (share.used) return route.fulfill({ status: 429, contentType: 'text/html; charset=UTF-8', body: '<title>Error 1027</title>' }).catch(() => {});
            const to = new Request(url, { method: request.method(), headers: request.headers(), body });
            answer = await (all ? together(to, env, undefined, api) : api(to));
        }
        const headers = Object.fromEntries([...answer.headers].filter(([name]) => !/^(content-(encoding|length)|transfer-encoding)$/.test(name)));
        await route.fulfill({ status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) }).catch(() => {}); // the page is gone
    });
    const page = await context.newPage();
    Object.assign(page, { asked, own, share, wrong: [] });
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    await page.goto(SITE + path, { waitUntil: 'load' });
    await page.waitForFunction((who) => window.ABS_AUTH === who, member && !used ? 'user' : 'guest');
    return page;
}
// `odd` is typed first: a name the game doesn't have.
async function round(page, odd) {
    await page.locator('[data-play]:visible, [data-more]:visible').first().tap();
    const used = new Set();
    for (let question = 0; question < 7; question += 1) {
        const input = page.locator('[data-text]');
        await input.waitFor({ state: 'visible' });
        const title = (await page.locator('.rs-ask [data-ask]').textContent()).trim();
        assert.ok(idOf.has(title), title);
        const [name] = ladders[idOf.get(title)].find(([one]) => !used.has(one));
        used.add(name);
        if (odd && !question) {
            await input.fill(odd);
            await input.press('Enter');
            // (on the first question another line can stand there)
            await page.waitForFunction(() => document.querySelector('[data-says]').textContent.includes('見つからない'));
        }
        await input.fill(name);
        await input.press('Enter');
        await page.locator('[data-result]').waitFor({ state: 'visible' });
        await page.locator('[data-next]:visible').tap();
    }
    await page.locator('.rr-end .xd-x').waitFor();
    return [...used];
}
// As a browser does it when somebody goes to another site.
const leave = async (page) => {
    await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide'));
        for (const [name, value] of [['hidden', true], ['visibilityState', 'hidden']]) Object.defineProperty(document, name, { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(700);
};

test('twenty guests and two players: eighteen guests cost nothing, two are counted for all of them, and the rest goes past the Worker', async (t) => {
    const sums = {}, left = Array.from({ length: 22 }, (_, i) => ({ member: i > 19, lot: i === 20 ? 0.04 : [0.0312, 0.0444, 0.0777][i] ?? 0.1 + i * 0.04, sums })), done = [];
    const play = async () => {
        for (let who; (who = left.shift());) {
            const page = await visitor(t, who);
            const answers = await round(page, 'テストウミウシ');
            await page.waitForTimeout(1500);
            // Ten minutes on the page: who is here was said once, and nobody asks again.
            const before = page.asked.length;
            assert.deepEqual(await page.evaluate(() => Promise.all([1, 2, 3].map(() => fetch('/api/community?action=ping', { method: 'POST', body: '{}' }).then(({ status }) => status)))), [204, 204, 204]);
            assert.equal(page.asked.length, before);
            await leave(page);
            assert.deepEqual(page.wrong, []);
            assert.ok(!page.asked.some((line) => line.includes('/api/tally')), 'the counts go to our own server: ' + page.asked.join(' | '));
            const withAnswers = page.own.filter(line => line.includes('said_'));
            assert.equal(withAnswers.length, who.lot < 0.1 ? 1 : 0);
            if (withAnswers.length) {
                const [line] = withAnswers;
                // The guest who isn't drawn for the numbers sends only the seven answers.
                const finish = who.lot < 1 / TEN ? `rare_finish_ja*${TEN} said_` : 'POST /api/tally said_';
                assert.ok(line.includes(finish), line);
                assert.deepEqual(line.match(/said_\d+_([^, ]+)/)?.[1].split('|').map(name => name.replace(/~/g, ' ')), answers);
                assert.ok(line.includes(' gap_テストウミウシ'), 'and the name the game doesn\'t know: ' + line);
            }
            done.push({ ...who, asked: page.asked, own: page.own });
            await page.context().close();
        }
    };
    await Promise.all([play(), play(), play(), play()]);
    const cost = (fits) => done.filter(fits).map(({ asked }) => asked.length);
    const quiet = cost(({ member, lot }) => !member && lot >= 0.1), answers = cost(({ member, lot }) => !member && lot >= 1 / TEN && lot < 0.1), drawn = cost(({ member, lot }) => !member && lot < 1 / TEN), members = cost(({ member }) => member);
    t.diagnostic(`requests: 17 guests ${quiet.join(' ')} | 1 with answers ${answers.join(' ')} | 2 drawn ${drawn.join(' ')} | 2 with an account ${members.join(' ')} | counted ${JSON.stringify(sums)}`);
    for (const { member, lot, asked, own } of done) if (member || lot < 1 / TEN) t.diagnostic(`${member ? 'account' : 'drawn'}: ${asked.join(' | ')} | straight: ${own.join(' | ')}`);
    assert.deepEqual(quiet, Array(17).fill(0));
    assert.deepEqual(answers, [0]);
    // That they came, and that they left.
    assert.ok(drawn.length === 2 && drawn.every((n) => n > 0 && n <= 2), String(drawn));
    // Who somebody is. The day's round, its place in the record and that they left go straight to our own server.
    assert.ok(members.length === 2 && members.every((n) => n > 0 && n <= 2), String(members));
    for (const { own } of done.filter(({ member }) => member)) assert.ok(own.some((line) => /^POST .*action=rare$/.test(line)), own.join(' | '));
    // (one of the two players was drawn as well)
    assert.deepEqual([sums.came_ja_rare, sums.rare_start_ja, sums.rare_finish_ja, sums.offer_seen], [3 * TEN, 3 * TEN, 3 * TEN, 2 * TEN]);
});

test('a guest nobody counted makes an account with one tap, and from then on the server knows them', async (t) => {
    const sums = {};
    const page = await visitor(t, { sums });
    await round(page);
    const keep = page.locator('.join-quick:visible').first();
    await keep.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => /[A-Z][a-z]+[A-Z]/.test(document.querySelector('.join-quick')?.textContent || ''));
    assert.deepEqual(page.asked, []);
    await keep.tap();
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    assert.ok(page.asked.some((one) => /signup/.test(one)), page.asked.join(' | '));
    assert.ok(page.asked.some((one) => /GET me/.test(one)), page.asked.join(' | '));
    await page.waitForTimeout(500);
    await leave(page);
    assert.equal(sums.sign_up, 1);
    assert.deepEqual(page.wrong, []);
});

test('新規登録 opens over the game with a name in it, and one tap makes the account', async (t) => {
    for (const path of [PAGE, '/ja/wrong-size', '/ja/extreme-diff']) {
        const page = await visitor(t, { path });
        const chip = page.locator('[data-player-chip]'), box = page.locator('.ja-join'), before = page.asked.length;
        await chip.tap();
        await page.locator('.ja-join[open]').waitFor();
        await page.locator('.ja-join [data-close]').tap();
        await page.waitForFunction(() => !document.querySelector('.ja-join').open);
        await chip.tap();
        await page.locator('.ja-join[open]').waitFor();
        assert.equal(await box.count(), 1);
        assert.equal(new URL(page.url()).pathname, path);
        await box.locator('[data-join-with="google"]').waitFor();
        const name = await box.locator('input').inputValue();
        assert.match(name, /^[A-Z][a-z]+[A-Z][a-z]+\d\d$/);
        // One field, no password, the button in sight, and nothing asked so far.
        assert.equal(await box.locator('input').count(), 1);
        const make = await box.locator('[type=submit]').boundingBox();
        assert.ok(make.y > 0 && make.y + make.height < 664 && make.height >= 44, JSON.stringify(make));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(page.asked.length, before, page.asked.join(' | '));
        await box.locator('[type=submit]').tap();
        await page.waitForFunction(() => window.ABS_AUTH === 'user');
        assert.ok(page.asked.some((one) => /signup/.test(one)), page.asked.join(' | '));
        await page.waitForFunction((name) => document.querySelector('.toast')?.textContent.startsWith(name), name);
        assert.equal(new URL(page.url()).pathname, path);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    }
});

test('after a round the button at the top keeps it', async (t) => {
    const page = await visitor(t), chip = page.locator('[data-player-chip]');
    assert.equal((await chip.locator('.who').textContent()).trim(), '新規登録');
    await round(page);
    await page.waitForFunction(() => document.querySelector('[data-player-chip] .who').textContent === '記録を残す');
    const sum = await page.locator('[data-rare]').getAttribute('data-sum');
    assert.ok(Number(sum) > 0);
    await chip.tap();
    await page.locator('.ja-join[open]').waitFor();
    assert.equal(await page.locator('.ja-join h2').textContent(), sum + 'kmを残す');
    await page.locator('.ja-join [type=submit]').tap();
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    // The round is still there, and now it is on the account.
    await page.locator('.rr-end .xd-x').waitFor();
    assert.equal(await page.locator('[data-rare]').getAttribute('data-sum'), sum);
    assert.ok(!(await chip.getAttribute('class')).includes('keep'));
    assert.deepEqual(page.wrong, []);
});

test('an account plays three rounds, and they go into its record together', async (t) => {
    const page = await visitor(t, { member: true });
    for (let i = 0; i < 3; i += 1) await round(page);
    // (a plain list, or one with the best round beside it: game-record.mjs)
    const waiting = (n) => page.waitForFunction((count) => { const kept = JSON.parse(localStorage['abs-record-rare'] || '[]'); return (kept.rows || kept).length === count; }, n);
    await waiting(3);
    const of = (action) => [...page.asked, ...page.own].filter((one) => one.includes('action=' + action)).length;
    assert.deepEqual([of('rare'), of('game-record')], [1, 0], page.asked.join(' | '));
    await leave(page);
    assert.equal(of('game-record'), 1, page.asked.join(' | '));
    await waiting(0);
    t.diagnostic('three rounds of an account: ' + page.asked.join(' | ') + ' | straight: ' + page.own.join(' | '));
    assert.ok(page.asked.length <= 2, page.asked.join(' | '));
    assert.deepEqual(page.wrong, []);
});

test('when the day\'s requests are used up, nobody looks logged out, and the round waits on the phone until the server answers again', async (t) => {
    const page = await visitor(t, { member: true, used: true }), chip = page.locator('[data-player-chip]');
    const day = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => /^abs-rare-ja-\d+$/.test(key)).map(([, value]) => JSON.parse(value))[0]);
    assert.equal((await chip.locator('.who').innerText()).trim(), 'マイ記録');
    assert.ok(await chip.evaluate((node) => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().right <= innerWidth));
    await round(page);
    await page.locator('[data-pay-part="say"]').getByText('サーバーの応答がないよ').waitFor();
    assert.equal(await page.locator('.join-quick:visible, [data-pay-part="join"]:visible').count(), 0, 'no offer to sign up');
    assert.ok(!(await day()).saved);
    // The new day's share has begun: a tap on the name asks again, and the round goes up.
    page.share.used = false;
    await chip.tap();
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => /^abs-rare-ja-\d+$/.test(key) && JSON.parse(value).saved));
    assert.ok([...page.asked, ...page.own].some((one) => one.startsWith('POST') && /action=(rare|daily-games)/.test(one)), page.own.join(' | '));
    assert.deepEqual(page.wrong, []);
});

test('when the day\'s requests are used up, signing up goes on at our own server, and the round goes along', async (t) => {
    const page = await visitor(t, { used: true }), chip = page.locator('[data-player-chip]');
    await round(page);
    await chip.tap();
    await page.locator('.ja-join[open]').waitFor();
    // Google and Roblox come back through Cloudflare, which lets nobody through now.
    await page.waitForTimeout(600);
    assert.ok(page.own.some((line) => line.endsWith('action=providers')), page.own.join(' | '));
    assert.equal(await page.locator('[data-join-with]:visible').count(), 0);
    await page.locator('.ja-join[open] [type=submit]').tap();
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => /^abs-rare-ja-\d+$/.test(key) && JSON.parse(value).saved));
    assert.equal(await page.evaluate(() => localStorage['abs:key']), 'key');
    // The next page still knows them, and with the new day's share the cookie takes over.
    await page.goto(SITE + PAGE, { waitUntil: 'load' });
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    page.share.used = false;
    await page.goto(SITE + PAGE, { waitUntil: 'load' });
    await page.waitForFunction(() => window.ABS_AUTH === 'user' && !localStorage['abs:key']);
    assert.deepEqual(page.wrong, []);
});

test('when nobody answers at all, signing up says until when', async (t) => {
    const page = await visitor(t, { used: true, down: true });
    await page.locator('[data-player-chip]').tap();
    await page.locator('.ja-join[open] [type=submit]').tap();
    await page.locator('.ja-join').getByText('登録は9:00までお休み中').waitFor();
    assert.deepEqual(page.wrong, []);
});

test('while a question runs, the sign-up is out of the way', async (t) => {
    const page = await visitor(t);
    const shown = () => page.locator('[data-player-chip]').evaluate((node) => getComputedStyle(node).visibility);
    assert.equal(await shown(), 'visible');
    await page.locator('[data-play]:visible').first().tap();
    await page.locator('[data-text]').waitFor({ state: 'visible' });
    // (with less motion switched on, a change of style is there one frame later)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-player-chip]')).visibility === 'hidden');
});

test('when the day\'s requests are used up, a round plays to its end and can still be posted', async (t) => {
    for (const lot of [0.5, 0.01]) {
        const page = await visitor(t, { lot, used: true });
        await round(page);
        assert.match(await page.locator('.rr-end .xd-x').getAttribute('href'), /^https:\/\/x\.com\/intent\/tweet\?/);
        assert.deepEqual(page.wrong, []);
    }
});
