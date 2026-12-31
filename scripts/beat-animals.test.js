'use strict';

// /animals-i-could-beat-in-a-fight in a real browser: whole lists on a phone and a laptop, with the server's answers made up here. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/beat-animals.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { LISTS, PAY, SIZE, TIERS, judge, linkOf, says, verdict } = require('../astro/src/lib/beat.mjs');

const safari = process.env.BROWSER === 'webkit';
const at = '/animals-i-could-beat-in-a-fight';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const PHONE = { width: 390, height: 664 };
const LAPTOP = { width: 1366, height: 768 };
const BRAVE = '11101010100101011233';
const text = async (page, selector) => (await page.locator(selector).first().textContent()).replace(/\s+/g, ' ').trim();
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `beat-${called}${safari ? '-safari' : ''}.png`) }); };
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out at the side');

// answers: { 'POST beat': (body, n) => [status, data] }. Nothing ever reaches a real server. early: tapped before the page's scripts are there.
async function open(t, { size = PHONE, hash = '', motion = 'reduce', user = null, answers = {}, early = null } = {}) {
    let come;
    const held = new Promise((resolve) => { come = resolve; });
    const touch = size.width < 760;
    const context = await browser.newContext({ viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, reducedMotion: motion, serviceWorkers: 'block', acceptDownloads: true });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.asked = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    page.on('response', (answer) => { if (answer.status() === 404) page.wrong.push(`404 ${answer.url()}`); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (early && /^\/_astro\/.*\.js$/.test(url.pathname)) return held.then(() => route.continue()).catch(() => {});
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
    await page.goto(`${origin}${at}${hash}`, { waitUntil: early ? 'commit' : 'load' });
    if (early) {
        await page.locator(early).click();
        assert.equal(await page.locator(`${early}.is-waiting`).count(), 1, 'the tap shows on its button');
        come();
    }
    return page;
}
async function sort(page, picks, from = 0) {
    for (let index = from; index < picks.length; index += 1) {
        await page.waitForFunction((n) => document.querySelectorAll('[data-row] li').length === n, index);
        await page.waitForTimeout(150);
        await page.locator(`[data-tier="${picks[index]}"]`).click();
    }
    if (picks.length === SIZE) await page.waitForFunction(() => document.querySelector('[data-beat]').dataset.phase === 'done' && document.querySelector('[data-sum]').textContent);
}
const winsOf = (page) => page.evaluate(() => JSON.parse(document.querySelector('[data-list]').textContent).map(({ wins }) => wins));

test('a guest sorts 20 animals on a phone, the numbers judge them, and a reload keeps it all', async (t) => {
    const everybody = { id: 1, n: 80, yes: Array.from({ length: SIZE }, (_, index) => 60 - index * 3) };
    const page = await open(t, { answers: { 'POST beat-count': () => [200, everybody] } });
    // The first one stands there at once, with its line, and all five tiers are above the bar at the bottom.
    assert.deepEqual([await text(page, '[data-name]'), await text(page, '[data-says]'), await text(page, '[data-count]')], ['Goose', says('goose'), '1']);
    assert.equal(await page.locator('[data-undo]').isVisible(), false);
    await fits(page);
    await photo(page, 'phone-start');
    await sort(page, BRAVE.slice(0, 7));
    assert.equal(await text(page, '[data-count]'), '8');
    // One back, then a reload in the middle: it goes on where it was.
    await page.locator('[data-undo]').click();
    assert.equal(await page.locator('[data-row] li').count(), 6);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('[data-row] li').length === 6);
    assert.equal(await text(page, '[data-count]'), '7');
    await sort(page, BRAVE, 6);
    const wins = await winsOf(page), result = judge(BRAVE, wins), say = verdict(result);
    assert.equal(await text(page, '.bt-big'), `${say.big}% ${say.word}`);
    assert.equal(await text(page, '[data-line]'), say.line);
    assert.equal(await text(page, '[data-sum]'), `You said you’d beat ${result.said} of ${SIZE}.The numbers say ${result.real}.`);
    // Every photo has its number, red for too brave.
    assert.equal(await page.locator('[data-row] li small').count(), SIZE);
    assert.equal(await page.locator('[data-row] li.over').count(), result.off.filter((one) => one > 0).length);
    // What others said: the poll, then everybody here.
    await page.waitForFunction(() => /people here/.test(document.querySelector('[data-fact]').textContent));
    assert.match(await text(page, '[data-fact]'), /^8 of 100 Americans say they’d beat a gorilla\. You’re one of them\. YouGov, 2021/);
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST beat-count'), [['POST beat-count', { id: 1, picks: BRAVE }]]);
    // No sign-up before, one offer after.
    await page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), PAY.coins);
    for (const how of ['google', 'roblox']) assert.match(await page.locator(`[data-join-with="${how}"]`).getAttribute('href'), /returnTo=%2Fanimals-i-could-beat-in-a-fight/);
    assert.equal(await page.locator('[data-worst] li').count(), 3);
    // The next list and the way to send this one are on the first screen.
    for (const button of ['[data-next].btn-gold', '[data-share]']) {
        const place = await page.locator(button).boundingBox();
        assert.ok(place.y > 0 && place.y + place.height < PHONE.height - 60, button + JSON.stringify(place));
    }
    await fits(page);
    await photo(page, 'phone-end');
    await page.locator('[data-share]').click({ force: true });
    const [sent] = await page.evaluate(() => window.copied);
    assert.ok(sent.endsWith(`${origin}${at}${linkOf(1, BRAVE)}`), sent);
    assert.match(sent, new RegExp(`${say.big}% ${say.word}`));
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-beat]').dataset.phase === 'done');
    assert.equal(await text(page, '.bt-big'), `${say.big}% ${say.word}`);
    await page.waitForTimeout(300);
    assert.equal(page.asked.filter(([action]) => action === 'POST beat-count').length, 1, 'counted once');
    assert.deepEqual(page.wrong, []);
});

test('all five tiers can be tapped without scrolling on every phone, tablet and laptop', async (t) => {
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 375, height: 553 }, PHONE, { width: 390, height: 844 }, { width: 768, height: 954 }, { width: 1366, height: 650 }, { width: 1920, height: 1080 }]) {
        const page = await open(t, { size });
        await fits(page);
        const { rows, end, stage, name } = await page.evaluate(() => ({
            rows: [...document.querySelectorAll('.bt-row')].map((row) => { const { top, bottom } = row.getBoundingClientRect(); return [Math.round(top), Math.round(bottom)]; }),
            end: Math.round([...document.querySelectorAll('.dock')].filter((dock) => dock.getBoundingClientRect().height).map((dock) => dock.getBoundingClientRect().top)[0] ?? innerHeight),
            stage: Math.round(document.querySelector('[data-stage]').getBoundingClientRect().height),
            name: document.querySelector('.bt-name').scrollWidth <= document.querySelector('.bt-name').clientWidth + 1
        }));
        const called = `${size.width}×${size.height}`;
        for (const [top, bottom] of rows) assert.ok(bottom - top >= 40 && bottom <= end + 1, `${called}: a tier from ${top} to ${bottom}, the screen ends at ${end}`);
        assert.ok(stage >= 128 && name, `${called}: the stage is ${stage} high`);
        await page.context().close();
    }
});

test('a tap before the page’s scripts are there counts', async (t) => {
    const page = await open(t, { early: '[data-tier="0"]' });
    await page.waitForFunction(() => document.querySelectorAll('[data-row="0"] li').length === 1);
    assert.equal(await text(page, '[data-count]'), '2');
    assert.deepEqual(page.wrong, []);
});

test('a friend’s link brings the same animals, and at the end what to argue about', async (t) => {
    const theirs = '03130403211323113444';
    const page = await open(t, { size: LAPTOP, hash: linkOf(1, theirs) });
    const wins = await winsOf(page);
    assert.equal(await text(page, '[data-take]'), `Your friend says they’d beat ${judge(theirs, wins).said} of these ${SIZE}. Your turn. No weapons.`);
    await photo(page, 'laptop-friend');
    // The keys work too: 1 to 5, or the tier's letter.
    for (const [index, key] of [...'2S'].entries()) { await page.keyboard.press(key); await page.waitForFunction((n) => document.querySelectorAll('[data-row] li').length === n, index + 1); await page.waitForTimeout(150); }
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() => document.querySelectorAll('[data-row] li').length === 1);
    await sort(page, BRAVE, 1);
    assert.match(await text(page, '[data-friend]'), /^You and your friend agree on \d+ of 20\. Sort this out:King Cobra\. You: Easy\. Your friend: No chance\./);
    await fits(page);
    await photo(page, 'laptop-end');
    assert.deepEqual(page.wrong, []);
});

test('the picture is made for a phone, and a player’s list goes to their account', async (t) => {
    const economy = { bracket: { paid: false, done: [] }, beat: { paid: false, done: [] }, level: 3, xp: 10, xpToNext: 400, battlePoints: 50 };
    const page = await open(t, {
        user: { username: 'player', displayName: 'Player' },
        answers: { 'POST beat': () => [200, { action: 'beat_list', beat: PAY, coins: PAY.coins, xp: PAY.xp, levelCoins: 0, newLevel: 3, economy: { ...economy, beat: { paid: true, done: [1] } } }], 'POST beat-count': () => [200, { id: 1, n: 3, yes: Array(SIZE).fill(1) }] }
    });
    await sort(page, BRAVE);
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-save]').click({ force: true })]);
    const saved = fs.readFileSync(await file.path());
    assert.equal(file.suggestedFilename(), 'animals-i-could-beat.jpg');
    assert.ok(saved.length > 60000 && saved.length < 700000, `${saved.length} bytes`);
    // Its size stands in the JPEG's own frame header.
    const frame = saved.findIndex((byte, index) => byte === 0xff && [0xc0, 0xc2].includes(saved[index + 1]));
    assert.deepEqual([saved.readUInt16BE(frame + 7), saved.readUInt16BE(frame + 5)], [1080, 1350]);
    if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'beat-picture.jpg'), saved);
    // Three answers are too few to say what "people here" think.
    assert.doesNotMatch(await text(page, '[data-fact]'), /people here/);
    assert.deepEqual(page.wrong, []);
});

test('the other lists have all their photos, and 20 more animals are one tap away', async (t) => {
    const page = await open(t);
    const lists = await (await fetch(`${origin}/data/beat-lists.json`)).json();
    assert.deepEqual(Object.keys(lists), LISTS.slice(1).map((_, index) => String(index + 2)));
    for (const [id, animals] of Object.entries(lists)) {
        assert.deepEqual(animals.map(({ s }) => s), [...LISTS[id - 1]]);
        for (const { s, hash, widths, wins, kg, w, h, page: fight } of animals) {
            assert.ok(Number.isInteger(wins) && wins >= 0 && wins <= 100 && kg && w > 10 && h > 10, s);
            for (const width of new Set([widths[0], widths.at(-1)])) assert.equal((await fetch(`${origin}/images/animals/v/${s}-${hash}-${width}.webp`, { method: 'HEAD' })).status, 200, `${s} ${width}`);
            if (fight) assert.equal((await fetch(`${origin}/compare/human-vs-${s}`)).status, 200, s);
        }
        // Something for everybody: easy ones, hopeless ones, and at least three that are close.
        const tiers = animals.map(({ wins }) => TIERS.findIndex(({ from }) => wins >= from));
        for (const tier of [0, 2, 4]) assert.ok(tiers.filter((one) => one === tier).length >= 3, `list ${id}, tier ${tier}`);
    }
    await sort(page, BRAVE);
    await page.locator('[data-next]').evaluate((button) => button.click());
    await page.waitForFunction(() => document.querySelector('[data-beat]').dataset.phase === 'play');
    assert.deepEqual([await text(page, '[data-name]'), await text(page, '[data-count]')], ['Swan', '1']);
    await page.waitForFunction(() => document.querySelector('[data-photo] img').naturalWidth > 0);
    assert.equal(await page.locator('[data-end]').isVisible(), false);
    assert.deepEqual(page.wrong, []);
});
