'use strict';

// After npm run build: node --test scripts/extreme-diff-league.test.js
// Friends' leagues in Extreme Diff, as somebody on a phone sees them, against dist/. The server is played by `leagues()` below: what the
// real one keeps, counts and refuses is in scripts/leagues.proof.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium, webkit } = require('playwright');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');

const dist = path.join(__dirname, '..', 'dist');
const ready = { timeout: 120000 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };
const DAY = 7; // Tuesday, December 29, 2026: the second day of the game's second week
const NOON = Date.UTC(2026, 11, 22 + DAY, 12);
let server;
let browser;
let site;
let game;

before(async () => {
    server = http.createServer((request, response) => {
        // Every league's address shows the daily game, as the Worker does it (server/player-links.js).
        const name = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/league\/[\w-]+$/, '/extreme-diff');
        const file = [name, `${name}.html`, `${name}index.html`].map((end) => path.join(dist, end)).find((at) => at.startsWith(dist) && fs.existsSync(at) && fs.statSync(at).isFile());
        response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
        if (file) fs.createReadStream(file).pipe(response); else response.end('{}');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = process.env.ORIGIN || `http://127.0.0.1:${server.address().port}`;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    const rules = { ...await import('../astro/src/lib/extreme-diff.mjs'), ...await import('../lib/extreme-pay.mjs'), ...await import('../astro/src/lib/league.mjs') };
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const animals = await (await fetch(`${site}/data/animals-lite.json`)).json();
    const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(animals.filter((animal) => rules.canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    game = { ...rules, models, bySlug: new Map(animals.map((animal) => [animal.s, animal])) };
});
after(async () => {
    await browser?.close();
    server?.close();
});

// Close wins against the opponents of a day, no animal twice, and what they score.
function goodPicks(day, skip = 0) {
    const used = [];
    for (const { slug, arena } of game.deal(day, pools)) used.push(game.closest(engine, game.models[arena], slug, arena, used, 12 + skip).at(skip).slug);
    return used;
}
function scored(day, picks) {
    const results = game.deal(day, pools).map(({ slug, arena }, at) => (picks[at] ? game.fight(engine, game.models[arena].get(picks[at]), game.models[arena].get(slug), arena) : game.NOBODY));
    return [day, game.totalOf(results), game.packGrades(results.map(({ grade }) => grade))];
}
const FULL = 'eeehhml';
const friend = (id, name, animal, ...days) => ({ id, name, animal, days: days.map(([day, score]) => [day, score, FULL]), sum: days.reduce((sum, [, score]) => sum + score, 0), played: days.length });
const lunch = () => ({ code: 'k7m2x9p', name: 'The lunch table', by: 'maya', people: [
    friend('maya', 'Maya', 'orca', [5, 610], [6, 420], [7, 455]), friend('sam', 'Sam', 'goose', [5, 380], [6, 500]), friend('joe', 'Big Joe', 'koala', [7, 305])
] });

// The server: one browser is one person, `me`.
function leagues(...all) {
    const asked = [];
    let down = false;
    const table = (league) => {
        const rows = game.standings(league.people, DAY);
        const you = league.people.find(({ id }) => id === 'me') ? 'me' : null;
        return { code: league.code, name: league.name, day: DAY, count: rows.length, you, yours: league.by === 'me', rows, last: game.winner(league.people, DAY) };
    };
    const answer = (body) => {
        const { do: what = 'see', code, name, animal, title } = body;
        let league = all.find((each) => each.code === code);
        if (what === 'start') all.push(league = { code: 'zzz2222', name: title, by: 'me', people: [] });
        if (what === 'join' && !league) return { why: 'gone' };
        if (what === 'join' && league.people.some((row) => row.name === name)) return { why: 'taken' };
        if (['start', 'join'].includes(what)) league.people.push(friend('me', name, animal));
        if (what === 'leave') league.people = league.people.filter(({ id }) => id !== 'me');
        if (what === 'out') league.people = league.people.filter(({ id }) => id !== body.id);
        const mine = all.filter(({ people }) => people.some(({ id }) => id === 'me'));
        if (body.game?.day === DAY) for (const { people } of mine) {
            const me = people.find(({ id }) => id === 'me');
            const day = scored(DAY, body.game.picks);
            if (!me.days.some(([had]) => had === DAY)) Object.assign(me, { days: [...me.days, day], sum: me.sum + day[1], played: me.played + 1 });
        }
        const look = all.find((each) => each.code === body.look);
        return { code: league?.code, leagues: mine.map(table), look: look && !mine.includes(look) ? table(look) : null };
    };
    return {
        asked,
        sleep: () => { down = true; },
        async route(page) {
            await page.route(/googletagmanager|google-analytics/, (route) => route.abort());
            if (process.env.ORIGIN) await page.route(/\/league\/[\w-]+(\?|$)/, async (route) => route.fulfill({ response: await route.fetch({ url: `${site}/extreme-diff` }) }));
            await page.route(/\/api\//, async (route) => {
                if (!route.request().url().includes('action=league')) return route.fulfill({ status: 401, json: { success: false } });
                const body = route.request().postDataJSON();
                asked.push(body);
                if (down) return; // it never answers
                const data = answer(body);
                await route.fulfill(data.why ? { status: 409, json: { success: false, why: data.why } } : { json: { success: true, data } });
            });
        }
    };
}

async function visit({ link = '/extreme-diff', device = {}, script = null, arg = null, world = leagues(), context = null } = {}) {
    const visitor = context || await browser.newContext({ ...PHONE, ...device });
    const page = await visitor.newPage();
    page.broken = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(String(error))) page.broken.push(String(error)); });
    await page.clock.install({ time: NOON });
    await page.addInitScript(() => { window.shared = []; navigator.share = async (what) => { window.shared.push(what); }; });
    if (script) await page.addInitScript(script, arg);
    await world.route(page);
    await page.goto(site + link);
    return page;
}
const keep = ([day, value]) => { if (!localStorage.getItem(`abs-extreme-diff-${day}`)) localStorage.setItem(`abs-extreme-diff-${day}`, JSON.stringify(value)); };
const finished = () => ({ script: keep, arg: [DAY, { picks: goodPicks(DAY), startedAt: null, score: scored(DAY, goodPicks(DAY))[1] }] });
const member = ({ code, name, people }) => ({ script: (value) => { if (!localStorage.getItem('abs:leagues')) localStorage.setItem('abs:leagues', value); }, arg: JSON.stringify({ key: 'a'.repeat(32), codes: [code], open: code, name: 'Me', animal: 'moose',
    seen: [{ code, name, count: people.length, you: 'me', old: true, rows: game.standings(people, DAY - 1).slice(0, 3) }] }) });
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-extreme]')?.dataset.phase === want, name, { timeout: 20000 });
const rows = (page, at = '[data-league-rows]') => page.locator(`${at} li`).evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, ' ').trim()));
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`), fullPage: true }); };
const narrow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('somebody who has finished starts a league, sends its link and stands in its table', ready, async () => {
    const world = leagues();
    const page = await visit({ world, ...finished() });
    await phase(page, 'over');
    await page.locator('[data-league-card]').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('[data-league]').isVisible(), false);
    assert.equal(world.asked.length, 0, 'nobody without a league asks the server for one');
    await shot(page, 'card');
    await page.locator('[data-league-start]').tap();
    await page.locator('[name="title"]').fill('Room 12');
    await page.locator('[data-league-make] [name="name"]').fill('Priya');
    const before = await page.locator('[data-league-you] img').getAttribute('src');
    await page.locator('[data-league-you] button').tap();
    assert.notEqual(await page.locator('[data-league-you] img').getAttribute('src'), before, 'a tap brings the next animal');
    await shot(page, 'start');
    await page.locator('[data-league-make] [type="submit"]').tap();
    await page.locator('[data-league-ready]').waitFor();
    assert.match(await text(page, '[data-league-link]'), /\/league\/zzz2222$/);
    await shot(page, 'ready');
    await page.locator('[data-league-ready] [data-league-send]').tap();
    const [sent] = await page.evaluate(() => window.shared);
    assert.match(sent.text, /“Room 12”/);
    assert.match(sent.url, /\/league\/zzz2222\?d=8&n=1$/);
    await page.locator('[data-league-ready] [data-close]').tap();
    assert.equal(await text(page, '[data-league-name]'), 'Room 12');
    const score = scored(DAY, goodPicks(DAY))[1];
    assert.deepEqual(await rows(page), [`1 Priya ${score}`]);
    assert.equal(await page.locator('[data-league-card]').isVisible(), false);
    assert.equal(world.asked.at(-1).game.picks.length, 7);
    assert.ok(!('score' in world.asked.at(-1).game), 'the server works the score out itself');
    await shot(page, 'alone');
    assert.ok(await narrow(page));
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a friend opens the link, plays, sees where they’d stand, and is in with a name', ready, async () => {
    const world = leagues(lunch());
    const picks = goodPicks(DAY);
    const page = await visit({ link: '/league/k7m2x9p?d=8&n=2', world, script: keep, arg: [DAY, { picks: picks.slice(0, 6), startedAt: null }] });
    await page.locator('[data-league-dare]').getByText('The lunch table').waitFor();
    assert.equal(await text(page, '[data-league-dare]'), 'The lunch table Maya leads today. Beat that. 455');
    assert.ok(await page.locator('[data-example]').isVisible(), 'somebody new still sees how it goes');
    assert.equal(await page.locator('[data-league-lobby]').isVisible(), false);
    await shot(page, 'invited');
    await page.locator('[data-play]').evaluate((button) => button.click());
    await phase(page, 'pick');
    await page.locator('[data-chase]').filter({ hasText: /to beat 455|in the lead/ }).waitFor();
    await page.fill('[data-input]', game.bySlug.get(picks[6]).n);
    await page.keyboard.press('Enter');
    await page.clock.runFor(9000);
    await phase(page, 'verdict');
    await page.locator('[data-next]').tap();
    await phase(page, 'over');
    await page.clock.runFor(1500);
    const score = scored(DAY, picks)[1];
    assert.ok(score > 455, String(score));
    assert.equal(await page.locator('.xl-new .xl-place').innerText(), '1');
    assert.equal(await page.locator('.xl-new strong').innerText(), String(score));
    assert.equal(await text(page, '[data-league] [type="submit"]'), 'Join The lunch table');
    await shot(page, 'joining');
    const name = page.locator('[data-league-join] [name="name"]');
    await name.fill('Sam');
    await name.press('Enter');
    await page.getByText('Somebody here has that name').waitFor();
    assert.equal(await name.inputValue(), 'Sam');
    await name.fill('Priya');
    await name.press('Enter');
    await page.locator('[data-league-foot] [data-league-send]').waitFor();
    assert.deepEqual(await rows(page), [`1 Priya ${score}`, '2 Maya 455', '3 Big Joe 305', 'Sam Not yet']);
    await shot(page, 'joined');
    await page.locator('[data-league-foot] [data-league-send]').tap();
    const [sent] = await page.evaluate(() => window.shared);
    assert.equal(sent.text, `The lunch table, day 8\n1. Priya ${score}\n2. Maya 455\n3. Big Joe 305\nStill to play: Sam`);
    assert.match(sent.url, /\/league\/k7m2x9p\?d=8&n=3$/);
    await page.locator('[data-league-view="week"]').tap();
    assert.deepEqual((await rows(page))[0], '1 Maya 875');
    assert.match(await text(page, '[data-league-foot]'), /^Last week Maya won with 610 points\./);
    await shot(page, 'week');
    await page.locator('[data-league-view="all"]').tap();
    assert.deepEqual((await rows(page)).slice(0, 2), ['1 Maya Days played: 3 1485', '2 Sam Days played: 2 880']);
    assert.ok(await narrow(page));
    // Back tomorrow, or an hour later, without the link
    await page.goto(`${site}/extreme-diff`);
    await phase(page, 'over');
    await page.waitForFunction(() => document.querySelectorAll('[data-league-rows] li').length === 4);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('whoever is in a league sees today’s table before they play, and names alone while the server wakes up', ready, async () => {
    const league = lunch();
    league.people.push(friend('me', 'Me', 'moose', [6, 300]));
    const page = await visit({ world: leagues(league), ...member(league) });
    await page.locator('[data-league-lobby] strong').first().waitFor();
    assert.equal(await text(page, '[data-league-lobby] h2'), 'The lunch table');
    assert.deepEqual(await rows(page, '[data-league-lobby]'), ['1 Maya 455', '2 Big Joe 305', 'Me Your turn']);
    assert.equal(await page.locator('[data-example]').isVisible(), false);
    await page.waitForSelector('[data-play]:not([disabled])');
    const button = await page.locator('[data-play]').boundingBox();
    assert.ok(button.y + button.height <= 664, 'Play is on the first screen');
    await shot(page, 'lobby');
    await page.context().close();
    const asleep = leagues(league);
    asleep.sleep();
    const waiting = await visit({ world: asleep, ...member(league) });
    await phase(waiting, 'intro');
    await waiting.waitForSelector('[data-play]:not([disabled])');
    assert.ok((await rows(waiting, '[data-league-lobby]')).every((row) => row.endsWith('…')));
    assert.ok(await waiting.locator('[data-league-lobby] img').count() >= 2, 'with the animals from last time');
    assert.deepEqual(waiting.broken, []);
    await waiting.context().close();
});

test('a link from another page opens the sheet to start a league', ready, async () => {
    const page = await visit({ link: '/extreme-diff#league' });
    await page.locator('[data-league-sheet][open]').waitFor();
    assert.equal(new URL(page.url()).hash, '', 'and doesn’t open it again when the page is loaded once more');
    assert.equal(await page.locator('[data-extreme]').getAttribute('data-phase'), 'intro', 'the day’s fights wait behind it');
    await page.context().close();
});

test('leaving takes two taps, and whoever started a league can take somebody out', ready, async () => {
    const league = { ...lunch(), by: 'me' };
    league.people.push(friend('me', 'Me', 'moose'));
    const { arg } = member(league);
    const page = await visit({ world: leagues(league), script: ([kept, [day, value]]) => { localStorage.setItem('abs:leagues', kept); localStorage.setItem(`abs-extreme-diff-${day}`, JSON.stringify(value)); }, arg: [arg, finished().arg] });
    await page.locator('[data-league-edit]').waitFor();
    assert.equal((await rows(page)).length, 4);
    await page.locator('[data-league-edit]').tap();
    assert.equal(await page.locator('[data-league-out]').count(), 3);
    await shot(page, 'editing');
    await page.locator('[data-league-out="joe"]').tap();
    await page.waitForFunction(() => document.querySelectorAll('[data-league-rows] li').length === 3);
    await page.locator('[data-league-leaving]').tap();
    assert.match(await text(page, '[data-league-foot]'), /^Leave this league\?/);
    await page.locator('[data-league-stay]').tap();
    await page.locator('[data-league-leaving]').tap();
    await page.locator('[data-league-leave]').tap();
    await page.locator('[data-league-card]').waitFor();
    assert.equal(await page.locator('[data-league]').isVisible(), false);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('abs:leagues')).codes), []);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a link to a league that doesn’t exist says so, and the day’s fights play as always', ready, async () => {
    for (const code of ['bbbbbbb', 'not-a-code']) {
        const page = await visit({ link: `/league/${code}`, ...finished() });
        await phase(page, 'over');
        await page.locator('[data-league-card]').waitFor();
        await page.evaluate(() => localStorage.removeItem('abs-extreme-diff-7'));
        await page.context().close();
    }
    const page = await visit({ link: '/league/bbbbbbb' });
    await page.locator('[data-league-dare]').getByText('This league doesn’t exist').waitFor();
    await page.waitForSelector('[data-play]:not([disabled])');
    await page.locator('[data-play]').evaluate((button) => button.click());
    await phase(page, 'pick');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a big league shows its best and your own row, and the rest on a tap', ready, async () => {
    const league = lunch();
    for (let at = 0; at < 30; at += 1) league.people.push(friend(`p${at}`, `Player ${at}`, 'goose', [DAY, 650 - at]));
    league.people.push(friend('me', 'Me', 'moose'));
    const { arg } = member(league);
    const page = await visit({ world: leagues(league), device: { viewport: { width: 320, height: 568 } }, script: ([kept, [day, value]]) => { localStorage.setItem('abs:leagues', kept); localStorage.setItem(`abs-extreme-diff-${day}`, JSON.stringify(value)); },
        arg: [arg, [DAY, { picks: Array(7).fill(null), startedAt: null, score: 0 }]] });
    await page.locator('[data-league-every]').waitFor();
    let shown = await rows(page);
    // While the list is drawn again, Safari reads a row without the spaces between its parts.
    for (let tries = 0; shown[9] !== '33 Me 0' && tries < 20; tries += 1) {
        await page.waitForTimeout(100);
        shown = await rows(page);
    }
    assert.deepEqual([shown.length, shown[9], shown[10]], [11, '33 Me 0', 'See 24 more']);
    assert.ok(await narrow(page), 'a small phone has room for it');
    await shot(page, 'big');
    await page.locator('[data-league-every]').tap();
    assert.equal((await rows(page)).length, 34);
    await page.context().close();
});
