'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { FIRST, WEEK } = require('../astro/src/lib/week.mjs');
const { dayNumber, saveKey } = require('../astro/src/lib/extreme-diff-day.mjs');
const { payFor, EXTRA } = require('../lib/extreme-pay.mjs');
const { progressOf, totalXpForLevel, grantProgress } = require('../lib/xpSystem');
const { economyForUser } = require('../lib/rewards');
const grounds = require('../data/grounds.json');

const live = 'https://animalbattlestats.com';
const now = FIRST + 43200000;
const day = dayNumber(now);
const week = { n: 1, starts: FIRST, ends: FIRST + WEEK, began: true };
const picks = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const game = { day, picks, score: 420, streak: 1, ...payFor(420, 1) };
let browser, server, origin = process.env.ORIGIN;
before(async () => {
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

function account() {
    const extreme = { day, last: null, streak: 0, played: 0, best: 0, days: [], game: null, extra: { left: EXTRA.most } };
    const lifetimeXp = totalXpForLevel(4);
    return { id: 'p1', username: 'TestOtter', displayName: 'TestOtter', profileAnimal: 'Bengal Tiger',
        lifetimeXp, ...progressOf({ lifetimeXp }), battlePoints: 0, extreme, mains: [], titles: [],
        collection: { best: [], count: 0 }, economy: { ready: 0, extreme, place: 'forest', pickedPlace: true } };
}

async function visit(t, width, height, { guest = false, saved = false, broken = false } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760,
        locale: 'en-US', reducedMotion: width === 320 ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => { if (!/ViewTransition|Transition was/.test(error.message)) errors.push(error.message); });
    await page.clock.install({ time: now });
    await page.addInitScript(({ key, value }) => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        if (value && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
    }, { key: saveKey(day), value: saved ? game : null });
    const user = guest ? null : account();
    const photos = new Set();
    const choices = [];
    const rows = () => ['TestLynx', 'TestOtter', 'TestCrow'].map((username, i) => ({
        username, profileUrl: '/profile/' + username, profileAnimal: 'Bengal Tiger', rank: i + 1,
        level: i === 1 ? user?.level || 6 : 10, rankedXp: 200 - i * 20, place: i === 1 ? user?.economy.place || 'desert' : 'jungle'
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== live) return route.abort();
        const { pathname, search, searchParams } = url;
        if (pathname.startsWith('/images/grounds/')) {
            photos.add(pathname);
            if (broken && pathname.endsWith('forest-800.webp')) return route.abort();
        }
        if (!pathname.startsWith('/api/')) {
            const answer = await fetch(origin + pathname + search);
            const body = Buffer.from(await answer.arrayBuffer());
            return route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') || undefined, body }).catch(() => {});
        }
        const ok = data => route.fulfill({ json: { success: true, data } });
        switch (searchParams.get('action')) {
            case 'me':
            case 'profile': return ok({ user });
            case 'providers': return ok({});
            case 'hub': return ok(economyForUser({ ...user, economy: { place: user.economy.place } }, now));
            case 'place': {
                const { slug } = route.request().postDataJSON();
                choices.push(slug);
                user.economy.place = slug;
                return ok({ place: slug });
            }
            case 'leaderboard': return route.fulfill({ json: { success: true, board: searchParams.get('board'), week, data: rows(), count: 3, nextOffset: null } });
            case 'week': return ok({ week, players: 3, place: 2, xp: 180, missing: 21, next: rows()[0],
                rows: rows().map(row => ({ ...row, you: row.rank === 2 })) });
            case 'extreme': {
                const paid = grantProgress(user, game.xp);
                user.lifetimeXp += game.xp;
                Object.assign(user, progressOf({ lifetimeXp: user.lifetimeXp }));
                Object.assign(user.economy.extreme, { game, last: day, played: 1, streak: 1 });
                return ok({ action: 'extreme_diff', days: [game], coins: game.coins + paid.totalBpEarned, xp: game.xp,
                    newLevel: paid.level, levelCoins: paid.totalBpEarned, levelsGained: paid.levelsGained,
                    progression: progressOf(user), economy: user.economy });
            }
            default: return route.fulfill({ status: 401, json: {} });
        }
    });
    const go = path => page.goto(live + path);
    const fits = async () => {
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.deepEqual(errors, []);
    };
    return { page, go, fits, photos, choices };
}

for (const [width, height] of [[375, 812], [320, 568], [1366, 768]]) {
    test('tables, profile and levels at ' + width, async t => {
        const { page, go, photos, choices, fits } = await visit(t, width, height, { broken: width === 320 });
        await go('/community#players');
        const own = page.locator('[data-players] .is-me .av[style*="forest-96"]');
        await own.waitFor();
        await page.locator('[data-mid-tab="all"]').click();
        await page.locator('[data-mid-tab="all"][aria-selected="true"]').waitFor();
        await own.waitFor();
        assert.ok([...photos].every(url => url.endsWith('-96.webp')));
        await fits();
        const failure = width === 320 ? page.waitForEvent('requestfailed', request => request.url().endsWith('forest-800.webp')) : null;
        await go('/profile');
        const buttons = page.locator('[data-places] button');
        await buttons.first().waitFor();
        assert.equal(await buttons.count(), grounds.length);
        assert.ok(await page.locator('[data-place="canyon"]').isDisabled());
        assert.match(await page.locator('[data-place="canyon"]').textContent(), /Level 24/);
        if (width === 320) {
            await failure;
            assert.ok(photos.has('/images/grounds/forest-800.webp'));
            await page.locator('[data-p-stage] [data-ground]').waitFor({ state: 'detached' });
            assert.ok(await page.locator('[data-p-stage] .pf-land').isVisible());
        }
        await buttons.first().press('Enter');
        await page.locator('[data-place="savanna"][aria-pressed="true"]').waitFor();
        assert.deepEqual(choices, ['savanna']);
        await fits();
        await page.locator('[data-ground-next]').click();
        await page.locator('[data-road] .road-next').waitFor();
        assert.equal(new URL(page.url()).hash, '#levels');
        assert.equal(await page.locator('[data-road] li').count(), grounds.length);
        assert.match(await page.locator('.road-next').textContent(), /Desert/);
        await fits();
    });

    test('two places, one reveal below the three rows and an ice fight at ' + width, async t => {
        const { page, go, choices, fits } = await visit(t, width, height, { saved: true });
        await go('/extreme-diff');
        const win = page.locator('[data-ground-win="ice"]');
        await win.locator('img').waitFor();
        await page.locator('[data-week-place][aria-busy="false"]').waitFor();
        assert.equal(await page.locator('.wp-line [style*="-96.webp"]').count(), 3);
        assert.match(await win.textContent(), /Level 8. The ice is yours.*Desert/s);
        assert.ok(await win.evaluate(el => el.getBoundingClientRect().top >= document.querySelector('[data-week-place]').getBoundingClientRect().bottom));
        assert.equal(await win.locator('img').evaluate(img => getComputedStyle(img).animationName === 'none'), width === 320);
        await win.getByRole('button', { name: 'Stand there' }).click();
        await win.getByText('Standing here').waitFor();
        assert.deepEqual(choices, ['ice']);
        await fits();
        await page.reload();
        await page.locator('[data-pay] .ground-next').waitFor();
        assert.equal(await win.count(), 0);
        await page.locator('[data-week-play]').click();
        const ice = page.locator('[data-arena="land"] .xd-stage img[data-ground="ice"]');
        await ice.waitFor();
        assert.ok(await ice.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
        await fits();
    });

    test('guest sees the starting place beside signup at ' + width, async t => {
        const { page, go, fits } = await visit(t, width, height, { guest: true, saved: true });
        await go('/signup');
        const scene = page.locator('form .ground-guest');
        await scene.waitFor();
        assert.match(await scene.textContent(), /level 6, in the desert/);
        assert.match(await scene.getAttribute('style'), /desert-800/);
        await fits();
    });
}
