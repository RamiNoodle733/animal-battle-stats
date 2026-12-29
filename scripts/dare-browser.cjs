'use strict';

// An entirely local VIP-on build. No account, share, clipboard or API leaves the browser.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { deal, dayStart, fight, NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, fightAll } = require('../lib/extreme');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const root = path.resolve(__dirname, '../dist');
const day = 17;
const origin = 'https://game.test';
const timeout = 20000;

// Get a real 48 with legal picks. A saved daily result opens the real account wall on load.
function gameOf() {
    const fighters = fightersOf(JSON.parse(fs.readFileSync(path.join(root, 'data/animals-lite.json'), 'utf8')));
    const fights = deal(day, pools);
    const choices = fights.map(({ slug, arena }) => {
        const models = fighters[arena];
        return [...models].filter(([s]) => slug !== s && !NEVER_OURS.includes(s)).map(([s, model]) =>
            [s, fight(engine, model, models.get(slug), arena).points]).filter(([, points]) => points <= 48)
            .sort((a, b) => b[1] - a[1]);
    });
    function pick(at, left, used) {
        if (at === 7) return !left && used;
        const tried = new Set();
        for (const [slug, points] of choices[at]) {
            if (points > left || tried.has(points) || used.includes(slug)) continue;
            tried.add(points);
            const result = pick(at + 1, left - points, [...used, slug]);
            if (result) return result;
        }
    }
    const played = fightAll(fights, pick(0, 48, []), fighters);
    assert.equal(played?.score, 48);
    return { day, picks: played.picks, score: played.score, coins: 248, xp: 104, streak: 1, lines: [] };
}

async function withBrowser(run) {
    assert.ok(fs.readFileSync(path.join(root, 'extreme-diff.html'), 'utf8').includes('data-dare-row'), 'Build with PUBLIC_ABS_VIP=on first');
    const game = gameOf();
    const browser = await chromium.launch({ headless: true, channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined), timeout });
    try { await run((options = {}) => open(browser, game, options)); }
    finally { await browser.close(); }
}

async function open(browser, game, { width = 390, height = 844, role = 'account', native = false, url = '/extreme-diff', start, fresh = false } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, timezoneId: 'UTC', locale: 'en-US',
        hasTouch: width < 800, isMobile: width < 800, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(timeout);
    page.setDefaultNavigationTimeout(timeout);
    const failures = [];
    const requests = [];
    page.on('pageerror', error => { if (!/ViewTransition|Transition was/.test(error.message)) failures.push(error.message); });
    await page.clock.install({ time: dayStart(day) + 43200000 });
    const vip = role === 'vip';
    let allowance = vip ? { left: null } : role === 'bonus' ? { left: 0, used: 11, dare: { day, friends: 2, score: 61 } }
        : start ? { left: 4, used: 1, animals: { [start]: 'otter' } } : { left: 0, used: 5 };
    const user = role === 'guest' ? null : {
        id: 'p1', username: 'player', displayName: 'Player', level: 3, xp: 5, xpToNext: 15, battlePoints: 900,
        vip, allowance, economy: { extreme: { day, last: day, game, streak: 1, played: 1, top: 48, average: 48,
            saving: false, extra: { left: 0 } }, ready: 0, next: null }
    };
    await page.addInitScript(({ game, native, guest, fresh }) => {
        if (!fresh) localStorage.setItem('abs-extreme-diff-' + game.day, JSON.stringify({ ...game, saved: true, startedAt: null }));
        if (fresh) { /* Nothing played yet. */ }
        else if (guest) localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day: game.day, starts: ['extra-1'] } }));
        else localStorage.setItem('abs:in', '1');
        Object.defineProperty(navigator, 'share', { value: native ? async data => { window.shared = data; } : undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
    }, { game, native, guest: !user, fresh });
    await page.route('**/*', async route => {
        const req = route.request();
        const target = new URL(req.url());
        if (target.origin !== origin) return route.abort();
        if (target.pathname.startsWith('/api/')) {
            const action = target.searchParams.get('action');
            const body = req.postData() && req.headers()['content-type']?.includes('json') ? req.postDataJSON() : {};
            requests.push({ action, body, clock: req.headers()['x-clock'], zone: req.headers()['x-zone'] });
            const fixtures = { me: { user }, providers: {}, vip: { offers: [{ plan: 'forever', price: '$7.89' }] },
                allowance, dare: body.invite ? { code: 'abcde12345' } : {},
                world: { day, players: 1, finished: 1, best: 48, top: [], mine: null } };
            const data = fixtures[action];
            return route.fulfill({ status: data ? 200 : 503, headers: { 'X-Game-Day': String(day),
                Date: new Date(dayStart(day) + 43200000).toUTCString() }, json: { success: Boolean(data), data } });
        }
        const name = target.pathname.startsWith('/score/') ? '/extreme-diff' : decodeURIComponent(target.pathname);
        const file = [name, name + '.html'].map(s => path.join(root, s)).find(p => p.startsWith(root + path.sep) && fs.statSync(p, { throwIfNoEntry: false })?.isFile());
        return file ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
    });
    await page.goto(new URL(url, origin).href);
    const row = page.locator('[data-dare-row]');
    const center = async selector => page.locator(selector).evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    async function wall() {
        await row.waitFor();
        await page.locator('[data-now-round] [data-amount][aria-label]').waitFor();
        await row.locator('img').evaluate(image => image.decode());
        await page.evaluate(() => document.fonts.ready);
        await center('[data-limit]');
    }
    async function send() {
        await row.locator('button').click();
        await row.getByText('Waiting for your friend').waitFor();
    }
    async function reward(restore = false) {
        allowance = { left: 3, used: 5, dare: { day, friends: 1, score: 61 } };
        if (restore) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        else await page.clock.fastForward(20001);
        await page.getByText('Your friend got 61. You have 3 more rounds.', { exact: true }).waitFor();
        await center('[data-again]');
    }
    async function close() {
        await page.close();
        assert.deepEqual(failures, []);
    }
    return { page, row, wall, send, reward, close, requests };
}

module.exports = { withBrowser, gameOf };
