'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { dayIndex, normalizeEconomy, economyState } = require('../lib/economy');
const { showcase } = require('../lib/player-profile');
const { deal } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, replay } = require('../lib/extreme');
const extreme = require('../lib/extreme-pay.mjs');
const mystery = require('../astro/src/lib/mystery.mjs');
const rare = require('../astro/src/lib/rare-day.mjs');
const day = require('../data/rare-days.json').first;
const now = dayStart(day) + 43200000;
const live = 'https://animalbattlestats.com';
let browser, server, origin, user, store;
function fixtures(animals) {
    const fighters = fightersOf(animals);
    const pools = require('../data/extreme-diff-fighters.json');
    const plan = require('../data/mystery-fighters.json');
    const eco = { extreme: extreme.newSave(), mystery: mystery.newSave(), rare: rare.newSave() };
    store = {};
    for (const d of [day - 3, day - 2, day]) {
        const used = new Set();
        const picks = deal(d, pools).map(({ arena, slug }) => {
            const pick = [...fighters[arena].keys()].find(one => one !== slug && !used.has(one));
            used.add(pick);
            return pick;
        });
        const entry = replay({ day: d, picks }, fighters);
        extreme.addGames(eco.extreme, [entry], day);
        store['abs-extreme-diff-' + d] = { picks, score: entry.score };
        eco.extreme.game = { day: d, picks, score: entry.score, streak: 4, ...extreme.payFor(entry.score, 4) };
    }
    for (const d of [day - 1, day]) {
        const tries = [mystery.hiddenOn(d, plan)];
        mystery.addDays(eco.mystery, [{ day: d, tries, found: true }]);
        store['abs-mystery-' + d] = { tries, over: true };
        eco.mystery.game = { day: d, tries, found: true, points: 800, streak: 4, ...mystery.payFor(800, 4) };
    }
    const typed = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
    const game = require('../lib/rare').replay({ day, typed });
    rare.addDays(eco.rare, [game]);
    eco.rare.game = { ...game, streak: 4, ...rare.payFor(game.points, 4) };
    store['abs-rare-' + day] = { typed, picks: game.picks.map(([name, points, photo]) => ({ name, points, photo })) };
    user = { id: 'p1', username: 'test_owl', displayName: 'test_owl', level: 5, xp: 7, xpToNext: 30, battlePoints: 1000,
        ...showcase(eco, { own: true, now }), economy: economyState(normalizeEconomy(eco, dayIndex(now)), now) };
    assert.equal(user.extreme.streak, 4);
}

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    fixtures(await (await fetch(origin + '/data/animals-lite.json')).json());
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

for (const [width, height] of [[375, 812], [320, 568]]) for (const member of [false, true]) {
    test(`daily games, profile and rewards agree for ${member ? 'an account' : 'a guest'} at ${width} x ${height}`, async t => {
        const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true,
            serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
        t.after(() => context.close());
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) errors.push(error.message); });
        await page.clock.install({ time: now });
        await page.addInitScript(({ store, member }) => {
            for (const [key, value] of Object.entries(store)) localStorage.setItem(key, JSON.stringify({ ...value, saved: member }));
        }, { store, member });
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== live) return route.abort();
            if (!url.pathname.startsWith('/api/')) {
                const response = await fetch(origin + url.pathname + url.search);
                return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || undefined,
                    body: Buffer.from(await response.arrayBuffer()) }).catch(() => {});
            }
            const reply = data => route.fulfill({ json: { success: true, data } });
            switch (url.searchParams.get('action')) {
                case 'me': case 'profile': return reply({ user: member ? user : null });
                case 'hub': return reply({ ...user.economy, wallet: user.battlePoints, progression: { level: 5, xp: 7, xpToNext: 30 } });
                case 'rivals': return reply({ rivals: [], added: [] });
                case 'providers': return reply({});
                default: return route.fulfill({ status: 401, json: {} });
            }
        });
        for (const path of ['/extreme-diff', '/mystery-fighter', '/rare-spawn', '/profile', '/rewards']) {
            await page.goto(live + path);
            const hud = page.locator('[data-hud-streak][aria-label="4 days in a row"]');
            await hud.waitFor();
            assert.equal(await hud.locator('b').innerText(), '4', path);
            const selector = path === '/profile' ? (member ? '[data-p-nums] div:last-child dd' : '[data-p-record] .pr-tiles div:last-child b')
                : path === '/rewards' ? '[data-x-run] b' : '[data-pay-lines] li';
            const number = page.locator(selector).filter({ hasText: selector.endsWith('li') ? /4 days in a row/ : /^4$/ });
            await number.waitFor();
            assert.ok(await number.evaluate(node => {
                const rect = node.getBoundingClientRect();
                return rect.left >= -1 && rect.right <= innerWidth + 1 && parseFloat(getComputedStyle(node).fontSize) >= 14;
            }), path);
            assert.deepEqual(errors, [], path);
        }
    });
}
