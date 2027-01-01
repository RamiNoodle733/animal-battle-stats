'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { dayStart } = require('../lib/game-day.mjs');
const { games } = require('../data/roblox-animal-games.json');
const { LEFT } = require('./page-errors');
const path = '/tier-list/feral-animal-survival';
const { firstFeralDay, dailyResult } = require('../test/helpers/game-cards.cjs');
const { LABELS, squares } = require('../astro/src/lib/extreme-diff.mjs');
const { picks, plan, animals, grades, results, points, extremes } = firstFeralDay();
const first = animals.get(plan.days[0][0]);
let browser, server, origin;

before(async () => {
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

async function phone(t, width = 375, time = dayStart(6) + 3600000) {
    const page = await browser.newPage({ timezoneId: 'UTC', viewport: { width, height: width === 375 ? 667 : 568 },
        reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.setDefaultTimeout(10000);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(origin).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        return route.fulfill({ json: url.pathname === '/api/tally' ? { people: 0, animals: {} } : { success: true, data: { user: null } } });
    });
    await page.addInitScript(time => {
        const start = Date.now();
        const real = Date.now;
        window.advance = 0;
        Date.now = () => time + real() - start + window.advance;
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
    }, time);
    return page;
}

async function fits(page) {
    assert.ok(await page.evaluate(() => [document.documentElement, document.querySelector('.board-scroll'),
        ...document.querySelectorAll('.gd-grid,.gd-grid span')].every(el => el.scrollWidth <= el.clientWidth + 1)));
}
const entry = '.gf [data-day-start]';
const ready = '.gd-grid[data-ready]';
for (const width of [375, 320]) test('two actions and a playable grid at ' + width, async t => {
    const page = await phone(t, width);
    const chunks = [];
    page.on('request', r => { if (/\/game-day\.(?:[\w-]+\.)?js/.test(r.url())) chunks.push(r.url()); });
    await page.goto(origin + path);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    // On the built site the small helper that knows what day it is has the same name, and most pages load it.
    const early = chunks.length;
    assert.ok(early <= 1, chunks.join(' '));
    assert.equal(await page.locator('.gf [data-fight].btn-gold').count(), 0);
    assert.equal(await page.locator(entry + ' small').innerText(), `Who barely beats the ${first.name}?`);
    await fits(page);
    if (width === 375) {
        for (const selector of ['[data-fight]', entry]) assert.ok(await page.locator(selector).evaluate(el => {
            const r = el.getBoundingClientRect();
            const dock = document.querySelector('.dock').getBoundingClientRect();
            return r.top > 0 && r.bottom <= dock.top && el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
        }), selector);
    }
    await page.locator(width === 375 ? entry : '.tl-round [data-day-start]').click();
    await page.waitForSelector(ready);
    assert.ok(chunks.length > early, 'the round comes with the tap');
    await page.waitForSelector(ready);
    assert.equal(await page.locator('[data-pick]').count(), animals.size);
    assert.equal(await page.locator('[data-pick="polar-bear"]').isDisabled(), true);
    const tiles = await page.locator('[data-pick]').evaluateAll(list => list.map(el => {
        const { top, width, height } = el.getBoundingClientRect();
        return { top, width, height, name: el.getAttribute('aria-label') };
    }));
    assert.equal(tiles.filter(a => a.top === tiles[0].top).length, width === 375 ? 6 : 5);
    assert.ok(tiles.every(a => a.name && a.width >= 48 && a.height >= 52));
    assert.ok(await page.locator('.gd-grid span').evaluateAll(labels => labels.every(label => label.scrollHeight <= 25)));
    await fits(page);
    await page.evaluate(() => { window.advance = 31000; });
    await page.waitForSelector('.gd .g-none');
    assert.equal(await page.locator('.gd .g-none').textContent(), 'AFK');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-feral-6')).picks), [null]);
});

test('seven picks, reload, two wolves, exact score, invite and a finished day', async t => {
    const page = await phone(t);
    await page.goto(origin + path);
    await page.locator(entry).press('Enter');
    for (const [i, slug] of picks.entries()) {
        await page.waitForSelector(ready);
        if (i === 3) {
            await page.reload();
            assert.equal(await page.locator(entry + ' b').textContent(), 'Go on: fight 4 of 7');
            await page.locator(entry).click();
            await page.waitForSelector(ready);
            assert.equal(await page.locator('.gd h2').textContent(), 'Who barely beats 2 Gray Wolves?');
            assert.equal(await page.locator('.gd-foe img').count(), 2);
            assert.ok(await page.locator('[data-pick="hippopotamus"]').isDisabled());
            assert.ok(await page.locator('[data-pick="gray-wolf"]').isDisabled());
        }
        await fits(page);
        await page.locator('[data-pick="' + slug + '"]').click();
        assert.equal(await page.locator('.gd [role=status] h3').textContent(), LABELS[grades[i]]);
        assert.equal(await page.locator('.gd-points').textContent(), '+' + results[i].points);
        await page.locator('[data-advance]').press(i % 2 ? 'Enter' : 'Space');
    }
    assert.equal(await page.locator('.gd-total').textContent(), points + ' / 700');
    assert.ok((await page.locator('.gd').innerText()).includes('Best possible today: ' + plan.best[0]));
    assert.equal(await page.locator('.gd tr').count(), 8);
    assert.deepEqual(await page.locator('.gd-stats div').allInnerTexts().then(all => all.map(one => one.replace(/\s+/g, ' '))),
        ['1 day played', points + ' your best', points + ' average', extremes + (extremes === 1 ? ' extreme diff' : ' extreme diffs')]);
    assert.equal(await page.locator('.gd details').count(), 0);
    await page.locator('.gd [data-share]').click();
    const url = origin + path + '#beat-' + points + '-' + plan.first;
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied), `${points} of 700 in today’s 7 FERAL fights ${squares(results)} Who barely beats the ${first.name}?\n${url}`);
    await page.locator('.gd .join-other').click();
    await page.waitForSelector('.gd input[name=username]');
    assert.equal(await page.locator('.gd input[name=password]').count(), 0);
    await fits(page);
    await page.reload(); // as after making the account: the score is open again
    await page.waitForSelector('.gd-total');
    await page.locator('.gd [data-duel]').click();
    await page.reload();
    assert.equal(await page.locator(entry + ' b').textContent(), `Today: ${points} points`);
    assert.equal(await page.locator('.gd-total').count(), 0);
    assert.equal(await page.locator('.gf [data-fight].btn-gold').count(), 1);
    await page.locator(entry).click();
    await page.waitForSelector('.gd-total');
    const friend = await phone(t);
    await friend.goto(url);
    assert.equal(await friend.locator(entry + ' b').textContent(), `Beat ${points}: the same 7 fights`);
    assert.ok(await friend.locator(entry).evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
    const later = await phone(t, 375, dayStart(7));
    await later.goto(url);
    assert.equal(await later.locator(entry + ' b').textContent(), 'Play today’s 7 fights');
});

test('midnight keeps the original seven and then offers a new day', async t => {
    const page = await phone(t);
    await page.goto(origin + path);
    await page.locator(entry).click();
    await page.waitForSelector(ready);
    await page.locator('[data-pick="hippopotamus"]').click();
    await page.evaluate(() => { window.advance = 86400000; document.dispatchEvent(new Event('visibilitychange')); });
    for (const slug of picks.slice(1)) {
        await page.locator('[data-advance]').click();
        await page.waitForSelector(ready);
        await page.locator('[data-pick="' + slug + '"]').click();
    }
    await page.locator('[data-advance]').click();
    assert.equal(await page.locator('.gd-total').textContent(), points + ' / 700');
    await page.locator('[data-duel]').click();
    assert.equal(await page.locator(entry + ' b').textContent(), 'Play today’s 7 fights');
    await page.locator(entry).click();
    await page.waitForSelector(ready);
    assert.ok((await page.locator('.gd h2').textContent()).includes(animals.get(plan.days[1][0]).name));
    for (let i = 0; i < 7; i++) {
        await page.waitForSelector(ready);
        await page.locator('[data-pick]:enabled').first().click();
        await page.locator('[data-advance]').click();
    }
    assert.equal(await page.locator('.gd details').getAttribute('open'), null);
    await page.locator('.gd summary').click();
    assert.equal(await page.locator('.gd details tr').count(), 7);
    const answers = [...animals.values()].filter(a => a !== first).map(a => ({ name: a.name, hp: dailyResult(a, first, 1).hp })).filter(a => a.hp);
    const least = Math.min(...answers.map(a => a.hp));
    const [foe, answer, hp] = await page.locator('.gd details tr').first().locator('td').allTextContents();
    assert.deepEqual([foe, hp], [first.name, least + '%']);
    assert.ok(answers.some(a => a.name === answer && a.hp === least), answer);
});

for (const [code, short] of [['savannah', 'Savannah Life'], ['pixel', 'Pixel Savannah']]) test(short + ' deals its own seven, with hits instead of bites', async t => {
    const plan = require('../data/game-days.json')[code], cards = require('../data/game-numbers.json')[code].animals;
    const tiles = games.find(game => game.code === code).animals.length;
    const list = '/tier-list/' + games.find(game => game.code === code).key;
    for (const width of [320, 375]) {
        const page = await phone(t, width, dayStart(plan.first) + 3600000);
        await page.goto(origin + list);
        assert.equal(await page.locator('.gf [data-fight].btn-gold').count(), 0);
        assert.equal(await page.locator('.tl-round a').count(), 0);
        assert.match(await page.locator(entry + ' small').innerText(), /^Who barely beats the \S.*\?$/);
        await fits(page);
        await page.locator(entry).click();
        let tips = 0;
        for (const [i, key] of plan.days[0].entries()) {
            await page.waitForSelector(ready);
            const [slug, n = 1] = key.split('*').reverse();
            assert.equal(await page.locator('.gd-foe img').count(), Number(n));
            assert.equal(await page.locator('[data-pick]').count(), tiles);
            const { damage, plates } = cards[slug];
            assert.equal(await page.locator('.gd-rate:not(.gd-tip)').innerText(), damage + ' damage per hit' + (plates ? ', ' + plates + ' armor' : '') + (n > 1 ? ' each' : ''));
            assert.ok(await page.locator('[data-pick="' + slug + '"]').isDisabled());
            const asked = await page.locator('.gd').innerText();
            assert.doesNotMatch(asked, /bite|a second|amber/i);
            if (/They all hit at once/.test(asked)) { tips++; assert.ok(n > 1); }
            await fits(page);
            await page.locator('[data-pick]:enabled').nth(i).click();
            await page.locator('.gd [role=status] h3').waitFor();
            await page.locator('[data-advance]').click();
        }
        assert.equal(tips, 1, 'the first group is explained once');
        assert.match(await page.locator('.gd-total').textContent(), /^\d+ \/ 700$/);
        assert.match(await page.locator('.gd').innerText(), new RegExp('Best possible today: ' + plan.best[0]));
        assert.equal(await page.locator('.gd tr').count(), 8);
        assert.equal(await page.locator('.gd details').count(), 0, 'nobody could play the day before the first');
        await page.locator('.gd [data-share]').click();
        await page.waitForFunction(() => window.copied);
        assert.match(await page.evaluate(() => window.copied), new RegExp('^\\d+ of 700 in today’s 7 ' + short + ' fights .+\\nhttps?://[^/]+' + list + '#beat-\\d+-9$', 'u'));
    }
});

test('other tier pages keep their links', async t => {
    const page = await phone(t);
    for (const game of games.filter(g => !g.daily)) {
        await page.goto(origin + '/tier-list/' + game.key);
        assert.equal(await page.locator('[data-day-start]').count(), 0);
        assert.equal(await page.locator('.tl-round a').getAttribute('href'), '/round/' + game.round + '#play');
    }
});
