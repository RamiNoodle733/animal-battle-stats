'use strict';

// /mystery-fighter in a real browser: whole games on a phone and a laptop, with the server's answers made up here. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/mystery-fighter.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const cardUnder = require('./on-roblox-card');
const plan = require('../data/mystery-fighters.json');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { SHAPE_AFTER, TRIES, hiddenOn, hide, homeOf, numberOf, payFor, pointsFor, runOf } = require('../astro/src/lib/mystery.mjs');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin, animals;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    animals = new Map((await (await fetch(`${origin}/data/animals-lite.json`)).json()).map((animal) => [animal.s, animal]));
});
after(async () => { await browser?.close(); server?.close(); });

const PHONE = { width: 390, height: 664 };
const LAPTOP = { width: 1366, height: 768 };
const name = (slug) => animals.get(slug).n;
const text = async (page, selector) => (await page.locator(selector).first().textContent()).trim();
const phase = (page) => page.evaluate(() => document.querySelector('[data-mystery]').dataset.phase);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `mystery-${called}${safari ? '-safari' : ''}.png`) }); };
// Animals that can go where the hidden one is and aren't it
const others = (hidden, count) => {
    const land = homeOf(animals.get(hidden)) === 'land';
    return (land ? ['giant-centipede', 'african-lion', 'house-cat', 'moose', 'goose', 'gray-wolf', 'king-cobra', 'ostrich', 'zebra', 'bald-eagle', 'raccoon'] : ['orca', 'octopus', 'great-white-shark', 'walrus', 'bull-shark', 'saltwater-crocodile', 'tiger-shark', 'sea-lion', 'bottlenose-dolphin', 'penguin'])
        .filter((slug) => slug !== hidden && animals.has(slug)).slice(0, count);
};

// answers: { 'POST mystery': (body, n) => [status, data] }. Nothing ever reaches a real server.
async function open(t, { day = plan.first, hour = 15, size = PHONE, hash = '', motion = 'reduce', user = null, answers = {}, ticking = false, path: address = '/mystery-fighter' } = {}) {
    const touch = size.width < 760;
    const context = await browser.newContext({ timezoneId: 'UTC', viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.asked = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = `${route.request().method()} ${url.searchParams.get('action')}`;
        const body = route.request().postDataJSON?.() ?? null;
        page.asked.push([action, body]);
        const [status, data] = answers[action]?.(body, page.asked.filter(([each]) => each === action).length)
            || (action === 'GET me' ? [200, { user }] : action === 'GET providers' ? [200, { google: true, roblox: true }] : [503, null]);
        return route.fulfill({ status, json: { success: status === 200, data } });
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    const now = new Date(dayStart(day) + hour * 3600000);
    if (ticking) await page.clock.install({ time: now }); else await page.clock.setFixedTime(now);
    await page.goto(`${origin}${address}${hash}`);
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase !== 'wait');
    return page;
}
async function choose(page, slug) {
    await page.locator('[data-input]').fill(name(slug));
    // The one that is called just that is always on top.
    await page.waitForFunction((called) => document.querySelector('[data-list] li')?.textContent.includes(called), name(slug));
    await page.locator('[data-list] li').first().click();
}
async function send(page, slug) {
    const rows = await page.locator('.mf-row').count();
    await choose(page, slug);
    await page.waitForFunction((count) => document.querySelectorAll('.mf-row').length > count && ['pick', 'over'].includes(document.querySelector('[data-mystery]').dataset.phase), rows);
}
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out at the side');

test('the same typed names lead to the same suggestions regardless of the hidden fighter', async t => {
    for (const day of [plan.first, plan.first + 1]) {
        const page = await open(t, { day });
        const box = page.locator('[data-input]');
        for (const [typed, slug] of [['spotted hyena', 'hyena'], ['greenland arctic fox', 'arctic-fox'], ['mountain gorilla', 'gorilla']]) {
            await box.fill(typed);
            await page.locator(`[data-list] li:first-child[data-slug="${slug}"]`).waitFor();
            assert.equal(await text(page, '[data-hint]'), slug === 'gorilla' ? 'Mountain gorilla isn’t in this game. These are close.' : '');
        }
    }
});

test('a guest finds it on a phone, sees what it pays, and a reload keeps the game', async (t) => {
    const day = plan.first + 4;
    const hidden = hiddenOn(day, plan);
    const page = await open(t, { day });
    assert.match(await text(page, '[data-which]'), new RegExp(`No\\. ${numberOf(day, plan)}$`));
    assert.match(await text(page, '[data-ask]'), /^Guess the hidden animal/);
    const [first, second] = others(hidden, 2);
    await send(page, first);
    await send(page, second);
    assert.equal(await text(page, '[data-left]'), `${TRIES - 2} tries left`);
    // The newest one is on top, and each row says who is heavier.
    const top = page.locator('.mf-row').first();
    assert.match(await top.innerText(), new RegExp(name(second)));
    assert.match(await top.innerText(), animals.get(hidden).w > animals.get(second).w ? /heavier/ : /lighter/);
    assert.ok(await page.locator('[data-facts] li').count() >= 3);
    const shown = await page.evaluate(() => document.querySelector('[data-mystery]').outerHTML);
    assert.ok(!shown.includes(name(hidden)) && !shown.includes(`${hidden}-`), 'nothing gives it away before the end');
    // Sent already: it can’t go in again.
    await page.locator('[data-input]').fill(name(first));
    assert.match(await text(page, '[data-list]'), /Sent already/);
    await photo(page, 'phone-two-tries');
    await send(page, hidden);
    assert.equal(await phase(page), 'over');
    assert.equal(await text(page, '[data-end-title]'), name(hidden));
    assert.equal(await text(page, '[data-end-line]'), 'Found on try 3');
    const pays = payFor(pointsFor(3, true), 1);
    await page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), pays.coins);
    assert.equal(await text(page, '[data-pay-why]'), 'Make a free account to keep it.');
    for (const how of ['google', 'roblox']) assert.match(await page.locator(`[data-join-with="${how}"]`).getAttribute('href'), /returnTo=%2Fmystery-fighter/);
    await page.locator('[data-join-with="google"]').waitFor();
    await fits(page);
    await photo(page, 'phone-found');
    await page.locator('[data-share]').evaluate((button) => button.click());
    await page.waitForFunction(() => window.copied.length);
    const [said] = await page.evaluate(() => window.copied);
    assert.match(said, new RegExp(`^Mystery Fighter No\\. ${numberOf(day, plan)}: found it on try 3 of ${TRIES}\n`));
    assert.ok(said.endsWith(`${origin}/mystery-fighter`) && !said.toLowerCase().includes(name(hidden).toLowerCase()));
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'over');
    assert.equal(await page.locator('.mf-row').count(), 3);
    assert.equal(await text(page, '[data-end-title]'), name(hidden));
    // The two other games of the day are next, and there are more hidden animals without a limit.
    assert.equal(await text(page, '[data-three-count]'), '1 of 3 done today');
    assert.deepEqual(await page.locator('[data-three] a:visible').evaluateAll((links) => links.map((link) => link.getAttribute('href'))), ['/extreme-diff', '/rare-spawn']);
    assert.equal(await page.locator('.mf-press a[href="/mystery-fighter/unlimited"]').isVisible(), true);
    await cardUnder(page, 'Done for today?', 'mystery');
    // Green and yellow are what the whole game is read by.
    const shades = await page.evaluate(() => ['.mf-row > span.yes', '.mf-row > span.part', '.mf-key .yes', '.mf-key .part'].map((each) => { const node = document.querySelector(each); return node && getComputedStyle(node).backgroundColor; }));
    assert.deepEqual(shades.filter(Boolean).map((shade) => ['rgb(31, 122, 55)', 'rgb(255, 201, 51)'].includes(shade)), shades.filter(Boolean).map(() => true), shades.join(' '));
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST mystery'), []);
    assert.deepEqual(page.wrong, []);
});

test('one after the other until one gets away: a friend’s run, a reload, the best one, the link', async (t) => {
    const [first, second, third] = runOf('k7m2x', plan);
    const page = await open(t, { day: plan.first + 4, path: '/mystery-fighter/unlimited', hash: '#run-k7m2x-3' });
    assert.equal(await text(page, '[data-which]'), 'Beat 3 in a row');
    await send(page, others(first, 1)[0]);
    await send(page, first);
    assert.equal(await text(page, '[data-end-title]'), name(first));
    assert.equal(await text(page, '[data-run]'), `1 in a row, ${pointsFor(2, true)} points.`);
    assert.equal(await text(page, '[data-another]'), 'Next animal');
    assert.equal(await page.locator('[data-three]').count(), 0);
    await fits(page);
    await photo(page, 'run-found');
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'pick');
    assert.equal(await text(page, '[data-which]'), '1 in a row');
    await send(page, others(second, 1)[0]);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.mf-row').length === 1);
    await send(page, second);
    const points = (2 * pointsFor(2, true)).toLocaleString('en-US');
    assert.equal(await text(page, '[data-run]'), `2 in a row, ${points} points. Your best run so far.`);
    await page.locator('[data-another]').evaluate((button) => button.click()); // by position it can miss while the end screen still moves
    assert.equal(await phase(page), 'pick');
    assert.equal(await page.locator('.mf-row').count(), 0);
    for (const slug of others(third, TRIES)) await send(page, slug);
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'over');
    assert.equal(await text(page, '[data-end-title]'), name(third));
    assert.equal(await text(page, '[data-run]'), `2 in a row, ${points} points. Your friend got 3.`);
    assert.equal(await text(page, '[data-another]'), 'Play again');
    await photo(page, 'run-over');
    await cardUnder(page, 'Enough animals?');
    await page.locator('[data-share]').evaluate((button) => button.click());
    await page.waitForFunction(() => window.copied.length);
    const [said] = await page.evaluate(() => window.copied);
    assert.equal(said, `Guess the animal: 2 in a row, ${points} points\n🎯🎯💀\nYou get the same animals. Can you beat it?\n${origin}/mystery-fighter/unlimited#run-k7m2x-2`);
    await page.locator('[data-another]').evaluate((button) => button.click()); // by position it can miss while the end screen still moves
    assert.equal(await phase(page), 'pick');
    await page.waitForFunction(() => !document.querySelectorAll('.mf-row').length);
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST mystery'), []);
    assert.deepEqual(page.wrong, []);
});

test('its shape shows after enough misses, and eight misses are the end', async (t) => {
    const day = plan.first + 7;
    const hidden = hiddenOn(day, plan);
    const page = await open(t, { day, size: { width: 360, height: 640 } });
    const wrong = others(hidden, TRIES);
    assert.equal(wrong.length, TRIES);
    const shape = () => page.evaluate(() => document.querySelector('.xd-them').classList.contains('shape'));
    for (const [index, slug] of wrong.entries()) {
        await send(page, slug);
        if (index === SHAPE_AFTER - 2) assert.equal(await shape(), false);
        if (index === SHAPE_AFTER - 1) {
            await page.waitForFunction(() => document.querySelector('.xd-them').classList.contains('shape'));
            await photo(page, 'phone-shape');
        }
        if (index === TRIES - 2) assert.equal(await text(page, '[data-left]'), 'Last try');
    }
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'over');
    assert.equal(await text(page, '[data-end-line]'), `${TRIES} tries and it got away`);
    assert.equal(await text(page, '[data-end-title]'), name(hidden));
    await page.waitForFunction(() => document.querySelector('[data-pay-coins]').textContent === '100');
    await fits(page);
    await photo(page, 'phone-got-away');
    assert.deepEqual(page.wrong, []);
});

test('an animal goes to a friend, and today’s game stays as it was', async (t) => {
    const mine = await open(t, { day: plan.first + 1, size: LAPTOP });
    for (const slug of [...others(hiddenOn(plan.first + 1, plan), 1), hiddenOn(plan.first + 1, plan)]) await send(mine, slug);
    await mine.locator('[data-hide]').click();
    await choose(mine, 'gorilla');
    await mine.waitForFunction(() => window.copied.length === 1);
    const [said] = await mine.evaluate(() => window.copied);
    assert.ok(!/gorilla/i.test(said), said);
    const link = said.split('\n').at(-1);
    assert.equal(link, `${origin}/mystery-fighter#hidden-${hide('gorilla')}`);
    await photo(mine, 'laptop-sent');

    const theirs = await open(t, { day: plan.first + 1, hash: new URL(link).hash });
    assert.equal(await text(theirs, '[data-which]'), 'From a friend');
    await send(theirs, 'moose');
    await send(theirs, 'gorilla');
    assert.equal(await text(theirs, '[data-end-title]'), 'Gorilla');
    assert.equal(await theirs.locator('[data-pay]').isVisible(), false);
    await theirs.locator('[data-today]').click();
    assert.match(await text(theirs, '[data-which]'), /^Today, No\. 2$/);
    assert.equal(await theirs.locator('.mf-row').count(), 0);
    assert.deepEqual([...mine.wrong, ...theirs.wrong], []);
});

test('a signed-in player is paid once, and another device shows the same game', async (t) => {
    const day = plan.first + 3;
    const hidden = hiddenOn(day, plan);
    const [miss] = others(hidden, 1);
    const tries = [miss, hidden];
    const save = { day, streak: 0, saving: false, best: 0, played: 0, found: 0, last: null, game: null };
    const player = (mystery) => ({ id: 'p1', username: 'TestOtter', displayName: 'TestOtter', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, economy: { mystery: { ...save, ...mystery }, ready: 0, next: null } });
    const pays = payFor(pointsFor(2, true), 1);
    const game = { day, tries, found: true, points: 700, streak: 1, shielded: false, ...pays };
    const after = { streak: 1, best: 1, played: 1, found: 1, last: day, game };
    const answers = { 'POST mystery': () => [200, { action: 'mystery_fighter', coins: pays.coins + 10, xp: pays.xp, levelCoins: 10, newLevel: 4, levelsGained: [4], days: [game], progression: { level: 4, xp: 2, xpToNext: 20 }, wallet: 900 + pays.coins + 10, economy: player(after).economy }] };
    const page = await open(t, { day, user: player(), answers });
    for (const slug of tries) await send(page, slug);
    await page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), pays.coins + 10);
    assert.match(await text(page, '[data-pay-lines]'), /100\s*Playing today\s*700\s*Finding it\s*10\s*Level 4/);
    assert.equal(await text(page, '[data-pay-level]'), 'Level 4');
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST mystery'), [['POST mystery', { games: [{ day, tries }] }]]);
    await photo(page, 'phone-paid');

    const other = await open(t, { day, user: player(after), size: LAPTOP });
    await other.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'over');
    assert.equal(await text(other, '[data-end-title]'), name(hidden));
    assert.equal(await other.locator('.mf-row').count(), 2);
    assert.equal(await text(other, '[data-pay-coins]'), String(pays.coins));
    assert.deepEqual(other.asked.filter(([action]) => action === 'POST mystery'), []);
    await photo(other, 'laptop-other-device');

    // The server stumbles: nothing is lost, and a tap tries again.
    let fails = 1;
    const later = await open(t, { day, user: player(), answers: { 'POST mystery': (body) => (fails-- > 0 ? [502, null] : answers['POST mystery'](body)) } });
    for (const slug of tries) await send(later, slug);
    await later.locator('[data-pay-retry]').click();
    await later.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), pays.coins + 10);
    assert.deepEqual([...page.wrong, ...other.wrong, ...later.wrong], []);
});

test('midnight brings the next animal to a page that is still open', async (t) => {
    const day = plan.first + 2;
    const page = await open(t, { day, hour: 23.99, ticking: true, size: LAPTOP });
    await send(page, hiddenOn(day, plan));
    await page.waitForFunction(() => /hides in/.test(document.querySelector('[data-until]').textContent));
    await page.clock.runFor(70000);
    await page.locator('[data-today]').click();
    assert.equal(await text(page, '[data-which]'), `Today, No. ${numberOf(day + 1, plan)}`);
    assert.equal(await phase(page), 'pick');
    assert.deepEqual(page.wrong, []);
});

test('a signed-in player leaves the page open over midnight and is paid for the new day too', async (t) => {
    const day = plan.first + 2;
    const save = { day, streak: 0, saving: false, best: 0, played: 0, found: 0, last: null, game: null };
    const player = (mystery) => ({ id: 'p1', username: 'TestOtter', displayName: 'TestOtter', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, economy: { mystery: { ...save, ...mystery }, ready: 0, next: null } });
    const answers = { 'POST mystery': ({ games: [{ day: on, tries }] }) => {
        const pays = payFor(pointsFor(1, true), on - day + 1);
        const game = { day: on, tries, found: true, points: 800, streak: on - day + 1, shielded: false, ...pays };
        return [200, { action: 'mystery_fighter', coins: pays.coins, xp: pays.xp, levelCoins: 0, levelsGained: [], days: [game], progression: { level: 3, xp: 9, xpToNext: 15 }, wallet: 1800, economy: player({ streak: game.streak, last: on, game }).economy }];
    } };
    const page = await open(t, { day, hour: 23.99, ticking: true, size: LAPTOP, user: player(), answers });
    await send(page, hiddenOn(day, plan));
    await page.waitForFunction(() => /Playing today/.test(document.querySelector('[data-pay-lines]').textContent));
    await page.clock.runFor(70000);
    await page.locator('[data-today]').click();
    await send(page, hiddenOn(day + 1, plan));
    await page.waitForFunction(() => /2 days in a row/.test(document.querySelector('[data-pay-lines]').textContent));
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST mystery').map(([, body]) => body.games.map((game) => game.day)), [[day], [day + 1]]);
    assert.deepEqual(page.wrong, []);
});

test('the box to type in is on the screen from the start, and a fight with all its motion ends', async (t) => {
    for (const [width, height] of [[320, 568], [360, 640], [390, 664], [768, 1024], [1366, 768], [1920, 1080]]) {
        const page = await open(t, { size: { width, height } });
        const box = await page.locator('[data-input]').boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= height, `${width}x${height}: the box ends at ${Math.round(box.y + box.height)}`);
        await fits(page);
        await photo(page, `start-${width}`);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    }
    const page = await open(t, { motion: 'no-preference' });
    await send(page, 'african-lion');
    await send(page, hiddenOn(plan.first, plan));
    await page.waitForFunction(() => document.querySelector('[data-mystery]').dataset.phase === 'over');
    await page.waitForFunction(() => document.querySelector('[data-pay-coins]').textContent === '800');
    await photo(page, 'motion-end');
    assert.deepEqual(page.wrong, []);
});
