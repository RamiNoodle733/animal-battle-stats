'use strict';

// /rare-spawn in a real browser: a whole day on a phone, a page closed in the middle, a friend's link, the text to send. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/rare-spawn.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const cardUnder = require('./on-roblox-card');
const { OPEN, TITLE } = require('../astro/src/lib/heard.mjs');
const plan = require('../data/rare-days.json');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { ASKS, SECONDS, SIZE } = require('../astro/src/lib/rare.mjs');
const { payFor, roundOf } = require('../astro/src/lib/rare-day.mjs');
const { replay } = require('../lib/rare');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        // Every address of friends shows the game, as the Worker does it (server/player-links.js).
        const pages = require('./pages-only');
        server = http.createServer((request, response) => {
            if (friends(request.url.split('?')[0])) request.url = '/rare-spawn';
            pages(request, response);
        });
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const friends = (address) => /^\/rare-spawn\/(?!unlimited$)./.test(address);
const PHONE = { width: 390, height: 664 };
// the first day: a cat, a job, a shark, starts with K, a food, a dog breed, exactly five letters
const TYPED = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
const NAMES = ['Tabby cat', 'Kingfisher', 'Goblin shark', 'Kookaburra', 'Honey badger', 'West Highland White Terrier', 'Tiger'];
const text = async (page, name) => (await page.locator(`[data-${name}]`).first().textContent()).trim();
const phase = (page, name) => page.waitForFunction((want) => !document.querySelector('[data-rare]').hidden && document.querySelector('[data-rare]').dataset.phase === want, name);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `rare-${called}${safari ? '-safari' : ''}.png`) }); };
const press = (page, name) => page.locator(`[data-${name}]`).evaluate((button) => button.click());

// answers: { 'POST rare': (body) => [status, data] }. Nothing ever reaches a real server.
async function open(t, { day = plan.first, hour = 15, size = PHONE, hash = '', ticking = false, down = false, user = null, answers = {}, path: address = '/rare-spawn' } = {}) {
    const touch = size.width < 760;
    const context = await browser.newContext({ timezoneId: 'UTC', viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.asked = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    page.down = down; // no names while the connection is down
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) {
            const action = `${route.request().method()} ${url.searchParams.get('action')}`;
            const body = route.request().postDataJSON?.() ?? null;
            page.asked.push([action, body]);
            const [status, data] = answers[action]?.(body) || (action === 'GET me' ? [200, { user }] : action === 'GET providers' ? [200, { google: true, roblox: true }] : [503, null]);
            return route.fulfill({ status, json: { success: status === 200, data } });
        }
        if (process.env.ORIGIN && friends(url.pathname)) return route.fulfill({ response: await route.fetch({ url: `${origin}/rare-spawn` }) });
        if (page.down && url.pathname.startsWith('/data/rare/names/')) return route.abort();
        return route.continue();
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    const now = new Date(dayStart(day) + hour * 3600000);
    if (ticking) await page.clock.install({ time: now }); else await page.clock.setFixedTime(now);
    await page.goto(`${origin}${address}${hash}`);
    await page.waitForFunction(() => !document.querySelector('[data-rare]').hidden && ['start', 'end'].includes(document.querySelector('[data-rare]').dataset.phase) && document.querySelector('[data-play]').textContent);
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
async function playAll(page) {
    await press(page, 'play');
    for (const [at, typed] of TYPED.entries()) { await phase(page, 'ask'); await answer(page, typed, NAMES[at]); await press(page, 'next'); }
    await phase(page, 'end');
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const sum = async (page) => (await page.locator(OPEN ? '[data-stops] strong' : '[data-tiles] strong').allTextContents()).reduce((total, points) => total + Number.parseInt(points, 10), 0);

test('a whole day: seven answers, the page closed in the middle, the score, the text for a friend, seven more', async (t) => {
    const page = await open(t);
    assert.equal(await page.locator('[data-no-timer], [data-skip]').count(), 0);
    assert.match(await text(page, 'play'), OPEN ? /^Drive$/ : /^Play today’s 7$/);
    await press(page, 'play');
    for (const [at, typed] of TYPED.entries()) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'turn'), `${at + 1} of ${SIZE}`);
        assert.equal(await text(page, 'ask'), ASKS[plan.days[0].split(' ')[at]][0]);
        await answer(page, typed, NAMES[at]);
        if (OPEN) assert.match(await text(page, 'points'), /^\+\d+ points$/);
        else {
            assert.match(await text(page, 'looks'), /look-ups on Wikipedia in November( \(.+\))?$/);
            assert.ok(await page.locator('[data-ladder] .you').count() === 1, 'the answer stands among the examples');
        }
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
    // Whoever is proud of it can send it on without scrolling: both buttons stand above the menu at the bottom, also on a small phone.
    if (OPEN) {
        const before = page.viewportSize();
        await page.setViewportSize({ width: 390, height: 664 });
        const room = await page.evaluate(() => {
            scrollTo(0, 0);
            const floor = document.querySelector('.dock')?.getBoundingClientRect().top || innerHeight;
            return ['more', 'share'].map((name) => floor - document.querySelector(`[data-${name}]`).getBoundingClientRect().bottom);
        });
        assert.ok(room.every((pixels) => pixels >= 0), 'room under the two buttons: ' + room);
        await page.setViewportSize(before);
    }
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 1);
    const [words] = await page.evaluate(() => window.copied);
    if (OPEN) assert.equal(words.split('\n')[0], TITLE + ' No. 1: ' + score + ' of 700 points');
    else assert.match(words, new RegExp(`^Rare Spawn No\\. 1: ${score} of 700\\n[⬜🟩🟦🟪🟨⬛]{7}\\nCan you beat it\\?\\nhttp.*/rare-spawn#beat-${score}-${plan.first}$`, 'u'));
    await page.reload();
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), String(score), 'today’s score stays');
    // A guest sees what is waiting, and what an account is for.
    const pays = payFor(score, 1);
    await page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), pays.coins);
    assert.equal(await text(page, 'pay-xp'), `${pays.xp} XP`);
    assert.match(await text(page, 'pay-lines'), new RegExp(`100\\s*Playing today\\s*${score}\\s*Your points`));
    assert.equal(await text(page, 'pay-why'), 'Make a free account to keep it.');
    assert.equal(await page.locator('[data-join-with="google"]').isVisible(), true);
    await photo(page, 'end-again');
    await page.locator('[data-pay]').evaluate((panel) => panel.scrollIntoView({ block: 'center' }));
    await photo(page, 'pay-guest');

    assert.equal(await text(page, 'three-count'), '1 of 3 done today');
    assert.deepEqual(await page.locator('[data-three] a:visible').evaluateAll((links) => links.map((link) => link.getAttribute('href'))), ['/extreme-diff', '/mystery-fighter']);
    await cardUnder(page, 'Done for today?', 'rare');

    await press(page, 'more');
    await phase(page, 'ask');
    assert.equal(await page.locator('[data-pay]').isVisible(), false);
    const own = plan.days[0].split(' ').map((id) => ASKS[id][0]);
    assert.ok(!own.includes(await text(page, 'ask')), 'none of today’s questions again');
    await page.reload();
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), String(score), 'more questions leave today’s score alone');
    assert.deepEqual(page.wrong, []);
});

test('without a daily limit: a friend’s round, one more, the best score, and nothing of it counts for today', async (t) => {
    const page = await open(t, { path: '/rare-spawn/unlimited', hash: '#beat-150-k7m2x' });
    assert.equal(await page.locator('[data-league-dare]').isVisible(), false, 'no league here');
    assert.match(await text(page, 'dare'), OPEN ? /^A friend got 150 points with the same questions/ : /^A friend got 150 with the same questions/);
    await photo(page, 'endless');
    await press(page, 'play');
    const asked = [];
    for (const typed of ['andean bear', 'komodo dragon', 'box turtle', 'clownfish', 'blue-footed booby', 'iguana', 'raccoon']) {
        await phase(page, 'ask');
        asked.push(await text(page, 'ask'));
        await say(page, typed);
        await phase(page, 'show');
        await press(page, 'next');
    }
    await phase(page, 'end');
    assert.deepEqual(asked, roundOf('k7m2x', plan).map((id) => ASKS[id][0]));
    const score = await sum(page);
    assert.match(await text(page, 'dared'), new RegExp(score > 150 ? `^You beat your friend, ${score} to 150` : '^Your friend had 150'));
    assert.equal(await text(page, 'best'), `Your best: ${score}`);
    assert.equal(await page.locator('[data-pay]').isVisible(), false);
    assert.equal(await page.locator('[data-three]').count(), 0);
    await cardUnder(page, 'Enough animals?');
    assert.equal(await wide(page), 0);
    await photo(page, 'endless-end');
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 1);
    const [words] = await page.evaluate(() => window.copied);
    if (OPEN) assert.equal(words.split('\n')[0], TITLE + ': ' + score + ' of 700 points');
    else assert.match(words, new RegExp(`^Rare Spawn: ${score} of 700\\n[⬜🟩🟦🟪🟨⬛]{7}\\nSame questions for you\\. Can you beat it\\?\\nhttp.*/rare-spawn/unlimited#beat-${score}-k7m2x$`, 'u'));
    await press(page, 'more');
    await phase(page, 'ask');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((key) => /^abs-rare-\d/.test(key))), false, 'today’s seven are still open');
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST rare'), []);
    assert.deepEqual(page.wrong, []);
});

test('Unlimited remembers No timer, protects an answer in flight and times the next round when switched back', async (t) => {
    const page = await open(t, { path: '/rare-spawn/unlimited', hash: '#beat-150-k7m2x', ticking: true });
    const toggle = page.getByRole('switch', { name: 'No timer' });
    const settings = () => page.locator('[data-no-timer]').evaluateAll((inputs) => inputs.map((input) => input.checked));
    const pause = async () => page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const best = () => page.evaluate(() => localStorage.getItem('abs-rare-best'));
    assert.equal(await toggle.isChecked(), false);
    await page.locator('[data-view="start"] .rs-switch').click({ position: { x: 70, y: 22 } });
    assert.deepEqual(await settings(), [true, true]);
    await page.evaluate(() => localStorage.setItem('abs-rare-best', '1'));
    await pause();
    await page.reload();
    await page.clock.runFor(10); // Let Base.astro release taps before Play.
    assert.equal(await toggle.isChecked(), true);
    assert.equal(await text(page, 'untimed-note'), OPEN ? 'No daily limit. Untimed rounds don’t count for your best.' : `Free, no sign-up, no daily limit. ${SIZE} questions a round, as long as you like for each.`);
    await press(page, 'play');
    const question = await text(page, 'ask');
    assert.equal(question, ASKS.bear[0]);
    assert.equal(await page.locator('[data-clock]').isHidden(), true);
    assert.equal(await page.locator('[data-drain]').isHidden(), true);
    assert.equal(await page.locator('[data-drain]').evaluate((bar) => bar.getAnimations().length), 0);
    assert.ok((await page.getByRole('button', { name: 'Skip', exact: true }).boundingBox()).height >= 44);
    await page.clock.runFor(60000);
    assert.equal(await page.locator('[data-view="ask"]').isVisible(), true);
    assert.equal(await text(page, 'ask'), question);
    await press(page, 'skip');
    assert.equal(await text(page, 'name'), 'Skipped.');
    assert.equal(await text(page, 'points'), OPEN ? '0 points' : '+0');
    await page.clock.resume();
    await press(page, 'next');

    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route('**/data/rare/names/*.json', async (route) => { await held; await route.fallback(); });
    try {
        await say(page, 'komodo dragon'); // Enter submits the animal even though Skip comes first.
        await press(page, 'skip');
        assert.equal(await page.locator('[data-view="ask"]').isVisible(), true);
    } finally { release(); }
    await phase(page, 'show');
    assert.equal(await text(page, 'name'), 'Komodo dragon');
    const score = Number.parseInt(await text(page, 'points'), 10);
    assert.ok(score > 0);
    await press(page, 'next');
    for (let turn = 2; turn < SIZE; turn++) {
        await press(page, 'skip');
        await press(page, 'next');
    }
    await phase(page, 'end');
    assert.equal(await text(page, 'total'), String(score));
    assert.equal(await page.locator('[data-best]').isHidden(), !OPEN);
    assert.equal(await best(), '1');
    assert.equal(await toggle.isChecked(), true);
    await toggle.click();
    assert.deepEqual(await settings(), [false, false]);
    assert.match(await text(page, 'untimed-note'), new RegExp(`${SECONDS} seconds each[.]$`));
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 1);
    const lines = await page.evaluate(() => window.copied[0].split('\n'));
    assert.equal(lines[0], OPEN ? TITLE + ': ' + score + ' of 700 points, no timer (doesn’t count for my best)' : `Rare Spawn: ${score} of ${SIZE * 100}, no timer`);
    assert.equal(lines.at(-1), `${origin}/rare-spawn/unlimited#beat-${score}-k7m2x`);

    await pause();
    await press(page, 'more');
    assert.equal(await page.locator('[data-skip]').isHidden(), true);
    assert.equal(await page.locator('[data-clock]').isVisible(), true);
    assert.equal(await page.locator('[data-drain]').isVisible(), true);
    assert.equal(await text(page, 'clock'), String(SECONDS));
    await page.clock.runFor(SECONDS * 1000 - 100);
    assert.equal(await text(page, 'clock'), '1');
    await page.clock.runFor(100);
    assert.equal(await text(page, 'name'), `${SECONDS} seconds, zero animals.`);
    assert.deepEqual(page.wrong, []);
});

test('Play and No timer fit above the dock on the first screen', async (t) => {
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
        const page = await open(t, { path: '/rare-spawn/unlimited', size });
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await wide(page), 0);
        const fits = await page.evaluate(() => {
            const dock = document.querySelector('.dock').getBoundingClientRect();
            const bottom = dock.height ? dock.top : innerHeight;
            const start = document.querySelector('[data-view="start"]');
            const controls = [...start.querySelectorAll('[data-play], .rs-switch')];
            return controls.length === 2 && controls.every((control) => {
                const rect = control.getBoundingClientRect();
                return rect.height >= 44 && rect.top >= 0 && rect.bottom <= bottom && rect.left >= 0 && rect.right <= innerWidth
                    && [rect.top + 3, rect.bottom - 3].every((y) => control.contains(document.elementFromPoint(rect.left + rect.width / 2, y)));
            }) && [...start.querySelectorAll('*')].every((node) => {
                const rect = node.getBoundingClientRect();
                return !rect.width || (rect.left >= 0 && rect.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1);
            });
        });
        assert.ok(fits, `${size.width}x${size.height}`);
        await photo(page, `unlimited-${size.width}`);
    }
});

test('what it says to a wrong answer, and to the same animal twice', async (t) => {
    const page = await open(t);
    await press(page, 'play');
    await phase(page, 'ask');
    for (const [typed, want] of [['salmon', ASKS.cat[1]], ['pig', /^No pigs/], ['blorptonk', /^We don’t know that one/], ['human', /^nice try/], ['James', /^james won’t save you here\.$/]]) {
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
    assert.equal(await text(page, 'dare'), OPEN ? 'A friend got 431 points. Beat that.' : 'A friend got 431 today. Beat that.');
    await photo(page, 'dare');
    const other = await open(t, { hash: `#beat-9999-${plan.first}` });
    assert.equal(await other.locator('[data-dare]').isHidden(), true);
    const old = await open(t, { day: plan.first + 1, hash: `#beat-431-${plan.first}` });
    assert.equal(await text(old, 'dare'), OPEN ? 'A friend got 431 points. Beat that.' : 'A friend got 431. Beat that.');
});

test('the time runs out, the connection drops, and at midnight the next seven are there', async (t) => {
    const page = await open(t, { ticking: true, hour: 23 });
    await press(page, 'play');
    await phase(page, 'ask');
    await page.clock.runFor(26000);
    await phase(page, 'show');
    assert.equal(await text(page, 'name'), '25 seconds, zero animals.');
    assert.equal(await text(page, 'points'), OPEN ? '0 points' : '+0');
    await press(page, 'next');
    await phase(page, 'ask');
    assert.equal(await text(page, 'turn'), '2 of 7');

    const late = await open(t, { ticking: true, hour: 23 });
    await late.clock.runFor(3700000);
    assert.match(await text(late, 'play'), OPEN ? /^Drive$/ : /^Play today’s 7$/);
    await press(late, 'play');
    await phase(late, 'ask');
    assert.equal(await text(late, 'ask'), ASKS[plan.days[1].split(' ')[0]][0], 'the next day’s first question');

    const cut = await open(t, { down: true });
    await press(cut, 'play');
    await phase(cut, 'ask');
    await say(cut, 'lion');
    await cut.waitForFunction(() => /^No connection/.test(document.querySelector('[data-says]').textContent));
    // it comes back while the second answer is on its way
    await say(cut, 'lion');
    cut.down = false;
    await phase(cut, 'show');
    assert.equal(await text(cut, 'name'), 'Lion');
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

test('a signed-in player is paid once, another device shows the same game, and a stumbling server loses nothing', async (t) => {
    const day = plan.first;
    const player = (rare) => ({ id: 'p1', username: 'TestOtter', displayName: 'TestOtter', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, economy: { rare: { day, streak: 0, saving: false, best: 0, played: 0, top: 0, average: 0, rarest: null, last: null, game: null, ...rare }, ready: 0, next: null } });
    const mine = replay({ day, typed: TYPED });
    const pays = payFor(mine.points, 1);
    const game = { day, typed: mine.typed, picks: mine.picks, points: mine.points, streak: 1, shielded: false, ...pays };
    const after = { streak: 1, best: 1, played: 1, top: mine.points, last: day, game };
    const answers = { 'POST rare': () => [200, { action: 'rare_spawn', coins: pays.coins + 10, xp: pays.xp, levelCoins: 10, newLevel: 4, levelsGained: [4], days: [game], progression: { level: 4, xp: 2, xpToNext: 20 }, wallet: 900 + pays.coins + 10, economy: player(after).economy }] };
    const paid = (page) => page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), pays.coins + 10);
    const page = await open(t, { user: player(), answers });
    await playAll(page);
    await paid(page);
    assert.match(await text(page, 'pay-lines'), new RegExp(`100\\s*Playing today\\s*${mine.points}\\s*Your points\\s*10\\s*Level 4`));
    assert.equal(await text(page, 'pay-level'), 'Level 4');
    assert.deepEqual(page.asked.filter(([action]) => action === 'POST rare'), [['POST rare', { games: [{ day, typed: TYPED }] }]]);
    await photo(page, 'paid');

    const other = await open(t, { user: player(after), size: { width: 1366, height: 768 } });
    await phase(other, 'end');
    assert.equal(await text(other, 'total'), String(mine.points));
    assert.deepEqual(await other.locator(OPEN ? '[data-stops] b' : '[data-tiles] b').allTextContents(), NAMES);
    assert.equal(await text(other, 'pay-coins'), String(pays.coins));
    assert.deepEqual(other.asked.filter(([action]) => action === 'POST rare'), []);
    await photo(other, 'other-device');

    let fails = 1;
    const later = await open(t, { user: player(), answers: { 'POST rare': (body) => (fails-- > 0 ? [502, null] : answers['POST rare'](body)) } });
    await playAll(later);
    await later.locator('[data-pay-retry]').click();
    await paid(later);
    assert.deepEqual([...page.wrong, ...other.wrong, ...later.wrong], []);
});

test('friends play it in one table: the link, the score, a name, and the league is there tomorrow', async (t) => {
    const { standings } = await import('../astro/src/lib/league.mjs');
    const day = plan.first;
    const mine = replay({ day, typed: TYPED });
    const people = [{ id: 'maya', name: 'Maya', animal: 'orca', days: [[day, 388, 'curelcu']], sum: 388, played: 1 }, { id: 'sam', name: 'Sam', animal: 'goose', days: [], sum: 0, played: 0 }];
    // The server's part: one league, and this browser is "me". scripts/leagues.proof.cjs has the real one.
    const league = (body) => {
        const me = () => people.find(({ id }) => id === 'me');
        assert.equal(body.kind, 'rare');
        if (['join', 'start'].includes(body.do)) people.push({ id: 'me', name: body.name, animal: body.animal, days: [], sum: 0, played: 0 });
        if (me() && !me().played && body.game) {
            const { points, kinds } = replay(body.game);
            Object.assign(me(), { days: [[day, points, kinds]], sum: points, played: 1 });
        }
        const table = { code: 'k7m2x9p', name: 'The lunch table', day, count: people.length, you: me() ? 'me' : null, yours: false, rows: standings(people, day), last: null };
        return [200, { code: 'k7m2x9p', leagues: me() ? [table] : [], look: me() || !body.look ? null : table }];
    };
    const answers = { 'POST league': league };
    const page = await open(t, { path: '/rare-spawn/k7m2x9p', answers });
    await page.waitForFunction(() => /leads today/.test(document.querySelector('[data-league-dare]').textContent));
    assert.match(await text(page, 'league-dare'), /The lunch table\s*Maya leads today\. Beat that\.\s*388/);
    await photo(page, 'league-link');
    await playAll(page);
    const table = page.locator('[data-league]');
    await table.locator('input').waitFor();
    assert.match(await table.locator('.is-me').innerText(), new RegExp(`2\\s*${mine.points}`));
    await table.evaluate((box) => box.scrollIntoView({ block: 'center' }));
    await photo(page, 'league-join');
    await table.locator('input').fill('Olm Fan');
    await table.locator('[type="submit"]').click();
    await table.locator('[data-league-send]').waitFor();
    assert.deepEqual((await table.locator('.rv-who b').allTextContents()), ['Maya', 'Olm Fan', 'Sam']);
    assert.equal(await table.locator('.is-me .rv-strip i').count(), SIZE);
    await photo(page, 'league-table');
    await table.locator('[data-league-send]').click();
    await page.waitForFunction(() => window.copied.length === 1);
    assert.match((await page.evaluate(() => window.copied))[0], new RegExp(`^The lunch table, day 1\\n1\\. Maya 388\\n2\\. Olm Fan ${mine.points}\\nStill to play: Sam\\n${origin}/rare-spawn/k7m2x9p$`));
    const [asked] = page.asked.filter(([action, body]) => action === 'POST league' && body.do === 'join');
    assert.deepEqual(asked[1].game, { day, typed: TYPED });
    // Another visit: today's table is on the score screen, and the week adds up.
    await page.reload();
    await phase(page, 'end');
    await table.locator('[data-league-view="week"]').click();
    assert.match(await table.locator('.is-me').innerText(), new RegExp(String(mine.points)));
    assert.equal(await wide(page), 0);
    assert.deepEqual(page.wrong, []);

    // Somebody who has played today and has no league yet gets one offered, and starting one leads to its link.
    people.splice(0);
    const starter = await open(t, { answers });
    await starter.locator('[data-league-new]').waitFor();
    await playAll(starter);
    const card = starter.locator('[data-league-card]');
    await card.waitFor();
    await card.evaluate((box) => box.scrollIntoView({ block: 'center' }));
    await photo(starter, 'league-card');
    await card.locator('button').click();
    await starter.locator('[name="title"]').fill('The lunch table');
    await starter.locator('#rs-league-you').fill('Kit');
    await photo(starter, 'league-sheet');
    await starter.locator('[data-league-make] [type="submit"]').click();
    await starter.locator('[data-league-ready]').waitFor();
    assert.match(await text(starter, 'league-link'), /\/rare-spawn\/k7m2x9p$/);
    await starter.locator('[data-league-ready] [data-close]').click();
    assert.equal(await starter.locator('[data-league-name]').textContent(), 'The lunch table');
    assert.deepEqual(starter.wrong, []);
});
