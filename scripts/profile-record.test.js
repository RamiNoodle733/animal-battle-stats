'use strict';

// After the site build, with local photos and made-up answers.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { addUp } = require('../lib/extreme-record.mjs');
const { fightersOf, replayRow } = require('../lib/extreme');
const { dayStart, deal, fight } = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const engine = require('../js/battle-engine');
const animals = require('../dist/data/animals-lite.json');
const models = fightersOf(animals);
const day = 9;
const row = { d: 8, r: null, p: ['emu', 'cheetah', 'orca', 'elk', 'leopard', 'blue-whale', null],
    o: ['cheetah', 'emu', 'blue-whale', 'leopard', 'elk', 'orca', 'elk'], g: 'eehldxa', x: 2, h: [1, 10, 20, 80, 0, 2, 100], s: 290 };
const stats = { ...addUp([row, { ...row, r: 11 }]), week: { extreme: 4, place: 3 } };
const extreme = { day, streak: 1, best: 1, played: 1, last: 8, top: row.s, average: row.s, days: [[8, row.s, row.g]], extra: { left: 10 } };
const player = { username: 'TestEmu', displayName: 'TestEmu', level: 2, xp: 4, xpToNext: 500, titles: [], mains: [],
    collection: { count: 0, best: [] }, extreme, economy: { extreme, ready: 0 } };
const sizes = [[320, 568], [375, 812], [1366, 768]];
const longNames = { emu: 'Southern White Rhinoceros', cheetah: 'Western Lowland Gorilla' };
let server, origin, browser;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, path, { user = null, record = stats, rows = [], game, long, motion = 'reduce', width = 320, height = 568 } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600,
        reducedMotion: motion, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', error => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.clock.setFixedTime(dayStart(day) + 43200000);
    await page.addInitScript(({ rows, game, day }) => {
        localStorage.setItem('abs-rounds-import', 'done');
        localStorage.setItem('abs-rounds', JSON.stringify(rows));
        if (game) localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify(game));
    }, { rows, game, day });
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        if (long && url.pathname === '/data/animals-lite.json') return route.fulfill({ json: animals.map(a => ({ ...a, n: longNames[a.s] || a.n })) });
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const reply = data => route.fulfill({ json: { success: true, data } });
        switch (url.searchParams.get('action')) {
            case 'me': return reply({ user });
            case 'profile': return reply({ user });
            case 'user': return reply({ user: player });
            case 'record':
                if (record instanceof Promise) return reply(await record);
                if (path.startsWith('/profile/')) assert.equal(url.searchParams.get('username'), player.username);
                return reply(record);
            default: return route.fulfill({ status: 503, json: { success: false } });
        }
    });
    await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
    return page;
}

async function fits(page) {
    await page.evaluate(() => document.fonts.ready);
    const tooWide = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        return [document.documentElement, ...document.querySelectorAll('[data-p-record], [data-p-record] *, [data-round-record]')]
            .filter(el => el.offsetWidth && (el.getBoundingClientRect().right > width + 1 || el.getBoundingClientRect().left < -1 || (el.clientWidth && el.scrollWidth > el.clientWidth + 1)))
            .map(el => el.className || el.tagName);
    });
    assert.deepEqual(tooWide, []);
}

for (const [width, height] of sizes) test('own record with long names at ' + width, async t => {
    const page = await visit(t, '/profile#record', { user: player, long: true, width, height });
    const box = page.locator('[data-p-record]');
    await box.waitFor();
    assert.match(await box.textContent(), /4\s*extreme diffs\s*4 in daily fights this week, 3rd most of everybody/);
    assert.match(await box.textContent(), /How your fights ended/);
    assert.match(await box.textContent(), /Your closest win ever/);
    assert.match(await box.textContent(), /Your main/);
    assert.match(await box.textContent(), /Animals you’ve used/);
    assert.equal(await box.locator('.pr-bars li').count(), 7);
    assert.equal(await box.locator('.pr-bars .g-extreme i').evaluate(el => el.style.width), '100%');
    assert.equal(await box.locator('.pr-bars .g-high i').evaluate(el => el.style.width), '50%');
    assert.equal(await box.locator('.pr-fight p').textContent(), 'Southern White Rhinoceros beat Western Lowland Gorilla with 1 HP left');
    assert.deepEqual(await box.locator('.pr-fight a').evaluateAll(links => links.map(a => a.pathname)), ['/stats/emu', '/stats/cheetah']);
    assert.equal(await box.evaluate(el => el.style.getPropertyValue('--progress')), '');
    const [card, record, days] = await Promise.all(['.pf-who', '#record', '.pf-days'].map(s => page.locator(s).boundingBox()));
    assert.ok(width < 1000 ? record.y >= card.y + card.height : record.x >= card.x + card.width);
    assert.ok(days.y >= record.y + record.height);
    await fits(page);
});

test('public profile, one extreme diff, no place, skips omitted and motion runs once', async t => {
    const record = { ...addUp([{ ...row, g: 'ehmlnxa' }]), week: { extreme: 1, place: null } };
    const page = await visit(t, '/profile/TestEmu#record', { record, motion: 'no-preference' });
    const box = page.locator('#record');
    await page.waitForFunction(() => document.querySelector('#record').style.getPropertyValue('--progress') === '1');
    assert.match(await box.textContent(), /1\s*extreme diff\s*1 in daily fights this week\s*1Round(?!s)/);
    assert.equal(await box.locator('.pr-tiles > div').last().textContent(), '1Day in a row');
    assert.deepEqual(await box.locator('h2').allTextContents(), ['How the fights ended', 'Closest win ever', 'Main', 'Animals used']);
    assert.equal(await box.locator('.pr-bars li').count(), 6);
    await page.locator('.pf-days').scrollIntoViewIfNeeded();
    await box.scrollIntoViewIfNeeded();
    assert.equal(await box.evaluate(el => el.style.getPropertyValue('--progress')), '1');
    await fits(page);
});

test('the most extreme diffs of the week', async t => {
    const page = await visit(t, '/profile/TestEmu#record', { record: { ...stats, week: { extreme: 4, place: 1 } } });
    const box = page.locator('[data-p-record]');
    await box.waitFor();
    assert.match(await box.textContent(), /4 in daily fights this week, nobody has more/);
});

test('guest can keep device rounds in place', async t => {
    const page = await visit(t, '/profile', { rows: [row] });
    await page.getByText('Your stats on this device').waitFor();
    assert.match(await page.locator('#record').textContent(), /2\s*extreme diffs/);
    assert.equal(await page.locator('.pf-days').isVisible(), false);
    await fits(page);
    await page.getByRole('button', { name: 'Another name' }).click();
    await page.locator('#record form input[name=username]').waitFor();
    assert.equal(await page.locator('#record form input[name=password]').count(), 0);
    assert.equal(new URL(page.url()).pathname, '/profile');
    await fits(page);
});

test('guest without rounds still goes to account entry', async t => {
    const page = await visit(t, '/profile');
    await page.waitForURL(/\/(login|signup)\?/);
    assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/profile');
});

test('no rounds offers play only to the owner', async t => {
    const record = addUp([]);
    const page = await visit(t, '/profile', { user: player, record });
    await page.getByText('Your stats start with your first round.').waitFor();
    assert.equal(await page.locator('[data-p-record] .btn').count(), 0, 'the card above already has the button');
    const other = await visit(t, '/profile/TestEmu', { record });
    await other.locator('[data-profile][data-state=public]').waitFor();
    await other.waitForLoadState('networkidle');
    assert.equal(await other.locator('#record').isVisible(), false);
});

for (const [width, height] of sizes) test('extra rounds older than the stats get one line at ' + width, async t => {
    const page = await visit(t, '/profile', { user: player, width, height, record: { ...addUp([{ ...row, g: 'lhnlxxa', h: [80, 30, 95, 80, 0, 2, 100], x: 0 }], { early: { rounds: 8, extreme: 2 } }), week: null } });
    const box = page.locator('[data-p-record]');
    await box.waitFor();
    const said = (await box.textContent()).replace(/\s+/g, ' ');
    assert.match(said, /2 extreme diffs/);
    assert.match(said, /9Rounds/);
    assert.match(said, /8 extra rounds are older than these stats\. Their 2 extreme diffs count, the other fights weren’t saved\./);
    assert.match(said, /Your closest win on record/);
    assert.doesNotMatch(said, /closest win ever/);
    await fits(page);
});

test('no wins shows the cutoff and no closest fight', async t => {
    const page = await visit(t, '/profile', { rows: [{ ...row, g: 'xxxxxxa', x: 0 }] });
    await page.getByText('Win with 15 HP or less and it counts here.').waitFor();
    assert.equal(await page.locator('.pr-fight').count(), 0);
    assert.doesNotMatch(await page.locator('#record').textContent(), /this week/);
});

function finished(n) {
    const picks = [];
    let needed = n;
    for (const { slug, arena } of deal(day, pools)) {
        const pool = models[arena];
        const options = [...pool.keys()].filter(s => s !== slug && !picks.includes(s));
        const close = s => fight(engine, pool.get(s), pool.get(slug), arena).grade === 'extreme';
        const pick = needed && options.find(close);
        if (pick) needed--;
        picks.push(pick || options.find(s => !close(s)));
    }
    const kept = replayRow({ d: day, r: null, p: picks }, models);
    assert.equal(kept.x, n);
    return kept;
}

for (const [n, lang, words] of [[0, 'en', ''], [1, 'en', '1 extreme diff, 3 in all'], [2, 'en', '2 extreme diffs, 4 in all'], [2, 'de', '2 Extreme Diffs, insgesamt 4']]) {
    test('finished round, ' + n + ' in ' + lang, async t => {
        const kept = finished(n);
        const page = await visit(t, '/extreme-diff?lang=' + lang, { rows: [row, kept], game: { picks: kept.p, score: kept.s } });
        await page.locator('[data-extreme][data-phase=over]').waitFor();
        const link = page.locator('[data-round-record]');
        if (!n) return assert.equal(await link.isVisible(), false);
        await page.getByText(words, { exact: true }).waitFor();
        assert.equal(await link.getAttribute('href'), '/profile#record');
        await fits(page);
    });
}

test('account total arrives without moving the result', async t => {
    const kept = finished(2);
    const game = { day, picks: kept.p, score: kept.s, saved: true, streak: 2, ...require('../lib/extreme-pay.mjs').payFor(kept.s, 2) };
    const user = { ...player, economy: { extreme: { ...extreme, last: day, game } } };
    let release;
    const record = new Promise(resolve => { release = resolve; });
    const page = await visit(t, '/extreme-diff', { user, game, record });
    const link = page.locator('[data-round-record]');
    await link.waitFor();
    assert.equal(await link.textContent(), '2 extreme diffs');
    await page.evaluate(() => document.fonts.ready);
    const position = () => page.locator('.xd-actions').boundingBox();
    const before = await position();
    release({ grades: { extreme: 17 } });
    await page.getByText('2 extreme diffs, 17 in all', { exact: true }).waitFor();
    assert.deepEqual(await position(), before);
});
