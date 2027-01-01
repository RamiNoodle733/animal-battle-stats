'use strict';

// Our Roblox games in a real browser: their page, the ways to it, and the card under a finished round. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/roblox-five.test.js      ORIGIN=<address> looks at a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const cardUnder = require('./on-roblox-card');
const { AGES, DUEL, heading, ROBLOX_GAMES, playUrl } = require('../astro/src/lib/five.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');

let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1366, height: 768 };

// Nothing reaches Roblox or a real server. page.films: the films it asked for.
async function open(t, address, { size = PHONE, motion = 'no-preference', script = null } = {}) {
    const touch = size.width < 760;
    const context = await browser.newContext({ viewport: size, isMobile: touch, hasTouch: touch, reducedMotion: motion, serviceWorkers: 'block', timezoneId: 'UTC' }); // the day kept below is counted in UTC
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.wrong = [];
    page.films = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
        const [, film] = url.pathname.match(/roblox-games\/\d+\/([\w-]+)\.mp4$/) || [];
        if (film) page.films.push(film);
        return route.continue();
    });
    if (script) await page.addInitScript(script);
    await page.goto(origin + address);
    return page;
}
const running = (page) => page.locator('.film.is-running').count();

test('each game has its picture, one sentence and the way to Roblox, and one picture at a time moves', async (t) => {
    for (const size of [PHONE, LAPTOP]) {
        const page = await open(t, '/roblox-games', { size });
        assert.equal(await page.locator('h1').textContent(), heading);
        assert.deepEqual(await page.locator('.five h2').allTextContents(), ROBLOX_GAMES.map(({ name }) => name));
        for (const way of ['.five-pic', '.five-go a']) assert.deepEqual(await page.locator(way).evaluateAll((links) => links.map((link) => link.href)), ROBLOX_GAMES.map(playUrl), way);
        assert.deepEqual(await page.locator('.five-go small').allTextContents(), ROBLOX_GAMES.map(() => `Ages ${AGES} and older for now`));
        assert.deepEqual(await page.locator('.rg-old a').evaluateAll((links) => links.map((link) => link.getAttribute('href'))), ['/roblox', '/games/who-would-win-animal-quiz']);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out at the side');
        if (DUEL?.film === false) {
            assert.equal(await page.locator('.five li:first-child [data-film]').count(), 0);
            await page.locator('.five [data-film]').first().scrollIntoViewIfNeeded();
        }
        await page.waitForFunction(() => document.querySelector('.film.is-running'));
        assert.equal(await running(page), 1);
        if (DUEL?.film === false) assert.ok(!page.films.includes(DUEL.file));
        if (size === PHONE) assert.ok(!page.films.includes('bubble-brawl'), 'nobody has seen the last one yet');
        const last = page.locator('.five li').last();
        await last.scrollIntoViewIfNeeded();
        await page.waitForFunction(() => { const box = document.querySelector('.five li:last-child'); box.scrollIntoView({ block: 'center' }); const { top, bottom } = box.getBoundingClientRect(); return top > 0 && bottom < innerHeight + 200; }, null, { polling: 200 });
        if (size === LAPTOP) await last.locator('.five-pic').hover(); // the one under the mouse has its turn at once
        await page.waitForFunction(() => document.querySelector('.five li:last-child .film.is-running'));
        assert.equal(await running(page), 1);
        assert.equal(new Set(page.films).size, page.films.length, 'each film comes once');
        assert.deepEqual(page.wrong, []);
    }
});

test('for somebody who wants no motion nothing moves, and no film is fetched', async (t) => {
    const page = await open(t, '/roblox-games', { motion: 'reduce' });
    for (const box of await page.locator('.five li').all()) {
        await box.evaluate((one) => one.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(350);
    }
    await page.waitForFunction(() => [...document.querySelectorAll('.five img')].every((picture) => picture.complete && picture.naturalWidth));
    await page.waitForTimeout(1200);
    assert.deepEqual([page.films, await running(page)], [[], 0]);
});

test('the green button at the top and the home page’s tile lead there', async (t) => {
    const page = await open(t, '/games', { size: LAPTOP, motion: 'reduce' });
    await page.locator('.hud .play-btn').click();
    await page.waitForURL(`${origin}/roblox-games`);
    const home = await open(t, '/', { motion: 'reduce' });
    for (const width of [320, 390]) {
        await home.setViewportSize({ width, height: 844 });
        // With less motion switched on, a new size takes one frame to arrive.
        await home.evaluate(() => document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))));
        for (const game of ['rare-spawn', 'one-ton']) {
            const size = await home.locator(`.mm[href="/${game}"] small`).evaluate(line => ({
                lineHeight: line.offsetHeight, fontSize: parseFloat(getComputedStyle(line).fontSize),
                tileHeight: line.closest('.mm').getBoundingClientRect().height,
                scrollWidth: line.scrollWidth, clientWidth: line.clientWidth
            }));
            assert.ok(size.lineHeight > 0 && size.fontSize >= 12 &&
                size.tileHeight <= 60 && size.scrollWidth <= size.clientWidth + 1,
                JSON.stringify({ width, game, ...size }));
        }
        // On a tall phone the other Roblox games already show their animals above the bar at the bottom.
        if (width === 390) assert.ok(await home.locator('.other-roblox').evaluate(row =>
            [...row.querySelectorAll('img')].every(img => img.getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top)));
    }
    const mark = home.locator('.hud .play-btn');
    assert.equal(await mark.getAttribute('aria-label'), 'Play on Roblox');
    for (const [width, streak, there] of [[360, '', true], [390, '', true], [430, '', true], [320, '', false], [360, '5', false], [430, '12', false], [480, '12', false], [481, '12', true], [600, '128', true]]) {
        await home.setViewportSize({ width, height: 700 });
        // A guest with a level to keep, and a streak: a full header.
        await home.evaluate((days) => {
            const [fire, chip] = ['[data-hud-streak]', '[data-player-chip]'].map((name) => document.querySelector(name));
            fire.hidden = !days;
            fire.querySelector('b').textContent = days;
            chip.classList.toggle('has-level', Boolean(days));
        }, streak);
        assert.equal(await mark.isVisible(), there, `${width} ${streak}`);
        const ends = await home.locator('.hud .brand, .hud-right > *').evaluateAll((parts) => parts.filter((part) => part.offsetWidth).map((part) => { const { left, right } = part.getBoundingClientRect(); return [Math.round(left), Math.round(right)]; }));
        for (const [at, [left]] of ends.entries()) if (at) assert.ok(left >= ends[at - 1][1], `${width}: ${JSON.stringify(ends)}`);
        assert.ok(ends.at(-1)[1] <= width, `${width}: ${JSON.stringify(ends)}`);
    }
    await home.locator('a.rbx-way').tap();
    await home.waitForURL(`${origin}/roblox-games`);
    assert.deepEqual([...page.wrong, ...home.wrong], []);
});

test('the saved turn and the film of each game under Rare Spawn', async (t) => {
    const day = dayNumber(Date.now());
    const done = `for (const day of [${day}, ${day + 1}]) localStorage.setItem('abs-rare-' + day, JSON.stringify({ typed: Array(7).fill(null), picks: Array(7).fill(null) }));
        if (!localStorage.getItem('abs-roblox-turn')) localStorage.setItem('abs-roblox-turn', '4');`;
    const page = await open(t, '/rare-spawn', { size: { width: 390, height: 664 }, script: done });
    const shown = [];
    let was = '4'; // a reload keeps the place on the page, so the card may be in sight at once
    for (let visit = 0; visit < ROBLOX_GAMES.length; visit += 1) {
        page.films.length = 0;
        if (visit) await page.reload();
        await page.waitForFunction(() => document.querySelector('[data-on-roblox]')?.getClientRects().length);
        shown.push(await cardUnder(page, 'Done for today?', visit ? '' : 'rare'));
        if (!visit && !process.env.SHOTS) assert.deepEqual(page.films, [], 'nobody has scrolled down yet');
        // What stands above it may still be growing.
        await page.waitForFunction((old) => { document.querySelector('[data-on-roblox]').scrollIntoView({ block: 'center' }); return localStorage.getItem('abs-roblox-turn') !== old; }, was, { polling: 200 });
        was = await page.evaluate(() => localStorage.getItem('abs-roblox-turn'));
        const game = ROBLOX_GAMES[(4 + visit) % ROBLOX_GAMES.length];
        assert.equal(shown.at(-1), game.id);
        if (game.film === false) {
            await page.waitForTimeout(1300);
            assert.deepEqual(page.films, []);
        } else await page.waitForFunction(() => document.querySelector('[data-on-roblox] .film.is-running'));
        assert.ok(page.films.length <= 1 && page.films.every((film) => film === ROBLOX_GAMES.find(({ id }) => id === shown.at(-1)).file), page.films.join(' '));
    }
    assert.deepEqual([...shown].sort(), ROBLOX_GAMES.map(({ id }) => id).sort(), 'all games have had their turn');
    assert.deepEqual(page.wrong, []);
});

test('Extreme Diff keeps its duel after play without using up another game’s turn', async t => {
    const day = dayNumber(Date.now());
    const done = `for (const day of [${day}, ${day + 1}]) localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify({ picks: Array(7).fill(null), startedAt: null, score: 0 }));
        if (!localStorage.getItem('abs-roblox-turn')) localStorage.setItem('abs-roblox-turn', '4');`;
    const page = await open(t, '/extreme-diff?lang=en', { size: { width: 390, height: 664 }, script: done });
    if (!DUEL) { // while its own game is closed, no other one stands here
        await page.locator('[data-extreme][data-phase="over"] [data-again]').waitFor();
        assert.equal(await page.locator('[data-on-roblox]').count(), 0);
        assert.equal(await page.evaluate(() => localStorage.getItem('abs-roblox-turn')), '4');
        return assert.deepEqual(page.wrong, []);
    }
    for (let visit = 0; visit < 2; visit++) {
        if (visit) await page.reload();
        const card = page.locator('[data-on-roblox]');
        await card.waitFor();
        assert.equal(await cardUnder(page, 'Done for today?', visit ? '' : 'extreme'), DUEL.id);
        await card.scrollIntoViewIfNeeded();
        if (DUEL.film === false) {
            await page.waitForTimeout(1300);
            assert.deepEqual(page.films, []);
        } else await page.waitForFunction(() => document.querySelector('[data-on-roblox] .film.is-running'));
        assert.equal(await page.evaluate(() => localStorage.getItem('abs-roblox-turn')), '4');
    }
    await page.goto(`${origin}/extreme-diff?lang=de`);
    await page.waitForFunction(() => document.querySelector('[data-extreme]').lang === 'de');
    assert.equal(await page.locator('[data-on-roblox]').isVisible(), false, 'it only speaks English');
    assert.deepEqual(page.wrong, []);
});

test('the tiles fit phones, tablets and wide screens', async t => {
    for (const address of ['/roblox-games', '/', '/games', '/tier-list/feral-animal-survival']) {
        const page = await open(t, address, { motion: 'reduce', size: LAPTOP });
        for (const width of [320, 390, 768, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            const { rows, overflow, clipped } = await page.locator('.five').evaluate(async list => {
                await document.fonts.ready;
                // The buttons take their new size softly.
                await Promise.all(document.getAnimations().filter((move) => move instanceof CSSTransition).map((move) => move.finished.catch(() => {})));
                const rows = {};
                const clipped = [];
                for (const tile of list.children) {
                    const { top, left, right } = tile.getBoundingClientRect();
                    const y = Math.round(top);
                    rows[y] = (rows[y] || 0) + 1;
                    if (left < -1 || right > innerWidth + 1 || tile.scrollWidth > tile.clientWidth + 1) clipped.push(tile.textContent);
                }
                return { rows: Object.values(rows), overflow: document.documentElement.scrollWidth - innerWidth, clipped };
            });
            const label = address + ' ' + width;
            assert.ok(overflow <= 1 && !clipped.length, label + ' ' + clipped.join(', '));
            if (address === '/roblox-games') assert.deepEqual(rows, width <= 760 ? ROBLOX_GAMES.map(() => 1) : DUEL ? [3, 3] : [2, 3], label);
            else if (DUEL) assert.ok(rows.every(n => n === rows[0]) && rows.reduce((a, b) => a + b) === 6, label);
        }
        assert.deepEqual(page.wrong, []);
    }
});
