'use strict';

// Run after the build. Only the test page's own totals change.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const feral = require('../data/roblox-animal-games.json').games.find(game => game.code === 'feral');
let browser, server, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, width, offline = false) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: offline ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    const totals = { people: 19, animals: {
        cheetah: [0, 2, 1, 0, 0, 0], rhinoceros: [0, 0, 0, 0, 0, 4], 'red-panda': [0, 0, 1, 0, 0, 0]
    } };
    if (offline) await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable'); } });
    });
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname !== '/api/tally') return route.fulfill({ json: { success: true, data: { user: null } } });
        if (request.method() !== 'GET' || url.search !== '?tiers=feral') errors.push('Unexpected tally request');
        return offline ? route.fulfill({ status: 503 }) : route.fulfill({ json: totals });
    });
    await page.goto(origin + '/tier-list/feral-animal-survival');
    const box = page.locator('[data-game-rate]');
    await box.scrollIntoViewIfNeeded();
    return { page, box, totals };
}

async function fits(page, box) {
    assert.deepEqual(await box.evaluate(root => {
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth || root.parentElement.scrollWidth > root.parentElement.clientWidth + 1) problems.push('overflow');
        const tops = new Set();
        for (const button of root.querySelectorAll('button')) {
            const rect = button.getBoundingClientRect();
            if (!rect.width) continue;
            if (button.hasAttribute('data-tier')) tops.add(rect.top);
            if (rect.width < 43.9 || rect.height < 43.9 || rect.left < 0 || rect.right > innerWidth) problems.push(button.textContent);
        }
        if (tops.size !== 1) problems.push('tier row');
        return problems;
    }), []);
}

for (const width of [320, 375, 1366]) test(`ratings, reload and player board at ${width}px`, async t => {
    const { page, box, totals } = await open(t, width);
    const name = box.locator('[data-name]');
    const players = box.locator('[data-players]');
    const real = page.locator('.tier-board:not([data-player-board]):not([data-game-board]):not(.packs)');
    const numbers = await box.locator('[data-in-game]').count();
    const initial = numbers ? page.locator('[data-game-board]') : real;
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('abs-rated-feral')));
    await box.getByText(/19 of 20/).waitFor();
    assert.equal(await players.isVisible(), false);
    assert.ok((await box.boundingBox()).height <= (numbers ? 240 : 192));
    assert.equal(await box.locator('[data-tier]').count(), 6);
    await fits(page, box);
    const rated = [];
    for (const tier of ['S', 'B', 'F']) {
        const animal = await name.textContent();
        assert.ok(!rated.includes(animal) && animal !== 'White Rhino');
        rated.push(animal);
        const button = box.getByRole('button', { name: tier + ' tier for ' + animal, exact: true });
        if (rated.length === 1) await button.dblclick();
        else await button.press('Enter');
        assert.equal((await saved()).length, rated.length);
        assert.match(await box.locator('[data-result]').textContent(), /first to rate/);
        await page.waitForFunction(previous => document.querySelector('[data-game-rate] [data-name]').textContent !== previous, animal);
        if (rated.length > 1) assert.ok(await box.locator(`[data-tier="${tier}"]`).evaluate(el => document.activeElement === el));
    }
    await players.waitFor();
    assert.ok(await initial.isVisible());
    const next = await name.textContent();
    const marks = await saved();
    totals.people = 20;
    await page.reload();
    await box.scrollIntoViewIfNeeded();
    await players.waitFor();
    assert.deepEqual(await saved(), marks);
    assert.equal(await name.textContent(), next);
    assert.ok(!rated.includes(next));
    assert.ok(await initial.isVisible());
    await fits(page, box);
    await players.click();
    const board = page.locator('[data-player-board]');
    await board.waitFor();
    assert.equal(await real.isVisible(), false);
    assert.equal(await initial.isVisible(), false);
    assert.match(await box.locator('[data-credit]').textContent(), /Rated by 20 players/);
    assert.equal(await board.locator('.tier-a .tl-score').textContent(), '3 votes');
    assert.equal(await board.locator('.tier-f .tl-score').textContent(), '4 votes');
    assert.equal(await board.locator('.tier-f .tl-name').textContent(), 'White Rhino');
    assert.equal(await board.locator('.tier-f .tchip').getAttribute('href'), '/stats/rhinoceros');
    assert.equal(await board.locator('.tchip').count(), 2);
    assert.match(await board.locator('p').textContent(), /Not enough votes yet: .*Red Panda/);
    await fits(page, box);
    await box.locator('[data-real]').click();
    assert.ok(await real.isVisible());
    assert.equal(await real.locator('.tchip').count(), feral.animals.length);
    assert.equal(await real.locator('[href="/stats/rhinoceros"] .tl-name').textContent(), 'Rhinoceros');
    if (numbers) {
        await box.locator('[data-in-game]').click();
        assert.ok(await initial.isVisible());
        assert.equal(await real.isVisible(), false);
    }
});

test('the deciding rating counts in the result and immediately puts the animal on the player board', async t => {
    const { page, box, totals } = await open(t, 375);
    const roster = JSON.parse(await box.getAttribute('data-roster'));
    totals.animals = Object.fromEntries(roster.map(([slug]) => [slug, [0, 0, 2, 0, 0, 0]]));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await box.scrollIntoViewIfNeeded();
    await box.getByText(/19 of 20/).waitFor();
    await box.locator('[data-tier="S"]').press('Enter');
    assert.equal(await box.locator('[data-result]').textContent(), 'Players say A so far, 3 votes');
    assert.equal(await box.locator('[data-name]').textContent(), roster[1][1]);
    await box.locator('[data-players]').click();
    const board = page.locator('[data-player-board]');
    assert.equal(await board.locator('.tier-a .tl-score').textContent(), '3 votes');
    assert.equal(await board.locator('.tchip').getAttribute('href'), '/stats/' + roster[0][0]);
});

test('blocked storage and unavailable counts still allow instant rating and skipping', async t => {
    const { page, box } = await open(t, 320, true);
    const name = box.locator('[data-name]');
    const first = await name.textContent();
    await box.locator('[data-tier="B"]').press('Enter');
    assert.notEqual(await name.textContent(), first);
    assert.equal(await box.locator('[data-result]').textContent(), '');
    await box.evaluate((root, remaining) => {
        for (let i = 0; i < remaining; i++) root.querySelector('[data-skip]').click();
    }, feral.animals.length - 1);
    await box.getByText('That’s all ' + feral.animals.length + '. Thanks!').waitFor();
    assert.equal(await box.locator('a').getAttribute('href'), '/round/' + feral.round + '#play');
    assert.equal(await page.locator('.tl-round [data-day-start]').count(), 1);
});
