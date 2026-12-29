'use strict';

const { test, before, after } = require('node:test');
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
    const own = row(place, state.user?.username || null, xp, true);
    const behind = row(place + 1, 'mako', xp - 30);
    const rows = [...(place > 1 ? [ahead] : []), own, ...(state.alone ? [] : [behind])];
    return { week, players: place + 1, place, xp, missing: place > 1 ? 60 : null, next: place > 1 ? { ...ahead, xp: ahead.rankedXp } : null, rows };
}

async function visit(t, { width = 375, height = 812, user = null, store = saved, time = now, place = 14, ...options } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Chicago' });
    t.after(() => context.close());
    const page = await context.newPage();
    const state = { page, user, place, calls: [], signups: [], errors: [], ...options };
    page.setDefaultTimeout(12000);
    page.on('pageerror', (error) => { if (!/ViewTransition|Transition was|due to access control checks/.test(error.message)) state.errors.push(error.message); });
    await page.clock.install({ time });
    await page.addInitScript((store) => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        window.counts = [];
        window.reminders = [];
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, name) => {
            if (url === '/api/tally' && /^week_/.test(name)) window.counts.push(name);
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
        const ok = (data) => route.fulfill({ json: { success: true, data } });
        if (action === 'me') return ok({ user: state.user });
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
        if (action === 'providers') return ok({});
        if (action === 'extreme') {
            state.calls.push('saving');
            await state.saving;
            Object.assign(state.user.economy.extreme, { game, last: day, played: 1, streak: 1 });
            state.calls.push('paid');
            return ok({ action: 'extreme_diff', days: [game], coins: game.coins, xp: game.xp, levelsGained: [], progression: { level: 3, xp: 5, xpToNext: 30 }, economy: state.user.economy });
        }
        if (action === 'week') {
            const xp = searchParams.get('xp');
            state.calls.push(xp || 'account');
            await state.hold;
            if (state.failure === 'broken') return route.fulfill({ body: '{', contentType: 'application/json' });
            if (state.failure === 'missing') return route.abort();
            return ok(standings(state, Number(xp) || game.xp));
        }
        if (action === 'leaderboard') {
            const board = searchParams.get('board');
            const offset = Number(searchParams.get('offset'));
            const data = (state[board] || []).slice(offset, offset + 30);
            return route.fulfill({ json: { success: true, board, week, data, count: data.length, nextOffset: offset + 30 < state[board]?.length ? offset + 30 : null } });
        }
        return route.fulfill({ status: 401, json: {} });
    });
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
        const rowHeight = member ? 102 : 156;
        assert.equal(await page.locator(block + ' li:nth-child(2)').evaluate(row => row.offsetHeight), rowHeight);
        assert.ok(before.score <= before.more && before.more <= before.top && before.bottom <= before.pay);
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
            assert.deepEqual(await take.boundingBox(), rect);
        }
        assert.deepEqual(state.calls, member ? ['saving', 'paid', 'account'] : ['142']);
        assert.equal(await page.locator(block + ' h3').textContent(), member ? 'You’re 14th this week' : 'You’d be 14th this week');
        assert.deepEqual(await page.locator('.wp-line > b:first-child').allTextContents(), ['13', '14', '15']);
        assert.deepEqual(await page.locator('.wp-line > strong').allTextContents(), ['201 XP', '142 XP', '112 XP']);
        assert.equal(await page.locator('.wp-hint').textContent(), '60 XP more and you pass rhino_szn');
        assert.match(await page.locator(block + ' .is-me').textContent(), /You/);
        assert.equal(await page.locator('[data-week-play]').count(), 0, 'the big button above is the way to one more round');
        assert.equal(await page.locator('[data-again].btn-gold').textContent(), 'Play 7 more fights+50 BP +40 XP' + (member ? '' : ' · 1 left today'));
        assert.equal(await page.locator('[data-week-join]').count(), member ? 0 : 1);
        assert.ok(await page.evaluate(rowHeight => {
            const mine = document.querySelector('.week-place .is-me');
            const sample = document.createElement('div');
            sample.style.background = 'var(--gold)';
            mine.append(sample);
            const gold = getComputedStyle(mine).backgroundColor === getComputedStyle(sample).backgroundColor;
            sample.remove();
            const buttons = [...mine.querySelectorAll('button')];
            return gold && mine.getBoundingClientRect().height === rowHeight &&
                document.querySelector('.week-place li:not(.is-me)').getBoundingClientRect().height === 44 &&
                buttons.every(button => button.getBoundingClientRect().bottom <= mine.getBoundingClientRect().bottom) &&
                [...document.querySelectorAll('.week-place, .wp-actions button')].every((el) => el.scrollWidth <= el.clientWidth + 1);
        }, rowHeight));
        await page.locator('[data-again]').evaluate(button => button.click());
        await page.waitForFunction(() => document.querySelector('[data-extreme][data-phase="pick"]'));
        assert.deepEqual(state.errors, []);
    });
}

for (const [width, height] of [[320, 568], [390, 664]]) test(`daily reminder between the table and coins at ${width} x ${height}`, async t => {
    const world = { day, players: 10, finished: 11, top: [], mine: { place: 2, guest: true, score: game.score, below: 9 } };
    const { page, go, errors } = await visit(t, { width, height, world });
    // Hold back the control until after the rest of the score has settled.
    await page.addInitScript(width => {
        if (width === 320) delete window.PushManager;
        document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.id = 'pending-reminder';
            style.textContent = '.xd-result > [data-remind] > .btn { display: none !important }';
            document.head.append(style);
        });
    }, width);
    await go();
    await page.locator(ready).waitFor();
    await page.locator('[data-place] a').waitFor();
    await page.locator('.xd-result > [data-remind] + [data-pay="guest"]').waitFor();
    const before = await geometry(page);
    await page.locator('#pending-reminder').evaluate(style => style.remove());
    const button = page.locator('.xd-result > [data-remind] > .btn:visible');
    await button.waitFor();
    assert.deepEqual(await geometry(page), before);
    const box = await button.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const line = node.parentElement.querySelector('[data-countdown]').getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, line: line.toJSON(), gold: node.classList.contains('btn-gold'),
            fits: rect.left >= 0 && rect.right <= innerWidth && node.scrollWidth <= node.clientWidth && document.documentElement.scrollWidth <= innerWidth };
    });
    assert.ok(before.bottom <= box.line.top && box.line.height > 0 && box.line.bottom <= box.top && box.bottom <= before.pay);
    assert.ok(box.bottom - box.top >= 48);
    assert.ok(box.fits && !box.gold);
    assert.equal(await page.evaluate(() => scrollY), 0);
    if (width === 390) assert.ok(box.top < 760, `reminder starts at ${box.top}px`);
    await button.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - innerHeight + 16));
    await page.waitForFunction(() => document.querySelector('[data-remind] .btn:not([hidden])').getBoundingClientRect().top < innerHeight);
    assert.deepEqual(await page.evaluate(() => window.reminders), []);
    await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => window.reminders.includes('remind_seen'));

    // A change in another tab can bring up the limit and then release it without a reload.
    const refresh = used => page.evaluate(({ day, used }) => {
        localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day, starts: used ? ['extra-1-a'] : [] } }));
        document.dispatchEvent(new Event('visibilitychange'));
    }, { day, used });
    await refresh(true);
    await page.waitForFunction(() => document.querySelector('[data-limit]:not([hidden]) [data-remind] .btn:not([hidden])'));
    await refresh(false);
    await page.waitForFunction(() => document.querySelector('[data-limit]').hidden && document.querySelector('.xd-result > [data-remind] + .xd-pay'));
    await button.waitFor();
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
        assert.equal(await page.locator('.week-place .is-me').evaluate(row => row.offsetHeight), 102);
        assert.equal(await page.locator('[data-week-join]').textContent(), 'Take 14th place');
        assert.equal(await page.locator('.week-place .join-other').count(), 0);
    }
    await page.locator(been ? '[data-week-join]' : '.week-place .join-other').evaluate(button => button.click());
    await page.waitForFunction(() => document.activeElement.matches('.week-place [name=username]'));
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
    await page.locator('[data-again]').click();
    await page.locator('[data-extreme][data-phase="pick"]').waitFor();
    assert.deepEqual(state.errors, []);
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
    else assert.equal(await state.page.locator('[data-week-play]').textContent(), 'Play Rare Spawn');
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
    assert.equal(await page.locator('.week-place .join-other').textContent(), 'Anderer Name');
    assert.match(await page.locator('.week-place .join-free').textContent(), /Kostenloses Konto, kein Passwort nötig\./);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.week-place .join-free').evaluate(line =>
        line.scrollWidth <= line.clientWidth && line.getBoundingClientRect().bottom <= line.parentElement.getBoundingClientRect().bottom));
    assert.match(await page.locator('[data-again]').textContent(), /Noch 7 spielen.*Heute noch 1/);
});

const rare = { typed: Array(7).fill('tiger'), picks: Array(7).fill(null) };
const mystery = { tries: [hiddenOn(day, require('../data/mystery-fighters.json'))], over: true };
for (const [url, store] of [
    ['/mystery-fighter', { ['abs-mystery-' + day]: mystery }],
    ['/rare-spawn', { ['abs-rare-' + day]: rare }],
    ['/de/rare-spawn', { ['abs-rare-de-' + day]: rare }],
    ['/animal-bracket#1', { 'abs-bracket-1': { picks: '0'.repeat(15), shown: 15 } }],
    ['/animals-i-could-beat-in-a-fight', { 'abs:beat': { on: 1, picks: { 1: '2'.repeat(20) } } }],
    ['/dont-wake-the-lion#12345', {}]
]) test(url + ' has a guest place even on the first round', async (t) => {
    const { page, go, calls, errors } = await visit(t, { store, width: 320, height: 568 });
    if (url.startsWith('/dont-wake')) {
        await page.routeWebSocket(/\/api\/party\//, (socket) => socket.onMessage((message) => {
            if (message === 'ping') return socket.send('pong');
            const player = { id: 1, name: 'Tiger', in: true, place: 1, points: 90, named: 3, color: 1 };
            socket.send(JSON.stringify({ t: 'you', id: 1 }));
            socket.send(JSON.stringify({ t: 'now', s: { people: [player], phase: 'over', winner: 1, left: 0 } }));
            const data = Buffer.from(JSON.stringify({ at: now / 1000, points: 90 })).toString('base64url');
            socket.send(JSON.stringify({ t: 'pay', token: data + '.fixture' }));
        }));
    }
    await go(url);
    await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.week-place .is-me').evaluate(row => {
        const [take, play] = row.querySelectorAll('.wp-actions button');
        const line = row.querySelector('.join-free');
        return take.offsetTop === play.offsetTop && take.getBoundingClientRect().right <= play.getBoundingClientRect().left &&
            line.getBoundingClientRect().top >= play.getBoundingClientRect().bottom &&
            line.getBoundingClientRect().bottom <= row.getBoundingClientRect().bottom &&
            [take, play, line].every(node => node.scrollWidth <= node.clientWidth + 1);
    }));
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

test('both tables at 320, local time, the gold row and bars relative to first', async (t) => {
    const { page, go } = await visit(t, { width: 320, height: 568, store: {}, user: account(), place: 2, week: rows, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .is-me').waitFor();
    assert.equal(await page.locator('[data-week-border]').textContent(), 'Everybody starts at zero every Monday at 2 AM. Win the week and everybody fights the animal you pick.');
    assert.equal(await page.locator(table + ' .pass').textContent(), '60 XP more and you pass rhino_szn');
    assert.deepEqual(await page.locator('[data-mid-tab]').allTextContents(), ['This week', 'All time', 'Trending', 'Records']);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.mid > .tabs').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && new Set([...el.children].map((button) => button.offsetTop)).size === 1));
    await page.locator(tab('all')).click();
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

test('outside the first page, the pair below the dots joins the list on load more', async (t) => {
    const week = Array.from({ length: 32 }, (_, i) => row(i + 1, 'animal_' + i, 500 - i)).concat([row(33, 'rhino_szn', 201), row(34, me, 142)]);
    const { page, go } = await visit(t, { store: {}, user: account(), place: 34, week });
    await go('/community#players');
    await page.locator('.player-gap + .player + .is-me').waitFor();
    const more = page.locator('[data-player-more]');
    assert.deepEqual(await page.locator(table + ' .pos').allTextContents(), ['1', '2', '3', '4', '33', '34']);
    assert.equal(await more.textContent(), 'Show everybody');
    await more.click();
    await page.locator(table + ' .player').nth(31).waitFor();
    assert.deepEqual((await page.locator(table + ' .pos').allTextContents()).slice(-3), ['30', '33', '34']);
    assert.equal(await more.textContent(), 'Load more players');
    await more.click();
    await page.locator('[data-player-more]').waitFor({ state: 'hidden' });
    await page.locator('.player-gap').waitFor({ state: 'detached' });
    assert.equal(await page.locator(table + ' .is-me').count(), 1);
    assert.equal(await page.locator(table + ' .player').count(), 34);
});

test('14th sees the best four and the rows around them, then everybody', async (t) => {
    const week = Array.from({ length: 20 }, (_, i) => row(i + 1, i === 13 ? me : 'animal_' + i, 500 - i));
    const { page, go } = await visit(t, { store: {}, user: account(), place: 14, week });
    await go('/community#players');
    await page.locator('.player-gap').waitFor();
    assert.deepEqual(await page.locator(table + ' .pos').allTextContents(), ['1', '2', '3', '4', '13', '14', '15']);
    assert.ok(await page.locator(table + ' .is-me').evaluate((mine) => mine.getBoundingClientRect().bottom < innerHeight));
    await page.locator('[data-player-more]').click();
    await page.locator('.player-gap').waitFor({ state: 'detached' });
    assert.equal(await page.locator(table + ' .player').count(), 20);
    assert.ok(await page.locator('[data-player-more]').isHidden());
});

test('the weekly guest offer returns to the table', async (t) => {
    const { page, go } = await visit(t, { place: 2, week: [rows[0], row(2, 'mako', 112)] });
    await go('/community#players');
    await page.locator('.player .take').waitFor();
    assert.equal(await page.locator('.player .take').textContent(), 'Take 2nd place');
    const href = new URL(await page.locator('.player .take').getAttribute('href'), live);
    assert.equal(href.pathname, '/signup');
    assert.equal(href.searchParams.get('returnTo'), '/community#players');
});

test('before the first week Players opens all time, with a date on This week', async (t) => {
    const { page, go, calls } = await visit(t, { time: FIRST - 3600000, store: {}, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .player').first().waitFor();
    assert.equal(await page.locator(tab('all')).getAttribute('aria-selected'), 'true');
    await page.locator(tab('week')).click();
    assert.equal(await page.locator('[data-week-border]').textContent(), 'The first week starts today at 6 PM. Everybody starts at zero.');
    assert.equal(await page.locator(table + ' li').count(), 0);
    assert.deepEqual(calls, []);
});

test('an empty week leads to today’s seven', async (t) => {
    const { page, go } = await visit(t, { store: {} });
    await go('/community#players');
    await page.locator('[data-week-empty]').waitFor();
    assert.equal(await page.locator('[data-week-empty] p').textContent(), 'Nobody has any XP yet this week. Finish today’s Extreme Diff and you’re 1st.');
    assert.equal(await page.locator('[data-week-empty] a').getAttribute('href'), '/extreme-diff');
});

test('the ranking leads into today’s round while it’s open', async (t) => {
    const button = '[data-rank-play]';
    // Whoever has played before is in the first fight at once, a newcomer reads the start screen first.
    for (const [store, phase] of [[{}, 'intro'], [{ ['abs-extreme-diff-' + (day - 1)]: { ...game, day: day - 1 } }, 'pick']]) {
        const { page, go, errors } = await visit(t, { width: 320, height: 568, store, week: rows, all: lifetime });
        await go('/community#players');
        await page.locator(table + ' .player').first().waitFor();
        await page.locator(button).scrollIntoViewIfNeeded();
        await page.waitForFunction(() => window.counts.includes('week_play_seen'));
        await page.evaluate((button) => document.querySelector(button).addEventListener('click', (event) => event.preventDefault(), { once: true }), button);
        await page.locator(button).click();
        await page.waitForFunction(() => window.counts.includes('week_play'));
        await page.locator(button).click();
        await page.locator('[data-extreme][data-phase="' + phase + '"]:not([data-coming])').waitFor();
        assert.equal(new URL(page.url()).hash, '');
        assert.deepEqual(errors, []);
    }
    const { page, go } = await visit(t, { week: rows, all: lifetime });
    await go('/community#players');
    await page.locator(table + ' .player').first().waitFor();
    assert.equal(await page.locator(button).isVisible(), false);
});

test('a guest finishes seven extra fights and sees the new total without a second impression', async (t) => {
    const idea = Promise.withResolvers();
    const state = await visit(t, { idea: idea.promise });
    const { page } = state;
    await state.go();
    await page.locator(ready).waitFor();
    await page.waitForFunction(() => window.counts.includes('week_seen'));
    await page.locator('.week-place .join-other').waitFor();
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
    await page.locator('.week-place .join-other').evaluate(button => button.click());
    await page.waitForFunction(() => document.activeElement.matches('.week-place [name=username]'));
    assert.equal(await page.locator('[data-limit] [data-limit-offer]').count(), 1);
    assert.deepEqual(await page.evaluate(() => window.counts), ['week_seen', 'week_take']);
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
