'use strict';

// /rare-spawn in a real browser: a whole day on a phone, a page closed in the middle, a friend's link, the text to send. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/rare-spawn.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const plan = require('../data/rare-days.json');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { ASKS, SIZE } = require('../astro/src/lib/rare.mjs');

const safari = process.env.BROWSER === 'webkit';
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
// the first day: a cat, a job, a shark, starts with K, a food, a dog breed, exactly five letters
const TYPED = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
const NAMES = ['Tabby cat', 'Kingfisher', 'Goblin shark', 'Kookaburra', 'Honey badger', 'West Highland White Terrier', 'Tiger'];
const text = async (page, name) => (await page.locator(`[data-${name}]`).first().textContent()).trim();
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-rare]').dataset.phase === want, name);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `rare-${called}${safari ? '-safari' : ''}.png`) }); };
const press = (page, name) => page.locator(`[data-${name}]`).evaluate((button) => button.click());

async function open(t, { day = plan.first, hour = 15, size = PHONE, hash = '', ticking = false, slow = 0 } = {}) {
    const touch = size.width < 760;
    const context = await browser.newContext({ viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    let refused = 0;
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        if (slow && url.pathname.startsWith('/data/rare/names/') && refused < slow) { refused += 1; return route.abort(); }
        return route.continue();
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    const now = new Date(dayStart(day) + hour * 3600000);
    if (ticking) await page.clock.install({ time: now }); else await page.clock.setFixedTime(now);
    await page.goto(`${origin}/rare-spawn${hash}`);
    await page.waitForFunction(() => document.querySelector('[data-rare]').dataset.phase === 'start' && document.querySelector('[data-until]') !== null);
    return page;
}
async function say(page, words) {
    await page.locator('[data-text]').fill(words);
    await page.keyboard.press('Enter');
}
async function answer(page, words, name) {
    await say(page, words);
    await phase(page, 'show');
    assert.equal(await text(page, 'name'), name);
    await page.locator('[data-next]').waitFor();
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const sum = async (page) => (await page.locator('[data-tiles] strong').allTextContents()).reduce((total, points) => total + Number(points), 0);

test('a whole day: seven answers, the page closed in the middle, the score, the text for a friend, seven more', async (t) => {
    const page = await open(t);
    assert.match(await text(page, 'play'), /^Play today’s 7$/);
    await press(page, 'play');
    for (const [at, typed] of TYPED.entries()) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'turn'), `${at + 1} of ${SIZE}`);
        assert.equal(await text(page, 'ask'), ASKS[plan.days[0].split(' ')[at]][0]);
        await answer(page, typed, NAMES[at]);
        assert.match(await text(page, 'looks'), /look-ups on Wikipedia in November$/);
        assert.ok(await page.locator('[data-ladder] .you').count() === 1, 'the answer stands among the examples');
        assert.equal(await wide(page), 0);
        if (at === 1) await photo(page, 'answer');
        if (at === 2) {
            await page.reload();
            await phase(page, 'start');
            assert.match(await text(page, 'play'), /^Go on with question 4$/);
            await press(page, 'play');
        } else await press(page, 'next');
    }
    await phase(page, 'end');
    const score = await sum(page);
    await page.waitForFunction((want) => document.querySelector('[data-total]').textContent === want, String(score));
    assert.ok(score >= 70 && score <= 700, String(score));
    assert.match(await text(page, 'until'), /^The next 7 come in 9h/);
    await photo(page, 'end');
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 1);
    const [words] = await page.evaluate(() => window.copied);
    assert.match(words, new RegExp(`^Rare Spawn No\\. 1: ${score} of 700\\n[⬜🟩🟦🟪🟨⬛]{7}\\nCan you beat it\\?\\nhttp.*/rare-spawn#beat-${score}-${plan.first}$`, 'u'));
    await page.reload();
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), String(score), 'today’s score stays');

    await press(page, 'more');
    await phase(page, 'ask');
    const own = plan.days[0].split(' ').map((id) => ASKS[id][0]);
    assert.ok(!own.includes(await text(page, 'ask')), 'none of today’s questions again');
    await page.reload();
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), String(score), 'more questions leave today’s score alone');
    assert.deepEqual(page.wrong, []);
});

test('what it says to a wrong answer, and to the same animal twice', async (t) => {
    const page = await open(t);
    await press(page, 'play');
    await phase(page, 'ask');
    for (const [typed, want] of [['salmon', ASKS.cat[1]], ['pig', /^No pigs/], ['blorptonk', /^We don’t know that one/], ['human', /^nice try/]]) {
        const last = await text(page, 'says');
        await say(page, typed);
        await page.waitForFunction((before) => { const says = document.querySelector('[data-says]').textContent; return says && says !== before; }, last);
        const says = await text(page, 'says');
        if (want instanceof RegExp) assert.match(says, want, typed); else assert.equal(says, want, typed);
    }
    await answer(page, 'tiger', 'Tiger');
    await press(page, 'next');
    for (const [at, typed] of TYPED.entries()) if (at > 0 && at < 6) { await phase(page, 'ask'); await answer(page, typed, NAMES[at]); await press(page, 'next'); }
    await phase(page, 'ask');
    await say(page, 'tiger');
    await page.waitForFunction(() => /had that one/.test(document.querySelector('[data-says]').textContent));
    await answer(page, 'zebra', 'Zebra');
    assert.deepEqual(page.wrong, []);
});

test('a friend’s link names their score, and a made-up one says nothing', async (t) => {
    const page = await open(t, { hash: `#beat-431-${plan.first}` });
    assert.equal(await text(page, 'dare'), 'A friend got 431 today. Beat that.');
    await photo(page, 'dare');
    const other = await open(t, { hash: `#beat-9999-${plan.first}` });
    assert.equal(await other.locator('[data-dare]').isHidden(), true);
    const old = await open(t, { day: plan.first + 1, hash: `#beat-431-${plan.first}` });
    assert.equal(await text(old, 'dare'), 'A friend got 431. Beat that.');
});

test('the time runs out, the connection drops, and at midnight the next seven are there', async (t) => {
    const page = await open(t, { ticking: true, hour: 23 });
    await press(page, 'play');
    await phase(page, 'ask');
    await page.clock.runFor(26000);
    await phase(page, 'show');
    assert.equal(await text(page, 'name'), '25 seconds, zero animals.');
    assert.equal(await text(page, 'points'), '+0');
    await press(page, 'next');
    await phase(page, 'ask');
    assert.equal(await text(page, 'turn'), '2 of 7');

    const late = await open(t, { ticking: true, hour: 23 });
    await late.clock.runFor(3700000);
    assert.match(await text(late, 'play'), /^Play today’s 7$/);
    await press(late, 'play');
    await phase(late, 'ask');
    assert.equal(await text(late, 'ask'), ASKS[plan.days[1].split(' ')[0]][0], 'the next day’s first question');

    const cut = await open(t, { slow: 2 });
    await press(cut, 'play');
    await phase(cut, 'ask');
    await say(cut, 'lion');
    await cut.waitForFunction(() => /^No connection/.test(document.querySelector('[data-says]').textContent));
    await answer(cut, 'lion', 'Lion');
    for (const one of [page, late, cut]) assert.deepEqual(one.wrong, []);
});

test('nothing is wider than the screen, and the button that counts is in reach', async (t) => {
    for (const size of [{ width: 320, height: 568 }, { width: 1366, height: 768 }]) {
        const page = await open(t, { size, hash: `#beat-431-${plan.first}` });
        const reach = (name) => page.locator(`[data-${name}]`).evaluate((button) => { const { left, top, width, height } = button.getBoundingClientRect(); const on = document.elementFromPoint(left + width / 2, top + height / 2); return button === on || button.contains(on); });
        assert.equal(await wide(page), 0);
        assert.ok(await reach('play'), `${size.width}: play`);
        await press(page, 'play');
        await phase(page, 'ask');
        await answer(page, 'tabby', 'Tabby cat');
        assert.equal(await wide(page), 0);
        assert.ok(await reach('next'), `${size.width}: next`);
        await photo(page, `answer-${size.width}`);
    }
});
