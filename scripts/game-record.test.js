'use strict';

// Run after the site build. All account and game data belongs to this test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { makeRow, addGames } = require('../lib/game-record.mjs');
const { addUp } = require('../lib/extreme-record.mjs');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { replay } = require('../lib/rare');
const d = 4;
const typed = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
const picks = replay({ day: d, typed }).picks;
const extreme = { day: d, streak: 0, best: 0, played: 0, last: null, top: 0, average: 0, days: [], extra: { left: 10 } };
const player = { id: 'test', username: 'TestEmu', displayName: 'TestEmu', level: 2, xp: 4, xpToNext: 500, titles: [], mains: [],
    collection: { count: 0, best: [] }, extreme, economy: { extreme, ready: 0 } };
let server, browser, origin = process.env.ORIGIN;
before(async () => {
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const safari = process.env.BROWSER === 'webkit';
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : {
        channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined)
    });
});
after(async () => { await browser?.close(); server?.close(); });

async function checkLine(page, game) {
    const link = page.locator('[data-game-record="' + game + '"]');
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), '/profile?game=' + game + '#record');
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await link.evaluate(el => {
        const style = getComputedStyle(el);
        // One line of words. The link itself may be taller, so that a finger hits it.
        const words = document.createRange();
        words.selectNodeContents(el);
        return el.scrollWidth <= el.clientWidth + 1 && words.getBoundingClientRect().height <= parseFloat(style.lineHeight) + 1 &&
            parseFloat(style.fontSize) >= 14 && el.offsetWidth <= 320 && document.documentElement.scrollWidth <= innerWidth + 1;
    }));
    assert.match(await link.textContent(), game === 'mystery' ? /You found 2 of 2|First try 2 times/ : /Rarest so far|Your best/);
    await link.click();
    await page.locator('#record button[data-game="' + game + '"][aria-pressed=true]').waitFor();
}

for (const [width, height] of [[375, 812], [320, 568]]) for (const account of [false, true]) {
    test((account ? 'signed in' : 'guest') + ' finishes both games and opens their records at ' + width, async t => {
        const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true,
            reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US' });
        const errors = [];
        page.on('pageerror', e => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(e.message)) errors.push(e.message); });
        t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
        await page.clock.setFixedTime(dayStart(d) + 43200000);
        const rows = [
            makeRow({ game: 'mystery', d: 3 }, { tries: ['giraffe'], found: true }),
            makeRow({ game: 'zoom', d, code: '7n7fm' }, { got: [0, 80, 100, 100, 20] }),
            makeRow({ game: 'lion', d, code: '12345-1' }, { won: true, points: 90 })
        ];
        await page.addInitScript(({ rows, account, typed, picks, d }) => {
            if (sessionStorage.getItem('setup')) return;
            sessionStorage.setItem('setup', 'done');
            if (!account) for (const row of rows) localStorage.setItem('abs-record-' + row.game, JSON.stringify([{ ...row, answer: { game: row.game } }]));
            localStorage.setItem('abs-rare-' + d, JSON.stringify({ typed: typed.slice(0, 6),
                picks: picks.slice(0, 6).map(([name, points, photo]) => ({ name, points, photo })) }));
        }, { rows, account, typed, picks, d });
        await page.route('**/*', async route => {
            const req = route.request();
            const url = new URL(req.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname.startsWith('/data/rare/names/')) {
                const response = await fetch(url);
                return route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
            }
            if (!url.pathname.startsWith('/api/')) return route.continue();
            const ok = data => route.fulfill({ json: { success: true, data } });
            switch (url.searchParams.get('action')) {
                case 'me': case 'profile': return ok({ user: account ? player : null });
                case 'record': return ok(addUp([]));
                case 'game-record': {
                    if (req.method() === 'GET') return ok(addGames(rows));
                    const { rounds } = req.postDataJSON();
                    for (const item of rounds) {
                        if (item.game === 'mystery') {
                            assert.deepEqual(item.tries, ['bald-eagle']);
                            rows.push(makeRow(item, { tries: item.tries, found: true }));
                        } else {
                            assert.deepEqual(item.typed, typed);
                            rows.push(makeRow(item, { picks }));
                        }
                    }
                    return ok({ kept: rounds.map((_, i) => i), refused: [] });
                }
                default: return route.fulfill({ status: 503, json: { success: false } });
            }
        });
        await page.goto(origin + '/mystery-fighter');
        await page.locator('[data-mystery][data-phase=pick] [data-input]').fill('Bald Eagle');
        await page.locator('[data-list] li').filter({ hasText: /bald eagle/i }).first().click();
        await checkLine(page, 'mystery');
        await page.goto(origin + '/rare-spawn');
        await page.locator('[data-rare][data-phase=start] [data-play]').click();
        await page.locator('[data-text]').fill(typed[6]);
        await page.keyboard.press('Enter');
        await page.locator('[data-rare][data-phase=show] [data-next]').click();
        await checkLine(page, 'rare');
        const bar = page.getByRole('group', { name: 'Game records' });
        const { OPEN, TITLE } = require('../astro/src/lib/heard.mjs');
        assert.deepEqual(await bar.locator('button').allTextContents(), ['Mystery Fighter', TITLE, 'Way Too Close', 'Don’t Wake the Lion']);
        assert.match(await page.locator('#record').textContent(), OPEN ? /Best score.*Rarest named/s : /Best points.*Rarest named/s);
        const mystery = bar.getByRole('button', { name: 'Mystery Fighter' });
        await mystery.press('Enter');
        assert.equal(await mystery.getAttribute('aria-pressed'), 'true');
        assert.match(await page.locator('#record').textContent(), /Fewest tries.*Tried most/s);
        await bar.getByRole('button', { name: 'Don’t Wake the Lion' }).click();
        assert.match(await page.locator('#record').textContent(), /Lasted longest/);
        assert.ok(await bar.evaluate(el => el.scrollWidth > el.clientWidth && document.documentElement.scrollWidth <= innerWidth + 1));
    });
}
