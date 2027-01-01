'use strict';

// The round that wins you a name (/extreme-diff#take-ostrich). Run against a local build with Chrome or BROWSER=webkit.
// All players are made up, and no request leaves localhost.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { answers, closest, deal, dealExtra } = require('../astro/src/lib/extreme-diff.mjs');
const { addUp, rowKey } = require('../lib/extreme-record.mjs');
const { payFor } = require('../lib/extreme-pay.mjs');
const { showcase } = require('../lib/player-profile');
const { utcDay } = require('../lib/game-day.mjs');
const { fightersOf } = require('../lib/extreme-replay.mjs');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const now = Date.UTC(2027, 0, 7, 15);
const today = utcDay(now);
const month = '2027-01';
const LONG = 'WWWWWWWWWWWWWWWWWWWW';
const holder = { username: LONG, profileUrl: '/profile/' + LONG, hp: 15 };
const enabled = { skip: !(HELD && TAKE) };
let server, browser, origin, daily, roster, models;

before(async () => {
    if (enabled.skip) return;
    roster = require('../dist/data/animals-lite.json');
    models = fightersOf(roster);
    const best = answers(engine, models, deal(today, pools));
    const score = best.reduce((sum, { points }) => sum + points, 0);
    daily = { day: today, picks: best.map(({ slug }) => slug), score, streak: 1, ...payFor(score, 1) };
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, [width, height], { member = true, done = true, plate = { month, holder }, lost = null, left = 5, hash = '#take-ostrich' } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true,
        reducedMotion: 'reduce', timezoneId: 'UTC', locale: 'en-US', serviceWorkers: 'block' });
    const errors = [], state = { starts: [], records: [], taken: [], plate, asked: 0, page };
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.on('pageerror', error => { if (!/ResizeObserver loop|ViewTransition/.test(error.message)) errors.push(error.message); });
    await page.clock.install({ time: now });
    await page.addInitScript(({ today, daily, member }) => {
        localStorage.setItem('abs-rounds-import', 'done');
        if (daily) localStorage.setItem('abs-extreme-diff-' + today, JSON.stringify({ picks: daily.picks, score: daily.score, saved: member }));
    }, { today, daily: done ? daily : null, member });
    const account = { id: 'collector', username: 'Collector', displayName: 'Collector', profileAnimal: 'Bengal Tiger',
        level: 1, xp: 0, xpToNext: 500, allowance: { left, used: 5 - left }, ...showcase({}, { own: true, now, kept: {} }) };
    // A game marked as saved that this account doesn't have is another player's, and the page takes it off the device.
    Object.assign(account.extreme, done ? { game: daily, last: today, streak: 1, best: 1, played: 1, top: daily.score, average: daily.score }
        : { game: null, last: null });
    account.economy = { extreme: account.extreme, ready: 0 };
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const ok = data => route.fulfill({ json: { success: true, data } });
        switch (url.searchParams.get('action')) {
            case 'held':
                if (url.searchParams.has('animal')) {
                    state.asked++;
                    if (state.plate) return ok(state.plate);
                } else if (url.searchParams.has('lost')) return ok({ month, lost });
                else if (url.searchParams.has('extra')) return ok({ month, taken: state.taken });
                else if (url.searchParams.has('targets')) return ok({ month, targets: { ostrich: 15 } });
                break;
            case 'me': return ok({ user: member || state.joined ? account : null });
            case 'extreme': // refused as already paid, so the record goes out right behind it
                if (state.keep) return route.fulfill({ status: 400, json: { success: false } });
                break;
            case 'week': {
                if (!state.keep) break;
                const next = { rank: 18, rankedXp: 41, username: 'QuietHeron' };
                return ok({ week: { began: true }, place: 19, xp: 40, missing: 2, next, rows: [next, { rank: 19, rankedXp: 40, username: state.joined ? 'Collector' : undefined, you: true }] });
            }
            case 'name': return route.fulfill({ json: { success: true, free: true, ideas: ['Collector'] } });
            case 'signup':
                state.joined = true;
                return ok({ user: account });
            case 'providers': return ok({});
            case 'user':
            case 'profile': return ok({ user: account });
            case 'record': {
                if (req.method() !== 'POST') return ok(addUp([]));
                const keys = state.keep ? req.postDataJSON().rounds.map(rowKey) : [];
                state.records.push(...keys);
                return ok({ kept: keys, refused: [] });
            }
            case 'allowance': {
                if (req.method() === 'GET') return ok({ left, used: 5 - left });
                state.starts.push(req.postDataJSON());
                return ok({ accepted: true, left: left - 1, used: 6 - left, position: 6 - left });
            }
        }
        return route.fulfill({ status: 503, json: { success: false } });
    });
    await page.goto(origin + '/extreme-diff' + hash, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
        const root = document.querySelector('[data-extreme]');
        return root && !('coming' in root.dataset) && (root.dataset.phase !== 'intro' || !root.querySelector('[data-play]').disabled);
    });
    await page.evaluate(() => document.fonts.ready);
    return state;
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const phase = (page, name) => page.locator('[data-extreme][data-phase="' + name + '"]').waitFor();
// Above the bar at the bottom, without scrolling.
const seen = (page, selector) => page.evaluate(selector => {
    const box = document.querySelector(selector).getBoundingClientRect();
    const dock = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock-h')) || 60;
    return scrollY === 0 && box.height >= 44 && box.top >= 0 && box.bottom <= innerHeight - dock;
}, selector);

// Which round it is only shows on the page through its opponents.
async function playOn(state, { ostrich = false, close = false } = {}) {
    const { page } = state;
    const foes = [], verdicts = [], used = new Set();
    for (let fight = 0; fight < 7; fight++) {
        await phase(page, 'pick');
        const foe = await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug');
        const arena = await page.locator('[data-extreme]').getAttribute('data-arena');
        const mine = arena === 'land' && foe !== 'ostrich' && closest(engine, models[arena], foe, arena, [], 400).some(({ slug, hp }) => slug === 'ostrich' && hp <= 15);
        foes.push({ slug: foe, mine });
        assert.equal(await page.locator('[data-take-chip]').isVisible(), true);
        assert.doesNotMatch(await page.locator('[data-screen="game"]').innerText(), /'s fight/, 'no hint');
        const others = close ? closest(engine, models[arena], foe, arena, [], 400).map(({ slug }) => slug) : [...models[arena].keys()].slice(20);
        const wanted = ostrich && mine ? 'ostrich' : others.find(slug => slug !== foe && slug !== 'ostrich' && !used.has(slug));
        used.add(wanted); // an animal fights once a round
        await page.locator('[data-input]').fill(roster.find(({ s }) => s === wanted).n);
        await page.locator('[data-list] li[data-slug="' + wanted + '"]').click();
        await phase(page, 'verdict');
        verdicts.push(await page.locator('[data-fight-math]').innerText());
        assert.equal(await page.locator('[data-take-chip]').isVisible(), false);
        await page.locator('[data-next]').click();
    }
    await phase(page, 'over');
    return { foes, verdicts };
}

for (const size of [[320, 568], [390, 664], [393, 727], [375, 553], [360, 560], [412, 780]]) {
    test('the start screen and the pick at ' + size.join('x'), enabled, async t => {
        const { page } = await visit(t, size);
        const box = page.locator('[data-take]');
        assert.match((await box.innerText()).trim(), /^Take the Ostrich from W{20}\.\s+One of these 7 is its fight\. Find it, win with 15 HP or less, and it carries your name\.$/);
        assert.equal(await page.locator('[data-play-text]').innerText().then(said => said.trim().toLowerCase()), 'find its fight');
        if (size[0] > 320) assert.ok(await seen(page, '[data-play]'));
        assert.ok(await fits(page));
        for (const part of await box.locator('b, bdi, span').all()) assert.ok(await part.evaluate(node => parseFloat(getComputedStyle(node).fontSize) >= 13));
        await page.locator('[data-play]').click();
        await phase(page, 'pick');
        const chip = page.locator('[data-take-chip]');
        assert.match(await chip.innerText(), /15 HP or less/);
        const field = () => page.locator('[data-input]').boundingBox();
        const before = await field();
        await chip.evaluate(node => { node.style.display = 'none'; });
        assert.deepEqual(await field(), before, 'the answer box stays where it is');
        assert.ok(await fits(page));
        assert.equal(new URL(page.url()).hash, '');
    });
}

test('a round without the name says which fight it was and looks again', enabled, async t => {
    const state = await visit(t, [390, 664]);
    const { page } = state;
    await page.locator('[data-play]').click();
    const { foes, verdicts } = await playOn(state);
    assert.equal(foes.filter(foe => foe.mine).length, 1);
    const at = foes.findIndex(foe => foe.mine);
    verdicts.forEach((said, i) => assert.equal(/That was the Ostrich's fight\./.test(said), i === at));
    assert.equal((await page.locator('[data-kind]').innerText()).trim(), `Its fight was number ${at + 1}, the ${roster.find(({ s }) => s === foes[at].slug).n}.`);
    const again = page.locator('[data-again]');
    await page.waitForFunction(() => /look for the ostrich again/i.test(document.querySelector('[data-again]').innerText));
    assert.ok(await seen(page, '[data-again]'));
    assert.equal(state.starts.length, 1);
    const [{ round, animal }] = state.starts;
    assert.deepEqual(dealExtra(Number(round.split('-')[1]), pools, animal).map(({ slug }) => slug), foes.map(({ slug }) => slug));
    await again.click();
    await phase(page, 'pick');
    assert.equal(await page.locator('[data-take-chip]').isVisible(), true);
});

test('the right animal in the right fight: no line about a missed fight', enabled, async t => {
    const state = await visit(t, [390, 844]);
    await state.page.locator('[data-play]').click();
    const { verdicts } = await playOn(state, { ostrich: true });
    assert.ok(verdicts.every(said => !/Ostrich's fight/.test(said)));
    assert.doesNotMatch(await state.page.locator('[data-kind]').innerText(), /Its fight/);
    assert.doesNotMatch(await state.page.locator('[data-again]').innerText(), /look for/i);
});

async function copies(page) {
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async words => { window.copied = words; } }, configurable: true });
    });
    return () => page.evaluate(() => window.copied);
}
const DARE = /^i hold the Ostrich on animal battle stats with \d+ HP left\. take it from me\nhttps:\/\/animalbattlestats\.com\/take\/ostrich$/;

for (const width of [320, 390]) test('the name just won is a dare for a friend, for this one screen, at ' + width, enabled, async t => {
    const state = await visit(t, [width, 664], { hash: '#take-ostrich.f' });
    const { page } = state;
    Object.assign(state, { keep: true, taken: [{ slug: 'ostrich', from: 'rhino_szn' }] });
    const copied = await copies(page);
    await page.locator('[data-play]').click();
    await playOn(state, { ostrich: true });
    const button = page.locator('[data-share]'), same = page.locator('[data-same]');
    await same.waitFor();
    assert.equal((await page.locator('[data-held-result]').innerText()).trim(), 'You took the Ostrich from rhino_szn.');
    assert.match((await button.innerText()).trim(), /^dare a friend to take it$/i);
    assert.equal((await same.innerText()).trim(), 'Or send them the same 7 fights');
    assert.equal(await page.locator('.xd-own').isVisible(), false);
    for (const one of [button, same]) assert.ok((await one.boundingBox()).height >= 44);
    assert.ok(await button.evaluate(one => one.scrollWidth <= one.clientWidth));
    assert.ok(await fits(page));
    await button.click();
    await page.waitForFunction(() => window.copied);
    assert.match(await copied(), DARE);
    assert.equal((await page.locator('[data-status]').innerText()).trim(), 'Copied. Paste it to a friend.');
    await same.click();
    await page.waitForFunction(() => window.copied.startsWith('EXTREME DIFF'));
});

test('a guest wins the name and makes the account with one tap: the line and the button change without a reload', enabled, async t => {
    const state = await visit(t, [390, 664], { member: false, done: false, hash: '#take-ostrich.f' });
    const { page } = state;
    Object.assign(state, { keep: true, taken: [{ slug: 'ostrich', from: 'rhino_szn' }] });
    const copied = await copies(page);
    await page.evaluate(() => { window.sameVisit = true; });
    await page.locator('[data-play]').click();
    await playOn(state, { ostrich: true, close: true }); // others win closer, but the Ostrich is what they came for
    const line = page.locator('[data-held-result]');
    await line.waitFor();
    assert.match((await line.innerText()).trim(), /^The Ostrich can carry your name\. Make a free account$/);
    assert.match((await page.locator('[data-share]').innerText()).trim(), /^challenge a friend$/i);
    await page.locator('.wp-quick [data-week-join]:enabled').waitFor();
    await line.getByRole('link').click();
    await page.waitForFunction(() => /^You took the Ostrich from rhino_szn\.$/.test(document.querySelector('[data-held-result]')?.innerText.trim()));
    assert.ok(state.records.length);
    assert.equal(await page.evaluate(() => window.sameVisit), true);
    assert.match((await page.locator('[data-share]').innerText()).trim(), /^dare a friend to take it$/i);
    await page.locator('[data-share]').click();
    await page.waitForFunction(() => window.copied);
    assert.match(await copied(), DARE);
});

test('today\'s seven stay the offer after it for somebody who has not played them', enabled, async t => {
    const state = await visit(t, [390, 664], { done: false });
    await state.page.locator('[data-play]').click();
    await playOn(state);
    assert.match((await state.page.locator('[data-again]').innerText()).trim(), /play today’s 7/i);
});

test('a guest, a name of their own and no signal promise nothing that is not true', enabled, async t => {
    const guest = await visit(t, [390, 664], { member: false, plate: { month, holder: null } });
    assert.match((await guest.page.locator('[data-take]').innerText()).trim(), /and it can carry your name/);
    const mine = await visit(t, [390, 664], { plate: { month, holder: { ...holder, you: true } } });
    assert.match((await mine.page.locator('[data-take]').innerText()).trim(), /^You already hold the Ostrich\.$/);
    assert.match((await mine.page.locator('[data-play]').innerText()).trim(), /play 7 more fights/i);
    const offline = await visit(t, [390, 664], { plate: null, done: false });
    assert.equal(await offline.page.locator('[data-take]').count(), 0);
    assert.match((await offline.page.locator('[data-play]').innerText()).trim(), /^play$/i);
});

test('with no round left the wall leads back to the same animal', enabled, async t => {
    const { page } = await visit(t, [390, 664], { left: 0 });
    await page.locator('[data-play]').click();
    await phase(page, 'limit');
    assert.equal(await page.locator('[data-extreme]').getAttribute('data-resume'), '/extreme-diff#take-ostrich');
});

for (const width of [320, 390]) test('take it back stands under the button for the next round at ' + width, enabled, async t => {
    const state = await visit(t, [width, 664], { plate: null, lost: { slug: 'ostrich', from: LONG, took: true } });
    const { page } = state;
    const box = page.locator('[data-take-back]');
    await box.waitFor();
    assert.equal((await box.locator('p').innerText()).trim(), LONG + ' took your Ostrich.');
    const button = box.getByRole('button');
    const [mine, next] = [await button.boundingBox(), await page.locator('[data-again]').boundingBox()];
    assert.ok(mine.height >= 44 && mine.y >= next.y + next.height);
    assert.ok(await fits(page));
    state.plate = { month, holder };
    await button.click();
    await page.locator('[data-take]').waitFor();
    assert.match((await page.locator('[data-take]').innerText()).trim(), /win with 15 HP or less/);
});

test('a turned phone keeps the answer box and Next in reach', enabled, async t => {
    const { page } = await visit(t, [740, 360]);
    await page.locator('[data-play]').click();
    await phase(page, 'pick');
    await page.locator('[data-input]').scrollIntoViewIfNeeded();
    await page.locator('[data-panic]').click();
    await phase(page, 'verdict');
    const next = await page.locator('[data-next]').boundingBox();
    assert.ok(next.height >= 44 && next.y < 360);
    assert.ok(await fits(page));
});
