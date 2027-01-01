'use strict';

const { test, before, after } = require('node:test');
const { WIN_KEEP } = require('../astro/src/lib/win-keep.mjs');
const { HELD } = require('../astro/src/lib/held.mjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { FIRST, weekEnd } = require('../astro/src/lib/week.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { hiddenOn } = require('../astro/src/lib/mystery.mjs');
const { unhide } = require('../astro/src/lib/again.mjs');
const { id } = require('../data/zoom.json').find((photo) => unhide(photo.id) === 'hedgehog');
const { payFor, EXTRA } = require('../lib/extreme-pay.mjs');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');
const live = 'https://animalbattlestats.com';
const now = FIRST + 43200000;
const day = dayNumber(now);
const picks = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const game = { day, score: 420, picks, streak: 1, ...payFor(420, 1) };
const saved = { ['abs-extreme-diff-' + day]: game };
const week = { n: 1, starts: FIRST, ends: weekEnd(1), began: true };
const block = '[data-week-place]';
const ready = block + '[aria-busy="false"]:visible';
const me = 'test_otter';
const suggestion = 'TinyWolverine';
const row = (rank, username, rankedXp, you = false) => ({
    rank, username, profileUrl: username ? '/profile/' + username : null, level: 3, profileAnimal: 'Tiger', rankedXp, you
});
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

function account(left = EXTRA.most) {
    return { id: 'p1', username: me, displayName: me, level: 3, xp: 5, lifetimeXp: 142, xpToNext: 30, battlePoints: 0,
        economy: { extreme: { day, last: null, streak: 0, played: 0, game: null, extra: { left } }, ready: 0, next: null } };
}
function standings(state, xp) {
    const place = state.place;
    const ahead = row(place - 1, 'rhino_szn', xp + 59);
    const own = { ...row(place, state.user?.username || null, xp, true), ...state.sign };
    const behind = row(place + 1, 'mako', xp - 30);
    const rows = [...(place > 1 ? [ahead] : []), own, ...(state.alone ? [] : [behind])];
    if (place === 1 && state.week?.length >= 3) rows.push(row(3, 'otter', xp - 40));
    return { week, players: place + 1, place, xp, missing: place > 1 ? 60 : null, next: place > 1 ? { ...ahead, xp: ahead.rankedXp } : null, rows };
}

async function visit(t, { width = 375, height = 812, user = null, store = saved, time = now, place = 14, ...options } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    t.after(() => context.close());
    const page = await context.newPage();
    const state = { page, user, place, calls: [], boards: [], signups: [], errors: [], ...options };
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) state.errors.push(error.message); });
    await page.clock.install({ time });
    await page.addInitScript((store) => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        window.counts = [];
        window.reminders = [];
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, name) => {
            if (url === '/api/tally' && /^(week|table)_/.test(name)) window.counts.push(name);
            if (url === '/api/tally' && /^remind_/.test(name)) window.reminders.push(name);
            return true;
        } });
        for (const [key, value] of Object.entries(store)) localStorage.setItem(key, JSON.stringify(value));
    }, user ? { ...store, 'abs:been': 1 } : store);
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== live) return route.abort();
        const { pathname, search, searchParams } = url;
        if (!pathname.startsWith('/api/')) {
            const answer = await fetch(origin + pathname + search);
            const body = Buffer.from(await answer.arrayBuffer());
            return route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') || undefined, body }).catch(() => { /* the page is closed already */ });
        }
        if (/^\/api\/next\/\d+\/[1-6]\.webp$/.test(pathname)) return route.fulfill({ path: path.join(__dirname, '..', 'images', 'zoom', id, path.basename(pathname)), contentType: 'image/webp' });
        const action = searchParams.get('action');
        if (['week', 'leaderboard', 'league', 'signup', 'extreme'].includes(action)) {
            assert.equal(route.request().headers()['x-clock'], '0', action);
        }
        const ok = (data) => route.fulfill({ json: { success: true, data } });
        if (action === 'me') return ok({ user: state.user });
        if (action === 'league') return ok({ leagues: state.leagues || [] });
        if (action === 'world' && state.world) return ok(state.world);
        if (action === 'name') {
            await state.idea;
            return route.fulfill({ json: { success: true, free: true, ideas: [suggestion] } });
        }
        if (action === 'signup') {
            const { username, quick } = route.request().postDataJSON();
            state.signups.push({ username, quick });
            state.user = { ...account(), username, displayName: username };
            return ok({ user: state.user });
        }
        if (action === 'providers') return ok(await state.providers || {});
        if (action === 'extreme') {
            state.calls.push('saving');
            await state.saving;
            Object.assign(state.user.economy.extreme, { game, last: day, played: 1, streak: 1 });
            state.calls.push('paid');
            if (state.joinedRows) {
                state.week = state.joinedRows;
                state.place = state.week.find(row => row.username === state.user.username).rank;
            }
            return ok({ action: 'extreme_diff', days: [game], coins: game.coins, xp: game.xp, levelsGained: [], progression: { level: 3, xp: 5, xpToNext: 30 }, economy: state.user.economy });
        }
        if (action === 'week') {
            const xp = searchParams.get('xp');
            state.calls.push(xp || 'account');
            await state.hold;
            if (state.failure === 'broken') return route.fulfill({ body: '{', contentType: 'application/json' });
            if (state.failure === 'missing') return route.abort();
            if (!state.place) return ok({ week, players: 3, place: null, xp: 0, rows: [] });
            return ok(standings(state, Number(xp) || game.xp));
        }
        if (action === 'leaderboard') {
            const board = searchParams.get('board');
            state.boards.push(board);
            const offset = Number(searchParams.get('offset'));
            const data = (state[board] || []).slice(offset, offset + 30);
            return route.fulfill({ json: { success: true, board, week, data, count: data.length, nextOffset: offset + 30 < state[board]?.length ? offset + 30 : null } });
        }
        return route.fulfill({ status: 401, json: {} });
    });
    await oneByOne(page);
    state.go = (link = '/extreme-diff') => page.goto(live + link);
    return state;
}

async function geometry(page) {
    await page.evaluate(() => document.fonts.ready);
    return page.evaluate(() => {
        const rect = (what) => document.querySelector(what).getBoundingClientRect();
        const { top, bottom, height } = rect('[data-week-place]');
        const score = rect('[data-strip]').bottom;
        const more = rect('[data-again]').bottom;
        const pay = rect('.xd-pay').top;
        return { top, bottom, height, score, more, pay };
    });
}

for (const [width, height] of [[375, 812], [320, 568], [1366, 768]]) for (const member of [true, false]) {
    test(`${member ? 'account' : 'guest'} under the score, ${width} x ${height}`, async (t) => {
        const hold = Promise.withResolvers();
        const idea = Promise.withResolvers();
        const state = await visit(t, { width, height, user: member ? account() : null, hold: hold.promise, idea: idea.promise });
        const { page } = state;
        await state.go();
        await page.locator(block + '[aria-busy="true"] li:nth-child(3)').waitFor();
        const before = await geometry(page);
        const rowHeight = 62; // the buttons stand above the three rows, and a guest's under them
        assert.equal(await page.locator(block + ' li:nth-child(2)').evaluate(row => row.offsetHeight), rowHeight);
        assert.ok(before.score <= before.more && before.more <= before.top && before.bottom <= before.pay);
        // Your seven fights follow the coins on a phone and stand beside them on a wide screen.
        assert.equal(await page.locator(width <= 760 ? '.xd-result > [data-pay] ~ .xd-recap' : '.xd-over > .xd-recap').count(), 1);
        assert.ok(before.more <= height, 'seven more fights are on the first screen');
        hold.resolve();
        await page.locator(ready).waitFor();
        assert.deepEqual(await geometry(page), before);
        if (!member) {
            const take = page.locator('[data-week-join]');
            assert.equal(await take.textContent(), 'Take 14th place');
            const rect = await take.boundingBox();
            idea.resolve();
            await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent === 'Take 14th place\n' + name, suggestion);
            assert.deepEqual(await geometry(page), before);
            // Nobody sees less than half a pixel, and fonts round differently from one computer to the next.
            const now = await take.boundingBox();
            for (const side of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(now[side] - rect[side]) < 0.5, `${side} moves from ${rect[side]} to ${now[side]}`);
            if (width === 1366) assert.ok(rect.y + rect.height <= height,
                `Guest button ends at ${rect.y + rect.height}px on a ${height}px screen`);
        }
        assert.deepEqual(state.calls, member ? ['saving', 'paid', 'account'] : ['142']);
        assert.equal(await page.locator(block + ' h3').textContent(), member ? 'You’re 14th this week' : 'You’d be 14th this week');
        assert.deepEqual(await page.locator('.wp-line > b:first-child').allTextContents(), ['13', '14', '15']);
        assert.deepEqual(await page.locator('.wp-line > strong').allTextContents(), ['201 XP', '142 XP', '112 XP']);
        assert.equal(await page.locator('.wp-hint').textContent(), '60 XP more and you pass rhino_szn');
        assert.match(await page.locator(block + ' .is-me').textContent(), /You/);
        assert.equal(await page.locator('[data-week-play]').count(), 0, 'the big button above is the way to one more round');
        assert.equal(await page.locator('[data-again].btn-gold').textContent(), 'Play 7 more fights' + (WIN_KEEP ? 'A bear can win the first one' : '+50 BP +40 XP') + (member ? '' : ' · 1 left today'));
        assert.equal(await page.locator('[data-week-join]').count(), member ? 0 : 1);
        assert.ok(await page.evaluate(rowHeight => {
            const mine = document.querySelector('.week-place .is-me');
            // Your own row stands on the strong plate, the others on the plain one.
            const plate = (row) => getComputedStyle(row).backgroundImage;
            const gold = plate(mine).includes('hex-card') && plate(document.querySelector('.week-place li:not(.is-me)')).includes('hex-panel');
            const buttons = [...mine.querySelectorAll('button')];
            return gold && mine.getBoundingClientRect().height === rowHeight &&
                document.querySelector('.week-place li:not(.is-me)').getBoundingClientRect().height === 44 &&
                buttons.every(button => button.getBoundingClientRect().bottom <= mine.getBoundingClientRect().bottom) &&
                [...document.querySelectorAll('.week-place, .wp-actions button, .wp-door > .btn')].every((el) => el.scrollWidth <= el.clientWidth + 1);
        }, rowHeight));
        assert.equal(await page.locator('[data-pay] .xd-join').count(), Number(member), 'a guest has one offer, not two');
        await page.locator('[data-again]').evaluate(button => button.click());
        await page.waitForFunction(() => document.querySelector('[data-extreme][data-phase="pick"]'));
        assert.deepEqual(state.errors, []);
    });
}

for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) test(`Google, Roblox and a log-in stand under the place at ${width}, and nothing moves when they come`, async t => {
    const offered = Promise.withResolvers();
    const world = { day, players: 10, finished: 11, top: [], mine: { place: 2, guest: true, score: game.score, below: 9 } };
    const { page, go, errors } = await visit(t, { width, height, world, providers: offered.promise });
    await go();
    await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    await page.locator('[data-place] a').waitFor();
    assert.match(await page.locator('.wp-waits').textContent(), /^\d+ BP and \d+ XP are waiting for you\.$/);
    const take = page.locator('[data-week-join]');
    const [before, button] = [await geometry(page), await take.boundingBox()];
    offered.resolve({ google: true, roblox: true });
    const ways = ['[data-join-with=google]', '[data-join-with=roblox]', '[data-join-login]'].map(way => page.locator('.wp-door ' + way));
    await ways[1].waitFor();
    assert.deepEqual(await geometry(page), before);
    assert.deepEqual(await take.boundingBox(), button);
    const [google, roblox, login] = await Promise.all(ways.map(way => way.boundingBox()));
    assert.ok(button.y + button.height <= google.y && google.height >= 44 && Math.abs(google.y - roblox.y) < 1);
    assert.ok(google.x + google.width <= roblox.x && roblox.x + roblox.width <= login.x && login.x + login.width <= width);
    assert.match(await ways[1].getAttribute('href'), /roblox-start&returnTo=%2Fextreme-diff/);
    // The line about the day's place leads to the same door.
    await page.locator('[data-place] a').click();
    assert.ok(await take.evaluate(node => node === document.activeElement));
    assert.equal(new URL(page.url()).pathname, '/extreme-diff');
    const { y, height: high } = await take.boundingBox();
    assert.ok(y >= 0 && y + high <= height);
    assert.deepEqual(errors, []);
});

for (const [width, height] of [[320, 568], [390, 664]]) test(`daily countdown below the coins, and only One Ton asks about a reminder at the limit, at ${width} x ${height}`, async t => {
    const world = { day, players: 10, finished: 11, top: [], mine: { place: 2, guest: true, score: game.score, below: 9 } };
    const ton = { runs: { ['day-' + day]: { key: day, n: 0, picks: ['african-lion'], stopped: true, finished: true } } };
    const { page, go, errors } = await visit(t, { width, height, world, store: { ...saved, 'abs-one-ton': ton } });
    if (width === 320) await page.addInitScript(() => { delete window.PushManager; });
    await go();
    await page.locator(ready).waitFor();
    await page.locator('[data-place] a').waitFor();
    await page.locator('.xd-result > [data-pay="guest"] ~ [data-remind]').waitFor();
    const before = await geometry(page);
    const countdown = page.locator('.xd-result > [data-remind] [data-countdown]');
    await countdown.waitFor();
    const line = await countdown.evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return { ...node.getBoundingClientRect().toJSON(), lines: range.getClientRects().length };
    });
    const coins = await page.locator('.xd-result > [data-pay]').evaluate(node => node.getBoundingClientRect().bottom);
    assert.ok(before.bottom <= before.pay && coins <= line.top && line.height > 0);
    assert.equal(line.lines, 1);
    assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.reminders), []);

    // A change in another tab can bring up the limit and then release it without a reload.
    const refresh = used => page.evaluate(({ day, used }) => {
        localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day, starts: used ? ['extra-1-a'] : [] } }));
        document.dispatchEvent(new Event('visibilitychange'));
    }, { day, used });
    await refresh(true);
    await page.locator('[data-limit] :is([data-free-round], [type=submit]):visible').first().waitFor();
    assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
    await refresh(false);
    await countdown.waitFor();
    assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.reminders), []);

    await refresh(true);
    await go('/one-ton');
    const button = page.locator('[data-limit] [data-remind] .btn:visible');
    await button.waitFor();
    await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => window.reminders.includes('remind_seen'));
    assert.deepEqual(await page.evaluate(() => window.reminders), ['remind_seen']);
    if (width === 320) {
        await button.evaluate(button => {
            button.addEventListener('click', event => event.preventDefault(), { once: true });
            button.click();
        });
        await page.waitForFunction(() => window.reminders.includes('remind_add'));
        assert.deepEqual(await page.evaluate(() => window.reminders), ['remind_seen', 'remind_tap', 'remind_add']);
    }
    assert.deepEqual(errors, []);
});

for (const [width, height] of [[320, 568], [390, 664]]) test(`the animals a guest won are a reason under their place at ${width} x ${height}`, { skip: !WIN_KEEP }, async t => {
    const row = { d: day, r: 17, p: ['leopard', 'sun-bear', ...picks.slice(2)], o: Array(7).fill('fox'), g: 'eexxxxx', h: [1, 9, 50, 50, 50, 50, 50], s: 190 };
    const { page, go, errors } = await visit(t, { width, height, store: { ...saved, 'abs-rounds-import': [], 'abs-rounds': [row] } });
    await go();
    await page.locator(ready).waitFor();
    const why = page.locator('.wp-door [data-join-why]');
    await why.waitFor();
    assert.equal(await why.textContent(), 'Make a free account to keep it, and your 2 animals.');
    const [take, reason] = [await page.locator('[data-week-join]').boundingBox(), await why.boundingBox()];
    assert.ok(reason.y >= take.y + take.height && reason.x >= 0 && reason.x + reason.width <= width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
});

test('signup stays here and the account waits for payment, with each step counted once', async (t) => {
    const saving = Promise.withResolvers();
    const idea = Promise.withResolvers();
    const state = await visit(t, { saving: saving.promise, idea: idea.promise, store: { ...saved, 'abs-pending-votes': [{ kind: 'fight', at: now }] } });
    const { page } = state;
    await state.go();
    await page.waitForFunction(() => window.counts.includes('week_seen'));
    await page.locator('[data-week-join]').evaluate(button => { for (let i = 0; i < 5; i++) button.click(); });
    await page.waitForFunction(() => document.querySelector('[data-week-join]')?.disabled);
    assert.deepEqual(state.calls, ['152']);
    assert.deepEqual(state.signups, []);
    assert.equal(await page.locator('.week-place form').count(), 0);
    idea.resolve();
    await page.waitForFunction(() => window.counts.includes('week_join'));
    await page.locator('[data-pay="saving"]').waitFor();
    assert.deepEqual(state.signups, [{ username: suggestion, quick: true }]);
    assert.deepEqual(state.calls, ['152', 'saving']);
    saving.resolve();
    await page.locator(ready).waitFor();
    assert.equal(await page.locator('.week-place h3').textContent(), 'You’re 14th this week');
    assert.equal(await page.locator('[data-week-join]').count(), 0);
    assert.deepEqual(state.calls, ['152', 'saving', 'paid', 'account']);
    await page.locator('[data-again]').evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('[data-extreme][data-phase="pick"]'));
    assert.deepEqual(await page.evaluate(() => window.counts), ['week_seen', 'week_take', 'week_join']);
    assert.deepEqual(state.errors, []);
});

for (const been of [false, true]) test(been ? 'a former account still gets the password form' : 'Another name saves the typed name here', async t => {
    const state = await visit(t, { store: been ? { ...saved, 'abs:been': 1 } : saved });
    const { page } = state;
    await state.go();
    await page.waitForFunction(() => window.counts.includes('week_seen'));
    if (been) {
        assert.equal(await page.locator('.week-place .is-me').evaluate(row => row.offsetHeight), 62);
        assert.equal(await page.locator('[data-week-join]').textContent(), 'Take 14th place');
        assert.equal(await page.locator('.week-place .join-other').count(), 0);
    }
    await page.locator(been ? '[data-week-join]' : '.join-free .join-other').evaluate(button => button.click());
    await page.waitForFunction(() => document.activeElement.matches('.week-place [name=username]'));
    assert.ok(await page.locator('[data-week-join]').isHidden(), 'the form has its own button');
    assert.equal(await page.locator('.week-place [name=password]').count(), Number(been));
    assert.deepEqual(state.signups, []);
    await page.fill('.week-place [name=username]', me);
    if (been) await page.fill('.week-place [name=password]', 'test-only-phrase');
    await page.locator('.week-place [type=submit]').evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('.week-place h3').textContent === 'You’re 14th this week');
    assert.deepEqual(state.signups, [{ username: me, quick: been ? undefined : true }]);
    assert.deepEqual(await page.evaluate(() => window.counts), ['week_seen', 'week_take', 'week_join']);
    assert.deepEqual(state.errors, []);
});

for (const failure of ['slow', 'broken', 'missing']) test(failure + ' weekly reply leaves the game playable', async (t) => {
    const hold = Promise.withResolvers();
    const state = await visit(t, { failure, hold: hold.promise });
    const { page } = state;
    const asked = page.waitForRequest(/action=week/);
    await state.go();
    await asked;
    await page.locator(block).waitFor();
    if (failure === 'slow') await page.clock.fastForward(6100);
    hold.resolve();
    await page.locator(block).waitFor({ state: 'hidden' });
    await page.locator('[data-pay] .xd-join [data-join-email]').waitFor(); // then the offer stands under the coins
    await page.locator('[data-again]').click();
    await page.locator('[data-extreme][data-phase="pick"]').waitFor();
    assert.deepEqual(state.errors, []);
});

test('a VIP can read their own name on the gold row', async (t) => {
    const { page, go } = await visit(t, { user: account(), sign: { vip: true, vipNumber: 1 } });
    await go();
    const name = page.locator(ready + ' .is-me .prize-name');
    await name.waitFor();
    assert.equal(await name.textContent(), 'You VIP #1');
    const [plate, line] = await name.evaluate((node) => [node, node.closest('li')].map((one) => getComputedStyle(one).color));
    assert.notEqual(plate, line, 'the plate is dark inside, so its letters are gold');
});
test('before the first week the score has no placeholder', async (t) => {
    const state = await visit(t, { time: FIRST - 3600000, store: { ['abs-extreme-diff-' + (day - 1)]: game } });
    await state.go();
    await state.page.locator('[data-pay="guest"]').waitFor();
    assert.ok(await state.page.locator(block).isHidden());
    assert.deepEqual(state.calls, []);
});

for (const alone of [false, true]) test('first place ' + (alone ? 'alone' : 'with a player behind'), async (t) => {
    const state = await visit(t, { place: 1, alone });
    await state.go();
    await state.page.locator(ready).waitFor();
    assert.equal(await state.page.locator('.week-place h3').textContent(), 'You’d be 1st this week');
    assert.equal(await state.page.locator('.wp-hint').textContent(), alone ? 'Nobody else has XP yet this week.' : 'mako is 30 XP behind you.');
});

for (const all of [false, true]) test('extra rounds used up, all three done ' + all, async (t) => {
    const user = account(0);
    if (all) Object.assign(user.economy, { rare: { game: { day } }, mystery: { game: { day } } });
    const state = await visit(t, { user });
    await state.go();
    await state.page.locator(ready).waitFor();
    if (all) assert.equal(await state.page.locator('[data-week-play]').count(), 0);
    else assert.equal(await state.page.locator('[data-week-play]').textContent(), 'Play ' + require('../astro/src/lib/heard.mjs').TITLE);
    assert.ok(await state.page.locator('[data-again]').isVisible());
});

for (const finished of [false, true]) test('#more with today finished ' + finished, async (t) => {
    const state = await visit(t, { store: finished ? saved : {} });
    await state.go('/extreme-diff#more');
    await state.page.locator(finished ? '[data-extreme][data-phase="pick"]' : '[data-play]:enabled').waitFor();
    assert.equal(new URL(state.page.url()).hash, '');
});

test('German place and offer', async (t) => {
    const { page, go } = await visit(t, { width: 320, height: 568 });
    await go('/extreme-diff?lang=de');
    await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    assert.equal(await page.locator('.week-place h3').textContent(), 'Du wärst diese Woche auf Platz 14');
    assert.equal(await page.locator('.wp-hint').textContent(), 'Noch 60 XP und du bist vor rhino_szn');
    assert.equal(await page.locator('[data-week-join]').textContent(), 'Platz 14 sichern\n' + suggestion);
    assert.equal(await page.locator('.join-free .join-other').textContent(), 'Anderer Name');
    assert.match(await page.locator('.week-place .join-free').textContent(), /Kostenloses Konto, kein Passwort nötig\./);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.week-place .join-free').evaluate(line =>
        line.scrollWidth <= line.clientWidth && line.getBoundingClientRect().bottom <= line.parentElement.getBoundingClientRect().bottom));
    assert.match(await page.locator('[data-again]').textContent(), /Noch 7 spielen.*Heute noch 1/);
});

const rare = { typed: Array(7).fill('tiger'), picks: Array(7).fill(null) };
const mystery = { tries: [hiddenOn(day, require('../data/mystery-fighters.json'))], over: true };
const games = [
    ['/mystery-fighter', { ['abs-mystery-' + day]: mystery }],
    ['/rare-spawn', { ['abs-rare-' + day]: rare }],
    ['/de/rare-spawn', { ['abs-rare-de-' + day]: rare }],
    ['/animal-bracket#1', { 'abs-bracket-1': { picks: '0'.repeat(15), shown: 15 } }],
    ['/animals-i-could-beat-in-a-fight', { 'abs:beat': { on: 1, picks: { 1: '2'.repeat(20) } } }],
    ['/dont-wake-the-lion#12345', {}]
];
// The room of a finished party.
const party = (page) => page.routeWebSocket(/\/api\/party\//, (socket) => socket.onMessage((message) => {
    if (message === 'ping') return socket.send('pong');
    const player = { id: 1, name: 'Tiger', in: true, place: 1, points: 90, named: 3, color: 1 };
    socket.send(JSON.stringify({ t: 'you', id: 1 }));
    socket.send(JSON.stringify({ t: 'now', s: { people: [player], phase: 'over', winner: 1, left: 0 } }));
    const data = Buffer.from(JSON.stringify({ at: now / 1000, points: 90 })).toString('base64url');
    socket.send(JSON.stringify({ t: 'pay', token: data + '.fixture' }));
}));
for (const [url, store] of games) test(url + ' keeps its offer when the place does not load', async (t) => {
    const { page, go, calls, errors } = await visit(t, { store, width: 320, height: 568, failure: 'missing' });
    if (url.startsWith('/dont-wake')) await party(page);
    await go(url);
    await page.waitForFunction(() => document.querySelector('[data-week-place]').hidden && document.querySelector('[data-pay] [data-pay-part=join]:not([hidden])'));
    assert.ok(calls.length > 0);
    assert.ok(await page.locator('[data-pay] [data-join-email]').isVisible());
    assert.equal(await page.locator('.wp-door').count(), 0);
    assert.deepEqual(errors, []);
});
for (const [url, store] of games) test(url + ' has a guest place even on the first round', async (t) => {
    const { page, go, calls, errors } = await visit(t, { store, width: 320, height: 568 });
    if (url.startsWith('/dont-wake')) await party(page);
    await go(url);
    await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    await page.evaluate(() => document.fonts.ready);
    // Every game has one offer, under the three rows. The next game to play stays in the gold one.
    assert.ok(await page.locator('.week-place').evaluate(box => {
        const [row, play, take, line] = ['.is-me', '.is-me [data-week-play]', '.wp-door > .btn', '.join-free'].map(what => box.querySelector(what));
        const [mine, next, button, free] = [row, play, take, line].map(node => node.getBoundingClientRect());
        return next.bottom <= mine.bottom && button.top >= mine.bottom && free.top >= button.bottom && [play, take, line].every(node => node.scrollWidth <= node.clientWidth + 1);
    }));
    assert.equal(await page.locator('[data-pay] [data-pay-part=join]').count(), 0);
    assert.match(await page.locator('.wp-waits').textContent(), /^\d+ BP .*\d+ XP/);
    // Sending the result to a friend comes before the place.
    if (/bracket|beat-in|lion/.test(url)) assert.ok(await page.evaluate(() => document.querySelector('[data-share]').getBoundingClientRect().bottom <= document.querySelector('.week-place').getBoundingClientRect().top + 1));
    assert.ok(Number(calls[0]) > 0);
    assert.equal(await page.locator('[data-week-play]').textContent(), url.startsWith('/de/') ? 'Extreme Diff spielen+100 XP und mehr' : 'Play Extreme Diff+100 XP and more');
    assert.deepEqual(errors, []);
});

test('another game goes straight to an extra round when the day is done', async (t) => {
    const { page, go } = await visit(t, { store: { ...saved, ['abs-mystery-' + day]: mystery } });
    await go('/mystery-fighter');
    await page.locator('[data-week-play]').click();
    await page.locator('[data-extreme][data-phase="pick"]').waitFor();
    assert.equal(new URL(page.url()).pathname, '/extreme-diff');
});

test('unlimited rounds have no place', async (t) => {
    const { page, go } = await visit(t);
    for (const link of ['/rare-spawn/unlimited', '/mystery-fighter/unlimited']) {
        await go(link);
        assert.equal(await page.locator(block).count(), 0);
    }
});

const table = '[data-players]';
const tab = (name) => `[data-mid-tab="${name}"]`;
const rows = [row(1, 'rhino_szn', 201), row(2, me, 142), row(3, 'mako', 112)];
const lifetime = [row(1, 'mako', 1840), row(2, me, 920)];
const league = '[data-own-league]';
const topPlay = '[data-table-play]';

async function fitsBoard(page) {
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate(() => {
        const panel = document.querySelector('[data-mid=players]');
        const errors = [];
        for (const el of [document.documentElement, panel, ...panel.querySelectorAll('[data-table-place], .wp-actions button, .my-league')]) {
            if (el.scrollWidth > el.clientWidth + 1) errors.push(el.className + ' too wide');
        }
        for (const el of panel.querySelectorAll('[data-table-place] :is(button, a), .my-league :is(button, a)')) {
            if (el.offsetWidth && Math.min(el.offsetWidth, el.offsetHeight) < 44) errors.push(el.textContent + ' too small');
        }
        if (innerWidth === 390) {
            const third = panel.querySelector('[data-players] .player:nth-child(3)').getBoundingClientRect();
            const dock = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock-h')) || 0;
            if (third.bottom > Math.min(innerHeight - dock, panel.getBoundingClientRect().bottom) + 1) errors.push('third row below fold');
            if (panel.querySelector('.my-league').offsetHeight > 60) errors.push('league too tall');
        }
        if (panel.querySelector('.my-league .btn-gold')) errors.push('gold league button');
        if (panel.innerText.split('Win the week and everybody fights the animal you pick.').length !== 2) errors.push('prize line');
        return errors;
    });
    assert.deepEqual(issues, []);
}

for (const kind of ['guest', 'votes only', 'no XP', 'broken', 'slow']) test('table play fallback: ' + kind, async t => {
    const hold = Promise.withResolvers();
    const store = kind === 'votes only' ? { 'abs-pending-votes': [{ kind: 'fight', at: now }] } : {};
    const week = [rows[0], row(2, 'otter', 142), rows[2]];
    const state = await visit(t, { width: 390, height: 844, week, store, user: ['guest', 'votes only'].includes(kind) ? null : account(),
        place: kind === 'no XP' ? null : 2, failure: kind, hold: kind === 'slow' ? hold.promise : null });
    const { page } = state;
    const asked = kind === 'slow' && page.waitForRequest(/action=week/);
    await state.go('/community#players');
    await page.locator(table + ' .player').first().waitFor();
    if (asked) {
        await asked;
        assert.ok(await page.locator(topPlay).isHidden());
        await page.clock.fastForward(6100);
        hold.resolve();
    }
    await page.locator(topPlay).waitFor();
    // Only somebody without an account hears how to get onto the table.
    const help = ['guest', 'votes only'].includes(kind) ? ' Play, then a free account puts you on it.' : '';
    assert.equal(await page.locator('[data-table-start] p').innerText(), 'You’re not on this table yet.' + help);
    assert.equal(await page.locator(topPlay).textContent(), 'Play today’s 7 fights');
    assert.equal(await page.locator(topPlay).getAttribute('href'), '/extreme-diff#play');
    assert.equal(await page.locator(block + ' li:visible').count(), 0);
    assert.equal(await page.locator('[data-table-place] .btn-gold:visible').count(), 1);
    assert.equal(await page.locator(league + ' a').textContent(), 'Start');
    assert.equal(await page.locator(league + ' p').textContent(), 'Your own table with friends');
    assert.equal(await page.locator(league + ' a').getAttribute('href'), '/extreme-diff#league');
    await fitsBoard(page);
    await page.waitForFunction(() => window.counts.includes('week_play_seen'));
    if (kind === 'votes only') assert.deepEqual(state.calls, []);
    if (kind === 'guest') {
        assert.deepEqual(state.calls, []);
        await page.locator('[data-rank-play]').scrollIntoViewIfNeeded();
        await page.locator(tab('all')).click();
        assert.ok(await page.locator('[data-table-place]').isHidden());
        await page.locator(tab('week')).click();
        await page.locator(topPlay).waitFor();
        assert.equal(await page.evaluate(() => window.counts.filter(n => n === 'week_play_seen').length), 1);
    }
    assert.deepEqual(state.errors, []);
});

for (const [width, height] of [[320, 640], [390, 844], [1366, 768]]) test('weekly guest preview at ' + width, async t => {
    const hold = Promise.withResolvers();
    const { go, page } = await visit(t, { width, height, week: rows, place: 2, hold: hold.promise });
    await go('/community#players');
    await page.locator(block + '[aria-busy=true]').waitFor();
    await page.locator(table + ' .player').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const before = await page.locator(league).boundingBox();
    hold.resolve();
    await page.locator(ready).waitFor();
    await page.locator(block + ' .join-other').waitFor();
    assert.equal((await page.locator(league).boundingBox()).y, before.y);
    assert.equal(await page.locator(block + ' li').count(), 3);
    assert.equal(await page.locator(block + ' h3').textContent(), 'You’d be 2nd this week');
    assert.equal(await page.locator(table + ' .is-me').count(), 0);
    assert.equal(await page.locator(table + ' .player').count(), 3);
    assert.ok(await page.locator('[data-week-play]').isVisible());
    assert.ok(await page.locator(topPlay).isHidden());
    assert.ok(!await page.evaluate(() => window.counts.includes('week_play_seen')));
    await fitsBoard(page);
});

test('first place with a league and a plain invite to its own link', async t => {
    const leagues = [{ name: 'River Team', code: 'river7', you: 'p1', rows: [{ id: 'p1', place: { today: 3 } }] }];
    const { go, page } = await visit(t, { width: 390, height: 844, week: [row(1, me, 142), row(2, 'mako', 112), row(3, 'otter', 102)],
        place: 1, store: {}, user: account(), leagues });
    await go('/community#players');
    await page.locator(ready).waitFor();
    assert.equal(await page.locator(block + ' h3').textContent(), 'You’re 1st this week');
    assert.equal(await page.locator(block + ' li').count(), 3);
    assert.equal(await page.locator(block + ' [data-week-join]').count(), 0);
    await page.locator('[data-league-invite]').waitFor();
    assert.equal(await page.locator(league + ' b').textContent(), 'River Team');
    assert.equal(await page.locator(league + ' p').textContent(), '3rd today');
    assert.equal(await page.locator(league + ' a').textContent(), 'Open');
    await page.locator(table + ' .player').first().waitFor();
    await fitsBoard(page);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.invitation = url; } }));
    await page.locator('[data-league-invite]').click();
    assert.equal(await page.evaluate(() => window.invitation), live + '/league/river7');
});

test('switching to All time cancels a late weekly preview', async t => {
    const hold = Promise.withResolvers();
    const { go, page } = await visit(t, { week: rows, all: lifetime, hold: hold.promise });
    await go('/community#players');
    await page.locator(block + '[aria-busy=true]').waitFor();
    await page.locator(tab('all')).click();
    hold.resolve();
    await page.locator('.player .take').waitFor(); // a guest's own row, only they see it
    assert.ok(await page.locator('[data-table-place]').isHidden());
    assert.deepEqual(await page.locator(table + ' .rank-xp').allTextContents(), ['1,840 XP', '920 XP', '142 XP']);
    assert.equal(await page.locator(table + ' .is-me').count(), 1);
});

test('both tables at 320, local time, the gold row and bars relative to first', async (t) => {
    const { page, go } = await visit(t, { width: 320, height: 568, store: {}, user: account(), place: 2, week: rows, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .is-me').waitFor();
    assert.equal(await page.locator('[data-week-border]').textContent(), 'Everybody starts at zero every Monday at 8 AM. Win the week and everybody fights the animal you pick.');
    assert.equal(await page.locator(table + ' .pass').textContent(), '60 XP more and you pass rhino_szn');
    assert.deepEqual(await page.locator('[data-mid-tab]').allTextContents(), ['This week', 'All time', ...(HELD ? ['Held'] : []), 'Trending', 'Records']);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.mid > .tabs').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && new Set([...el.children].map((button) => button.offsetTop)).size === 1));
    await page.locator(tab('all')).click();
    assert.ok(await page.locator('[data-table-place]').isHidden());
    await page.locator(table + ' .rank-xp').first().waitFor();
    assert.deepEqual(await page.locator(table + ' .rank-xp').allTextContents(), ['1,840 XP', '920 XP']);
    assert.deepEqual(await page.locator(table + ' .xpbar i').evaluateAll((bars) => bars.map((bar) => bar.style.width)), ['100%', '50%']);
    assert.equal(await page.locator('[data-xp-head]').textContent(), 'All time');
    assert.equal(await page.locator(table + ' .is-me strong').textContent(), 'You');
    assert.equal(await page.locator('[data-mid=players] img[src*=coin]').count(), 0);
    await page.locator(tab('week')).click();
    await page.locator(table + ' .is-me').waitFor();
    assert.equal(await page.locator(table + ' .player').count(), 3);
});

test('outside the first page the box shows the place and the table just goes on', async (t) => {
    const week = Array.from({ length: 32 }, (_, i) => row(i + 1, 'animal_' + i, 500 - i)).concat([row(33, 'rhino_szn', 201), row(34, me, 142)]);
    const { page, go } = await visit(t, { store: {}, user: account(), place: 34, week });
    await go('/community#players');
    await page.locator(ready).waitFor();
    assert.equal(await page.locator(block + ' h3').textContent(), 'You’re 34th this week');
    const more = page.locator('[data-player-more]');
    await page.locator(table + ' .player').nth(29).waitFor();
    assert.equal(await page.locator('.player-gap').count(), 0);
    assert.equal(await page.locator(table + ' .player').count(), 30);
    assert.equal(await more.textContent(), 'Load more players');
    await more.click();
    await more.waitFor({ state: 'hidden' });
    assert.equal(await page.locator(table + ' .is-me').count(), 1);
    assert.equal(await page.locator(table + ' .player').count(), 34);
});

test('14th of all time sees the best four and the rows around them, then everybody', async (t) => {
    const all = Array.from({ length: 20 }, (_, i) => row(i + 1, i === 13 ? me : 'animal_' + i, 500 - i));
    const { page, go } = await visit(t, { store: {}, user: account(), all });
    await go('/community#all');
    await page.locator('.player-gap').waitFor();
    assert.deepEqual(await page.locator(table + ' .pos').allTextContents(), ['1', '2', '3', '4', '13', '14', '15']);
    assert.ok(await page.locator(table + ' .is-me').evaluate((mine) => mine.getBoundingClientRect().bottom < innerHeight));
    await page.locator('[data-player-more]').click();
    await page.locator('.player-gap').waitFor({ state: 'detached' });
    assert.equal(await page.locator(table + ' .player').count(), 20);
    assert.ok(await page.locator('[data-player-more]').isHidden());
});

test('a guest still sees their own row of all time, with the way to keep it', async (t) => {
    const { page, go } = await visit(t, { all: lifetime });
    await go('/community#all');
    await page.locator('.player .take').waitFor();
    assert.equal(await page.locator('.player .take').textContent(), 'Take 3rd place');
    const href = new URL(await page.locator('.player .take').getAttribute('href'), live);
    assert.equal(href.pathname, '/signup');
    assert.equal(href.searchParams.get('returnTo'), '/community#all');
    assert.ok(await page.locator('[data-table-place]').isHidden());
});

test('guest takes a place here, then the saved account and refreshed table agree', async (t) => {
    const saving = Promise.withResolvers();
    const state = await visit(t, { place: 2, week: rows, saving: saving.promise,
        joinedRows: [rows[0], rows[1], row(3, suggestion, game.xp), row(4, 'mako', 112)] });
    const { page, go } = state;
    await go('/community#players');
    await page.locator(ready).waitFor();
    await page.locator(table + ' .player').first().waitFor();
    assert.equal(await page.locator(table + ' .is-me').count(), 0);
    assert.deepEqual(await page.locator(table + ' .pos').allTextContents(), ['1', '2', '3']);
    await page.waitForFunction(() => window.counts.includes('table_seen'));
    await page.getByRole('button', { name: /Take 2nd place/ }).click();
    await page.waitForFunction(() => window.counts.includes('table_join'));
    assert.deepEqual(state.boards, ['week']);
    saving.resolve();
    await page.getByRole('heading', { name: 'You’re 3rd this week' }).waitFor();
    await page.locator(table + ' .is-me').waitFor();
    assert.equal(await page.locator(table + ' .is-me .pos').textContent(), '3');
    assert.equal(await page.locator(table + ' .player').count(), 4);
    assert.equal(await page.locator('[data-week-join]').count(), 0);
    assert.deepEqual(state.calls, ['142', 'saving', 'paid', 'account']);
    assert.deepEqual(state.boards, ['week', 'week']);
    assert.deepEqual(state.signups, [{ username: suggestion, quick: true }]);
    assert.equal(new URL(page.url()).hash, '#players');
    assert.deepEqual(await page.evaluate(() => window.counts), ['table_seen', 'table_take', 'table_join']);
    assert.deepEqual(state.errors, []);
});

test('before the first week Players opens all time, with a date on This week', async (t) => {
    const { page, go, calls } = await visit(t, { time: FIRST - 3600000, store: {}, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .player').first().waitFor();
    assert.equal(await page.locator(tab('all')).getAttribute('aria-selected'), 'true');
    await page.locator(tab('week')).click();
    assert.equal(await page.locator('[data-week-border]').textContent(), 'The first week starts Monday at 12 AM. Everybody starts at zero.');
    assert.equal(await page.locator(table + ' li').count(), 0);
    assert.deepEqual(calls, []);
});

test('an empty week leads to today’s seven', async (t) => {
    const { page, go } = await visit(t, { store: {} });
    await go('/community#players');
    await page.locator('[data-week-empty]').waitFor();
    assert.equal(await page.locator('[data-week-empty] p').textContent(), 'Nobody has any XP yet this week. Finish today’s Extreme Diff and you’re 1st.');
    await page.locator('[data-table-play]').waitFor();
    assert.ok(await page.locator('[data-week-empty] a').isHidden());
    assert.equal(await page.locator('[data-mid=players] .btn-gold:visible').count(), 1);
});

test('the ranking leads into today’s round while it’s open', async (t) => {
    const button = '[data-table-play]';
    {
        const { page, go, errors } = await visit(t, { width: 320, height: 568, store: {}, week: rows, all: lifetime });
        await go('/community#players');
        await page.locator(table + ' .player').first().waitFor();
        await page.locator(button).scrollIntoViewIfNeeded();
        await page.waitForFunction(() => window.counts.includes('week_play_seen'));
        await page.evaluate((button) => document.querySelector(button).addEventListener('click', (event) => event.preventDefault(), { once: true }), button);
        await page.locator(button).click();
        await page.waitForFunction(() => window.counts.includes('week_play'));
        await page.locator(button).click();
        await page.locator('[data-extreme][data-phase="intro"]:not([data-coming])').waitFor();
        assert.equal(new URL(page.url()).hash, '');
        assert.deepEqual(errors, []);
    }
    {
        // Whoever played yesterday has a place already, except on a Monday. Either way one tap leads to today's round.
        const store = { ['abs-extreme-diff-' + (day - 1)]: { ...game, day: day - 1 } };
        const { page, go, errors } = await visit(t, { width: 320, height: 568, store, week: rows, all: lifetime });
        await go('/community#players');
        await page.locator(button + ':visible, [data-week-play]:visible').first().click();
        await page.locator('[data-extreme]:not([data-coming])').waitFor();
        assert.equal(new URL(page.url()).pathname, '/extreme-diff');
        assert.deepEqual(errors, []);
    }
    const { page, go } = await visit(t, { week: rows, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .player').first().waitFor();
    await page.locator(ready).waitFor();
    assert.equal(await page.locator(button).isVisible(), false);
    assert.ok(await page.locator('[data-rank-play]').isHidden());
});

test('a guest finishes seven extra fights and sees the new total without a second impression', async (t) => {
    const idea = Promise.withResolvers();
    const state = await visit(t, { idea: idea.promise });
    const { page } = state;
    await state.go();
    await page.locator(ready).waitFor();
    await page.waitForFunction(() => window.counts.includes('week_seen'));
    await page.locator('.join-free .join-other').waitFor();
    const old = await page.locator('[data-week-join]').elementHandle();
    await page.locator('[data-again]').evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('[data-week-place]').closest('[hidden]'));
    idea.resolve();
    await page.waitForFunction(name => document.querySelector('.xd-join [data-join-email]')?.textContent.endsWith(name), suggestion);
    assert.equal(await old.textContent(), 'Take 14th place');
    const choice = page.locator('[data-list] li:not([aria-disabled])').first();
    // An extra round is random. Two of its seven fights are in the water, and not always the third and the sixth.
    const words = { land: ['cat', 'dog', 'bear', 'wolf', 'fox'], water: ['shark', 'whale'] };
    for (let i = 0; i < 7; i++) {
        await page.waitForFunction(() => document.querySelector('[data-extreme][data-phase=pick]'));
        await page.fill('[data-input]', words[await page.locator('[data-extreme]').getAttribute('data-arena')].shift());
        await choice.evaluate(button => button.click());
        await page.waitForFunction(() => document.querySelector('[data-extreme][data-phase=verdict]'));
        await page.locator('[data-next]').evaluate(button => button.click());
    }
    await page.waitForFunction(name => document.querySelector('.week-place .is-me strong')?.textContent === '182 XP' &&
        document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    assert.deepEqual(state.calls, ['142', String(142 + EXTRA.xp)]);
    assert.equal(await page.locator('.week-place .is-me strong').textContent(), '182 XP');
    assert.deepEqual(await page.evaluate(() => window.counts), ['week_seen']);
    await page.locator('[data-limit] [data-limit-offer]').waitFor();
    assert.ok(await page.locator('.xd-join').isHidden());
    assert.ok(await page.locator('[data-pay-xp]').isVisible());
    assert.ok(await page.locator('.wp-door').isHidden(), 'the wall has its own offer, and one is enough');
    assert.ok(await page.locator('.join-free .join-other').isHidden());
    assert.equal(await page.locator('[data-limit] [data-limit-offer]').count(), 1);
    assert.deepEqual(await page.evaluate(() => window.counts), ['week_seen']);
    assert.deepEqual(state.errors, []);
});

test('the all-time pair is found past the first page, including a tie', async (t) => {
    const all = Array.from({ length: 100 }, (_, index) => row(index + 1, index === 94 ? me : 'animal_' + index, index < 60 ? 500 - index : 142));
    const { page, go } = await visit(t, { user: account(), store: {}, all });
    await go('/community#all');
    await page.locator('.player-gap + .player + .is-me').waitFor();
    assert.equal(await page.locator(table + ' .is-me .pos').textContent(), '95');
    assert.equal(await page.locator(table + ' .is-me .pass').textContent(), '1 XP more and you pass animal_93');
});

for (const width of [320, 390]) test('a long name gets smaller letters and stays on one line at ' + width, async t => {
    const names = ['mako', 'AverageOceanSunfish', 'TheAverageOceanSunfish24', 'AverageOceanSunfish'];
    const week = names.map((name, i) => ({ ...row(i + 1, name, 1201 - i), ...(i === 3 && { wonLastWeek: true, vip: true, vipNumber: 128 }) }));
    const { page, go } = await visit(t, { width, height: 664, store: {}, place: null, week, all: week });
    await go('/community#players');
    for (const name of ['week', 'all']) {
        await page.locator(tab(name)).click();
        await page.locator(table + ' .player').nth(3).waitFor();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const look = await page.locator(table + ' .pname b').evaluateAll(list => list.map(el => {
            const range = document.createRange(), cell = el.closest('.pname');
            range.selectNodeContents(el);
            const lines = [...range.getClientRects()];
            const size = el => parseFloat(getComputedStyle(el).fontSize);
            return { lines: lines.length, inside: lines[0].right <= cell.getBoundingClientRect().right + .5, size: size(el), full: size(cell) };
        }));
        assert.equal(look.length, 4);
        assert.ok(look.every(({ lines, inside, size }) => lines === 1 && inside && size >= 8.5), JSON.stringify(look));
        assert.equal(look[0].size, look[0].full, 'a short name keeps its size');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
});
