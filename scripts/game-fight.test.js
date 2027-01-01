'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');
const { gameRanking, fight, firstPair, closePairs, resultWords, shown, startHealth, bestBuys, format } = require('../astro/src/lib/game-fight.mjs');
const { LEFT } = require('./page-errors');
const ready = games.filter(game => gameRanking(game.animals.map(slug => ({ slug })), numbers[game.code]));
let browser, server, origin;

before(async () => {
    if (!ready.length) return;
    const playwright = require('playwright');
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(page) {
    assert.ok(await page.evaluate(() => {
        const board = document.querySelector('.board-scroll');
        return document.documentElement.scrollWidth <= innerWidth && board.scrollWidth <= board.clientWidth + 1;
    }));
}

for (const game of games) for (const width of [320, 375, 1366]) {
    test(`${game.short} fight, shared pair, table and facts at ${width}px`, { skip: !ready.includes(game) && 'Cards not complete' }, async t => {
        const page = await browser.newPage({ viewport: { width, height: 812 }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
        t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (!url.pathname.startsWith('/api/')) return route.continue();
            return route.fulfill({ json: url.pathname === '/api/tally' ? { people: 0, animals: {} } : { success: true, data: { user: null } } });
        });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'share', { value: undefined });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
        });
        const path = '/tier-list/' + game.key;
        await page.goto(origin + path);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const box = page.locator('[data-game-fight]');
        const button = box.locator('[data-fight]');
        const picks = box.locator('select');
        const names = new Map(JSON.parse(await page.locator('[data-game-rate]').getAttribute('data-roster')));
        const cards = numbers[game.code];
        const ranked = gameRanking(game.animals.map(slug => ({ slug })), cards);
        const animal = slug => ranked.find(entry => entry.slug === slug);
        for (const entry of ranked) assert.equal(names.get(entry.slug), entry.photo === false ? undefined : entry.name);
        const [a, b] = firstPair(ranked, game.added, game.first);
        assert.deepEqual(await picks.evaluateAll(list => list.map(el => el.value)), [a.slug, b.slug]);
        const pool = closePairs(ranked);
        if (a.grow != null && !cards.videos) assert.doesNotMatch((await page.locator('.gf, .gn').allTextContents()).join(' ').replace('in 6 seconds', ''), /bite|second|amber|stamina/i);
        const result = fight(a, b);
        const words = resultWords(result, game.short, game.close);
        const bars = () => box.locator('.gf-health span').allTextContents();
        await fits(page);
        if (width === 375) {
            const dock = await page.locator('.dock').boundingBox();
            const rect = await button.boundingBox();
            assert.ok(rect.y > 0 && rect.y + rect.height <= (dock?.y ?? 812), JSON.stringify(rect));
            assert.ok(await button.evaluate(el => {
                const r = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
            }));
        }
        const options = await picks.first().locator('option').allTextContents();
        assert.deepEqual(options, ranked.map(entry => entry.name).sort((x, y) => x.localeCompare(y, 'en')));
        await picks.nth(0).selectOption(a.slug);
        await picks.nth(1).selectOption(b.slug);
        if (game.code === 'feral') assert.deepEqual(await bars(), ['600 + 60 armor', '440']);
        // In one go, so that a slow machine can't finish the fight in between.
        assert.deepEqual(await button.evaluate(el => {
            el.click();
            const seen = [el.disabled, document.querySelector('[data-outcome]').hidden];
            el.click();
            return seen;
        }), [true, true]);
        await box.locator('[data-outcome]').waitFor();
        assert.equal(await box.locator('h3').textContent(), words.title);
        assert.equal(await box.locator('[data-outcome] p').first().textContent(), words.detail);
        assert.deepEqual(await bars(), result.sides.map(side => String(shown(side.left))));
        assert.equal(await box.locator('[data-compare]').getAttribute('href'), `/compare?a=${a.slug}&b=${b.slug}`);
        await box.locator('[data-send]').click();
        const url = origin + path + '#' + a.slug + '/' + b.slug;
        assert.equal(await page.evaluate(() => window.copied), words.share + '\n' + url);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        let previous = [a.slug, b.slug];
        for (let i = 0; i < 3; i++) {
            const next = box.getByRole('button', { name: 'Next fight' });
            await next.scrollIntoViewIfNeeded();
            const thumb = await next.boundingBox();
            await next.click();
            const target = await button.boundingBox();
            assert.ok(Math.abs(thumb.y - target.y) < 3);
            assert.ok(thumb.x + thumb.width / 2 <= target.x + target.width);
            const pair = await picks.evaluateAll(list => list.map(el => el.value));
            assert.notDeepEqual([...pair].sort(), [...previous].sort());
            const fighters = pair.map(animal);
            assert.ok(fighters.every(entry => ranked.indexOf(entry) < 25));
            if (game.then) assert.deepEqual(pair, game.then[i]); // the fights players ask for come first
            else assert.ok(fight(...fighters).winner && pool.some(([x, y]) => x === pair[0] && y === pair[1]));
            assert.deepEqual(await bars(), fighters.map(startHealth));
            assert.ok(await button.isEnabled());
            await button.click();
            previous = pair;
        }
        await picks.nth(0).selectOption(a.slug);
        await picks.nth(1).selectOption(a.slug);
        assert.deepEqual(await bars(), [startHealth(a), startHealth(a)]);
        await button.click();
        assert.match(await box.locator('h3').textContent(), /draw/);
        assert.equal(await box.locator('[data-outcome] p').first().textContent(), resultWords(fight(a, a), game.short).detail);
        const unseen = ranked.find(entry => entry.photo === false);
        if (unseen) {
            await picks.nth(1).selectOption(unseen.slug);
            const art = box.locator('.gf-photo').nth(1);
            assert.equal(await art.textContent(), 'No photo yet');
            assert.ok(await art.evaluate(el => !el.querySelector('img') && !el.classList.contains('flip')));
            await button.click();
            assert.ok(await box.locator('[data-outcome]').isVisible() && await box.locator('[data-compare]').isHidden());
            await picks.nth(1).selectOption(b.slug);
            assert.equal(await art.locator('img').getAttribute('sizes'), await box.locator('.gf-photo img').first().getAttribute('sizes'));
        }
        await page.goto('about:blank');
        await page.goto(url);
        assert.deepEqual(await picks.evaluateAll(list => list.map(el => el.value)), [a.slug, b.slug]);
        assert.ok(await button.isEnabled() && await button.isVisible());
        assert.ok(await button.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight));
        const table = page.locator('table[data-stats]');
        const own = cards.videos ? [['Armor', 'plates', 5], ['Stamina', 'stamina', 7]] : [['Special', 'special', 5], ['Swimming', 'swim', 7]];
        const columns = a.grow != null ? [['Wins', 'wins', 2], ['Damage', 'damage', 4], ['Speed', 'speed', 6], ...own, ['Grown up in', 'grow', 8],
            [cards.currency.replace(/^./, letter => letter.toUpperCase()), 'price', 9]] : [[cards.currency, 'price', 10]];
        for (const [header, key, column] of [['Health', 'health', 3], ...columns]) {
            if (!header) continue;
            // Its name gets an arrow as soon as the table is sorted by it.
            const sort = table.locator('thead button').filter({ hasText: new RegExp(`^${header}$`) });
            // In the middle of the screen: elsewhere the menu, the head or the table's fixed first column can lie on it.
            const press = async () => {
                await sort.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'end' }));
                await sort.click();
            };
            const values = () => table.locator(`tbody td:nth-child(${column})`).allTextContents();
            const sorted = ranked.map(entry => entry[key]).filter(Number.isFinite).sort((x, y) => y - x)
                .map(value => key === 'grow' ? value + ' min' : format(value));
            const missing = Array(ranked.length - sorted.length).fill('–');
            await press();
            assert.deepEqual(await values(), sorted.concat(missing));
            await press();
            assert.deepEqual(await values(), sorted.reverse().concat(missing));
        }
        const byName = table.getByRole('button', { name: 'Animal', exact: true });
        await byName.evaluate(el => el.scrollIntoView({ block: 'center' }));
        await byName.click();
        assert.deepEqual(await table.locator('tbody th').allTextContents(), options);
        assert.deepEqual(await page.locator('.gn-buys tbody a').allTextContents(), [...bestBuys(ranked), ...bestBuys(ranked, 'grow')].map(entry => entry.name));
        if (width <= 375) assert.equal((await table.locator('tbody th').first().boundingBox()).width, 150);
        assert.equal(await page.locator('.board-scroll .faq details[open]').count(), 1);
        assert.equal(await page.locator('.side .faq').count(), 0);
        if (game.pages) {
            await table.locator(`a[href="${path}/${a.slug}"]`).click();
            await page.locator(`[data-game-animal][data-slug="${a.slug}"]`).waitFor();
            await page.goto(origin + path);
            await page.locator(`[data-game-board] a[href="#${a.slug}"]`).click();
        } else await table.locator(`a[href="#${a.slug}"]`).click();
        const detail = page.locator(`.gn details#${a.slug}[open]`);
        await detail.waitFor();
        await fits(page);
        assert.equal(await detail.locator('a').count(), 1);
        assert.equal(await detail.locator('a').getAttribute('href'), '/stats/' + a.slug);
        await page.goto(origin + path + '#' + b.slug);
        await page.locator(`.gn details#${b.slug}[open]`).waitFor();
        await page.goto(origin + path + '#real-animals');
        await page.locator('[data-other-boards] .tier-board').waitFor();
        assert.equal(await page.locator('[data-real]').getAttribute('aria-pressed'), 'true');
        await fits(page);
    });
}
