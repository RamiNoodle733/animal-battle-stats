'use strict';

// Run after the site build. Only stubbed API responses can turn the offer on here.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { chromium } = require('playwright');
const { FIRST, WEEK } = require('../astro/src/lib/week.mjs');
const { label } = require('../astro/src/lib/sunday-mail.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { payFor, EXTRA } = require('../lib/extreme-pay.mjs');
const now = FIRST + 43200000;
const day = dayNumber(now);
const picks = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const game = { day, score: 420, picks, streak: 1, ...payFor(420, 1) };
let server, browser, origin = process.env.ORIGIN;

before(async () => {
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(locator, width) {
    await locator.waitFor();
    const row = await locator.boundingBox();
    assert.ok(row.x >= 0 && row.x + row.width <= width + 1);
}

for (const [width, height] of [[375, 812], [320, 568]]) for (const on of [true, false]) {
    test('Sunday offer ' + (on ? 'on' : 'off') + ' at ' + width, async t => {
        const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true,
            reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Chicago' });
        t.after(() => page.close());
        page.setDefaultTimeout(12000);
        await page.clock.install({ time: now });
        await page.addInitScript(({ game, day }) => {
            localStorage.setItem('abs-rounds-import', 'done');
            if (location.pathname === '/extreme-diff') localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify(game));
        }, { game, day });
        const extreme = { day, last: null, played: 0, streak: 0, best: 0, game: null, days: [], extra: { left: EXTRA.most } };
        const player = { id: 'p1', username: 'TestCrow', displayName: 'TestCrow', hasEmail: true, emailVerified: true,
            email: 'sample@example.org', emailNotifications: {}, sundayMail: on, sundayOffer: on, level: 3, xp: 5,
            lifetimeXp: 142, xpToNext: 30, battlePoints: 0, titles: [], mains: [], collection: { count: 0, best: [] },
            extreme, economy: { extreme, ready: 0, next: null } };
        const rows = ['TestFox', 'TestCrow', 'TestElk'].map((username, i) => ({
            username, rank: i + 1, level: 3, rankedXp: 180 - 38 * i, you: i === 1
        }));
        const changes = [];
        let signedIn = false;
        await page.route('**/*', async route => {
            const req = route.request();
            const url = new URL(req.url());
            if (url.origin !== origin) return route.abort();
            if (!url.pathname.startsWith('/api/')) return route.continue();
            const ok = data => route.fulfill({ json: { success: true, data } });
            switch (url.searchParams.get('action')) {
                case 'providers': return ok({ email: true, sundayMail: on });
                case 'profile':
                case 'me': return ok({ user: signedIn ? player : null });
                case 'name': return route.fulfill({ json: { free: true } });
                case 'signup': return route.fulfill({ status: 400, json: { error: 'Test complete' } });
                case 'notification-preferences': {
                    const body = req.postDataJSON();
                    changes.push(body);
                    if (body.sundayPrompt) return ok({ show: on });
                    return ok({ emailNotifications: { sundayPlace: body.sundayPlace, enabled: body.sundayPlace } });
                }
                case 'extreme':
                    Object.assign(extreme, { game, last: day, played: 1, streak: 1 });
                    return ok({ action: 'extreme_diff', days: [game], coins: game.coins, xp: game.xp, levelsGained: [],
                        progression: { level: 3, xp: 5, xpToNext: 30 }, economy: player.economy });
                case 'week': return ok({ week: { began: true, n: 1, starts: FIRST, ends: FIRST + WEEK },
                    players: 3, place: 2, xp: 142, missing: 39, next: rows[0], rows });
                default: return route.fulfill({ status: 401, json: {} });
            }
        });
        await page.goto(origin + '/signup');
        await page.locator('[data-optional] summary').click();
        const signup = page.locator('[data-optional] [name=sundayPlace]');
        assert.ok(await signup.isHidden());
        await page.fill('[data-form] [name=username]', 'TestCrow');
        await page.fill('[data-form] [name=password]', 'ExampleOnly123');
        await page.fill('[data-optional] [name=email]', player.email);
        await page.locator('[data-updates]').waitFor();
        if (on) {
            await fits(page.locator('[data-sunday]'), width);
            assert.ok(!await signup.isChecked());
            await signup.check();
            await page.fill('[data-optional] [name=email]', '');
            assert.ok(await signup.isHidden() && !await signup.isChecked());
            await page.fill('[data-optional] [name=email]', player.email);
            await signup.check();
        } else assert.ok(await signup.isHidden());
        const posted = page.waitForRequest(req => req.url().endsWith('action=signup'));
        await page.click('[data-submit]');
        assert.equal((await posted).postDataJSON().sundayPlace, on || undefined);
        signedIn = true;
        player.emailVerified = false;
        await page.goto(origin + '/profile?tab=account');
        await page.locator('[data-p-notify]').waitFor();
        const profile = page.locator('[data-n=sundayPlace]');
        assert.ok(await profile.isHidden());
        assert.equal(await page.locator('[data-send-link]').isVisible(), on);
        player.emailVerified = true;
        await page.reload();
        await page.locator('[data-p-notify]').waitFor();
        if (on) {
            await fits(page.locator('[data-sunday]'), width);
            assert.ok(await profile.isEnabled() && !await profile.isChecked());
            await profile.check();
            await page.waitForFunction(() => document.querySelector('[data-n=enabled]').checked);
            await profile.uncheck();
            await page.waitForFunction(() => !document.querySelector('[data-n=enabled]').checked);
            assert.deepEqual(changes.splice(0), [{ sundayPlace: true }, { sundayPlace: false }]);
        } else assert.ok(await profile.isHidden());
        // A different eligible account at the end of a saved round.
        player.id = 'p2';
        await page.goto(origin + '/extreme-diff');
        await page.locator('[data-week-place][aria-busy=false]:visible').waitFor();
        const line = page.locator('[data-week-place] ol + [data-sunday-offer]');
        if (on) {
            await fits(line, width);
            assert.equal(await line.locator('label').innerText().then(value => value.trim()), label);
            assert.ok(!await line.locator('input').isChecked());
            if (width === 320) await line.locator('button').click();
            else await line.locator('input').click();
            await line.waitFor({ state: 'detached' });
            assert.deepEqual(changes, [{ sundayPrompt: 'show' }, width === 320 ? { sundayPrompt: 'dismiss' } : { sundayPlace: true }]);
        } else {
            assert.ok(await line.isHidden());
            assert.deepEqual(changes, []);
        }
    });
}
