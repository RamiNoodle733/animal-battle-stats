'use strict';

// After npm run build. SHOTS=<folder> keeps the six phone views. BROWSER=webkit runs Safari's engine.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { NAME, OPEN } = require('../astro/src/lib/heard.mjs');
const plan = require('../data/rare-days.json');
const { roundOf } = require('../astro/src/lib/rare-day.mjs');
const { ASKS, SECONDS, verdict } = require('../astro/src/lib/rare-daily.mjs');
const { destination, onward, milesOf, stepOf } = require('../astro/src/lib/rare-road.mjs');
const ladders = require('../data/rare/ladders.json');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');

const safari = process.env.BROWSER === 'webkit';
const site = 'https://animalbattlestats.com';
const phone = { width: 390, height: 844 };
const narrow = { width: 320, height: 568 };
const questions = roundOf('k7m2x', { ...plan, dealt: plan.days.slice(plan.repeatFrom - plan.first) });
// One of the four examples of each question, and nothing for the third
const picks = [2, 3, null, 0, 1, 3, 2].map((row, i) => (row === null ? null : ladders[questions[i]][row]));
const miles = picks.map((row) => (row ? milesOf(row[1]) : 0));
const sum = miles.reduce((a, b) => a + b, 0);
const squares = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', legendary: '🟨' };
let browser, server, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const shot = async (page, name) => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `rare-road-${name}${safari ? '-safari' : ''}.png`) });
};
const text = (page, name) => page.locator(`[data-${name}]`).textContent();
// It stands for 0.7 seconds only, then the camera rises: a slow computer may see the later states first.
const LATER = { stop: ['stop', 'rise', 'raised'] };
const motion = (page, name) => page.locator((LATER[name] || [name]).map((state) => `[data-rare][data-motion="${state}"]`).join(', ')).waitFor();
const press = (page, name) => page.locator(`[data-${name}]`).click();

async function open(t, reduced = false) {
    const context = await browser.newContext({
        viewport: phone, hasTouch: true, isMobile: !safari, serviceWorkers: 'block',
        reducedMotion: reduced ? 'reduce' : 'no-preference', userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [], calls = [];
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) errors.push(error.message); });
    // Exercise real hostname checks without sending any traffic there. A local or automated
    // visit would otherwise look uncounted even if the preview forgot to switch tracking off.
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== site || url.pathname.startsWith('/api/') || route.request().method() !== 'GET') {
            calls.push(url.pathname);
            return route.abort();
        }
        // The public URL redirects after launch. Continue testing the isolated, uncounted preview itself.
        if (OPEN && url.pathname === '/rare-spawn/road') return route.fulfill({ path: path.resolve('dist/rare-spawn/road.html'), contentType: 'text/html' });
        try {
            const response = await context.request.get(origin + url.pathname + url.search, { maxRetries: 2 });
            if (!response.ok() && /^\/(images\/road|images\/rare|_astro)\//.test(url.pathname)) errors.push(url.pathname);
            return await route.fulfill({ response });
        } catch (error) {
            // A picture can still be on its way when its visit is already over.
            if (!/disposed|closed/i.test(error.message)) throw error;
        }
    });
    await page.addInitScript(() => {
        window.beacons = [];
        Object.defineProperties(navigator, {
            webdriver: { value: false, configurable: true },
            sendBeacon: { value: (url) => { window.beacons.push(url); return true; }, configurable: true },
            share: { value: undefined, configurable: true },
            clipboard: { value: { writeText: async (words) => { window.copied = words; } }, configurable: true }
        });
        localStorage.setItem('abs:in', '1');
        localStorage.setItem('abs-rare-best', '321');
    });
    await page.clock.install();
    await oneByOne(page);
    await page.goto(site + '/rare-spawn/road');
    await page.locator('[data-look="road"] [data-play]').waitFor();
    await page.waitForFunction(() => {
        const tiles = document.querySelectorAll('[data-map] img');
        return tiles.length && [...tiles, document.querySelector('[data-car]')].every((img) => img.naturalWidth);
    });
    assert.equal(await page.title(), NAME);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex, nofollow');
    assert.equal(await page.locator('[data-pay], [data-player-chip], [data-league], [data-no-timer]').count(), 0);
    assert.equal(await page.locator('[data-farthest]').isVisible(), false);
    if (!reduced) await shot(page, 'start');
    await page.evaluate(() => { location.hash = 'beat-150-k7m2x'; });
    await page.locator('[data-dare]').waitFor();
    const clean = async () => {
        assert.deepEqual(errors, []);
        assert.deepEqual(calls, []);
        assert.deepEqual(await page.evaluate(() => window.beacons), []);
        assert.ok(await page.evaluate(() => !window.dataLayer && !window.gtag && !sessionStorage.getItem('abs:session') && !sessionStorage.getItem('abs:entry')));
        assert.equal(await page.evaluate(() => localStorage.getItem('abs-rare-best')), '321');
        assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((key) => /^abs-record-|^abs-rare-\d/.test(key))), []);
    };
    return { page, clean };
}

async function fits(page) {
    // The map itself bleeds past the stage. Check every visible control, sign and label inside it.
    const outside = await page.evaluate(() => {
        const root = document.querySelector('[data-rare]');
        const ui = root.querySelectorAll('[data-view], [data-view] :is(h1,h2,input,button,p), [data-jeep], [data-count], [data-signs] li, [data-stops] li, [data-result]');
        return [...ui, root].filter((el) => {
            const { left, right, width } = el.getBoundingClientRect();
            return width && (left < -1 || right > innerWidth + 1 || width > innerWidth + 1);
        }).map((el) => el.className || el.tagName);
    });
    assert.deepEqual(outside, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.locator('[data-map] img').count() <= 3);
}

async function question(page, index) {
    await page.locator('[data-view="ask"]').waitFor();
    assert.equal(await text(page, 'turn'), `${index + 1} of 7`);
    assert.equal(await text(page, 'ask'), ASKS[questions[index]][0]);
    assert.ok(await page.locator('[data-text]').evaluate((el) => el === document.activeElement));
    await fits(page);
}
async function answer(page, words) {
    await page.locator('[data-text]').fill(words);
    await page.keyboard.press('Enter');
    await page.locator('[data-next]').waitFor();
    assert.ok(await page.locator('[data-text]').evaluate((el) => el !== document.activeElement));
}
// A drive lasts about two seconds. The page's clock stands still for it, so no moment is missed however slow the computer is.
async function drive(page, words) {
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 4000);
    await answer(page, words);
    await motion(page, 'drive');
}
async function rollUntil(page, reached) {
    for (let i = 0; i < 60; i += 1) {
        if (await page.evaluate(reached)) return;
        await page.clock.runFor(50);
    }
    assert.fail('the drive is over without ' + reached);
}
async function visibleAboveKeyboard(page) {
    await page.waitForFunction(() => {
        const rect = (name) => document.querySelector(name).getBoundingClientRect();
        const field = rect('[data-box]'), jeep = rect('[data-jeep]');
        return field.top >= rect('.hud').bottom - 1 && field.height >= 42 && jeep.height > 55 && field.bottom < jeep.top && jeep.bottom <= 400;
    });
}

test('a drive, the view ahead, immediate Next, a timeout, seven stops, sharing and replay', async (t) => {
    const { page, clean } = await open(t);
    await page.setViewportSize(narrow);
    await fits(page);
    const sound = page.locator('.hud [data-sound-toggle]');
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'), 'true');
    await press(page, 'play');
    await question(page, 0);
    assert.equal(await page.locator('.dock').isVisible(), false);
    await page.setViewportSize(phone);
    await shot(page, 'question');
    // A keyboard changes only visualViewport on some phones and the layout viewport on others.
    await page.evaluate(() => {
        Object.defineProperty(visualViewport, 'height', { value: 400, configurable: true });
        visualViewport.dispatchEvent(new Event('resize'));
    });
    await visibleAboveKeyboard(page);
    await page.evaluate(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); });
    await page.setViewportSize({ width: 390, height: 400 });
    await visibleAboveKeyboard(page);
    await page.setViewportSize(phone);
    await page.locator('[data-text]').fill('chair');
    await page.locator('[data-box] button').click();
    await page.waitForFunction(() => document.querySelector('[data-says]').textContent.length > 0);
    await drive(page, picks[0][0]);
    assert.equal(await page.locator('.dock').isVisible(), false);
    await rollUntil(page, () => parseInt(document.querySelector('[data-count]').textContent, 10) >= 36 && document.querySelectorAll('[data-signs] li:not([hidden])').length >= 2);
    await shot(page, 'mid-drive');
    await page.clock.resume();
    await motion(page, 'stop');
    assert.equal(await text(page, 'points'), `+${miles[0]} miles`);
    assert.equal(await text(page, 'kind'), stepOf(miles[0]).name);
    await shot(page, 'stop');
    await motion(page, 'raised');
    assert.deepEqual(await page.locator('[data-signs] li:not([hidden]) b').allTextContents(), [ladders[questions[0]][3][0]]);
    await shot(page, 'risen-camera');
    await press(page, 'next');
    await page.setViewportSize(narrow);
    await question(page, 1);
    await drive(page, picks[1][0]);
    await fits(page);
    await press(page, 'next');
    await page.clock.resume();
    await question(page, 2);
    assert.equal(await text(page, 'miles'), `${miles[0] + miles[1]} miles`);
    await page.clock.fastForward((SECONDS + 1) * 1000);
    await motion(page, 'stop');
    assert.equal(await text(page, 'points'), '0 miles');
    assert.equal(await text(page, 'name'), '25 seconds, zero animals.');
    await motion(page, 'raised');
    assert.equal(await page.locator('[data-signs] li:not([hidden])').count(), 3);
    // Where there is room, words above the signs say what they are.
    const tall = await page.locator('[data-rare]').evaluate((el) => el.clientHeight >= 560 && !el.hasAttribute('data-split'));
    assert.equal(await page.locator('[data-better]').isVisible(), tall);
    if (tall) assert.equal(await text(page, 'better'), 'Better answers');
    await fits(page);
    await press(page, 'next');
    for (const [i, [name]] of picks.slice(3).entries()) {
        await question(page, i + 3);
        await answer(page, name);
        await motion(page, 'stop');
        await fits(page);
        await press(page, 'next');
    }
    await page.locator('[data-view="end"]').waitFor();
    assert.equal(await text(page, 'total'), String(sum));
    assert.equal(await text(page, 'verdict'), verdict(sum));
    assert.equal(await text(page, 'place'), destination(sum));
    assert.equal(await text(page, 'onward'), onward(sum));
    assert.equal(await text(page, 'dared'), `You beat your friend, ${sum} to 150.`);
    assert.equal(await page.locator('[data-stops] li').count(), 7);
    assert.equal(await page.locator('[data-stops] img').count(), 6);
    assert.ok(await page.locator('[data-best]').isVisible());
    assert.ok(await page.locator('.dock').isVisible());
    await page.locator('[data-pan]').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => true));
    await fits(page);
    await page.setViewportSize(phone);
    await shot(page, 'end');
    await press(page, 'share');
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied), `${NAME}: ${sum} of 700 miles. ${destination(sum, true)}\n${miles.map((far) => (far ? squares[stepOf(far).id] : '⬛')).join('')}\n${site}/rare-spawn/road#beat-${sum}-k7m2x`);
    await press(page, 'more');
    await page.locator('[data-view="ask"]').waitFor();
    assert.equal(await text(page, 'miles'), '0 miles');
    await clean();
    await page.reload();
    await page.locator('[data-farthest]').waitFor();
    assert.equal(await text(page, 'farthest'), `Your farthest: ${sum} miles`);
});

test('reduced motion lands immediately with the better answers, sideways and wide', async (t) => {
    const { page, clean } = await open(t, true);
    await page.setViewportSize({ width: 844, height: 390 });
    await press(page, 'play');
    await question(page, 0);
    await answer(page, ladders[questions[0]][0][0]);
    assert.equal(await page.locator('[data-rare]').getAttribute('data-motion'), 'raised');
    assert.equal(await text(page, 'points'), `+${milesOf(ladders[questions[0]][0][1])} miles`);
    assert.equal(await page.locator('[data-signs] li:not([hidden])').count(), 3);
    assert.equal(await page.locator('[data-count]').isVisible(), false);
    await fits(page);
    await page.setViewportSize({ width: 1920, height: 991 });
    assert.equal((await page.locator('.rr-stage').boundingBox()).width, 900);
    await press(page, 'next');
    await question(page, 1);
    await clean();
});
