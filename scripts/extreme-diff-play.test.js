'use strict';

// After npm run build: node --test scripts/extreme-diff-play.test.js
// Extreme Diff (/extreme-diff), played for real: whole games in a headless phone-size browser against dist/.
// test/extreme-diff.test.js checks the rules; this checks what a player sees.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium, webkit } = require('playwright');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const { WIN_KEEP, SETS, rimOf } = require('../astro/src/lib/win-keep.mjs');
const { firstGoal } = require('../astro/src/lib/kept-score.mjs');
const { addUp } = require('../lib/extreme-record.mjs');
const { fightersOf, replayRow } = require('../lib/extreme-replay.mjs');

const dist = path.join(__dirname, '..', 'dist');
const ready = { timeout: 120000 };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const PHONE = { timezoneId: 'UTC', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const NOON = Date.UTC(2026, 11, 23, 12); // day 2
const MINUTE = 60000;
let server;
let browser;
let site;
let game;
let reminder;

before(async () => {
    server = http.createServer((request, response) => {
        const { pathname, searchParams } = new URL(request.url, 'http://x');
        if (pathname === reminder.FILE) { // the edge script's part of the reminder (test/reminder.test.js)
            response.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="extreme-diff.ics"' });
            return response.end(reminder.calendarFile(searchParams.get('at'), searchParams.get('lang'), NOON));
        }
        const name = require('../server/player-links').pageFor(pathname) || decodeURIComponent(pathname);
        const file = [name, `${name}.html`, `${name}index.html`].map((end) => path.join(dist, end)).find((at) => at.startsWith(dist) && fs.existsSync(at) && fs.statSync(at).isFile());
        response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
        if (file) fs.createReadStream(file).pipe(response); else response.end('{}');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = process.env.ORIGIN || `http://127.0.0.1:${server.address().port}`;
    reminder = await import('../astro/src/lib/reminder.mjs');
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    const rules = { ...await import('../astro/src/lib/extreme-diff.mjs'), ...await import('../lib/extreme-pay.mjs') };
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const animals = JSON.parse(fs.readFileSync(path.join(dist, 'data', 'animals-lite.json'), 'utf8'));
    const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(animals.filter((animal) => rules.canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    game = { ...rules, models, bySlug: new Map(animals.map((animal) => [animal.s, animal])) };
});
after(async () => {
    await browser?.close();
    server?.close();
});

/* ---------------------------------------------------------------- playing */

// Somebody who won an animal before: the first one ever says "finish the round to keep it" in place of the sum.
const wonBefore = "localStorage.setItem('abs-rounds',JSON.stringify([{d:0,r:1,p:['sun-bear'],h:[11],g:'exxxxxx',s:89,o:[]}]));";
async function visit({ now = NOON, link = '/extreme-diff', device = {}, script = null, route = null, context = null } = {}) {
    const visitor = context || await browser.newContext({ ...PHONE, ...device });
    const page = await visitor.newPage();
    page.broken = [];
    // Chrome says so by itself when a page has no moving switch from the one before, as this game's hasn't.
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(String(error))) page.broken.push(String(error)); });
    await page.clock.install({ time: now });
    if (script) await page.addInitScript(script);
    if (route) await route(page);
    await page.goto(site + link);
    return page;
}
const text = async (page, selector) => (await page.locator(selector).textContent()).trim();
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-extreme]')?.dataset.phase === want, name, { timeout: 15000 });
async function play(page) {
    await page.waitForSelector('[data-play]:not([disabled])');
    await page.locator('[data-play]').evaluate((button) => button.click()); // the button never stops pulsing
    await worked(page);
}
// A finger sees its button pressed first, and the work behind it comes one picture later (scripts/answer-first.js).
const worked = (page) => page.waitForFunction(() => !document.querySelector('.is-pressed'));
async function pick(page, words) {
    await page.fill('[data-input]', words);
    await page.keyboard.press('Enter');
}
// Nobody is picked and the clock runs out. It has to run first: a jump before the fight is on screen changes nothing.
async function idle(page, fights) {
    for (let fight = 0; fight < fights; fight += 1) {
        await phase(page, 'pick');
        await page.clock.fastForward(31000);
        await page.clock.runFor(1500);
        await phase(page, 'verdict');
        assert.equal(await text(page, '[data-fight-math]'), 'No win = 0 points');
        // Only the way to the next fight: a tap aimed at a button that is still coming in missed it once on a slow machine.
        await page.locator('[data-next]').evaluate((button) => button.click());
    }
    await page.clock.runFor(1500);
}
// What a visitor would see of the game before the tapped animal walks in: the opening screen, or the box to type in.
const SEEN = `window.seen = new Set(); (function look() { for (const [name, what] of [['.xd-intro', 'the opening screen'], ['[data-pick]', 'the box to type in']]) if (document.querySelector(name)?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) window.seen.add(what); requestAnimationFrame(look); })();`;
const save = (page, day) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), `abs-extreme-diff-${day}`);
// The first day whose opening fight passes a check, from day 1 on.
function dayWhere(check) {
    for (let day = 1; day < 1000; day += 1) if (check(game.deal(day, pools)[0])) return day;
    throw new Error('no such day');
}

/* ---------------------------------------------------------------- what must hold */

test('a whole game scores what the battle engine says, on screen, in the save and on the Versus page', ready, async () => {
    const page = await visit();
    assert.ok(await page.getByRole('heading', { name: 'Is it like Krillion?' }).isVisible());
    await play(page);
    assert.equal(await page.locator('.about').isVisible(), false, 'the questions leave when the fights start');
    const rounds = game.deal(1, pools);
    const used = [];
    let total = 0;
    for (const [at, { slug, arena }] of rounds.entries()) {
        await phase(page, 'pick');
        const wins = game.closest(engine, game.models[arena], slug, arena, used, 60);
        const mine = wins[[0, 5, 30, 1, 20, 0, 3][at]];
        // Nothing on the page names a good answer before the pick.
        const html = await page.locator('[data-extreme]').innerHTML();
        for (const { slug: answer } of wins.slice(0, 3)) if (!used.includes(answer)) assert.ok(!html.includes(`>${game.bySlug.get(answer).n}<`), `${answer} is given away in fight ${at + 1}`);
        await pick(page, game.bySlug.get(mine.slug).n);
        await page.clock.runFor(9000);
        await phase(page, 'verdict');
        const { probability } = engine.compareGroups(game.models[arena].get(mine.slug), game.models[arena].get(slug), 1, 1, { arena });
        const hp = game.healthLeft(Math.round(probability * 100));
        total += game.pointsFor(hp);
        assert.equal(await text(page, '[data-fight-math]'), !at ? `${hp} HP left · finish the round to keep it` : hp === 1 ? '1 HP left = 100 points'
            : `${hp} HP left · 100 − ${hp} = ${game.pointsFor(hp)} ${game.pointsFor(hp) === 1 ? 'pt' : 'pts'}`);
        assert.match(await text(page, '[data-line]'), new RegExp(`^\\+${game.pointsFor(hp)}.* won`));
        assert.doesNotMatch(await text(page, '[data-line]'), /HP left/);
        assert.equal(await text(page, '[data-score]'), String(total));
        used.push(mine.slug);
        await page.locator('[data-next]').tap();
    }
    await page.clock.runFor(1500);
    assert.equal(await text(page, '[data-total]'), String(total));
    const scores = await page.locator('[data-rows] strong').allTextContents();
    if (WIN_KEEP) {
        assert.deepEqual(await page.locator('[data-kept] li').allTextContents(), scores);
        assert.equal(await page.locator('[data-strip]:visible,[data-sum]:visible').count(), 0);
    } else assert.equal(await text(page, '[data-sum]'), scores.join(' + ') + ' = ' + total);
    assert.deepEqual(await save(page, 1), { picks: used, startedAt: null, score: total });
    const [row] = await page.locator('[data-rows] a').all();
    await page.goto(site + await row.getAttribute('href'));
    const chance = Math.round(engine.compareGroups(game.models.land.get(used[0]), game.models.land.get(rounds[0].slug), 1, 1, { arena: 'land' }).probability * 100);
    await page.waitForFunction((want) => document.body.innerText.includes(want), `${chance}%`, { timeout: 5000 });
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the same seven fights in every time zone, with or without storage', ready, async () => {
    const want = game.deal(1, pools).map(({ slug, arena }) => `${game.bySlug.get(slug).n}${arena === 'water' ? ' underwater' : ''}?`);
    const blocked = () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });
    for (const [timezoneId, script, offset] of [['Pacific/Kiritimati', null, -840], ['America/Los_Angeles', blocked, 480]]) {
        const page = await visit({ device: { timezoneId }, script, now: NOON + offset * MINUTE });
        assert.match(await text(page, '.about'), /12:00\sAM where you are/);
        await play(page);
        for (const name of want) {
            assert.ok((await text(page, '[data-ask]')).endsWith(name), `${timezoneId}: ${name}`);
            await idle(page, 1);
        }
        assert.equal(await text(page, '[data-total]'), '0');
        if (WIN_KEEP) {
            assert.deepEqual(await page.locator('[data-kept] li').allTextContents(), Array(7).fill('0'));
            assert.equal(await page.locator('[data-kept] a').count(), 0);
        } else assert.equal(await text(page, '[data-sum]'), '0 + 0 + 0 + 0 + 0 + 0 + 0 = 0');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a page left open overnight plays the new day', ready, async () => {
    const page = await visit({ now: NOON + 11 * 60 * MINUTE });
    await page.waitForSelector('[data-play]:not([disabled])');
    await page.clock.runFor(8 * 60 * MINUTE);
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.match(await text(page, '[data-day]'), /^Day 3: 7 fights/);
    await play(page);
    assert.ok((await text(page, '[data-ask]')).includes(game.bySlug.get(game.deal(2, pools)[0].slug).n), 'day 3 opens on its own first opponent');
    assert.equal(await save(page, 1), null, 'nothing is saved under the day before');
    await page.context().close();
});

test('a game finished after midnight offers the new fights at once', ready, async () => {
    const page = await visit({ now: Date.UTC(2026, 11, 23, 23, 58) });
    await play(page);
    await idle(page, 7);
    assert.match(await text(page, '[data-kind]'), /^Day 2$/);
    assert.equal(await text(page, '[data-countdown]'), 'New fights are ready');
    await page.context().close();
});

test('a second tab never wipes a finished game', ready, async () => {
    const first = await visit();
    const context = first.context();
    const [waiting, halfway] = [await visit({ context }), await visit({ context })];
    await play(halfway);
    await idle(halfway, 1);
    // Its second fight runs out here as well. All tabs share one clock: a fight still open in two of them would end in both at
    // once, and whichever saves first sends the other one back to its start screen.
    await phase(halfway, 'pick');
    await halfway.clock.fastForward(31000);
    await halfway.clock.runFor(1500);
    await phase(halfway, 'verdict');
    await waiting.waitForSelector('[data-play]:not([disabled])');
    await first.reload();
    await play(first);
    await idle(first, 5);
    const done = await save(first, 1);
    assert.equal(done.picks.length, 7);
    // Every half minute the start screen follows a game that another tab has finished. All tabs here share one clock, so it may show the score already.
    await waiting.locator('[data-play]').evaluate((button) => { if (button.offsetWidth) button.click(); });
    await phase(waiting, 'over');
    await halfway.locator('[data-next]').evaluate((button) => button.click());
    await phase(halfway, 'over');
    assert.deepEqual(await save(first, 1), done, 'the finished game is still there');
    await context.close();
});

test('a tab that is a fight behind changes neither the first pick nor the clock that runs', ready, async () => {
    const ahead = await visit();
    const context = ahead.context();
    const behind = await visit({ context });
    for (const page of [ahead, behind]) {
        await play(page);
        await phase(page, 'pick');
    }
    const [{ slug, arena }] = game.deal(1, pools);
    const [first, second] = game.closest(engine, game.models[arena], slug, arena, [], 2);
    await pick(ahead, game.bySlug.get(first.slug).n);
    await ahead.clock.runFor(9000);
    await phase(ahead, 'verdict');
    await ahead.locator('[data-next]').evaluate((button) => button.click());
    await phase(ahead, 'pick');
    const kept = await save(ahead, 1);
    assert.deepEqual(kept.picks, [first.slug]);
    assert.ok(kept.startedAt > 0);
    await pick(behind, game.bySlug.get(second.slug).n);
    await behind.clock.runFor(9000);
    await phase(behind, 'verdict');
    assert.deepEqual(await save(behind, 1), kept);
    await behind.locator('[data-next]').evaluate((button) => button.click());
    await phase(behind, 'intro');
    assert.equal(await text(behind, '[data-play-text]'), 'Keep going: fight 2');
    assert.deepEqual([...ahead.broken, ...behind.broken], []);
    await context.close();
});

test('Send follows the highlighted animal and Panic returns when cleared or blocked', ready, async () => {
    const page = await visit();
    await play(page);
    await phase(page, 'pick');
    const input = page.locator('[data-input]');
    const button = page.locator('[data-panic]');
    await input.focus();
    await page.evaluate(() => document.fonts.ready);
    const size = () => button.evaluate(el => [el.offsetWidth, el.offsetHeight, el.offsetLeft, el.offsetTop]);
    const before = await size();
    const [{ slug, arena }] = game.deal(1, pools);
    await input.fill(game.bySlug.get(slug).n);
    assert.equal(await text(page, '[data-panic].btn-danger'), 'Panic!');
    await input.fill(arena === 'water' ? 'shark' : 'bear');
    assert.equal(await text(page, '[data-panic].btn-gold'), 'Send');
    assert.deepEqual(await size(), before);
    await input.fill('');
    assert.equal(await text(page, '[data-panic].btn-danger'), 'Panic!');
    await input.fill(arena === 'water' ? 'shark' : 'bear');
    await input.press('ArrowDown');
    const selected = await page.locator('[data-list] [aria-selected=true]').getAttribute('data-slug');
    assert.equal(await button.getAttribute('aria-label'), 'Send ' + game.bySlug.get(selected).n);
    await button.tap();
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    assert.deepEqual((await save(page, 1)).picks, [selected]);
    await page.context().close();
});

test('a tap long after the time ran out is no answer', ready, async () => {
    const page = await visit();
    await play(page);
    await phase(page, 'pick');
    // The page is held up: no timer runs, but the clock on the wall goes on.
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 2000);
    await page.clock.setSystemTime(NOON + 5 * MINUTE);
    await page.locator('[data-panic]').dispatchEvent('click');
    assert.deepEqual((await save(page, 1)).picks, [null]);
    await page.context().close();
});

test('when the game’s own script is missing Play says Try again, and a late script still starts the game', ready, async () => {
    const files = '**/_astro/*.js';
    const says = (page, words) => page.waitForFunction((want) => { const button = document.querySelector('[data-play]'); return !button.disabled && button.textContent.trim() === want; }, words, { timeout: 15000 });
    const gone = (route) => route.abort();
    const page = await visit({ route: (own) => own.route(files, gone) });
    await page.clock.runFor(21000);
    await says(page, 'Try again');
    await page.unroute(files, gone);
    await page.locator('[data-play]').evaluate((button) => button.click());
    await says(page, 'Play');
    await page.context().close();

    const late = await visit({ link: '/privacy' });
    let open;
    const gate = new Promise((resolve) => { open = resolve; });
    await late.route(files, async (route) => { await gate; await route.continue(); });
    await late.goto(`${site}/extreme-diff`, { waitUntil: 'commit' });
    await late.waitForSelector('[data-play]', { state: 'attached' });
    await late.clock.runFor(21000);
    await says(late, 'Try again');
    open();
    await says(late, 'Play');
    await play(late);
    await phase(late, 'pick');
    assert.deepEqual(late.broken, []);
    await late.context().close();
});

test('on a phone held sideways the box stays in sight above the keyboard', ready, async () => {
    const page = await visit({ device: { viewport: { width: 640, height: 360 } } });
    await play(page);
    await phase(page, 'pick');
    await page.setViewportSize({ width: 640, height: 160 }); // what the keyboard leaves, in an app's own browser
    let top, bottom, header;
    for (let i = 0; i < 20; i++) { // a slow machine can hear of the smaller window after the clock has moved on
        await page.clock.runFor(300);
        ({ top, bottom } = await page.locator('[data-input]').evaluate((node) => node.getBoundingClientRect().toJSON()));
        header = await page.evaluate(() => document.querySelector('header').getBoundingClientRect().bottom);
        if (top >= header && bottom <= 160) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(top >= header && bottom <= 160, `the box is at ${top} to ${bottom}, the header ends at ${header}`);
    await page.context().close();
});

test('a reload says the clock kept running', ready, async () => {
    const page = await visit();
    await play(page);
    await page.clock.runFor(5000);
    await page.reload();
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.match(await page.locator('.xd-intro').innerText(), /clock is still running: 2\d seconds left/i);
    await page.clock.runFor(30000);
    assert.match(await page.locator('.xd-intro').innerText(), /time ran out on fight 1/i);
    await play(page);
    await page.clock.runFor(2000);
    await page.locator('[data-next]').tap();
    await page.clock.runFor(500);
    assert.equal(await text(page, '[data-clock] b'), '30', 'the next fight has a full clock');
    await page.context().close();
});

test('a win nobody beats is never called a miss', ready, async () => {
    // A perfect win on 1 HP, on a day when some other animal also wins its first fight on 1 HP.
    let pair;
    const day = dayWhere(({ slug, arena }) => { pair = game.closest(engine, game.models[arena], slug, arena, [], 2); return pair[1].hp === 1; });
    const page = await visit({ now: game.dayStart(day) + 60 * MINUTE });
    await play(page);
    await pick(page, game.bySlug.get(pair[1].slug).n);
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    assert.match(await text(page, '[data-line]'), /^\+100.*Perfect$/);
    assert.equal(await text(page, '[data-missed-title]'), 'Nobody gets closer. Next best:');
    await page.context().close();
});

test('another name or a typing mistake still finds the animal', ready, async () => {
    const page = await visit();
    await play(page);
    for (const [typed, animal] of [['mountain lion', 'Cougar'], ['pitbull', 'American Pit Bull Terrier'], ['gorila', 'Gorilla'], ['geese', 'Goose'], ['bunny', 'Rabbit']]) {
        await page.locator('[data-input]').fill(typed);
        assert.match(await text(page, '[data-list] li >> nth=0'), new RegExp(`^${animal}`), typed);
    }
    await page.locator('[data-input]').fill('killer whale');
    assert.deepEqual((await page.locator('[data-list] li').allInnerTexts()).map((line) => line.split('\n')[0]).sort(), ['False Killer Whale', 'Orca']);
    await page.locator('[data-input]').fill('goku');
    assert.equal(await page.locator('[data-list] li').count(), 0, 'the joke stays a joke');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('plurals, missing hyphens and phone apostrophes still find the animal', ready, async () => {
    const page = await visit();
    await play(page);
    for (const [typed, name] of [['wolves', 'Gray Wolf'], ['lions', 'African Lion'], ['foxes', 'Red Fox'], ['black footed cat', 'Black-Footed Cat'], ['Steller’s sea eagle', 'Steller\'s Sea Eagle'], ['russells viper', 'Russell\'s Viper']]) {
        await page.fill('[data-input]', typed);
        assert.ok((await page.locator('[data-list] li').allTextContents()).some((item) => item.toLowerCase().includes(name.toLowerCase())), `${typed} finds ${name}`);
    }
    for (const typed of ['goku', 'zzz', '’']) {
        await page.fill('[data-input]', typed);
        assert.equal(await page.locator('[data-list] li').count(), 0, `nothing is called ${typed}`);
    }
    await page.context().close();
});

test('on a slow connection each fighter is the right animal, not the last one', ready, async () => {
    // The big cutouts never arrive; the small ones from the list do.
    const big = new Set([...game.bySlug.values()].map((animal) => animal.m));
    let slow = false;
    const page = await visit({ route: (at) => at.route('**/images/animals/**', (request) => (slow && big.has(new URL(request.request().url()).pathname) ? null : request.continue())) });
    await page.waitForSelector('[data-play]:not([disabled])');
    slow = true;
    await play(page);
    for (const { slug } of game.deal(1, pools).slice(0, 2)) {
        await page.waitForFunction((want) => { const img = document.querySelector('[data-side="them"] [data-art]'); return img.complete && img.naturalWidth > 0 && img.currentSrc.includes(want); }, `/${slug}-`, { timeout: 4000 });
        await pick(page, slug === game.deal(1, pools)[0].slug ? 'gorilla' : 'polar bear');
        await page.waitForFunction((want) => { const img = document.querySelector('[data-side="you"] [data-art]'); return img.complete && img.naturalWidth > 0 && img.currentSrc.includes(want); }, slug === game.deal(1, pools)[0].slug ? '/gorilla-' : '/polar-bear-', { timeout: 4000 });
        await page.clock.runFor(9000);
        await phase(page, 'verdict');
        await page.locator('[data-next]').tap();
    }
    await page.context().close();
});

test('all the game needs is named in the page, so nothing waits for another file, and nothing comes twice', ready, async () => {
    const asked = [];
    const page = await visit({ route: (at) => { at.on('request', (request) => asked.push(new URL(request.url()).pathname)); } });
    await page.waitForSelector('[data-play]:not([disabled])');
    const named = await page.evaluate(() => [...document.querySelectorAll('link[rel="modulepreload"], link[rel="preload"], script[src]')].map((node) => new URL(node.href || node.src).pathname));
    const needed = asked.filter((path) => /^\/_astro\/.*\.js$|animals-lite/.test(path));
    assert.ok(needed.length > 10 && needed.includes('/data/animals-lite.json'), needed.join(' '));
    assert.deepEqual(needed.filter((path) => !named.includes(path)), [], 'only asked for by another file');
    assert.deepEqual(needed.filter((path, at) => needed.indexOf(path) !== at), [], 'asked for twice');
    await page.context().close();
});

test('a stalled download can be tried again, and still starts if it arrives late', ready, async () => {
    let arrive;
    const page = await visit({ route: (at) => at.route('**/animals-lite.json', (request) => { arrive = () => request.continue(); }) });
    await page.clock.runFor(16000);
    assert.equal(await text(page, '[data-play]'), 'Try again');
    assert.equal(await page.locator('[data-play]').isEnabled(), true);
    arrive();
    await page.waitForFunction(() => document.querySelector('[data-play-text]').textContent === 'Play', null, { timeout: 5000 });
    await play(page);
    await phase(page, 'pick');
    await page.context().close();
});

test('a screen reader hears how the fight ended', ready, async () => {
    const page = await visit();
    await play(page);
    await pick(page, 'gorilla');
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    const cdp = await page.context().newCDPSession(page);
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'document.activeElement' });
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
    assert.match(nodes[0].name.value, /^next fight$/i);
    assert.match(nodes[0].description?.value || '', /\+1.*No diff.*Gorilla won.*99 HP left · 100 − 99 = 1 pt$/);
    await page.context().close();
});

test('a screen reader hears that a name was not found, and that time is short', ready, async () => {
    const page = await visit();
    await play(page);
    await page.fill('[data-input]', 'zzz');
    const spoken = async () => (await page.locator('[data-extreme] [role="status"]').allTextContents()).join(' ');
    const hears = (words) => page.waitForFunction((want) => [...document.querySelectorAll('[data-extreme] [role="status"]')].some((node) => node.textContent.includes(want)), words);
    await hears('No animal by that name');
    await page.fill('[data-input]', 'cane toad'); // an animal, only not one of ours
    await hears('Cane toad isn’t in this game');
    await page.fill('[data-input]', 'timber wolf');
    await hears('Timber wolf isn’t in this game. These are close.');
    await page.locator('[data-list] [data-slug="gray-wolf"]').waitFor();
    await page.fill('[data-input]', 'atlantic common seal');
    await page.locator('[data-list] [data-slug="seal"]').waitFor();
    assert.doesNotMatch(await spoken(), /isn’t in this game/);
    assert.doesNotMatch(await spoken(), /10 seconds left/);
    await page.clock.runFor(21000);
    assert.match(await spoken(), /10 seconds left/);
    await page.context().close();
});

test('the keyboard can skip a fight, the way a tap does', ready, async () => {
    const page = await visit();
    await play(page);
    // Frozen, so only a skip can end the fight.
    await page.clock.pauseAt(NOON + MINUTE / 4);
    await pick(page, 'gorilla');
    await phase(page, 'fight');
    await page.keyboard.press('Space');
    await phase(page, 'verdict');
    assert.equal(await page.evaluate(() => document.activeElement.matches('[data-next]')), true, 'the same press does not also open the next fight');
    await page.context().close();
});

test('a friend’s score from another day says so at the end', ready, async () => {
    for (const [link, words] of [
        ['/extreme-diff?beat=612&day=1', 'You got 612 less than your friend’s 612 from day 1'],
        ['/extreme-diff?beat=612&day=2', 'Your friend is ahead by 612'],
        ['/score/612?d=1', 'You got 612 less than your friend’s 612 from day 1'],
        ['/score/612?d=2', 'Your friend is ahead by 612']
    ]) {
        const page = await visit({ link });
        await play(page);
        await idle(page, 7);
        assert.equal(await text(page, '[data-friend-result]'), words);
        await page.context().close();
    }
});

test('from day 3 both weights are in sight while a phone player picks, and they are a real clue', ready, async () => {
    // Day 2 was played without them, to its end.
    const before = await visit();
    await play(before);
    await before.fill('[data-input]', 'be');
    assert.doesNotMatch(await before.locator('[data-list]').innerText(), /\bkg\b|\blbs?\b|\bt\b/);
    await before.context().close();

    const page = await visit({ now: NOON + 24 * 60 * MINUTE });
    await play(page);
    await page.fill('[data-input]', 'be');
    assert.equal(await page.locator('[data-extreme]').evaluate((node) => node.classList.contains('typing')), true, 'the keyboard is up');
    const them = game.bySlug.get(game.deal(2, pools)[0].slug);
    assert.ok((await page.locator('[data-tag="them"]').innerText()).includes(game.weight(them.w)), 'the opponent’s');
    for (const item of await page.locator('[data-list] li:not([aria-disabled])').all()) {
        const animal = game.bySlug.get(await item.getAttribute('data-slug'));
        assert.ok((await item.innerText()).includes(game.weight(animal.w)), animal.n);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    for (const typed of ['be', 'sydney', 'spitting']) {
        await page.fill('[data-input]', typed);
        for (const item of await page.locator('[data-list] li').all()) {
            assert.ok(await item.evaluate((node) => { const [row, words] = [node, node.querySelector('span')].map((part) => part.getBoundingClientRect()); return words.top >= row.top && words.bottom <= row.bottom; }), `${await item.innerText()} fits its row`);
        }
    }
    await page.fill('[data-input]', 'lionfish');
    assert.match(await page.locator('[data-list] li').innerText(), /Can’t fight on land/, 'an animal that can’t enter still says why');
    await page.context().close();

    // The hint is true: the five nearest heavier animals score over three times what a random one does.
    const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
    const [any, near] = [[], []];
    for (const arena of ['land', 'water']) {
        for (const slug of pools[arena]) {
            const foe = game.bySlug.get(slug).w;
            const all = [...game.models[arena]].filter(([other]) => other !== slug)
                .map(([other, model]) => ({ kg: game.bySlug.get(other).w, points: game.fight(engine, model, game.models[arena].get(slug), arena).points }));
            any.push(mean(all.map(({ points }) => points)));
            const heavier = all.filter(({ kg }) => kg >= foe).sort((a, b) => a.kg - b.kg).slice(0, 5);
            if (heavier.length) near.push(mean(heavier.map(({ points }) => points)));
        }
    }
    assert.ok(mean(near) > 3 * mean(any), `${mean(near).toFixed(1)} points against ${mean(any).toFixed(1)}`);
});

/* ---------------------------------------------------------------- signed in, with the server's answers made up here */

const PICKS = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const extreme = (more = {}) => ({ day: 1, streak: 1, saving: false, last: 0, played: 1, top: 400, average: 400, game: null, ...more });
const player = (more) => ({ id: 'p1', username: 'TestOtter', displayName: 'TestOtter', level: 3, xp: 5, xpToNext: 15, battlePoints: 900, economy: { extreme: extreme(more), ready: 0, next: null } });
const paidGame = { day: 1, score: 348, picks: [PICKS[1], PICKS[0], ...PICKS.slice(2)], coins: 568, xp: 134, streak: 2, lines: [{ key: 'finish', coins: 200, xp: 100 }, { key: 'score', coins: 348, xp: 34 }, { key: 'streak', coins: 20, xp: 5 }] };
// answers: { 'GET me': (n) => [status, data] }, n counting the asks. Anything else is a 503.
const api = (answers) => async (page) => {
    page.asked = [];
    await page.route('**/api/**', (route) => {
        const key = `${route.request().method()} ${new URL(route.request().url()).searchParams.get('action')}`;
        page.asked.push(key);
        const [status, data] = answers[key]?.(page.asked.filter((each) => each === key).length) || [503, null];
        route.fulfill({ status, json: { success: status === 200, data } });
    });
};
const keep = (game) => `if (!sessionStorage.getItem('kept')) { sessionStorage.setItem('kept', 1); localStorage.setItem('abs-extreme-diff-1', ${JSON.stringify(JSON.stringify(game))}); }`;

const collecting = { ...ready, skip: !WIN_KEEP };
const quietGuest = () => api({ 'GET me': () => [200, { user: null }] });
const answersToday = () => game.answers(engine, game.models, game.deal(1, pools));
const priorBears = count => Object.fromEntries(SETS[0].animals.slice(0, count).map((slug, i) => [slug, [1 + i * 3, 0]]));

test('the opening HTML reserves the five slots and the finish fits above the fold on small phones', collecting, async () => {
    const html = fs.readFileSync(path.join(dist, 'extreme-diff.html'), 'utf8');
    const row = html.match(/<a[^>]+data-goal[^>]*>(.*?)<\/a>/s)?.[1];
    assert.equal(row?.match(/<img /g)?.length, 5);
    // What the browsers really leave of a screen: a Pixel in Chrome, two iPhones in Safari.
    for (const [width, height] of [[393, 727], [390, 664], [375, 553], [360, 560], [412, 780]]) {
        const page = await visit({ device: { viewport: { width, height }, reducedMotion: 'reduce' }, route: quietGuest() });
        await page.waitForSelector('[data-play]:enabled');
        await page.evaluate(() => document.fonts.ready);
        const play = await page.locator('[data-play]').boundingBox();
        assert.ok(play.y + play.height <= height - 60, width + ' x ' + height + ' ' + JSON.stringify(play));
        await page.context().close();
    }
    for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) {
        const page = await visit({ device: { viewport: { width, height }, reducedMotion: 'reduce' }, route: quietGuest() });
        await page.waitForSelector('[data-play]:enabled');
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('[data-goal]').getAttribute('href'), '/collection#bears');
        assert.equal(await text(page, '[data-goal]'), "Win with 15 HP or less and it's yours.");
        assert.equal(await page.locator('[data-goal] li:not([class])').count(), 5);
        if (width === 390) assert.ok(await page.locator('.xd-foe').isVisible());
        const play = await page.locator('[data-play]').boundingBox();
        assert.ok(play.y + play.height <= (width === 320 ? 500 : height - 60), JSON.stringify(play));
        const winners = answersToday();
        await page.evaluate(picks => localStorage.setItem('abs-extreme-diff-1', JSON.stringify({ picks })), winners.map(w => w.slug));
        await page.reload();
        await landed(page);
        if (await page.locator('[data-round-review]').count()) await page.waitForSelector('.xd-open-review');
        const sizes = await page.evaluate(async () => {
            await document.fonts.ready;
            const rects = query => [...document.querySelectorAll(query)].map(el => el.getBoundingClientRect().toJSON());
            const line = document.querySelector('[data-kept-line]');
            return {
                buttons: rects('.xd-open-review,[data-again],[data-share]'), tiles: rects('[data-kept] a'),
                lines: Math.round(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight)),
                width: document.documentElement.scrollWidth
            };
        });
        assert.equal(sizes.tiles.length, 7);
        assert.equal(new Set(sizes.tiles.map(tile => tile.y)).size, 1);
        assert.ok(sizes.tiles.every(tile => tile.width >= 44 && tile.height >= 44), JSON.stringify(sizes.tiles));
        assert.ok(sizes.lines <= 2 && sizes.width <= width);
        sizes.buttons.forEach((button, i) => {
            assert.ok(button.height >= 44 && button.bottom <= height && (!i || button.top >= sizes.buttons[i - 1].bottom - 1), JSON.stringify(sizes.buttons));
        });
        for (const [i, answer] of winners.entries()) {
            const tile = page.locator('[data-kept] li').nth(i);
            assert.ok(await tile.evaluate((el, rim) => el.classList.contains(rim), rimOf(answer.hp)));
            assert.equal(await tile.locator('a').getAttribute('href'), '/stats/' + answer.slug);
            assert.equal(await tile.locator('a').getAttribute('aria-label'), game.bySlug.get(answer.slug).n + ', ' + answer.points + ' points, yours');
        }
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the account sees its own cached bears, then the server and pending device wins together', collecting, async () => {
    const page = await visit({ device: { viewport: { width: 320, height: 568 } },
        script: () => {
            localStorage.setItem('abs:kept-told', '1');
            localStorage.setItem('abs:xd-kept', JSON.stringify({ id: 'p1', kept: { 'black-bear': [1, 0] } }));
            localStorage.setItem('abs-rounds', JSON.stringify([{ d: 0, r: 1, p: ['sun-bear'], h: [11], g: 'exxxxxx', s: 89, o: [] }]));
        },
        route: async page => {
            await api({ 'GET me': () => [200, { user: player() }] })(page);
            await page.route('**/api/auth?action=record', async route => {
                if (route.request().method() !== 'GET') return route.fulfill({ status: 503 });
                await page.waitForFunction(() => document.querySelector('[data-goal]')?.textContent.includes('Bears 2 of 5'));
                await route.fulfill({ json: { success: true, data: { kept: { ...priorBears(4), leopard: [6, 0] } } } });
            });
        }
    });
    await page.waitForSelector('[data-goal][href="/collection#big-cats"]');
    assert.equal(await text(page, '[data-goal]'), 'Big cats 1 of 8 · all eight put a tiger at your name');
    assert.equal(await page.locator('[data-goal] .silver').count(), 1);
    const tops = await page.locator('[data-goal] li').evaluateAll(slots => slots.map(slot => slot.getBoundingClientRect().top));
    assert.equal(tops.length, 8);
    assert.equal(new Set(tops).size, 1);
    assert.ok(await page.locator('[data-play]').evaluate(b => b.getBoundingClientRect().bottom <= 500));
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a hand-picked win lands in the stamp once, and the existing math and Next fight stay in place', collecting, async () => {
    const [best] = answersToday();
    for (const owned of [false, true]) {
        const script = owned ? `localStorage.setItem('abs-rounds',JSON.stringify([{d:0,r:1,p:['${best.slug}'],h:[15],g:'exxxxxx',s:85,o:[]}]));` : null;
        const page = await visit({ device: { reducedMotion: 'reduce' }, route: quietGuest(), script });
        await play(page);
        await pick(page, game.bySlug.get(best.slug).n);
        await phase(page, 'verdict');
        assert.deepEqual(await page.locator('[data-stamp] small').allTextContents(), owned ? [] : ["IT'S YOURS"]);
        assert.equal(await text(page, '[data-fight-math]'), owned ? oldMath(best.hp) : `${best.hp} HP left · finish the round to keep it`);
        assert.equal(await page.locator('[data-side="you"] [data-art]').evaluate(img => img.getAnimations().length), 0);
        await page.setViewportSize({ width: 667, height: 375 });
        await page.clock.runFor(400);
        assert.ok(await page.locator('[data-next]').evaluate(b => b.getBoundingClientRect().bottom <= innerHeight));
        await page.context().close();
    }
});

test('PANIC! survives a reload, reaches both account requests and scores without winning the animal', collecting, async () => {
    const sent = {};
    const page = await visit({ device: { reducedMotion: 'reduce' }, route: async page => {
        await api({ 'GET me': () => [200, { user: player() }], 'GET record': () => [200, { kept: {} }],
            'POST extreme': () => [400, null], 'POST record': () => [200, { kept: ['D1'], refused: [] }] })(page);
        page.on('request', request => {
            const action = new URL(request.url()).searchParams.get('action');
            if (request.method() === 'POST' && ['extreme', 'record'].includes(action)) sent[action] = request.postDataJSON();
        });
    } });
    await play(page);
    const winners = answersToday();
    const open = [...game.models.land.keys()].filter(slug => slug !== game.deal(1, pools)[0].slug && !game.NEVER_OURS.includes(slug));
    await page.evaluate(value => { Math.random = () => value; }, (open.indexOf(winners[0].slug) + .5) / open.length);
    await page.locator('[data-panic]').tap();
    await phase(page, 'verdict');
    assert.match(await text(page, '[data-fight-math]'), /PANIC! picked it, so it isn't yours yet$/);
    assert.equal(await page.locator('[data-stamp] small').count(), 0);
    assert.equal((await save(page, 1)).z, 1);
    await page.reload();
    await play(page);
    for (const answer of winners.slice(1)) {
        await phase(page, 'pick');
        await pick(page, game.bySlug.get(answer.slug).n);
        await phase(page, 'verdict');
        await page.locator('[data-next]').tap();
    }
    await landed(page);
    assert.equal(sent.extreme.games[0].z, 1);
    assert.equal(sent.record.rounds[0].z, 1);
    assert.equal(await text(page, '[data-total]'), String(game.totalOf(winners)));
    assert.equal(await page.locator('[data-kept] li.gray').count(), 1);
    assert.doesNotMatch(await page.locator('[data-kept] a').first().getAttribute('aria-label'), /yours/);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a clue opens the exact promised fight and the fifth bear unlocks the next arena', collecting, async () => {
    const page = await visit({ device: { reducedMotion: 'reduce' }, script: withExtra({ picks: PICKS, score: 348 }) +
        `localStorage.setItem('abs-rounds',JSON.stringify([{d:0,r:1,p:${JSON.stringify(SETS[0].animals.slice(0, 4))},h:[2,3,4,5],g:'eeeexxx',o:[],s:386}]));`,
        route: api({ 'GET me': () => [200, { user: { ...player({ last: 1, game: { ...paidGame, picks: PICKS } }), allowance: { left: null } } }],
            'GET record': () => [200, { kept: priorBears(4) }], 'POST allowance': () => [200, { accepted: true, position: 1, left: null }] })
    });
    await landed(page);
    const goal = firstGoal(engine, game.models.land, 1, pools, priorBears(4), require('../data/first-fights.json'));
    assert.equal(await text(page, '[data-again] small'), 'A bear can win the first one');
    await page.locator('[data-again]').tap();
    await phase(page, 'pick');
    assert.equal(await page.getAttribute('[data-side="them"] [data-art]', 'data-slug'), goal.animal);
    const played = ['sun-bear'];
    for (const [i, foe] of game.dealExtra(4711, pools, goal.animal).entries()) {
        await phase(page, 'pick');
        if (i) played.push(game.closest(engine, game.models[foe.arena], foe.slug, foe.arena, played, 1)[0].slug);
        await pick(page, game.bySlug.get(played[i]).n);
        await phase(page, 'verdict');
        if (!i) assert.equal(await text(page, '[data-stamp] small'), "IT'S YOURS");
        await page.locator('[data-next]').tap();
    }
    await landed(page);
    assert.equal(await text(page, '[data-kept-line]'), 'All five bears are yours. Your arena is gold now.');
    await page.locator('[data-gold]').tap();
    await phase(page, 'pick');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('with the collection off, a new PANIC! leaves the original save and finish untouched', { ...ready, skip: WIN_KEEP }, async () => {
    const page = await visit({ device: { reducedMotion: 'reduce' }, route: quietGuest() });
    assert.equal(await page.locator('[data-goal],[data-kept],[data-gold]').count(), 0);
    await play(page);
    await page.locator('[data-panic]').tap();
    await phase(page, 'verdict');
    assert.equal(Object.hasOwn(await save(page, 1), 'z'), false);
    await page.locator('[data-next]').tap();
    await idle(page, 6);
    await phase(page, 'over');
    assert.equal(await page.locator('[data-strip] li').count(), 7);
    assert.ok(await page.locator('[data-sum]').isVisible());
    assert.doesNotMatch(await text(page, '[data-again]'), /can win/);
    await page.context().close();
});

test('a server that stumbles does not log a player out on screen', ready, async () => {
    for (const [answer, signedIn] of [[(n) => (n < 3 ? [502, null] : [200, { user: player() }]), true], [() => [200, { user: null }], false]]) {
        const page = await visit({ link: '/rewards', route: api({ 'GET me': answer }) });
        await page.clock.runFor(6000);
        await page.waitForFunction(() => window.ABS_AUTH, null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => window.ABS_AUTH), signedIn ? 'user' : 'guest');
        assert.equal(await page.locator('[data-guest]').isVisible(), !signedIn);
        if (signedIn) assert.match(await text(page, '[data-q-list]'), /didn’t load/, 'and Rewards says what is missing');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a broken answer from the server never costs a guest the finished game', ready, async () => {
    for (const body of ['<h1>Bad gateway</h1>', '{}']) {
        let sent = 0;
        const route = async (page) => {
            await api({ 'GET me': () => [200, { user: player() }] })(page);
            await page.route(/action=extreme$/, (asked) => { sent += 1; return asked.fulfill({ status: 200, contentType: 'text/html', body }); });
        };
        const page = await visit({ link: '/rewards', script: keep({ picks: PICKS, startedAt: null, score: 348 }), route });
        for (let tries = 0; !sent && tries < 100; tries += 1) await page.clock.runFor(100);
        await page.waitForTimeout(400);
        assert.equal(sent, 1);
        assert.equal((await save(page, 1)).saved, undefined, 'it waits for the next try');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the game finished first on another device is the one that shows, with its own pay', ready, async () => {
    // This device sends its game in, and the answer is that another one was already paid.
    const answer = { action: 'extreme_diff', coins: 0, xp: 0, days: [], levelsGained: [], progression: { level: 3, xp: 5, xpToNext: 15 }, economy: { ...player().economy, extreme: extreme({ last: 1, streak: 2, game: paidGame }) } };
    const page = await visit({ route: api({ 'GET me': () => [200, { user: player() }], 'POST extreme': () => [200, answer] }), script: keep({ picks: PICKS, startedAt: null, score: 412 }) });
    await phase(page, 'over');
    await page.locator('[data-rows] li').first().filter({ hasText: game.bySlug.get(paidGame.picks[0]).n }).waitFor({ timeout: 5000 });
    await page.clock.runFor(1500);
    assert.equal(await text(page, '[data-pay-coins]'), '568');
    assert.deepEqual((await save(page, 1)).picks, paidGame.picks);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

// What another tab leaves behind once its game is finished and paid.
const paidElsewhere = (page) => page.evaluate((game) => localStorage.setItem('abs-extreme-diff-1', JSON.stringify({ picks: game.picks, startedAt: null, score: game.score, saved: true })), paidGame);
const beforeAndAfter = (n) => [200, { user: n < 2 ? player() : { ...player({ last: 1, streak: 2, game: paidGame }), battlePoints: 1468 }, token: `token-${n}` }];

test('a game paid in another tab shows its pay in this one, on the start screen and halfway through', ready, async () => {
    for (const halfway of [false, true]) {
        const page = await visit({ route: api({ 'GET me': beforeAndAfter, 'GET rivals': () => [200, { rivals: [], added: [] }] }) });
        await page.waitForFunction(() => window.ABS_AUTH === 'user', null, { timeout: 5000 });
        await page.waitForSelector('[data-play]:not([disabled])');
        if (halfway) {
            await play(page);
            await pick(page, game.bySlug.get(PICKS[0]).n);
            await page.clock.runFor(9000);
            await phase(page, 'verdict');
            await paidElsewhere(page);
            await page.locator('[data-next]').focus();
            await page.keyboard.press('Enter');
        } else {
            await paidElsewhere(page);
            await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        }
        await phase(page, 'over');
        await page.waitForFunction(() => document.querySelector('[data-pay]').dataset.pay === 'paid', null, { timeout: 5000 });
        const worth = game.deal(1, pools).reduce((sum, { slug, arena }, at) => sum + game.fight(engine, game.models[arena].get(paidGame.picks[at]), game.models[arena].get(slug), arena).points, 0);
        assert.equal(await text(page, '[data-total]'), String(worth), 'it is the paid game');
        assert.equal(await text(page, '[data-pay-coins]'), '568');
        assert.equal(await text(page, '[data-wallet-n]'), '1,468', 'the header has the new BattlePoints');
        assert.match(await page.evaluate(() => window.ABS_TOKEN), /^token-[23]$/, 'a slow page asks the server once more before it lets a game go');
        assert.ok(!page.asked.includes('POST extreme'), 'and it is not sent in again');
        if (halfway) assert.equal(await page.evaluate(() => document.activeElement.matches('[data-title]')), true, 'a keyboard goes on from the score');
        await page.evaluate(() => {
            Object.defineProperty(navigator, 'share', { value: undefined });
            navigator.clipboard.writeText = async (words) => { window.sent = words; };
            document.querySelector('[data-share]').click();
        });
        assert.match(await page.evaluate(() => window.sent), /\/beat\/TestOtter\?d=2$/, 'the link to send is the player’s own');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

// The round is chosen when the score opens, before the extra button is tapped.
const withExtra = saved => keep(saved) + ' window.chance = Math.random; Math.random = () => ' + (4711.5 / game.EXTRAS) + ';';
async function another(page, sent, round = 4711) {
    await page.evaluate((at) => { window.chance = Math.random; Math.random = () => at; }, (round + .5) / game.EXTRAS);
    await page.locator('[data-again]').tap();
    await phase(page, 'pick');
    await page.evaluate(() => { Math.random = window.chance; });
    const animal = await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug');
    assert.ok(game.validFirst(1, pools, animal));
    const picks = game.answers(engine, game.models, game.dealExtra(round, pools, animal)).map(({ slug }, index) => (index < sent ? slug : null));
    for (const slug of picks.slice(0, sent)) {
        if (sent === 7 && slug === picks.at(-1)) await page.evaluate(at => { Math.random = () => at; }, 12.5 / game.EXTRAS);
        await phase(page, 'pick');
        await pick(page, game.bySlug.get(slug).n);
        await page.clock.runFor(9000);
        await phase(page, 'verdict');
        await page.locator('[data-next]').tap();
    }
    await idle(page, 7 - sent);
    await landed(page);
    return { picks, animal };
}
async function landed(page) {
    await phase(page, 'over');
    for (let turn = 0; turn < 14; turn += 1) { await page.clock.runFor(500); await page.waitForTimeout(40); }
}
const keptRounds = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('abs-extreme-rounds')));

async function sent(page) {
    assert.ok(await page.locator('[data-share]').isVisible());
    return page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        navigator.clipboard.writeText = async (words) => { window.sent = words; };
        document.querySelector('[data-share]').click();
        return window.sent;
    });
}

test('a shared extra waits for Play, compares just those seven and can be sent back', ready, async () => {
    const link = '/score/412?s=1234-honey-badger';
    const page = await visit({ link, device: { viewport: { width: 320, height: 568 } }, route: api({ 'GET me': () => [200, { user: null }] }) });
    await page.waitForSelector('[data-play]:enabled');
    await page.clock.fastForward(32000);
    await phase(page, 'intro');
    assert.equal(await text(page, '[data-play]'), 'Play');
    assert.equal(await text(page, '[data-friend]'), 'Your friendBeat this score, same 7 fights412');
    assert.doesNotMatch(await page.locator('.xd-intro').innerText(), /Day \d/);
    await play(page);
    const rounds = game.dealExtra(1234, pools, 'honey-badger');
    const [answer] = game.answers(engine, game.models, rounds);
    for (const [index, round] of rounds.entries()) {
        await phase(page, 'pick');
        assert.equal(await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug'), round.slug);
        if (index) await idle(page, 1);
        else {
            await pick(page, game.bySlug.get(answer.slug).n);
            await page.clock.runFor(9000);
            await phase(page, 'verdict');
            await page.locator('[data-next]').tap();
        }
    }
    await landed(page);
    assert.equal(await text(page, '[data-friend-result]'), 'Your friend is ahead by ' + (412 - answer.points));
    assert.equal(await text(page, '[data-again]'), 'Play today’s 7');
    for (const button of ['[data-again]', '[data-share]']) {
        const box = await page.locator(button).boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= 568 - 60, button);
    }
    assert.equal(await sent(page), `EXTREME DIFF: ${answer.points}/700\n${game.squares([answer, ...Array(6).fill(game.NOBODY)])}\nSame 7 fights for you. Can you beat it?\n${site}/score/${answer.points}?s=1234-honey-badger`);
    assert.equal(await save(page, 1), null);
    assert.equal(await keptRounds(page), null);
    assert.ok(!page.asked.includes('POST allowance') && !page.asked.includes('POST extreme'));
    await page.locator('[data-again]').tap();
    await phase(page, 'intro');
    assert.ok(await page.locator('[data-friend]').isHidden());
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a running daily clock or a score from the account cannot replace the invitation', ready, async () => {
    for (const user of [null, player({ last: 1, game: paidGame })]) {
        const script = keep({ picks: PICKS.slice(0, 2), startedAt: NOON - MINUTE });
        const page = await visit({ link: '/score/412?s=1234', script, route: api({ 'GET me': () => [200, { user }] }) });
        await page.waitForSelector('[data-play]:enabled');
        if (user) await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-extreme-diff-1')).saved);
        await page.clock.fastForward(31000);
        assert.equal(await text(page, '[data-play]'), 'Play');
        assert.ok(await page.locator('[data-running]').isHidden());
        assert.ok(await page.locator('[data-friend]').isVisible());
        await play(page);
        await phase(page, 'pick');
        assert.equal(await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug'), game.dealExtra(1234, pools)[0].slug);
        assert.deepEqual((await save(page, 1)).picks, user ? paidGame.picks : PICKS.slice(0, 2));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a finished day leaves a challenge ready to play and old seven links still start immediately', ready, async () => {
    const script = keep({ picks: PICKS, startedAt: null, score: 348 });
    const page = await visit({ link: '/score/0?s=0', script });
    await page.waitForSelector('[data-play]:enabled');
    await page.clock.fastForward(31000);
    assert.equal(await text(page, '[data-play]'), 'Play');
    await play(page);
    await idle(page, 7);
    assert.equal(await text(page, '[data-friend-result]'), 'You tied with your friend');
    assert.match(await text(page, '[data-again]'), /^Play 7 more fights/);
    assert.deepEqual((await save(page, 1)).picks, PICKS);
    for (const animal of [undefined, 'honey-badger']) {
        await page.goto(site + '/extreme-diff#seven/1234' + (animal ? '/' + animal : ''));
        await phase(page, 'pick');
        assert.equal(await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug'), game.dealExtra(1234, pools, animal)[0].slug);
        await page.goto(site + '/score/412?s=1234-unknown');
        await phase(page, 'over');
    }
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('one guest extra pays alongside the daily and the shared limit replaces the next button', ready, async () => {
    const { EXTRA } = game;
    let user = null;
    const saved = [];
    const route = async page => {
        await api({
            'GET me': () => [200, { user }],
            'GET providers': () => [200, { google: true, roblox: true }],
            'POST signup': () => {
                user = player({ last: null, extra: { left: EXTRA.most } });
                return [200, {}];
            },
            'POST allowance': () => [200, { accepted: true, left: null, position: 1 }],
            'GET allowance': () => [200, { left: null, used: 1 }],
            'POST extreme': () => [200, { economy: user.economy, coins: 0, xp: 0, levelsGained: [] }]
        })(page);
        await page.route('**/api/auth?action=name&*', request => request.fulfill({ json: { free: true, ideas: ['TestOtter', 'TestFox'] } }));
        page.on('request', request => {
            if (request.method() === 'POST' && request.url().endsWith('action=extreme')) saved.push(request.postDataJSON());
        });
    };
    const page = await visit({ device: { viewport: { width: 375, height: 667 } }, script: withExtra({ picks: PICKS, startedAt: null, score: 348 }), route });
    await landed(page);
    const waits = async () => Promise.all(['coins', 'xp'].map(async (what) => Number((await text(page, `[data-pay-${what}]`)).replace(/\D/g, ''))));
    const [coins, xp] = await waits();
    assert.ok(await page.locator('[data-week-place]').isHidden(), 'no table before the first week');
    assert.equal(await text(page, '[data-again]'), WIN_KEEP ? 'Play 7 more fightsA bear can win the first one · 1 left today'
        : `Play 7 more fights+${EXTRA.coins} BP +${EXTRA.xp} XP · 1 left today`);
    const { picks, animal } = await another(page, 4);
    assert.deepEqual(await waits(), [coins + EXTRA.coins, xp + EXTRA.xp]);
    assert.match(await text(page, '[data-pay-lines]'), new RegExp(`^200All 7 fights\\d+Your score${EXTRA.coins}Extra round$`));
    assert.equal(await page.locator('[data-pay-lines] .wait').count(), 0, 'every number is in sight');
    const doors = await page.locator('[data-free-round]').count();
    await page.waitForFunction(() => (document.querySelector('[data-limit-offer] p b')?.textContent ||
        document.querySelector('[data-limit] [name=username]')?.value) === 'TestOtter');
    assert.ok(await page.locator('.xd-join').isHidden());
    assert.ok(await page.locator('[data-pay-coins]').isVisible());
    assert.equal(await text(page, '[data-kind]'), 'Extra round');
    const { top, wait, starts } = await keptRounds(page);
    const [start] = starts.starts;
    assert.match(start, /^extra-4711-[a-f0-9]{24}$/);
    assert.deepEqual([wait, top], [[{ round: 4711, picks, start, animal }], Number(await text(page, '[data-total]'))]);
    assert.equal(starts.animals[start], animal);
    assert.ok(await page.locator('[data-again]').isHidden());
    assert.ok(await page.locator('[data-limit]').isVisible());
    assert.match(await text(page, '[data-limit-text]'), /free extra round today/);
    const wall = page.locator('[data-limit]');
    const submit = wall.locator(doors ? '[data-free-round]' : '[type=submit]');
    await (doors ? submit : wall.locator('[data-remind]')).waitFor();
    assert.equal(await wall.locator('[data-remind] .btn:visible').count(), 0, 'nobody is asked about a reminder here');
    assert.ok(await wall.locator('[data-continue]').isHidden());
    // Two of the day's seven and all four of the extra round are theirs.
    const { kept } = addUp(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-rounds'))));
    const won = WIN_KEEP && doors ? Object.keys(kept) : [];
    if (won.length) {
        assert.deepEqual(won.toSorted(), [...new Set(['guinea-pig', 'beaver', ...picks.slice(0, 4)])].sort());
        const closest = picks.slice(0, 4).findLast(slug => kept[slug][0] === Math.min(...won.map(one => kept[one][0])));
        assert.equal(await submit.locator('.door-level img').getAttribute('src'), game.bySlug.get(closest).i);
        assert.ok(await submit.locator('.door-level.' + rimOf(kept[closest][0])).isVisible());
    }
    if (doors) {
        assert.equal(await wall.locator('input:not([readonly])').count(), 0, 'nothing to type');
        assert.match(await wall.innerText(), /You’ll be TestOtter. No password needed./);
        assert.equal(await submit.locator('.door-free').textContent(), 'FREE');
        assert.equal(await submit.locator('.door-account').textContent(), 'account');
        assert.equal(await submit.locator('.door-days').textContent(), 'No limit for 3 days.');
        assert.equal(await submit.locator('b').textContent(), won.length ? String(won.length) : await text(page, '[data-player-chip] .lvl'));
        assert.ok(await wall.locator('[data-reset]').isHidden());
    } else assert.equal(await text(page, '[data-limit-offer] > p'), 'Make a free account, keep going');
    const waiting = game.payFor(348, 1);
    assert.equal(await text(page, '[data-limit-points]'),
        `Your ${won.length ? won.length + ' animals, ' : ''}${waiting.coins + EXTRA.coins} BattlePoints and ${waiting.xp + EXTRA.xp} XP come with you.`);
    assert.ok(await wall.locator('[data-limit-points]').isVisible());
    assert.ok(await page.locator('[data-pay-status]').isHidden());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await wall.evaluate(node => !node.contains(document.activeElement) && !window.scrollY));
    assert.ok(await submit.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return rect.height >= 44 && rect.bottom <= innerHeight - 60 && rect.top >= 52;
    }));
    await page.setViewportSize({ width: 320, height: 568 });
    assert.ok(await page.evaluate(() => !scrollY && document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await submit.evaluate(button => button.scrollWidth <= button.clientWidth + 1));
    await page.setViewportSize({ width: 375, height: 667 });
    const back = encodeURIComponent(await page.getAttribute('[data-extreme]', 'data-resume'));
    for (const by of ['google', 'roblox']) {
        const link = wall.locator(`[data-join-with="${by}"]`);
        assert.ok(await link.isVisible());
        assert.equal(await link.getAttribute('href'), '/api/auth?action=' + by + '-start&returnTo=' + back);
    }
    assert.equal(await wall.locator('[data-join-login]').getAttribute('href'), '/login?returnTo=' + back);
    assert.equal(await wall.locator('[name=password]').count(), 0);
    if (!doors) assert.ok(await wall.getByText('Free account, no password needed.').isVisible());
    await submit.evaluate(button => button.click());
    await phase(page, 'pick');
    await page.waitForFunction(() => document.querySelector('.xd-result > .xd-pay ~ [data-remind] + [data-league-card]'));
    assert.equal(page.asked.filter(key => key === 'POST signup').length, 1);
    assert.deepEqual(saved.flatMap(body => body.rounds), wait);
    assert.deepEqual((await keptRounds(page)).wait, []);
    assert.equal(new URL(page.url()).pathname, '/extreme-diff');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the standalone wall in TikTok offers Roblox and Enter resumes the requested set', ready, async () => {
    let user = null;
    const back = '/extreme-diff#continue-17-siege';
    const page = await visit({
        link: back, device: { userAgent: TIKTOK },
        script: `localStorage.setItem('abs-extreme-rounds', '{"starts":{"day":1,"starts":["extra-1-a"]}}');`,
        route: api({
            'GET me': () => [200, { user }],
            'GET providers': () => [200, { google: true, roblox: true }],
            'POST signup': () => { user = player(); return [200, {}]; },
            'GET allowance': () => [200, { left: null, used: 1 }]
        })
    });
    await phase(page, 'limit');
    const wall = page.locator('[data-screen=limit] [data-limit]');
    const roblox = wall.locator('[data-join-with=roblox]');
    await roblox.waitFor();
    assert.ok(await wall.locator('[data-limit-points]').isHidden());
    assert.equal(await text(page, '[data-limit-points]'), '');
    assert.equal(await roblox.getAttribute('href'), '/api/auth?action=roblox-start&returnTo=' + encodeURIComponent(back));
    assert.ok(await wall.locator('[data-join-with=google]').isHidden());
    if (await wall.locator('[data-free-round]').count()) await wall.getByText('Another name').click();
    await wall.locator('[name=username]').fill('TestOtter');
    assert.equal(await wall.locator('[name=password]').count(), 0);
    await wall.locator('[name=username]').press('Enter');
    await phase(page, 'pick');
    assert.equal(page.asked.filter(key => key === 'POST signup').length, 1);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('late device points appear on the wall without moving the main action', ready, async () => {
    for (const [width, height] of [[320, 568], [375, 667]]) {
        const page = await visit({
            link: '/extreme-diff#continue-17', device: { viewport: { width, height } }, route: guest,
            script: `localStorage.setItem('abs-extreme-rounds', '{"starts":{"day":1,"starts":["extra-1-a"]}}');`
        });
        await phase(page, 'limit');
        const submit = page.locator('[data-free-round], [data-limit] [type=submit]');
        await submit.waitFor();
        const line = page.locator('[data-limit-points]');
        assert.ok(await line.isHidden());
        const level = page.locator('[data-free-round] b');
        if (await level.count()) assert.equal(await level.innerText(), '1');
        const bottom = () => submit.evaluate(button => button.getBoundingClientRect().bottom);
        const before = await bottom();
        await page.evaluate(picks => {
            const rounds = JSON.parse(localStorage.getItem('abs-extreme-rounds'));
            rounds.wait = [{ round: 17, picks, start: rounds.starts.starts[0] }];
            localStorage.setItem('abs-extreme-rounds', JSON.stringify(rounds));
            document.dispatchEvent(new CustomEvent('abs:waiting'));
        }, PICKS);
        await line.waitFor();
        assert.equal(await line.textContent(), `Your ${game.EXTRA.coins} BattlePoints and ${game.EXTRA.xp} XP come with you.`);
        assert.equal(await bottom(), before);
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('abs:waiting', { detail: { coins: 255, xp: 71 } })));
        assert.equal(await line.textContent(), 'Your 305 BattlePoints and 111 XP come with you.');
        if (await level.count()) assert.equal(await level.innerText(), await text(page, '[data-player-chip] .lvl'));
        assert.equal(await bottom(), before);
        assert.ok(await page.evaluate(() => !scrollY && document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

// A guest who used up the free extra round and won `n` animals in all, the first of them with two HP left.
const withAnimals = (n, first = 'leopard') => {
    const won = [first, 'sun-bear', 'giraffe', 'cheetah', 'elk', 'beaver', 'narwhal', 'polar-bear'].slice(0, n);
    const rows = [won.slice(1), won.slice(0, 1)].filter(part => part.length).map((part, r) => ({
        d: 1, r, p: [...part, ...Array(7 - part.length).fill('hedgehog')], o: Array(7).fill('fox'),
        g: 'e'.repeat(part.length).padEnd(7, 'x'), h: [...part.map(slug => slug === first ? 2 : 9), ...Array(7 - part.length).fill(50)], s: 90
    }));
    const extras = { top: 90, starts: { day: 1, starts: ['extra-1-a'] }, wait: [{ round: 1, picks: PICKS, start: 'extra-1-a' }] };
    return `localStorage.setItem('abs-rounds-import', 'done');
        localStorage.setItem('abs-rounds', ${JSON.stringify(JSON.stringify(rows))});
        localStorage.setItem('abs-extreme-rounds', ${JSON.stringify(JSON.stringify(extras))});`;
};
const withDoors = { ...ready, skip: process.env.PUBLIC_ABS_VIP !== 'on' && !fs.existsSync(path.join(dist, 'vip.html')) };
const atDoor = async (script, [width, height], lang = 'en') => {
    const page = await visit({ link: `/extreme-diff?lang=${lang}#continue-17`, device: { viewport: { width, height }, reducedMotion: 'reduce' }, route: guest, script });
    await phase(page, 'limit');
    await page.locator('[data-free-round]').waitFor();
    await page.waitForFunction(() => document.fonts.status === 'loaded' && document.querySelector('.door-level img').naturalWidth);
    return page;
};

test('a guest’s closest win stands on the door, and the animals come first in the line under it', { ...withDoors, skip: withDoors.skip || !WIN_KEEP }, async () => {
    for (const size of [[320, 568], [390, 664], [390, 844]]) {
        let level;
        for (const [n, said] of [[0, 'Your '], [1, 'Your Leopard, '], [8, 'Your 8 animals, ']]) {
            const page = await atDoor(withAnimals(n), size);
            const what = n + ' animals at ' + size.join(' x ');
            assert.equal(await text(page, '[data-limit-points]'), said + game.EXTRA.coins + ' BattlePoints and ' + game.EXTRA.xp + ' XP come with you.');
            const badge = page.locator('.door-level b');
            assert.equal(await badge.textContent(), n > 1 ? String(n) : n ? '' : await text(page, '[data-player-chip] .lvl'), what);
            assert.equal(await badge.isVisible(), n !== 1, what);
            const places = await page.evaluate(() => ['[data-free-round]', '.door-level img', '.door-free', '[data-free-round] .btn']
                .map(query => { const { x, y, width, height } = document.querySelector(query).getBoundingClientRect(); return { query, x, y, width, height }; }));
            level ||= places;
            assert.deepEqual(places, level, what + ': the door stays as it is');
            const button = places[3];
            assert.ok(button.height >= 44 && button.y + button.height <= size[1] - 60, JSON.stringify(button));
            assert.ok(await page.locator('.limit-space').evaluate(node => node.offsetHeight <= 42), what + ': two lines at most');
            if (n) {
                const picture = await page.locator('.door-level img').evaluate(img => [img.getAttribute('src'), getComputedStyle(img).borderTopColor]);
                assert.deepEqual(picture, [game.bySlug.get('leopard').i, 'rgb(207, 214, 223)'], 'silver, as on the score screen');
            }
            if (n > 1) assert.ok(await badge.evaluate(node => {
                const [mark, door] = [node, node.closest('button')].map(el => el.getBoundingClientRect());
                return mark.left >= door.left && mark.right <= door.right && mark.bottom <= door.bottom;
            }));
            assert.equal(await page.locator('[data-remind]:visible').count(), 0, 'and nobody is asked about a reminder');
            assert.ok(await page.evaluate(() => !scrollY && document.documentElement.scrollWidth <= innerWidth));
            assert.deepEqual(page.broken, []);
            await page.context().close();
        }
    }
    // The longest name of each language.
    for (const [lang, slug] of [['de', 'red-eared-slider'], ['ja', 'belgian-malinois']]) for (const n of [1, 8]) {
        const page = await atDoor(withAnimals(n, slug), [320, 568], lang);
        const { lines } = require('../data/tongues/daily/' + lang + '.json');
        const line = lines[n > 1 ? 'Your {n} animals, {bp} BattlePoints and {xp} XP come with you.' : 'Your {animal}, {bp} BattlePoints and {xp} XP come with you.'];
        const gaps = { n, animal: require('../data/tongues/' + lang + '.json').names[slug].name, bp: game.EXTRA.coins, xp: game.EXTRA.xp };
        assert.equal(await text(page, '[data-limit-points]'), line.replace(/\{(\w+)\}/g, (_, gap) => gaps[gap]));
        assert.ok(await page.locator('.limit-space').evaluate((node, most) => node.offsetHeight <= most && node.scrollWidth <= node.clientWidth, n > 1 ? 42 : 62), lang + ' fits');
        assert.ok(await page.locator('[data-free-round] .btn').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight - 60));
        assert.ok(await page.evaluate(() => !scrollY && document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the offer under a score names the animals of a guest, and a longer streak as well', { ...ready, skip: !WIN_KEEP }, async () => {
    const fighters = fightersOf([...game.bySlug.values()]);
    const row = d => replayRow({ d, r: null, p: PICKS }, fighters);
    assert.equal(Object.keys(addUp([row(1)]).kept).length, 2);
    for (const [days, said] of [
        [[1], 'Make a free account to keep it, and your 2 animals.'],
        [[0, 1], 'Make a free account to keep it, your 2 animals and your 2-day streak.']
    ]) {
        const script = `localStorage.setItem('abs-rounds-import', 'done'); localStorage.setItem('abs-rounds', ${JSON.stringify(JSON.stringify(days.map(row)))});
            for (const day of ${JSON.stringify(days)}) localStorage.setItem('abs-extreme-diff-' + day, ${JSON.stringify(JSON.stringify({ picks: PICKS }))});`;
        const page = await visit({ script, route: guest });
        await landed(page);
        assert.equal(await text(page, '[data-join-why]'), said);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

for (const chunk of ['join-form', 'round-wall']) test('a direct extra keeps its signup link without ' + chunk, {
    ...ready, skip: chunk === 'round-wall' && process.env.PUBLIC_ABS_VIP !== 'on' && !fs.existsSync(path.join(dist, 'vip.html'))
}, async () => {
    const back = '/extreme-diff#continue-17';
    let failed = false;
    const page = await visit({
        link: back,
        script: `localStorage.setItem('abs-extreme-rounds', '{"starts":{"day":1,"starts":["extra-1-a"]}}');`,
        route: async tab => {
            await guest(tab);
            await tab.route('**/_astro/' + chunk + '*.js', route => { failed = true; return route.abort(); });
        }
    });
    await phase(page, 'limit');
    await page.waitForLoadState('networkidle');
    assert.ok(failed);
    const fallback = page.locator('[data-screen=limit] [data-continue]');
    assert.ok(await fallback.isVisible());
    assert.equal(await fallback.getAttribute('href'), '/signup?returnTo=' + encodeURIComponent(back));
    await fallback.click();
    assert.equal(new URL(page.url()).pathname, '/signup');
    assert.equal(new URL(page.url()).searchParams.get('returnTo'), back);
    await page.context().close();
});

test('three animals spend the guest extra without adding another reward', ready, async () => {
    const page = await visit({ script: withExtra({ picks: PICKS, startedAt: null, score: 348 }),
        route: api({ 'GET me': () => [200, { user: null }] }) });
    await landed(page);
    const before = await text(page, '[data-pay-xp]');
    await another(page, 3);
    assert.deepEqual((await keptRounds(page)).wait, []);
    assert.equal(await text(page, '[data-pay-xp]'), before);
    assert.ok(await page.locator('[data-limit]').isVisible());
    await page.context().close();
});

test('a guest sees the level an account would start with: in the header, on the next page at once, and where accounts are made', ready, async () => {
    const { levelOf } = await import('../astro/src/lib/guest-level.mjs');
    const { xp } = game.payFor(348, 1);
    const [before, after] = [levelOf(xp), levelOf(xp + game.EXTRA.xp)];
    assert.ok(after > before && before > 1);
    const guest = api({ 'GET me': () => [200, { user: null }], 'GET providers': () => [200, { google: true, roblox: true }] });
    const page = await visit({ script: withExtra({ picks: PICKS, startedAt: null, score: 348 }), route: guest });
    await landed(page);
    const badge = page.locator('[data-player-chip] .lvl');
    assert.equal(await badge.textContent(), String(before));
    await another(page, 4);
    assert.equal(await badge.textContent(), String(after));
    assert.match(await page.getAttribute('[data-player-chip]', 'aria-label'), new RegExp(`^Sign up to keep level ${after}: [\\d,]+ BattlePoints and ${xp + game.EXTRA.xp} XP are waiting$`));
    await page.goto(`${site}/signup`);
    assert.equal(await text(page, '#auth-title'), `Keep level ${after}`);
    assert.match(await text(page, '.auth-sub'), new RegExp(`^[\\d,]+ BattlePoints and ${xp + game.EXTRA.xp} XP are waiting\\. `));
    // It's in the page before any script file has arrived.
    await page.route('**/_astro/*.js', (route) => route.abort());
    await page.goto(`${site}/compare`, { waitUntil: 'commit' });
    await page.locator('#main').waitFor({ state: 'attached' });
    assert.equal(await badge.textContent(), String(after));
    assert.equal(await badge.isVisible(), true, 'it is in sight on a phone');
    await page.context().close();

    const theirs = await visit({ script: `localStorage.setItem('abs:level', '9')`, route: api({ 'GET me': () => [200, { user: player() }] }) });
    await theirs.waitForFunction(() => window.ABS_USER);
    assert.equal(await text(theirs, '[data-player-chip] .lvl'), String(player().level));
    assert.deepEqual(await theirs.evaluate(() => [document.querySelector('.has-level'), document.querySelector('[data-player-chip]').classList.contains('signed-in')]), [null, true]);
    await theirs.context().close();
});

test('an exhausted account gets one live price and the next day replaces both doors', {
    ...ready, skip: process.env.PUBLIC_ABS_VIP !== 'on' && !fs.existsSync(path.join(dist, 'vip.html'))
}, async t => {
    const user = { ...player({ last: 1, game: paidGame }), allowance: { left: 0, used: 5 } };
    const route = api({
        'GET me': () => [200, { user }],
        'GET allowance': () => [200, user.allowance],
        'GET vip': () => [200, { offers: [{ plan: 'forever', price: '$7.89' }] }]
    });
    const page = await visit({ script: withExtra({ picks: paidGame.picks, startedAt: null, score: 348, saved: true }), route });
    t.after(() => page.context().close());
    await landed(page);
    const wall = page.locator('[data-limit]');
    await wall.locator('[data-amount][aria-label="$7.89"]').waitFor();
    await wall.scrollIntoViewIfNeeded();
    assert.ok(await wall.locator('[data-reset]').isHidden());
    assert.equal(await page.locator('[data-remind]:visible').count(), 0, 'no reminder is offered here');
    assert.match(await wall.locator('[data-now-round]').getAttribute('href'), /^\/vip\?back=%2Fextreme-diff%23continue-/);
    await page.clock.setSystemTime(game.dayStart(2));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await wall.getByText('Your new round is here.').waitFor();
    assert.equal(await wall.locator('[data-continue]').getAttribute('href'), '/extreme-diff#play');
    assert.ok(await wall.locator('[data-doors]').isHidden());
    assert.equal(page.asked.filter(key => key === 'GET vip').length, 1);
});

test('free days end in local time, the offer fits and a tap survives reload', {
    ...ready, skip: process.env.PUBLIC_ABS_VIP !== 'on' && !fs.existsSync(path.join(dist, 'vip.html'))
}, async t => {
    for (const width of [320, 375]) {
        const tomorrow = width === 320;
        const user = { ...player({ last: 1, game: paidGame }), allowance: { left: null, days: 1, ends: NOON + (tomorrow ? 3 : 18) * 3600000, now: NOON } };
        const route = api({
            'GET me': () => [200, { user }],
            'GET allowance': () => [200, user.allowance],
            'GET vip': () => [200, { offers: [{ plan: 'month', price: '$1' }, { plan: 'forever', price: '$7.89' }] }]
        });
        const page = await visit({ device: { viewport: { width, height: 667 }, timezoneId: tomorrow ? 'Asia/Tokyo' : 'America/Chicago' },
            script: withExtra({ picks: paidGame.picks, startedAt: null, score: 348, saved: true }), route });
        t.after(() => page.context().close());
        await landed(page);
        const line = page.locator('.xd-actions [data-trial-end]');
        const link = line.locator('a');
        await page.getByText('No limit forever for $7.89', { exact: true }).waitFor();
        const when = 'tomorrow';
        assert.equal((await line.innerText()).replace(/\s+/g, ' '), 'Last day without a limit. From ' + when + ' the daily round and 5 extra rounds a day stay free. No limit forever for $7.89');
        assert.match(await link.getAttribute('href'), /^\/vip\?plan=forever&back=%2Fextreme-diff%23continue-\d+$/);
        assert.doesNotMatch(await text(page, '[data-again]'), /left today|No limit/);
        assert.ok(await line.evaluate(el => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth));
        user.allowance = { left: 4, used: 1, ends: NOON - 12 * 3600000, now: NOON };
        await page.reload();
        await landed(page);
        await line.waitFor();
        assert.match(await line.innerText(), /^Your 3 days are over\. The daily round and 5 extra rounds a day stay free\. 4 left today\. No limit forever/);
        assert.doesNotMatch(await text(page, '[data-again]'), /left today/);
        const target = await link.getAttribute('href');
        await page.route('**/vip?*', request => request.fulfill({ contentType: 'text/html', body: '<title>Shop</title>' }));
        await link.tap();
        await page.waitForURL(url => url.pathname + url.search === target);
        await page.goto(site + '/extreme-diff');
        await landed(page);
        assert.equal(await line.count(), 0);
        assert.match(await text(page, '[data-again]'), /4 left today/);
        user.id = 'p2';
        user.vip = true;
        user.allowance = { left: null };
        const requests = page.asked.filter(key => key === 'GET vip').length;
        await page.reload();
        await landed(page);
        assert.equal(await line.count(), 0);
        assert.equal(page.asked.filter(key => key === 'GET vip').length, requests);
        assert.deepEqual(page.broken, []);
    }
});

test('signed in, an extra round goes to the account by its number, and the sixth says why it pays nothing', ready, async () => {
    const bodies = [];
    const left = (n) => ({ last: 1, streak: 2, game: paidGame, extra: { left: n, played: game.EXTRA.most - n, top: 300 } });
    const paid = { action: 'extreme_round', coins: 50, xp: 40, days: [], rounds: { rounds: [4711], coins: 50, xp: 40 }, levelsGained: [], levelCoins: 0, wallet: 950, progression: { level: 3, xp: 10, xpToNext: 30 }, economy: { ...player().economy, extreme: extreme(left(0)) } };
    const route = async (page) => {
        await api({ 'GET me': () => [200, { user: { ...player(left(1)), allowance: { left: null, used: game.EXTRA.most - 1 } } }], 'POST allowance': n => [200, { accepted: true, left: null, position: game.EXTRA.most - 1 + n }], 'POST extreme': () => [200, paid] })(page);
        page.on('request', (request) => { if (request.url().endsWith('action=extreme')) bodies.push(request.postDataJSON()); });
    };
    const page = await visit({ script: withExtra({ picks: paidGame.picks, startedAt: null, score: 348, saved: true }), route });
    await landed(page);
    assert.equal(await text(page, '[data-again]'), WIN_KEEP ? 'Play 7 more fightsA bear can win the first one' : 'Play 7 more fights+50 BP +40 XP');
    const { picks, animal } = await another(page, 7);
    const results = game.answers(engine, game.models, game.dealExtra(4711, pools, animal));
    const score = game.totalOf(results);
    assert.equal(await sent(page), `EXTREME DIFF: ${score}/700\n${game.squares(results)}\nSame 7 fights for you. Can you beat it?\n${site}/score/${score}?s=4711-${animal}`);
    const start = bodies[0].rounds[0].start;
    assert.match(start, /^extra-4711-[a-f0-9]{24}$/);
    assert.deepEqual(bodies, [{ games: [], rounds: [{ round: 4711, picks, start, animal }] }], 'no score is ever sent');
    assert.deepEqual([await text(page, '[data-pay-lines]'), await text(page, '[data-pay-coins]'), await text(page, '[data-pay-xp]')], ['50Extra round', '50', '40 XP']);
    assert.match(await text(page, '[data-pay-part="levels"]'), /^3\s*Level 310 \/ 30 XP20 XP to level 4: the forest$/);
    assert.deepEqual((await keptRounds(page)).wait, []);
    assert.equal(await text(page, '[data-again]'), 'Play 7 more fights');
    await another(page, 7, 12);
    assert.equal(await text(page, '[data-pay-part="say"]'), 'The first 5 extra rounds a day pay. New ones tomorrow.');
    assert.equal(bodies.length, 1);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('an extra round the server turns down is not sent again', ready, async () => {
    const left = { last: 1, streak: 2, game: paidGame, extra: { left: game.EXTRA.most, played: 0, top: 0 } };
    const page = await visit({ script: withExtra({ picks: paidGame.picks, startedAt: null, score: 348, saved: true }), route: api({ 'GET me': () => [200, { user: player(left) }], 'POST allowance': () => [200, { accepted: true, left: null, position: 1 }], 'POST extreme': () => [400, null] }) });
    await landed(page);
    await another(page, 4);
    assert.equal(page.asked.filter((each) => each === 'POST extreme').length, 1);
    assert.deepEqual((await keptRounds(page)).wait, []);
    assert.equal(await page.locator('[data-pay]').isVisible(), false);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a page brought back by Back follows the cookie, not its own old token', ready, async () => {
    for (const link of ['/about', '/extreme-diff']) {
        let who = { user: player(), token: 'old' };
        const sent = [];
        const page = await visit({ link, route: api({ 'GET me': () => [200, who] }) });
        page.on('request', (request) => { if (request.url().includes('action=me')) sent.push(request.headers().authorization); });
        await page.waitForFunction(() => window.ABS_TOKEN === 'old', null, { timeout: 5000 });
        const back = () => page.evaluate(() => { window.same = true; window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
        // A new password was set on the page after this one.
        who = { user: player(), token: 'new' };
        await back();
        await page.waitForFunction(() => window.ABS_TOKEN === 'new', null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => window.same), true, `${link} stays as it was`);
        // Then the player logged out.
        who = { user: null };
        await back();
        await page.waitForFunction(() => !window.same && window.ABS_AUTH === 'guest', null, { timeout: 5000 });
        assert.deepEqual(sent.filter(Boolean), [], 'the old token is never sent');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a browser that keeps nothing is told so, not that the day needs more animals', ready, async () => {
    const page = await visit({
        script: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }),
        route: api({ 'GET me': () => [200, { user: null }] })
    });
    await play(page);
    for (const slug of PICKS) {
        await phase(page, 'pick');
        await pick(page, game.bySlug.get(slug).n);
        await page.clock.runFor(9000);
        await phase(page, 'verdict');
        await page.locator('[data-next]').tap();
    }
    await page.clock.runFor(1500);
    assert.match(await text(page, '[data-pay-part="say"]'), /can’t be kept/);
    assert.equal(await text(page, '[data-again]'), WIN_KEEP ? 'Play 7 more fightsA bear can win the first one · 1 left today'
        : 'Play 7 more fights1 left today', 'the device allowance is shown without a reward promise');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the opponent speaks above its own picture as the keyboard opens and closes', ready, async () => {
    for (const [day, width, height] of [[1, 320, 568], [2, 390, 844], [3, 430, 932], [4, 375, 667]]) {
        const page = await visit({ now: NOON + (day - 1) * 24 * 60 * MINUTE, device: { viewport: { width, height } } });
        await play(page);
        await page.clock.runFor(1200);
        // Virtual game time does not advance the browser's entrance and
        // pop animations. Wait for those, never the continuous breathing.
        const measure = () => page.evaluate(async () => {
            const pit = document.querySelector('[data-pit]');
            await new Promise((resolve) => {
                const afterLayout = new ResizeObserver(() => { afterLayout.disconnect(); resolve(); });
                afterLayout.observe(pit);
            });
            await Promise.all(pit.getAnimations({ subtree: true })
                .filter((animation) => Number.isFinite(animation.effect.getComputedTiming().endTime))
                .map((animation) => animation.finished.catch(() => {})));
            const box = (selector) => { const { left, right, top, bottom, width } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom, width }; };
            return { typing: document.querySelector('[data-extreme]').classList.contains('typing'), said: document.querySelector('[data-speech]').textContent, words: box('[data-speech]'), animal: box('[data-side="them"] [data-art]'), pit: box('[data-pit]'), tag: box('[data-tag="them"]'), input: box('[data-input]') };
        });
        const check = ({ typing, said, words, animal, pit, tag }, expected) => {
            const why = JSON.stringify({ day, width, typing, said, words, animal, pit, tag });
            assert.equal(typing, expected, why);
            assert.ok(said && words.width && animal.width, why);
            assert.ok(words.left >= pit.left + pit.width / 2 && words.right <= pit.right, why);
            assert.ok(words.top >= Math.max(pit.top, tag.bottom) && words.bottom + 7 <= animal.top, why);
            assert.ok(Math.abs(words.left + words.width / 2 - animal.left - animal.width / 2) < 4, why);
        };
        check(await measure(), true);
        await page.locator('[data-input]').blur();
        await page.clock.runFor(200);
        check(await measure(), false);
        await page.fill('[data-input]', 's');
        await page.clock.runFor(200);
        const preview = await measure();
        check(preview, true);
        await page.clock.runFor(3500);
        assert.deepEqual((await measure()).input, preview.input);
        assert.ok(await page.locator('[data-speech]').isHidden());
        assert.equal(await page.locator('[data-side="them"] .xd-body').evaluate((el) => el.style.scale), '');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a streak that was lost says so before the next game', ready, async () => {
    const days = (list) => `for (const day of ${JSON.stringify(list)}) localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify({ picks: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], startedAt: null, score: 100, saved: true }));`;
    const at = (day) => NOON + (day - 1) * 24 * 60 * MINUTE;
    for (const [played, today, says] of [[[1, 2, 3], 4, 'Day 5: play today for a 4-day streak'], [[1, 2, 3], 6, 'Day 7: your 3-day streak ended. Start a new one'], [[1, 2, 3], 12, 'Day 13: 7 fights, 30 seconds each']]) {
        const page = await visit({ now: at(today), script: days(played) });
        await page.waitForSelector('[data-play]:not([disabled])');
        assert.equal(await text(page, '[data-day]'), says);
        await page.context().close();
    }
});

test('the header on a phone: “Sign up” where nobody ever had an account, “Log in” where somebody had, and a player never reads either', ready, async () => {
    const account = { username: 'TestFox', displayName: 'TestFox', level: 7, xp: 5, xpToNext: 100, battlePoints: 40, economy: null };
    const shown = (page) => page.locator('[data-player-chip]').innerText();
    const context = await browser.newContext(PHONE);
    let answer = null; // how the server answers "who am I"; null: not yet
    const waiting = [];
    await context.route('**/api/auth?action=me*', async (route) => {
        if (!answer) await new Promise((resolve) => waiting.push(resolve));
        await route.fulfill(answer);
    });
    const settle = (next) => { answer = next; waiting.splice(0).forEach((go) => go()); };
    const guest = { status: 401, contentType: 'application/json', body: '{"success":false}' };
    const player = { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: account, token: 't' } }) };

    const page = await context.newPage();
    await page.goto(`${site}/games`);
    assert.equal(await shown(page), 'Sign up', 'before the server answers');
    settle(guest);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    assert.equal(await shown(page), 'Sign up');
    assert.equal(await page.locator('[data-player-chip]').getAttribute('href'), '/signup?returnTo=%2Fgames');

    answer = player;
    await page.goto(`${site}/games`);
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    assert.equal(await shown(page), '7');

    answer = null;
    await page.goto(`${site}/roblox`);
    assert.equal(await shown(page), '?', 'the next page waits for the level');
    settle(player);
    await page.waitForFunction(() => window.ABS_AUTH === 'user');
    assert.equal(await shown(page), '7');

    // Logged out somewhere else: the next page asks, then says it.
    answer = guest;
    await page.goto(`${site}/games`);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    assert.equal(await shown(page), 'Log in');
    answer = null;
    await page.goto(`${site}/roblox`);
    assert.equal(await shown(page), 'Log in', 'and from then on at once');
    assert.match(await page.locator('[data-player-chip]').getAttribute('href'), /^\/login/);
    settle(guest);
    await context.close();
});

test('while the server is down nobody is told to make an account they may already have', ready, async () => {
    for (const [link, selector, words, offer] of [
        ['/extreme-diff', '[data-pay-part="say"]', /safe on this device, but the server isn’t answering/, '[data-pay-part="join"]'],
        ['/rewards', '[data-q-list]', /didn’t load/, '[data-guest]']
    ]) {
        const page = await visit({ link, route: api({}), script: keep({ picks: PICKS, startedAt: null, score: 412 }) });
        for (let second = 0; second < 12; second += 1) await page.clock.runFor(1000);
        await page.waitForFunction(() => window.ABS_UNSURE, null, { timeout: 5000 });
        await page.locator(selector).filter({ hasText: words }).waitFor({ timeout: 5000 });
        assert.equal(await page.locator(offer).isVisible(), false);
        if (link === '/rewards') assert.match(await text(page, '[data-x-go]'), /see your score/i);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

const crowdDay = 2;
const crowdNoon = NOON + 24 * 60 * MINUTE;
const crowdStart = rare => ({
    'GET me': () => [200, { user: null }],
    'GET world': () => [200, { day: crowdDay, finished: rare ? 100 : 9, players: 0, best: null, top: [], mine: null, rare }]
});
const oldMath = hp => hp === 1 ? '1 HP left = 100 points' : `${hp} HP left · 100 − ${hp} = ${game.pointsFor(hp)} pts`;
async function closeWin(page, round) {
    await phase(page, 'pick');
    const [best] = game.closest(engine, game.models[round.arena], round.slug, round.arena, [], 1);
    assert.equal(best.grade, 'extreme');
    await pick(page, game.bySlug.get(best.slug).n);
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    return best.hp;
}

test('only the daily verdict uses the start screen percentage, with Next fight in reach', ready, async () => {
    for (const [n, width, height, locale = 'en-US'] of [
        [0, 320, 568], [9, 390, 700], [40, 700, 390], [41, 390, 700], [undefined, 320, 568], [9, 390, 700, 'es-ES']
    ]) {
        const rare = n === undefined ? undefined : [n, 95, 95, 95, 95, 95, 95];
        const page = await visit({ now: crowdNoon, device: { viewport: { width, height }, locale }, route: api(crowdStart(rare)), script: wonBefore });
        await page.waitForSelector('[data-world] span');
        await play(page);
        const hp = await closeWin(page, game.deal(crowdDay, pools)[0]);
        const expected = locale === 'es-ES' ? `${hp} HP al final · solo el 9% lo logró`
            : n === 0 ? `${hp} HP left · nobody had it so far`
            : n <= 40 ? `${hp} HP left · only ${n}% got this one` : oldMath(hp);
        assert.equal(await text(page, '[data-fight-math]'), expected);
        assert.equal(page.asked.filter(key => key === 'GET world').length, 1);
        const fit = await page.evaluate(async () => {
            await document.fonts.ready;
            const math = document.querySelector('[data-fight-math]');
            const lines = Math.round(math.getBoundingClientRect().height / parseFloat(getComputedStyle(math).lineHeight));
            const button = document.querySelector('[data-next]').getBoundingClientRect();
            const dock = document.querySelector('.dock')?.getBoundingClientRect();
            return { lines, bottom: button.bottom, limit: dock?.height ? Math.min(innerHeight, dock.top) : innerHeight };
        });
        assert.ok(fit.lines <= (width === 320 ? 2 : 1), JSON.stringify(fit));
        assert.ok(fit.bottom > 0 && fit.bottom <= fit.limit, JSON.stringify(fit));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the daily percentage stays out of extra rounds and the calendar', ready, async () => {
    for (const past of [false, true]) {
        const page = await visit({ now: crowdNoon, route: api({
            ...crowdStart(Array(7).fill(9)), 'GET vip': () => [200, { days: [], replays: {} }], 'POST vip': () => [200, {}],
            // Past days stand under the score of whoever can play them.
            ...(past && { 'GET me': () => [200, { user: { ...player(), vip: true } }] })
        }) });
        await page.waitForSelector('[data-world] span');
        // A second tab finished while the start screen was up. The start percentages are still in memory.
        const picks = game.answers(engine, game.models, game.deal(crowdDay, pools)).map(answer => answer.slug);
        await page.evaluate(picks => localStorage.setItem('abs-extreme-diff-2', JSON.stringify({ picks })), picks);
        await play(page);
        await phase(page, 'over');
        if (past && !await page.locator('[data-days]').count()) { await page.context().close(); continue; } // a build without VIP
        if (past) {
            await page.locator('[data-days]').tap();
            await page.locator('[data-calendar] li button').first().tap();
        } else await page.locator('[data-again]').tap();
        await phase(page, 'pick');
        const slug = await page.locator('[data-side="them"] [data-art]').getAttribute('data-slug');
        const arena = await page.locator('[data-extreme]').getAttribute('data-arena');
        const hp = await closeWin(page, { slug, arena });
        assert.equal(await text(page, '[data-fight-math]'), oldMath(hp));
        if (past) {
            assert.equal(await page.locator('[data-stamp] small').count(), 0);
            await page.locator('[data-next]').tap();
            await idle(page, 6);
            await phase(page, 'over');
            assert.ok(await page.locator('[data-strip]').isVisible());
            assert.ok(await page.locator('[data-sum]').isVisible());
            assert.equal(await page.locator('[data-kept]:visible,[data-kept-line]:visible,[data-gold]:visible').count(), 0);
        }
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('late daily recap counts fit the original seven rows, including a skip, and name only the closest rare winner', ready, async () => {
    const answers = game.answers(engine, game.models, game.deal(crowdDay, pools));
    const picks = answers.map(({ slug }, i) => i === 6 ? null : slug);
    const rare = [9, 25, 26, 40, 41, 100, 0];
    const winner = game.bySlug.get(picks[1]).n;
    assert.ok(answers[0].hp > answers[1].hp);
    for (const [width, height, others, expected] of [
        [320, 568, 0, `Only you sent the ${winner} today.`],
        [390, 700, 1, `Only one other person sent the ${winner} today.`],
        [1366, 768, 2, `Only 2 other people sent the ${winner} today.`],
        [390, 700, 3, '']
    ]) for (const known of [true, false]) {
        let release;
        const wait = new Promise(resolve => { release = resolve; });
        const script = `localStorage.setItem('abs-extreme-diff-2', JSON.stringify({ picks: ${JSON.stringify(picks)} }));`;
        const page = await visit({ now: crowdNoon, script, device: { viewport: { width, height } }, route: async page => {
            await api(crowdStart())(page);
            await page.route('**/api/**', async route => {
                if (route.request().method() !== 'POST' || new URL(route.request().url()).searchParams.get('action') !== 'world') return route.fallback();
                await wait;
                const crowd = known ? { rare, same: [others, others, 4, 5, 6, 7, null] } : undefined;
                const mine = { place: 1, score: 500, below: 0, guest: true };
                return route.fulfill({ json: { success: true, data: { day: crowdDay, finished: known ? 100 : 9, players: 0, top: [], mine, crowd } } });
            });
        } });
        await phase(page, 'over');
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const sizes = () => page.locator('[data-rows] li').evaluateAll(rows => rows.map(row => row.offsetHeight));
        const before = await sizes();
        assert.equal(before.length, 7);
        const notes = page.locator('[data-rows] .xd-pair small');
        assert.equal(await notes.count(), 0);
        release();
        await page.waitForSelector('[data-place] b');
        assert.deepEqual(await sizes(), before);
        assert.deepEqual(await notes.allTextContents(), known ? rare.map(n => `${n}% got it`) : []);
        if (known) {
            assert.equal(await text(page, '[data-rows] li:first-child .visually-hidden'), '9% of players got an extreme diff here');
            assert.deepEqual(await notes.evaluateAll(lines => lines.map(line => line.classList.contains('xd-gold'))), [true, true, false, false, false, false, false]);
            assert.ok(await notes.evaluateAll(lines => lines.every(line => getComputedStyle(line).fontSize === '13px' && line.scrollWidth <= line.clientWidth)));
        }
        assert.deepEqual(await page.locator('[data-unique-pick]').allTextContents(), known && expected ? [expected] : []);
        if (known && expected) assert.equal(await page.locator('[data-pinned] + [data-unique-pick] + p + [data-rows]').count(), 1, 'under the pinned comment, over the rows');
        assert.ok(await page.locator('[data-rows]').evaluate(rows => rows.scrollWidth <= rows.clientWidth));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the place among everybody who finished today, and the ten best', ready, async () => {
    const day = 2;
    const now = NOON + 24 * 60 * MINUTE;
    const kept = `if (!sessionStorage.getItem('kept')) { sessionStorage.setItem('kept', 1); localStorage.setItem('abs-extreme-diff-${day}', JSON.stringify({ picks: ${JSON.stringify(PICKS)} })); }`;
    const row = (place, score, more) => ({ place, score, name: null, username: null, animal: null, you: false, ...more });
    const guest = { 'GET me': () => [200, { user: null }] };

    // Before playing: how many, the score to beat, and who has it.
    const before = await visit({ now, route: api({ ...guest, 'GET world': () => [200, { day, next: 5, finished: 4, players: 2, best: 455, mine: null, top: [row(1, 455, { name: '<b>Moss</b>', username: 'Moss' }), row(2, 300, { name: 'Otter', username: 'Otter' })] }] }) });
    await before.waitForFunction(() => /finished today/.test(document.querySelector('[data-world]').textContent), null, { timeout: 5000 });
    assert.match(await text(before, '[data-world]'), /^4 people on the site have finished today\.The score to beat is 455\./);
    await before.locator('[data-best-open]').tap();
    assert.deepEqual(await before.locator('[data-best-all] b').allInnerTexts(), ['<b>Moss</b>', 'Otter'], 'a name is only ever text');
    assert.match(await text(before, '[data-best-next]'), /Player 5 is next/, 'what the number tags are');
    await before.locator('[data-best-sheet] [data-close]').tap();
    assert.deepEqual(before.broken, []);
    await before.context().close();

    // After the last fight, and again later that day.
    const bodies = [];
    const page = await visit({ now, script: kept, route: api({ ...guest, 'POST world': (nth) => [200, { day, next: 5, finished: 31, players: 11, best: 700, mine: { place: nth === 1 ? 9 : 12, score: 348, below: 3, staff: false, guest: true }, top: [row(1, 700, { name: 'Moss', username: 'Moss' }), row(nth === 1 ? 9 : 12, 348, { you: true })] }] }) });
    page.on('request', (request) => { if (request.method() === 'POST' && /action=world/.test(request.url())) bodies.push(request.postDataJSON()); });
    await phase(page, 'over');
    await page.waitForFunction(() => /is yours/i.test(document.querySelector('[data-place]').textContent), null, { timeout: 5000 });
    assert.equal(await text(page, '[data-place]'), '9th place is yoursMake a free account to get on the list.');
    assert.equal(await page.locator('[data-place] a').getAttribute('href'), '/signup?returnTo=%2Fextreme-diff');
    const shared = await sent(page);
    assert.match(shared, /day 3: (\d+)\/700[\s\S]*\/score\/\1\?d=3$/);
    assert.match(shared, /^Good for 9th on today’s Animal Battle Stats leaderboard\nEXTREME DIFF day 3/);
    assert.match(await page.locator('[data-best-rows] .is-me').innerText(), /You, no name yet\s+Sign up/i, 'a guest sees their place on the list, and how to take it');
    const share = await page.locator('[data-share]').boundingBox();
    assert.ok(share.y + share.height < page.viewportSize().height, 'the share button is still on the first screen');
    await page.reload();
    await phase(page, 'over');
    await page.waitForFunction(() => /12th/.test(document.querySelector('[data-place]').textContent), null, { timeout: 5000 });
    assert.equal(await text(page, '[data-place]'), '12th place is yoursMake a free account to get on the list.');
    assert.equal(new Set(bodies.map(({ token }) => token)).size, 1, 'a reload is the same person');
    assert.deepEqual(Object.keys(bodies[0]).sort(), ['day', 'picks', 'token'], 'no score is ever sent');
    assert.match(bodies[0].token, /^[0-9a-f]{32}$/);

    // Seven more fights count for nothing.
    await page.locator('[data-again]').tap();
    await phase(page, 'pick');
    await idle(page, 7);
    await phase(page, 'over');
    assert.equal(await page.locator('[data-place]').isVisible(), false);
    assert.equal(page.asked.filter((each) => each === 'POST world').length, 2);
    assert.deepEqual(page.broken, []);
    await page.context().close();

    // While the server is down, and before the first day that was counted whole, the screens are what they were.
    for (const [on, answers] of [[now, guest], [NOON, { ...guest, 'GET world': () => [200, { day: 1, finished: 1, players: 1, best: 1, top: [], mine: null }], 'POST world': () => [200, { day: 1, finished: 1, players: 0, best: null, mine: { place: 1, score: 348, below: 0, staff: false, guest: true }, top: [] }] }]]) {
        const quiet = await visit({ now: on, script: kept.replace(`diff-${day}`, `diff-${on === now ? day : 1}`), route: api(answers) });
        await phase(quiet, 'over');
        await quiet.waitForTimeout(400);
        assert.equal(await quiet.locator('[data-place]').isVisible(), false);
        assert.equal(await quiet.locator('[data-best]').isVisible(), false);
        assert.match(await sent(quiet), /^EXTREME DIFF day/);
        assert.deepEqual(quiet.broken, []);
        await quiet.context().close();
    }
});

test('one of the first hundred: what a guest would get, and the number landing once', ready, async () => {
    const world = (next, top = [], guest = false) => [200, { day: 2, finished: 9, players: 8, best: 455, mine: { place: 2, score: 348, below: 6, staff: false, guest }, top, next }];
    const now = NOON + 24 * 60 * MINUTE;
    const kept = `if (!sessionStorage.getItem('kept')) { sessionStorage.setItem('kept', 1); localStorage.setItem('abs-extreme-diff-2', JSON.stringify({ picks: ${JSON.stringify(PICKS)} })); }`;
    for (const [next, said] of [[5, /^5You’d be Player 5Make a free account to keep it and start your streak\. Only the first 100 people get a number\.$/], [null, /^Make a free account to keep it and start your streak\.$/]]) {
        const page = await visit({ now, script: kept, route: api({ 'GET me': () => [200, { user: null }], 'POST world': () => world(next, [], true) }) });
        await phase(page, 'over');
        await page.waitForFunction(() => /is yours/i.test(document.querySelector('[data-place]').textContent), null, { timeout: 5000 });
        await page.clock.runFor(2500);
        assert.match((await page.locator('[data-join-why]').innerText()).replace(/\s*\n\s*/g, '').replace(/^Player/i, ''), said);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }

    const paid = { day: 2, picks: PICKS, score: 348, coins: 548, xp: 135, streak: 1, shielded: false, lines: [{ key: 'finish', coins: 200, xp: 100 }, { key: 'score', coins: 348, xp: 35 }] };
    const saved = extreme({ day: 2, last: 2, streak: 1, game: paid });
    const answer = { action: 'extreme_diff', coins: 548, xp: 135, days: [paid], levelsGained: [], progression: { level: 3, xp: 5, xpToNext: 15 }, wallet: 1548, economy: { ...player().economy, extreme: saved }, number: 37 };
    const page = await visit({ now, script: kept, route: api({
        'GET me': (nth) => [200, { user: player(nth === 1 ? { day: 2, last: null, streak: 0, game: null } : saved) }],
        'POST extreme': () => [200, answer],
        'POST world': () => world(38, [{ place: 1, score: 455, name: 'Moss', username: 'Moss', animal: null, number: 4, you: false }, { place: 2, score: 348, name: 'Me', username: 'Me', animal: null, number: null, you: true }])
    }) });
    await phase(page, 'over');
    for (let turn = 0; turn < 12; turn += 1) { await page.clock.runFor(500); await page.waitForTimeout(40); }
    assert.match(await text(page, '[data-pay-part="number"]'), /37You’re Player 37One of the first 100 to finish with an account\. It’s yours for good\.$/);
    assert.equal(await page.locator('[data-pay-part="number"]').evaluate((node) => getComputedStyle(node).visibility), 'visible');
    assert.deepEqual(await page.locator('[data-best-rows] .p-tag').evaluateAll((tags) => tags.map((tag) => tag.getAttribute('aria-label'))), ['Player 4', 'Player 37'], 'their own row has it too, though the list came first');
    await page.reload();
    await phase(page, 'over');
    await page.clock.runFor(2500);
    assert.equal(await page.locator('[data-pay-part="number"]').isVisible(), false, 'it is said once');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a guest is not promised a streak that is on an account already', ready, async () => {
    const script = `if (!sessionStorage.getItem('kept')) { sessionStorage.setItem('kept', 1); for (const [day, saved] of [[1, true], [2, false]]) localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify({ picks: ${JSON.stringify(PICKS)}, saved })); }`;
    const page = await visit({ now: NOON + 24 * 60 * MINUTE, script, route: api({ 'GET me': () => [200, { user: null }] }) });
    await phase(page, 'over');
    for (let turn = 0; turn < 12; turn += 1) { await page.clock.runFor(500); await page.waitForTimeout(40); }
    assert.match(await text(page, '[data-join-why]'), /^Make a free account to keep it and start your streak\. An account you already have takes today’s and yesterday’s scores\.$/);
    assert.doesNotMatch(await text(page, '[data-pay-lines]'), /days in a row/);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a game the account has already is marked here too, though the answer got lost', ready, async () => {
    const page = await visit({ script: keep({ picks: paidGame.picks }), route: api({ 'GET me': () => [200, { user: player({ day: 1, last: 1, streak: 2, game: paidGame }) }] }) });
    await phase(page, 'over');
    await page.clock.runFor(2500);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-extreme-diff-1')).saved === true, null, { timeout: 5000, polling: 100 });
    assert.equal(page.asked.includes('POST extreme'), false, 'and it is not sent again');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a score still counting up gives way to the game on the account', ready, async () => {
    let answer;
    const held = new Promise((resolve) => { answer = resolve; });
    const page = await visit({ script: keep({ picks: PICKS.slice(0, 6) }), route: async (tab) => {
        await api({})(tab);
        await tab.route(/action=me$/, async (route) => { await held; await route.fulfill({ json: { success: true, data: { user: player({ day: 1, last: 1, streak: 2, game: paidGame }) } } }).catch(() => {}); });
    } });
    await play(page);
    await phase(page, 'pick');
    await pick(page, game.bySlug.get(PICKS[6]).n);
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    await page.locator('[data-next]').evaluate((button) => button.click());
    await phase(page, 'over');
    await page.clock.runFor(200);
    const answered = page.waitForResponse(/action=me$/);
    answer();
    await answered;
    await page.waitForTimeout(300);
    await page.clock.runFor(1500);
    const shown = await text(page, '[data-total]');
    assert.equal(page.asked.filter((each) => each === 'POST world').length, 1, 'only the game that counts goes to the world list');
    await page.reload();
    await phase(page, 'over');
    await page.clock.runFor(2500);
    assert.equal(shown, await text(page, '[data-total]'), 'the big number is the score of the game under it');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const TIKTOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 musical_ly_37.0.0 BytedanceWebview/d8a21c6';
const guest = api({ 'GET me': () => [200, { user: null }] });
// Today's game is finished. `kept`: what an earlier tap on the reminder left behind.
const finishedWith = (kept) => `${keep({ picks: PICKS })}${kept ? ` if (!localStorage.getItem('abs:remind')) localStorage.setItem('abs:remind', ${JSON.stringify(JSON.stringify(kept))});` : ''}`;
const reminded = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('abs:remind')));

// A browser without notifications, like Safari on an iPhone and what's inside most apps.
const SILENT = 'delete window.PushManager;';

const installEvent = (page, outcome) => page.evaluate(answer => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.prompts = 0;
    e.prompt = async () => {
        window.prompts++;
        if (answer === 'error') throw new Error('No install dialog');
    };
    e.userChoice = Promise.resolve({ outcome: answer });
    window.dispatchEvent(e);
    return e.defaultPrevented;
}, outcome);

test('the score keeps only a one-line countdown, even with an install event and notifications available', ready, async () => {
    for (const [userAgent, lang, setup] of [[ANDROID, 'de', NOTIFIES('granted')], [IPHONE, 'fr', SILENT], [TIKTOK, 'en', SILENT]]) {
        const page = await visit({ device: { userAgent, viewport: { width: 320, height: 568 } },
            link: '/extreme-diff?from=home&lang=' + lang + '#keep', script: finishedWith() + setup, route: guest });
        await phase(page, 'over');
        await installEvent(page, 'accepted');
        await page.clock.runFor(2500);
        await page.locator('.xd-result [data-countdown]').waitFor();
        assert.equal(page.url(), site + '/extreme-diff?lang=' + lang + '#keep');
        assert.equal(await page.locator('[data-remind] .btn:visible, [data-remind-new]').count(), 0);
        assert.equal(await page.evaluate(() => window.prompts), 0);
        assert.ok(await page.locator('[data-countdown]').evaluate(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getClientRects().length === 1 && node.parentElement.offsetHeight === node.offsetHeight &&
                node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
        }));
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the buttons under the score fit into their half of a tablet and a computer, the way to an account as well', ready, async () => {
    for (const [language, used] of [['en'], ['ru'], ['pl'], ['en', true], ['ru', true], ['pl', true]]) {
        const spent = ` localStorage.setItem('abs-extreme-rounds', '{"starts":{"day":1,"starts":["extra-1-a"]}}');`;
        const page = await visit({ link: `/extreme-diff?lang=${language}`, device: { viewport: { width: 768, height: 954 } }, script: finishedWith() + (used ? spent : ''), route: guest });
        await phase(page, 'over');
        await page.locator(used ? '[data-limit-offer]' : '[data-again]').waitFor();
        await page.waitForFunction(() => document.fonts.status === 'loaded');
        for (const width of [768, 820, 1000, 1366]) {
            await page.setViewportSize({ width, height: 954 });
            const [box, ...buttons] = await page.locator('.xd-actions').evaluate((node) => [node.parentElement, ...[...node.querySelectorAll('.btn')].filter((one) => one.offsetWidth)].map((one) => { const { left, right } = one.getBoundingClientRect(); return { left, right }; }));
            assert.ok(buttons.length >= 2);
            for (const { left, right } of buttons) assert.ok(left >= box.left - 1 && right <= box.right + 1, `${language}, ${width} px: ${left} to ${right} in ${box.left} to ${box.right}`);
        }
        await page.context().close();
    }
});

// The free extra round of the day is used up. Extreme Diff asks nobody about a reminder there, One Ton still does.
const atLimit = kept => finishedWith(kept) + `localStorage.setItem('abs-extreme-rounds', '{"starts":{"day":1,"starts":["extra-1-a"]}}');
    localStorage.setItem('abs-one-ton', '{"runs":{"day-1":{"key":1,"n":0,"picks":["african-lion"],"stopped":true,"finished":true}}}');`;
const tonAsks = async page => {
    await page.locator('.ton [data-limit]').waitFor();
    if (await page.locator('[data-wait]').count()) await page.locator('.ton [data-free-round]').waitFor();
    await page.clock.runFor(2500);
};

test('the reminder without notifications: a calendar file on an iPhone, Google’s link elsewhere, nothing inside TikTok', ready, async () => {
    for (const [phone, userAgent, language, href, label] of [
        ['iPhone', IPHONE, 'en', /^\/api\/extreme-diff\.ics\?at=\d{8}T\d\d[03]000&lang=en$/, 'Remind me'],
        ['iPhone in German', IPHONE, 'de', /&lang=de$/, 'Erinnere mich'],
        ['Android', ANDROID, 'en', /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&.*recur=RRULE%3AFREQ%3DDAILY/, 'Remind me'],
        ['TikTok', TIKTOK, 'en', null]
    ]) {
        const page = await visit({ link: `/one-ton?lang=${language}`, device: { userAgent }, script: atLimit() + SILENT, route: async (tab) => { await guest(tab); await tab.route(/extreme-diff\.ics/, (route) => route.continue()); } });
        await tonAsks(page);
        const link = page.locator('[data-remind-calendar]');
        assert.equal(await link.isVisible(), Boolean(href), phone);
        assert.equal(await page.locator('[data-remind-tap]').isVisible(), false);
        if (href) {
            // Only the doors bring the other languages along to One Ton.
            assert.equal(await text(page, '[data-remind-calendar]'), await page.locator('[data-wait]').count() ? label : 'Remind me every day');
            assert.match(await link.getAttribute('href'), href);
            assert.ok(await link.evaluate(node => node.closest('[data-limit]') && node.getBoundingClientRect().height >= 40));
        }
        if (phone === 'iPhone') {
            const [file] = await Promise.all([page.waitForEvent('download'), link.evaluate(button => button.click())]);
            await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs:remind'))?.day === 1);
            assert.equal(file.suggestedFilename(), 'extreme-diff.ics');
            assert.ok(await page.locator('.ton [data-end]').isVisible(), 'the score is still there');
            assert.deepEqual(await reminded(page), { day: 1 });
        }
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the reminder is not offered to somebody who has it, and its link leaves no trace in the address', ready, async () => {
    for (const [who, kept, link, shown] of [
        ['tapped it a moment ago', { day: 1 }, '/one-ton', true],
        ['tapped it yesterday', { day: 0 }, '/one-ton', false],
        ['tapped it a week ago, and it never opened the game', { day: -6 }, '/one-ton', true],
        ['has it', { day: -6, used: true }, '/one-ton', false],
        ['comes from it', null, '/extreme-diff?from=calendar&lang=en', false]
    ]) {
        const page = await visit({ link, script: atLimit(kept) + SILENT, route: guest });
        if (!kept) {
            await phase(page, 'over');
            assert.equal(new URL(page.url()).search, '?lang=en');
            assert.deepEqual(await reminded(page), { day: 1, used: true });
            await page.goto(site + '/one-ton');
        }
        await tonAsks(page);
        assert.equal(await page.locator('[data-remind-calendar]').isVisible(), shown, who);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

// Notifications without a push service: what the browser would answer is said here, and what the page asks for is kept in `asked`.
const NOTIFIES = (answer, { silent = false } = {}) => `
    window.asked = { said: 0, on: JSON.parse(sessionStorage.getItem('on') || 'false') };
    const box = { endpoint: 'https://fcm.googleapis.com/fcm/send/me', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } }; },
        async unsubscribe() { asked.on = false; sessionStorage.setItem('on', 'false'); return true; } };
    window.PushManager = function PushManager() {};
    window.Notification = { permission: sessionStorage.getItem('may') || 'default', requestPermission() {
        asked.said += 1;
        if (${silent}) return new Promise(() => {});
        this.permission = '${answer}'; sessionStorage.setItem('may', '${answer}'); return Promise.resolve('${answer}');
    } };
    const pushManager = { getSubscription: async () => (asked.on ? box : null),
        async subscribe(how) { asked.key = [...how.applicationServerKey]; asked.all = how.userVisibleOnly; asked.on = true; sessionStorage.setItem('on', 'true'); return box; } };
    const worker = { pushManager };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(worker), register: async (file) => { asked.file = file; return worker; }, getRegistration: async () => (asked.on ? worker : undefined) } });`;
const reminds = (posts, status = 200) => async (tab) => {
    await guest(tab);
    await tab.route('**/api/remind', (route) => {
        if (route.request().method() === 'GET') return route.fulfill({ json: { key: 'BAEC' } });
        posts.push(route.request().postDataJSON());
        return route.fulfill({ status, json: {} });
    });
};

test('at twelve only a calendar is offered', ready, async () => {
    const posts = [];
    const page = await visit({ link: '/one-ton?lang=en', script: atLimit() + NOTIFIES('granted'), route: reminds(posts) });
    await tonAsks(page);
    await page.locator('[data-remind-tap]').tap();
    await page.fill('[data-visit] input', '12');
    await page.click('[data-visit] button');
    assert.equal(await text(page, '[data-remind-calendar]'), 'Put it in my calendar');
    assert.equal(await page.evaluate(() => window.asked.said), 0);
    assert.equal(posts.length, 0);
    await page.context().close();
});

test('the reminder as a notification: a question, a time, and off again', ready, async () => {
    const posts = [];
    const page = await visit({ link: '/one-ton?lang=en', script: atLimit() + NOTIFIES('granted'), route: reminds(posts) });
    await tonAsks(page);
    const [tap, calendar] = ['tap', 'calendar'].map((name) => page.locator(`[data-remind-${name}]`));
    assert.equal(await tap.isVisible(), true);
    assert.equal(await calendar.isVisible(), false);
    assert.equal(await page.evaluate(() => window.asked.said), 0, 'nobody is asked before they tap');
    assert.ok(await tap.evaluate(node => node.closest('[data-limit]') && node.getBoundingClientRect().height >= 40));
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/remind-button.png` });
    await tap.evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('[data-visit] input')?.offsetWidth);
    assert.equal(await page.evaluate(() => window.asked.said), 0);
    await page.fill('[data-visit] input', '13');
    await page.locator('[data-visit] button').evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('[data-remind-on] button')?.offsetWidth);
    assert.ok(await page.locator('[data-remind-on] button').isVisible());
    assert.deepEqual(await page.evaluate(() => [window.asked.said, window.asked.key, window.asked.all, window.asked.file]), [1, [4, 1, 2], true, '/sw.js']);
    assert.equal(await page.locator('[data-visit]:visible').count(), 0);
    const { at, day, told } = await reminded(page);
    assert.match(at, /^(16:00|\d\d:[03]0)$/);
    assert.deepEqual([day, told], [undefined, '1.1']);
    assert.equal(posts.length, 1);
    const { at: next, ...rest } = posts[0];
    assert.deepEqual(rest, { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/me', keys: { p256dh: 'p', auth: 'a' } }, lang: 'en', day: 1, streak: 1 });
    const [now, clock] = await page.evaluate((when) => [Date.now(), new Date(when).toTimeString().slice(0, 5)], next);
    assert.equal(clock, at);
    assert.ok(next > now && next <= now + 86400000);
    assert.match(await text(page, '[data-remind-on] span'), /^We’ll remind you every day at \d{1,2}:[03]0\s[AP]M\.$/);
    assert.equal(await tap.isVisible() || await calendar.isVisible(), false);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/remind-on.png` });
    // Still on after a reload, and the same day isn't passed on twice.
    await page.reload();
    await tonAsks(page);
    await page.waitForSelector('[data-remind-on] button');
    assert.equal(posts.length, 1);
    await page.locator('[data-remind-on] button').tap();
    await page.waitForFunction(() => !window.asked.on);
    assert.deepEqual(posts.slice(1), [{ off: 'https://fcm.googleapis.com/fcm/send/me' }]);
    assert.equal(await tap.isVisible(), true);
    assert.deepEqual(await reminded(page), {});
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the reminder after a no, a question nobody sees and a service that is down: the calendar', ready, async () => {
    for (const [what, script, status, label] of [
        ['no', NOTIFIES('denied'), 200, 'Put it in my calendar'],
        ['the question is hidden behind an icon', NOTIFIES('granted', { silent: true }), 200, 'Put it in my calendar'],
        ['our service is down', NOTIFIES('granted'), 503, 'Put it in my calendar']
    ]) {
        const posts = [];
        const page = await visit({ link: '/one-ton?lang=en', script: atLimit() + script, route: reminds(posts, status) });
        await tonAsks(page);
        await page.locator('[data-remind-tap]').tap();
        await page.fill('[data-visit] input', '13');
        await page.click('[data-visit] button');
        await page.clock.runFor(9000);
        await page.waitForSelector('[data-remind-calendar]:not([hidden])');
        assert.equal(await text(page, '[data-remind-calendar]'), label, what);
        assert.equal(await page.locator('[data-remind-tap]').isVisible(), false, what);
        assert.equal(await text(page, '[data-remind-on]'), '', what);
        assert.equal((await reminded(page) || {}).at, undefined, what);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('whoever has the reminder on reads so where Extreme Diff’s free rounds end, and after turning it off nobody asks again', ready, async () => {
    const posts = [];
    const on = "sessionStorage.getItem('may') || (sessionStorage.setItem('may', 'granted'), sessionStorage.setItem('on', 'true'));";
    const page = await visit({ link: '/extreme-diff?lang=en', script: atLimit({ at: '18:30', told: '1.1' }) + on + NOTIFIES('granted'), route: reminds(posts) });
    await phase(page, 'over');
    await page.clock.runFor(2500);
    const line = page.locator('[data-limit] [data-remind-on]');
    await line.locator('button').waitFor();
    assert.match(await line.innerText(), /^We’ll remind you every day at 6:30\sPM\.\s+Turn it off$/);
    await line.locator('button').evaluate(button => button.click());
    await page.waitForFunction(() => !window.asked.on);
    assert.deepEqual(posts, [{ off: 'https://fcm.googleapis.com/fcm/send/me' }]);
    assert.deepEqual(await reminded(page), {});
    assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the reminder goes on by itself: a new finished day is passed on once, and switched off in the browser is off', ready, async () => {
    for (const [what, there, told, count] of [['on', 'true', '0.1', 1], ['switched off in the browser', 'false', '0.1', 0], ['told already, with the longer streak of their account', 'true', '1.5', 0]]) {
        const posts = [];
        const before = `sessionStorage.getItem('may') || (sessionStorage.setItem('may', 'granted'), sessionStorage.setItem('on', '${there}'));`;
        const page = await visit({ link: '/extreme-diff?lang=en', script: finishedWith({ at: '18:30', told }) + before + NOTIFIES('granted'), route: reminds(posts) });
        await phase(page, 'over');
        await page.clock.runFor(2500);
        const on = there === 'true';
        if (count) await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs:remind')).told === '1.1');
        else if (on) await page.waitForSelector('[data-remind-on] button');
        else await page.waitForFunction(() => !JSON.parse(localStorage.getItem('abs:remind')).at);
        assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
        assert.equal(posts.length, count, what);
        if (count) assert.deepEqual([posts[0].day, posts[0].streak], [1, 1]);
        assert.deepEqual(await reminded(page), on ? { at: '18:30', told: count ? '1.1' : told } : {}, what);
        assert.equal(await page.locator('[data-remind-on] button').count(), Number(on), what);
        assert.equal(await page.evaluate(() => window.asked.said), 0, 'it never asks by itself');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('the warm-up: after a fight on Versus somebody new taps who meets the winner, that fight plays at once, and then come today’s seven', ready, async () => {
    const page = await visit({ link: '/compare', route: guest, script: SEEN });
    await page.locator('[data-fight]').evaluate((button) => button.click());
    const card = page.locator('[data-next-three]');
    await card.filter({ hasText: /Who barely beats/, visible: true }).waitFor({ timeout: 60000 });
    const winner = await page.evaluate(() => document.querySelector('.fighter.winner').textContent.match(/African Lion|Siberian Tiger/i)[0].toLowerCase().replace(' ', '-'));
    assert.equal((await card.locator('.wb-q').textContent()).toLowerCase(), `who barely beats a${winner[0] === 'a' ? 'n' : ''} ${winner.replace('-', ' ')}?`, 'it is about the animal that won');
    assert.equal(await page.locator('[data-next-daily]').isVisible(), false);
    const link = card.locator('a').nth(1);
    const [, foe, mine] = (await link.getAttribute('href')).match(/^\/extreme-diff#([a-z-]+)\/([a-z-]+)$/);
    assert.equal(foe, winner);
    await link.tap();
    await phase(page, 'verdict');
    assert.deepEqual(await page.evaluate(() => [...window.seen]), [], 'neither on the way to the fight');
    const fought = game.fight(engine, game.models.land.get(mine), game.models.land.get(foe), 'land');
    const line = fought.end === 'draw' ? 'Both hit the floor. Nobody wins' : fought.end === 'win'
        ? `${game.bySlug.get(mine).n} won` : `${game.bySlug.get(foe).n} won with ${fought.hp} HP left`;
    assert.ok((await text(page, '[data-line]')).includes(line), line);
    assert.deepEqual(await save(page, 1), { picks: [], startedAt: null }, 'nothing counts yet');
    assert.equal(await text(page, '[data-next]'), 'Play today’s 7 fights');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the warm-up: whoever types an animal has all the time in the world, until the first letter', ready, async () => {
    const winner = 'siberian-tiger';
    const page = await visit({ link: `/extreme-diff#${winner}`, route: guest });
    await phase(page, 'pick');
    assert.equal((await text(page, '[data-ask]')).toLowerCase(), `who barely beats a${winner[0] === 'a' ? 'n' : ''} ${winner.replace('-', ' ')}?`);
    assert.equal(await page.locator('[data-warm]').isVisible(), true);
    assert.equal(await page.locator('.xd-pips, .xd-score').filter({ visible: true }).count(), 0);
    await page.clock.fastForward(45000);
    await page.clock.runFor(1000);
    assert.equal(await text(page, '[data-clock] b'), '30', 'nobody has typed yet');
    await page.fill('[data-input]', 'po');
    await page.clock.runFor(3500);
    assert.ok(Number(await text(page, '[data-clock] b')) < 30, 'now it runs');
    await pick(page, 'polar bear');
    await phase(page, 'verdict');
    assert.deepEqual(await save(page, 1), { picks: [], startedAt: null }, 'nothing counts yet');
    assert.equal(await text(page, '[data-next]'), 'Play today’s 7 fights');
    await page.locator('[data-next]').tap();
    await phase(page, 'pick');
    const [first] = game.deal(1, pools);
    assert.ok((await text(page, '[data-ask]')).includes(game.bySlug.get(first.slug).n), 'today’s first opponent');
    assert.equal(await page.locator('[data-warm]').isVisible(), false);
    assert.equal(await page.locator('.xd-pips').isVisible(), true);
    assert.equal(new URL(page.url()).hash, '', 'a reload stays in today’s game');
    const saved = await save(page, 1);
    assert.deepEqual(saved.picks, []);
    assert.ok(saved.startedAt > 0, 'its clock runs');
    assert.deepEqual(page.broken, []);

    // Whoever knows the game is asked about today's own fight.
    await page.goto(`${site}/compare`);
    await page.locator('[data-fight]').evaluate((button) => button.click());
    const tile = page.locator('[data-next-daily]');
    await tile.filter({ hasText: /Who barely beats/, visible: true }).waitFor({ timeout: 60000 });
    assert.equal(await page.locator('[data-next-three]').isVisible(), false);
    assert.equal(await tile.getAttribute('href'), '/extreme-diff');
    assert.ok((await tile.innerText()).includes(game.bySlug.get(first.slug).n));
    await page.context().close();
});

test('the warm-up: the link works with another name, halfway through the day and after it, and never gives an answer away', ready, async () => {
    const gorilla = async (options) => {
        const page = await visit({ link: '/extreme-diff#silverback', route: guest, ...options });
        await phase(page, 'pick');
        assert.equal(await text(page, '[data-ask]'), 'Who barely beats a Gorilla?');
        await pick(page, 'polar bear');
        await phase(page, 'verdict');
        return page;
    };
    const halfway = await gorilla({ script: keep({ picks: PICKS.slice(0, 3) }) });
    assert.equal(await text(halfway, '[data-next]'), 'Keep going: fight 4');
    await halfway.locator('[data-next]').tap();
    await phase(halfway, 'pick');
    assert.equal((await save(halfway, 1)).picks.length, 3);
    assert.ok((await text(halfway, '[data-ask]')).includes(game.bySlug.get(game.deal(1, pools)[3].slug).n));
    await halfway.context().close();

    const done = await gorilla({ script: keep({ picks: PICKS }) });
    assert.equal(await text(done, '[data-next]'), 'Next fight', 'an extra round for whoever has played today');
    await done.locator('[data-next]').tap();
    await phase(done, 'pick');
    assert.equal(await done.locator('.xd-pips li[class*="g-"]').count(), 1);
    assert.equal((await save(done, 1)).picks.length, 7);
    await done.context().close();

    for (const name of [game.deal(1, pools)[2].slug, game.deal(2, pools)[0].slug, 'african-elephant', 'nobody', '%F0%9F', 'nobody/gorilla']) {
        const page = await visit({ link: `/extreme-diff#${name}`, route: guest });
        await page.waitForSelector('[data-play]:not([disabled])');
        assert.equal(await page.evaluate(() => document.querySelector('[data-extreme]').dataset.phase), 'intro', name);
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('Rewards and the home card never say fight 8 of 7', ready, async () => {
    const none = [null, null, null, null, null];
    for (const [who, kept, go, note] of [
        ['somebody else’s game', { picks: PICKS, score: 412, saved: true }, /play today’s 7 fights/i, /2 days in a row/],
        ['too few animals', { picks: [...PICKS.slice(0, 2), ...none], score: 90 }, /see your score/i, /name an animal nobody else thinks of/i],
        ['halfway', { picks: PICKS.slice(0, 3) }, /keep going: fight 4 of 7/i, /fight 4 of 7 is waiting/i]
    ]) {
        for (const [link, selector, want] of [['/rewards', '[data-x-go]', go], ['/', '[data-dg-note]', note]]) {
            const hub = { extreme: extreme(), quests: [], chest: {}, login: { step: 1, reward: { coins: 20 }, rewards: Array(7).fill({ coins: 20 }) }, pass: { tiers: [] }, items: [], have: {}, wallet: 900, ready: 0, progression: { level: 3, xp: 5, xpToNext: 15 } };
            const page = await visit({ link, route: api({ 'GET me': () => [200, { user: player() }], 'GET hub': () => [200, hub], 'GET rivals': () => [200, { rivals: [], added: [] }] }), script: keep(kept) });
            await page.waitForFunction(() => window.ABS_AUTH === 'user', null, { timeout: 5000 });
            await page.waitForTimeout(150);
            assert.match(await text(page, selector), want, `${who} on ${link}`);
            if (link === '/' && kept.score === 90) {
                assert.equal(await page.locator('[data-daily-game]').getAttribute('href'), '/rare-spawn', 'done here: on to the seven questions');
                await page.evaluate(() => localStorage.setItem('abs-rare-1', JSON.stringify({ typed: ['okapi'], picks: [{ name: 'Okapi', points: 20 }], saved: false })));
                await page.reload();
                await page.waitForFunction(() => /hidden animal/i.test(document.querySelector('[data-dg-note]').textContent), null, { timeout: 5000 });
                assert.equal(await page.locator('[data-daily-game]').getAttribute('href'), '/mystery-fighter', 'played those too: on to the hidden animal');
                await page.evaluate(() => localStorage.setItem('abs-mystery-1', JSON.stringify({ tries: ['gray-wolf'], saved: false })));
                await page.reload();
                await page.waitForFunction(() => /new fights in/i.test(document.querySelector('[data-dg-note]').textContent), null, { timeout: 5000 });
                assert.equal(await page.locator('[data-daily-game]').getAttribute('href'), '/extreme-diff', 'been there too: back to the score');
            }
            assert.deepEqual(page.broken, []);
            await page.context().close();
        }
    }
});

test('an older phone, inside TikTok: a fight ends, and the name button stands where Google’s sign-in would', ready, async () => {
    const device = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/19D50 musical_ly_27.0.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6' };
    const lacks = 'delete Array.prototype.at; delete String.prototype.at; delete Array.prototype.findLast; delete Object.hasOwn;';
    const route = (page) => page.route('**/api/**', (asked) => {
        const offers = asked.request().url().includes('action=providers');
        return asked.fulfill({ status: offers ? 200 : 401, contentType: 'application/json', body: JSON.stringify(offers ? { success: true, data: { google: true, roblox: true } } : { success: false }) });
    });
    const page = await visit({ device, script: lacks, route });
    assert.equal(await page.evaluate(() => /native code/.test(String([].at) + Object.hasOwn)), false, 'it plays without them');
    await play(page);
    await phase(page, 'pick');
    const [{ slug, arena }] = game.deal(1, pools);
    const [closest] = game.closest(engine, game.models[arena], slug, arena, [], 1);
    await pick(page, game.bySlug.get(closest.slug).n);
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    assert.deepEqual(page.broken, []);
    await page.context().close();

    const kept = `${lacks} localStorage.setItem('abs-extreme-diff-2', JSON.stringify({ picks: ${JSON.stringify(PICKS)} }));`;
    const done = await visit({ now: NOON + 24 * 60 * MINUTE, device, script: kept, route });
    await phase(done, 'over');
    await done.clock.runFor(2500);
    await done.waitForSelector('[data-join-with="roblox"]:not([hidden])');
    assert.deepEqual((await done.locator('.xd-join > :is(a, button)').evaluateAll((links) => links.filter((link) => link.getBoundingClientRect().height).map((link) => link.textContent.trim()))), ['Keep it', 'Continue with Roblox']);
    assert.deepEqual(done.broken, []);
    await done.context().close();
});

test('the seven fights speak the browser’s language, save the same game, and turn English when somebody asks', ready, async () => {
    const { names, lines: shared } = require('../data/tongues/de.json');
    const { lines: own, jokes } = require('../data/tongues/daily/de.json');
    const lines = { ...shared, ...own };
    const [round] = game.deal(1, pools);
    const [best] = game.closest(engine, game.models[round.arena], round.slug, round.arena, [], 1);
    const context = await browser.newContext({ ...PHONE, locale: 'de-DE' });
    const page = await visit({ context, script: wonBefore });
    await page.waitForFunction(() => document.querySelector('[data-extreme]').lang === 'de');
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.equal(await text(page, '[data-play-text]'), lines.Play);
    assert.equal(await page.getByRole('heading', { name: 'Is it like Krillion?' }).isVisible(), false, 'only in English');
    await play(page);
    await page.fill('[data-input]', names[best.slug].name);
    assert.equal(await page.locator('[data-list] li').first().getAttribute('data-slug'), best.slug, 'found by its German name');
    await pick(page, game.bySlug.get(best.slug).n); // the English name finds it too
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    const said = lines[best.hp === 1 ? '{animal} won. Perfect' : '{animal} won'].replace('{animal}', names[best.slug].name);
    assert.ok((await text(page, '[data-line]')).includes(said), await text(page, '[data-line]'));
    assert.equal(await text(page, '[data-fight-math]'), best.hp === 1 ? lines['1 HP left = 100 points'] :
        lines['{hp} HP left · 100 − {hp} = {n} pts'].replaceAll('{hp}', best.hp).replace('{n}', game.pointsFor(best.hp)));
    const comments = await page.locator('[data-comments] li p span').allTextContents();
    const ours = new Set(Object.values(jokes).flat());
    assert.ok(comments.length);
    for (const comment of comments) assert.ok(ours.has(comment) || ours.has(comment.replaceAll(String(best.hp), '{hp}')), comment);
    assert.deepEqual((await save(page, 1)).picks, [best.slug]);
    // The list under the questions; the choice stays, and the game goes on where it was.
    await page.goto(`${site}/extreme-diff?lang=en`);
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.equal(await text(page, '[data-play-text]'), 'Keep going: fight 2');
    await page.goto(`${site}/extreme-diff`);
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.equal(await text(page, '[data-play-text]'), 'Keep going: fight 2', 'the choice was kept');
    assert.deepEqual(page.broken, []);
    await context.close();
});
