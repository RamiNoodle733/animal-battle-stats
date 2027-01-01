'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { dayStart } = require('../lib/game-day.mjs');
const { fight, gameRanking, packFight, packName, packNeeded, packWords, resultWords } = require('../astro/src/lib/game-fight.mjs');
const { feral: plan } = require('../data/game-days.json');
const { feral: cards } = require('../data/game-numbers.json');
const game = require('../data/roblox-animal-games.json').games.find(g => g.code === 'feral');
const ranked = gameRanking(game.animals.map(slug => ({ slug })), cards);
const animal = slug => ranked.find(a => a.slug === slug);
const { LEFT } = require('./page-errors');
let server, origin, browser;

before(async () => {
    const playwright = require('playwright');
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, width, slug, today) {
    const page = await browser.newPage({ timezoneId: 'UTC', viewport: { width, height: width === 1366 ? 768 : 844 },
        serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: { success: true, data: { user: null } } });
    });
    const index = plan.days.findIndex(row => row.some(key => key.split('*').at(-1) === slug) === today);
    assert.ok(index >= 0);
    await page.addInitScript(time => {
        const now = Date.now;
        const start = now();
        Date.now = () => time + now() - start;
    }, dayStart(plan.first + index) + 3600000);
    await page.goto(origin + '/tier-list/' + game.key + '/' + slug);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const hook = page.locator('[data-hook]');
    assert.equal(await hook.textContent(), today ? 'It’s in today’s 7 fights' : 'Fight it');
    assert.equal(await page.locator('[data-close]').isVisible(), !today);
    if (width === 390) {
        const box = await hook.boundingBox();
        assert.ok(box.y > 0 && box.y + box.height <= (await page.locator('.dock').boundingBox()).y, JSON.stringify(box));
    }
    await fits(page);
    return { page, hook, first: plan.days[index][0] };
}

async function fits(page) {
    const problems = await page.evaluate(() => {
        const bad = [];
        for (const node of document.querySelectorAll('html, body, .hud, main, .ga, .fg-top, .ga-paper, .ga-row, .gd-grid, [data-gallery]')) {
            if (node.scrollWidth > node.clientWidth + 1) bad.push(node.tagName + '.' + node.className + ' overflows');
        }
        for (const el of document.querySelectorAll('a[href], button, summary, select')) {
            const rect = el.getBoundingClientRect();
            if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden' || rect.bottom <= 0 && el.matches('.skip-link')) continue;
            if (rect.width < 44 || rect.height < 44 || rect.left < -1 || rect.right > innerWidth + 1) {
                bad.push([el.tagName, el.className, el.textContent.trim().slice(0, 25), rect.x, rect.width, rect.height]);
            }
        }
        return bad;
    });
    assert.deepEqual(problems, []);
}

for (const width of [320, 390, 1366]) {
    test('a picture starts the 1v1 against the card at ' + width, async t => {
        const slug = width === 390 ? 'alligator-snapping-turtle' : width === 320 ? game.added.at(-1) : 'king-cobra';
        const { page, hook } = await visit(t, width, slug, false);
        await hook.click();
        const box = page.locator('[data-game-fight]');
        const gallery = box.locator('[data-gallery]');
        await gallery.waitFor();
        const pair = () => box.locator('select').evaluateAll(list => list.map(select => select.value));
        assert.deepEqual(await pair(), ['', slug]);
        await fits(page);
        assert.equal(await gallery.locator('[data-pick]').count(), game.animals.length - 1);
        const pick = ['gray-wolf', ...game.animals].find(other => {
            const { winner } = fight(animal(other), animal(slug));
            return winner && packNeeded(winner.animal, animal(winner.animal.slug === slug ? other : slug)) > 1;
        });
        await gallery.locator('[data-pick="' + pick + '"]').click();
        const title = box.locator('[data-outcome] h3');
        await title.waitFor();
        assert.deepEqual(await pair(), [pick, slug]);
        assert.equal(await title.textContent(), resultWords(fight(animal(pick), animal(slug)), game.short).title);
        await fits(page);
        // Whoever lost comes back with as many as it takes. A close fight from the list is one against one again.
        const won = fight(animal(pick), animal(slug)).winner.animal;
        const lost = animal(won.slug === pick ? slug : pick), n = packNeeded(won, lost);
        const pack = box.locator('[data-pack]');
        assert.equal(await pack.locator('b').textContent(), 'Send ' + packName(lost, n));
        await pack.click();
        assert.equal(await title.textContent(), packWords(packFight(won, lost, n), n, game.short).title);
        assert.equal(await box.locator('.gf-card b span').nth(lost.slug === pick ? 0 : 1).textContent(), packName(lost, n));
        assert.equal(await box.locator('.gf-card.lost').count(), 1);
        await fits(page);
        const rival = page.locator('[data-rival]').first();
        const other = await rival.getAttribute('data-rival');
        await rival.click();
        await page.waitForFunction(slug => document.querySelector('[data-game-fight] select').value === slug, other);
        await title.waitFor();
        assert.deepEqual(await pair(), [other, slug]);
        assert.equal(await title.textContent(), resultWords(fight(animal(other), animal(slug)), game.short).title);
        assert.equal(await box.locator('.gf-card b span').first().textContent(), animal(other).name);
    });
    test('a daily opponent opens the seven with no close fights at ' + width, async t => {
        const slug = width === 320 ? plan.days[0].find(key => key.includes('*')).split('*')[1] : plan.days[width === 390 ? 0 : 1][0];
        const { page, hook, first } = await visit(t, width, slug, true);
        assert.equal(await page.locator('[data-rival]:visible, .ga-row:visible, [data-value] p:visible').count(), 0);
        await hook.click();
        await page.locator('.gd-grid[data-ready]').waitFor();
        assert.equal(await page.locator('.gd-line b').first().textContent(), 'Fight 1 of 7');
        assert.ok(await page.locator('.gd-grid [data-pick="' + first + '"]').isDisabled());
        assert.equal(await page.locator('[data-close]').isVisible(), false);
        await fits(page);
    });
}
