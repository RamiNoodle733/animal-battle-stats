'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const { dayNumber } = require('../lib/game-day.mjs');
const { LEFT } = require('./page-errors');
const dist = path.resolve('dist');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json',
    '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
let browser, server, origin;

before(async () => {
    server = http.createServer((req, res) => {
        const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = [name, name + '.html', name + 'index.html'].map(f => path.join(dist, f))
            .find(f => f.startsWith(dist + path.sep) && fs.statSync(f, { throwIfNoEntry: false })?.isFile());
        if (!file) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = process.env.ORIGIN || 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, width, n, mine, picked = true) {
    const page = await browser.newPage({ viewport: { width, height: 720 }, hasTouch: true, timezoneId: 'UTC', reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    const week = { n, starts: weekStart(n), ends: weekEnd(n), began: true };
    await page.clock.install({ time: week.starts + 3600000 });
    const player = { username: 'GoldTeam', profileUrl: '/profile/GoldTeam', profileAnimal: 'Honey Badger', wonLastWeek: n > 1 };
    const winner = { player, mine, ends: week.ends, xp: 1240 };
    if (mine) winner.allowed = ['honey-badger'];
    else Object.assign(winner, { animal: 'honey-badger', picked });
    await page.route('**/api/**', route => {
        const request = route.request();
        const action = new URL(request.url()).searchParams.get('action');
        const row = { ...player, rank: 1, rankedXp: 50, level: 2 };
        if (action === 'leaderboard') return route.fulfill({ json: {
            success: true, data: [row], week, nextOffset: null, ...(n > 1 && { winner })
        } });
        if (action === 'week-pick') {
            assert.deepEqual(request.postDataJSON(), { week: 1, animal: 'honey-badger' });
            delete winner.allowed;
            Object.assign(winner, { animal: 'honey-badger', picked: true });
        }
        const fixtures = {
            me: { user: null, ...(n > 1 && { weekFight: { name: player.username, animal: winner.animal, picked: winner.picked, ends: week.ends } }) },
            'week-pick': winner, providers: {}, week: { week, rows: [], players: 0, place: null },
            world: { day: dayNumber(week.starts), top: [], players: 0, finished: 0, mine: null }
        };
        return route.fulfill({ json: { success: true, data: fixtures[action] || [] } });
    });
    await page.goto(origin + '/community#players');
    await page.waitForSelector('[data-players] li');
    return page;
}

async function fits(page, selector) {
    const box = await page.locator(selector).boundingBox();
    assert.ok(box && box.width > 0 && box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1, selector);
}

for (const width of [320, 390]) {
    test('the winner picks once at ' + width, async t => {
        const page = await open(t, width, 2, true);
        const box = page.locator('[data-week-winner]');
        await box.getByText('You won the week', { exact: true }).waitFor();
        assert.match(await box.innerText(), /won last week with 1,240 XP\./);
        await box.locator('[data-input]').fill('honey badger');
        await box.locator('[data-slug="honey-badger"]').tap();
        await fits(page, '[data-week-winner] [data-input]');
        await box.getByRole('button', { name: 'Pick it' }).tap();
        await box.getByText('Everybody fights your Honey Badger until Monday, 8 AM').waitFor();
        assert.equal(await box.locator('[data-confirm]').count(), 0);
        await fits(page, '.win-line');
    });

    test('public pick and first land fight at ' + width, async t => {
        const page = await open(t, width, 2, false);
        const box = page.locator('[data-week-winner]');
        await box.getByText(/won last week with 1,240 XP and picked the Honey Badger/).waitFor();
        assert.equal(await box.locator('[data-confirm]').count(), 0);
        assert.equal(await box.locator('a[href="/profile/GoldTeam"]').innerText(), 'GoldTeam');
        await box.locator('[alt="Won last week"]').waitFor();
        await fits(page, '.win-line');
        await box.getByText('Fight it').tap();
        await page.getByText('Picked by GoldTeam, last week’s winner').waitFor();
        assert.match(await page.locator('[data-ask]').innerText(), /Honey Badger/i);
        assert.equal(await page.locator('[data-extreme]').getAttribute('data-arena'), 'land');
        await fits(page, '.week-credit');
        await fits(page, '[data-extreme] [data-input]');
    });
}

test('until the winner picks, the animal of their profile stands in and nobody reads that they picked it', async t => {
    const page = await open(t, 390, 2, false, false);
    const box = page.locator('[data-week-winner]');
    await box.getByText(/won last week with 1,240 XP\. The Honey Badger is their animal\./).waitFor();
    await box.getByText('Fight it').tap();
    await page.getByText('The animal of GoldTeam, last week’s winner').waitFor();
});

test('no winner before the first week ends', async t => {
    const page = await open(t, 320, 1, false);
    assert.equal(await page.locator('[data-week-winner]').isVisible(), false);
    assert.equal(await page.locator('.week-gold').count(), 0);
    await page.goto(origin + '/extreme-diff#winner');
    await page.waitForSelector('[data-play]:enabled');
    assert.equal(await page.locator('.week-credit').count(), 0);
});
