'use strict';

// After npm run build: CHROME_CHANNEL=chrome node scripts/games-path.test.js
// The clipboard and Roblox launches are intercepted. No account or external traffic.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { LEFT } = require('./page-errors');

const puzzle = '/six-orcas';
const wolves = '/nine-wolves';
const quiz = '/clip-quiz?clip=04';
const games = [
    ['/roblox', '118592355937726&launchData=site'],
    ['/games/who-would-win-animal-quiz', '113904062957932']
];
const proof = process.env.ABS_GAMES_PROOF;

test('Home → Games → guest games → Games, including fresh share recipients', async t => {
    const server = http.createServer(pagesOnly);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const origin = process.env.ABS_GAMES_ORIGIN || 'http://127.0.0.1:' + server.address().port;
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());

    for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) {
        const touch = width < 600;
        const launches = [], errors = [];
        async function guest() {
            const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, serviceWorkers: 'block', reducedMotion: 'reduce' });
            await context.route('**/*', route => {
                const req = route.request(), url = new URL(req.url());
                if (req.isNavigationRequest() && url.hostname === 'www.roblox.com') {
                    launches.push(url.href);
                    return route.fulfill({ contentType: 'text/html', body: 'Launch intercepted locally' });
                }
                if (url.origin !== origin || url.pathname.startsWith('/api/') || req.method() !== 'GET') return route.abort();
                // The edge redirects trailers to a media host. Exercise the player with the built file locally.
                if (req.resourceType() === 'media' && process.env.ABS_GAMES_ORIGIN) {
                    if (!/^\/images\/games\/[a-z0-9-]+\/trailer\.mp4$/.test(url.pathname)) return route.abort();
                    return route.fulfill({ path: path.join(__dirname, '../dist', url.pathname) });
                }
                return route.continue();
            });
            await context.addInitScript(() => {
                Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
                Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
            });
            const page = await context.newPage();
            page.on('pageerror', err => { if (!LEFT.test(err.message)) errors.push(err.message); });
            page.setDefaultTimeout(8000);
            return page;
        }
        const tap = el => touch ? el.tap() : el.click();
        async function settle(page) {
            await page.evaluate(async () => {
                await document.fonts.ready;
                // An animation that is cancelled meanwhile rejects its promise. It is over all the same.
                await Promise.allSettled(document.getAnimations().filter(a => a.effect.getTiming().iterations === 1).map(a => a.finished));
            });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
        }
        async function shot(page, name) {
            if (proof) await page.screenshot({ path: path.join(proof, width + '-' + name + '.jpg'), quality: 92 });
        }
        async function ready(page, route) {
            await page.waitForSelector(route === quiz ? '.tile.red' : '#status');
            await settle(page);
            assert.equal(page.url(), origin + route);
            assert.match(await page.getAttribute('meta[name=robots]', 'content'), /^noindex/);
            if (route !== quiz) {
                assert.equal(await page.textContent('#status'), route === wolves ? '6 wolves left' : '3 orcas left');
                assert.equal(await page.locator('.outcome:visible').count(), 0);
                if (route === wolves) assert.deepEqual(await page.locator('h3').allTextContents(), ['1 Black Bear', '1 Wild Boar', '1 Elk']);
            } else {
                assert.equal(await page.textContent('h1'), 'Six geese or one tuna?');
                assert.equal(await page.locator('.result').count(), 0);
            }
        }
        async function hub(page) {
            await page.waitForURL(origin + '/games');
            await settle(page);
            const dock = await page.locator('.dock').boundingBox();
            const tiles = await page.locator('.gh-rounds a').evaluateAll(all => all.map(a => { const r = a.getBoundingClientRect(); return [r.top, r.bottom, r.width, a.innerText]; }));
            assert.equal(tiles.length, 11);
            assert.ok(tiles.filter(([top, bottom]) => top >= 0 && bottom <= (dock?.y || height)).length >= 5, 'five browser games fit above the dock ' + JSON.stringify(tiles));
            assert.ok(tiles.every(([, , wide]) => wide >= 140), 'a tile is wide enough to see its picture');
            assert.ok(await page.locator('[data-roblox-place="games"]').first().isVisible());
            // The quiz, the wolves and the orcas stand further down, in the line "Also here".
            for (const route of [quiz, wolves, puzzle]) {
                const also = await page.locator('main .gh-also a[href="' + route + '"]').boundingBox();
                assert.ok(also.height >= 44, JSON.stringify(also));
            }
            for (const route of ['/make-a-round', '/dont-wake-the-lion']) {
                const el = page.locator('main a[href="' + route + '"]');
                await el.scrollIntoViewIfNeeded();
                const box = await el.boundingBox();
                assert.ok(box.height >= 44, JSON.stringify(box));
                assert.ok(await el.locator('img').first().evaluate(img => img.naturalWidth > 0));
            }
        }

        const page = await guest();
        await page.goto(origin + '/');
        await tap(page.locator('a.hg-all[href="/games"]'));
        await hub(page);
        await shot(page, 'games');
        for (const route of [puzzle, wolves, quiz]) {
            await tap(page.locator('main a[href="' + route + '"]'));
            await ready(page, route);
            if (route === wolves) {
                await tap(page.locator('#share'));
            } else if (route === puzzle) {
                for (const add of await page.locator('[data-step="1"]').all()) await tap(add);
                await tap(page.locator('#play'));
                await tap(page.locator('#share'));
            } else {
                await tap(page.locator('.tile.red'));
                await tap(page.locator('#friend'));
                await tap(page.locator('#copy'));
                await tap(page.locator('#dismiss'));
            }
            const copied = await page.evaluate(() => window.copied);
            assert.equal(copied, origin + route);
            await settle(page);
            await shot(page, route === wolves ? 'wolves' : route === puzzle ? 'orca-result' : 'quiz-result');
            const friend = await guest();
            await friend.goto(copied);
            await ready(friend, route);
            await friend.context().close();
            await tap(page.locator('a[href="/games"]'));
            await hub(page);
        }
        for (const [href, place] of games) {
            const card = page.locator('.gh-card').filter({ has: page.locator('h3 a[href="' + href + '"]') });
            const launch = card.locator('.gh-cta .btn-play');
            const target = 'https://www.roblox.com/games/start?placeId=' + place;
            assert.equal(await launch.getAttribute('href'), target);
            assert.ok((await launch.boundingBox()).height >= 44);
            const [popup] = await Promise.all([page.waitForEvent('popup'), tap(launch)]);
            await popup.close();
            assert.equal(launches.at(-1), target);
        }
        // Their trailers are on their own pages.
        if (!touch) for (const [href] of games) {
            await page.goto(origin + href);
            const slot = page.locator('[data-trailer-slot]').first();
            const source = await slot.getAttribute('data-src');
            assert.ok(source.startsWith('/images/games/') && source.includes('/trailer.mp4'));
            await tap(slot.locator('[data-trailer-play]'));
            assert.equal(await slot.locator('video').getAttribute('src'), source);
            await slot.locator('video').evaluate(video => video.pause());
        }
        assert.deepEqual(errors, []);
        await page.context().close();
        t.diagnostic(width + 'px · home, three fresh copies, three returns and both Roblox launches passed');
    }
});
