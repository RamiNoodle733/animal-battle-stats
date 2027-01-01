'use strict';

const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');
const { fmtRankingWeight } = require('../astro/src/lib/measurements.mjs');
const { standings, packSize, siteSlugs } = require('../test/helpers/game-cards.cjs');
const { plural } = require('../lib/animal-label.mjs');
const oneByOne = require('./one-by-one');

let server, origin, browser;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const feral = '/tier-list/feral-animal-survival', savannah = '/tier-list/savannah-life', pixel = '/tier-list/pixel-savannah';
const doors = [feral, savannah, pixel];
const wanted = [
    ['feral', feral], ['feral animal survival', feral], ['savannah life', savannah], ['pixel savannah', pixel], ['extreme diff', '/extreme-diff'],
    ['one ton', '/one-ton'], ['rare spawn', '/rare-spawn'], ['mystery fighter', '/mystery-fighter'], ['krillion', '/games-like-krillion']
];
test('on a computer the row stands below the one screen', async t => {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => page.close());
    await page.goto(origin + '/');
    const where = () => page.evaluate(() => {
        const row = document.querySelector('.other-roblox');
        return [row.parentElement.className.split(' ')[0], row.previousElementSibling.className.split(' ')[0], Math.round(row.getBoundingClientRect().top - document.querySelector('.home').getBoundingClientRect().bottom) >= 0];
    });
    assert.deepEqual((await where()).slice(1), ['home', true]);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.locator('.menu-col > .other-roblox').waitFor();
    assert.deepEqual((await where()).slice(0, 2), ['menu-col', 'main-menu']);
});

// Everything here comes from the local pages under the real address, because only there a tap is counted.
test('a tap on a game in the home page’s row counts under its own name', async t => {
    const live = 'https://animalbattlestats.com', sent = [];
    const page = await browser.newPage({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    // The last page is still loading its pictures when this ends.
    t.after(async () => { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.close(); });
    await page.exposeFunction('told', name => { sent.push(name); });
    await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, name) => { window.told(String(name)); return true; } });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== live) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
        return route.fulfill({ response: await route.fetch({ url: origin + url.pathname + url.search }) });
    });
    await oneByOne(page);
    for (const href of doors) {
        await page.goto(live + '/');
        await page.locator(`.other-roblox a[href="${href}"]`).tap();
        await page.waitForURL(live + href);
    }
    assert.deepEqual(sent.filter(name => name.startsWith('home_row')), ['home_row_feral', 'home_row_savannah', 'home_row_pixel']);
});

for (const width of [320, 390]) test('game guides and rankings at ' + width, { timeout: 60000 }, async t => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'en-US',
        isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => page.close());
    const requests = [];
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        requests.push(url.pathname);
        return url.origin === origin ? route.continue() : route.abort();
    });
    async function visit(path) {
        await page.goto(origin + path);
        await page.evaluate(() => document.fonts.ready);
    }
    await visit('/');
    const row = page.locator('.other-roblox');
    // Right under the small tiles and above the search, so a phone shows all of it on the second screen.
    const at = await row.evaluate(el => ['.main-menu', '.other-roblox', '.home-search'].flatMap(name => {
        const { top, bottom } = document.querySelector(name).getBoundingClientRect();
        return [Math.round(top + scrollY), Math.round(bottom + scrollY)];
    }));
    assert.ok(at[2] >= at[1] && at[2] - at[1] <= 20 && at[4] >= at[3] && at[4] - at[3] <= 20 && at[3] <= 2 * 568, JSON.stringify({ width, at }));
    assert.deepEqual(await row.locator('a').evaluateAll(items => items.map(a => a.getAttribute('href'))), doors);
    for (const href of doors) {
        const tile = row.locator(`a[href="${href}"]`);
        const game = games.find(g => href === '/tier-list/' + g.key);
        assert.ok((await tile.textContent()).includes(Object.keys(numbers[game.code].animals).length + ' animals'));
    }
    const fits = el => {
        const all = [...el.querySelectorAll('a')];
        return all.every(a => a.offsetTop === all[0].offsetTop) && getComputedStyle(all[0]).backgroundImage.includes('feral-paper') &&
            [...el.querySelectorAll('*')].every(child => child.scrollWidth <= child.clientWidth + 1 &&
                parseFloat(getComputedStyle(child).fontSize) >= 12 && (!child.matches('a') || child.offsetHeight >= 44));
    };
    assert.ok(await row.evaluate(fits));
    assert.ok(!requests.some(path => path.includes('/quick-search.')));
    for (const opener of ['.hud [data-open-search]', '.home-search']) {
        await page.locator(opener).tap();
        const input = page.locator('[data-search-input]');
        for (const [query, href] of wanted) {
            await input.fill(query);
            await page.waitForFunction(path => document.querySelector('[data-search-results] a')?.getAttribute('href') === path, href);
            const first = page.locator('[data-search-results] a').first();
            assert.equal(await first.getAttribute('aria-selected'), 'true');
            assert.ok((await first.locator('.sr-meta').innerText()).trim());
            assert.ok(await first.evaluate(el => el.offsetHeight >= 44 && el.scrollWidth <= el.clientWidth + 1 &&
                el.getBoundingClientRect().right <= innerWidth && parseFloat(getComputedStyle(el.querySelector('.sr-meta')).fontSize) >= 12));
        }
        await input.fill('killer whale');
        await page.locator('[data-search-results] a[href="/stats/orca"][aria-selected="true"]').waitFor();
        await input.fill('');
        await input.press('Escape');
        await page.locator('#search-dialog').waitFor({ state: 'hidden' });
    }
    await visit('/games');
    assert.deepEqual(await row.locator('a').evaluateAll(items => items.map(a => a.getAttribute('href'))), doors);
    assert.ok(await row.evaluate(fits));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const href of doors) {
        await visit(href);
        assert.equal(await page.locator('.gf [data-day-start] b').textContent(), 'Play today’s 7 fights');
    }
    // The list of packs on a game’s page: one tap sets that fight at the top, one more plays it.
    for (const game of games.filter(game => game.packs)) {
        await visit('/tier-list/' + game.key);
        const list = page.locator('.gn-packs');
        await list.scrollIntoViewIfNeeded();
        assert.ok(await list.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
            [...el.querySelectorAll('a')].every(a => a.offsetWidth >= 44 && a.offsetHeight >= 44 && a.getBoundingClientRect().right <= innerWidth)), game.key);
        const tile = list.locator('a').first();
        const name = (await tile.textContent()).replace(/\u00ad/g, '').trim();
        const [leader, ...others] = standings(numbers[game.code], siteSlugs(game));
        const packs = others.map(a => [packSize(leader, a), a]).filter(([n]) => n).sort(([x], [y]) => x - y);
        const [n, animal] = packs[0];
        assert.equal(name, n + ' ' + plural(animal.name));
        assert.equal(await tile.getAttribute('href'), '#' + n + '-' + animal.slug + '/' + leader.slug);
        await tile.tap();
        const start = page.locator('[data-fight]');
        await page.waitForFunction(name => document.querySelector('.gf-card b span').textContent === name, name);
        assert.ok(await start.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight));
        await start.tap();
        assert.equal(await page.locator('[data-outcome] h3').textContent(), name + ' win');
        assert.equal(new URL(page.url()).hash, await tile.getAttribute('href'));
    }
    await visit('/rankings/strongest');
    const article = page.locator('.ranking-answer');
    assert.doesNotMatch(await article.innerHTML(), /\b(?:US tons?|tonnes?)\b|\d t\b|\{kg:/i);
    const elephant = article.locator('.ra-tiles p').first();
    assert.match(await elephant.textContent(), /5,500 kg/);
    assert.match(await elephant.getAttribute('data-us'), /12,125 lb/);
    assert.ok(await article.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        [...el.querySelectorAll('.ra-all li, .ra-top li, .ra-tiles p')].every(row => row.scrollWidth <= row.clientWidth + 1)));
    await visit('/rankings/heaviest');
    assert.match(await page.locator('.db-about').textContent(), /264,554 lb, 120,000 kg/);
    const whale = page.locator('[data-rows] tr[data-slug="blue-whale"]');
    const cell = whale.locator('[data-col="weight"]');
    const pair = fmtRankingWeight(await whale.getAttribute('data-weight'));
    assert.equal(await cell.textContent(), pair.metric);
    assert.equal(await cell.getAttribute('data-us'), pair.imperial);
    for (const us of [true, false]) {
        await page.evaluate(on => document.documentElement.classList.toggle('us-units', on), us);
        assert.ok(await cell.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth));
    }
});
