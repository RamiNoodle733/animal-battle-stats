'use strict';

// After the site build. Only local assets and made-up API replies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const { answers, deal, dealExtra, dayStart, EXTRAS } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, replayRow } = require('../lib/extreme');
const { rowKey } = require('../lib/extreme-record.mjs');
const { addGames, newSave, unpackGrades } = require('../lib/extreme-pay.mjs');

test('guest finishes both kinds, pay answers first, a failed record retries on the profile', { timeout: 120000 }, async t => {
    const server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const origin = 'http://127.0.0.1:' + server.address().port;
    const webkit = process.env.BROWSER === 'webkit';
    const browser = await playwright[webkit ? 'webkit' : 'chromium'].launch(webkit ? {} : {
        channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined)
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    page.setDefaultTimeout(20000);
    await page.clock.install({ time: dayStart(5) + 43200000 });
    const animals = require('../dist/data/animals-lite.json');
    const fighters = fightersOf(animals);
    const names = new Map(animals.map(a => [a.s, a.n]));
    const daily = { d: 5, r: null, p: answers(engine, fighters, deal(5, pools)).map(a => a.slug) };
    const animal = 'otter';
    await page.addInitScript(slug => localStorage.setItem('abs:first-fights', JSON.stringify([slug])), animal);
    const extra = { d: 5, r: 4711, animal, p: answers(engine, fighters, dealExtra(4711, pools, animal)).map(a => a.slug) };
    const expected = [daily, extra].map(round => replayRow(round, fighters));
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('abs-rounds') || '[]'));
    let user = null;
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    const calls = [];
    const records = [];
    const errors = [];
    page.on('pageerror', error => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) errors.push(error.message); });
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const reply = (data, status = 200) => route.fulfill({ status, json: { success: status === 200, data } });
        switch (url.searchParams.get('action')) {
            case 'me': return reply({ user });
            case 'allowance': return reply({ accepted: true, left: null, position: 1 });
            case 'profile': return reply({ user: { ...user, titles: [], mains: [], collection: { count: 0, best: [] },
                extreme: { ...user.economy.extreme, best: 1, top: expected[0].s, average: expected[0].s, days: [[5, expected[0].s, expected[0].g]] } } });
            case 'extreme': {
                calls.push('pay');
                await hold;
                const { s: score, g } = expected[0];
                const [paid] = addGames(newSave(), [{ day: 5, score, picks: daily.p, grades: unpackGrades(g) }], 5);
                const game = { ...paid, picks: daily.p };
                user.economy.extreme = { ...user.economy.extreme, last: 5, streak: 1, game, played: 1, extra: { left: 9, played: 1, top: expected[1].s } };
                calls.push('answered');
                return reply({ action: 'extreme_diff', days: [paid], rounds: { rounds: [extra.r], xp: 40, coins: 50 },
                    coins: paid.coins + 50, xp: paid.xp + 40, levelsGained: [], wallet: paid.coins + 50,
                    progression: { level: 3, xp: 5, xpToNext: 500 }, economy: user.economy });
            }
            case 'record':
                if (req.method() === 'GET') return reply(require('../lib/extreme-record.mjs').addUp(expected));
                calls.push('record');
                records.push(req.postDataJSON());
                if (records.length === 1) return reply(null, 503);
                return reply({ kept: expected.map(rowKey), refused: [] });
            default: return reply(null, 503);
        }
    });
    const phase = want => page.waitForFunction(name => document.querySelector('[data-extreme]')?.dataset.phase === name, want);
    const play = async picks => {
        for (const slug of picks) {
            await phase('pick');
            await page.fill('[data-input]', names.get(slug));
            await page.keyboard.press('Enter');
            await page.clock.runFor(9000);
            await phase('verdict');
            await page.locator('[data-next]').tap();
        }
        await phase('over');
        await page.clock.runFor(1500);
    };
    await page.goto(origin + '/extreme-diff');
    await page.locator('[data-play]:enabled').tap({ force: true });
    await page.evaluate(n => { window.originalRandom = Math.random; Math.random = () => n; }, (extra.r + 0.5) / EXTRAS);
    await play(daily.p);
    assert.deepEqual(await saved(), expected.slice(0, 1));
    await page.locator('[data-again]').tap();
    await phase('pick');
    await page.evaluate(() => { Math.random = window.originalRandom; });
    await play(extra.p);
    assert.deepEqual(await saved(), expected);
    assert.deepEqual(calls, []);

    user = { id: 'p1', username: 'TestOtter', displayName: 'TestOtter', level: 3, xp: 5, xpToNext: 500, battlePoints: 0,
        economy: { extreme: { day: 5, streak: 0, played: 0, last: null, game: null, extra: { left: 10, played: 0, top: 0 } }, ready: 0 } };
    const paying = page.waitForRequest(/action=extreme$/);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const request = await paying;
    const start = request.postDataJSON().rounds[0].start;
    assert.match(start, /^extra-4711-[a-f0-9]{24}$/);
    assert.deepEqual(request.postDataJSON(), { games: [{ day: 5, picks: daily.p }], rounds: [{ round: extra.r, picks: extra.p, start, animal }] });
    await page.clock.runFor(1500);
    assert.deepEqual(calls, ['pay']);
    const failed = page.waitForResponse(/action=record$/);
    release();
    assert.equal((await failed).status(), 503);
    assert.deepEqual(await saved(), expected);
    assert.deepEqual(calls, ['pay', 'answered', 'record']);
    await page.goto(origin + '/profile');
    await page.waitForFunction(() => !JSON.parse(localStorage.getItem('abs-rounds') || '[]').length);
    assert.deepEqual(records, [{ rounds: [daily, extra] }, { rounds: [daily, extra] }]);
    assert.deepEqual(calls, ['pay', 'answered', 'record', 'record']);
    assert.deepEqual(errors, []);
});
