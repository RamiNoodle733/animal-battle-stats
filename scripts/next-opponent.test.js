'use strict';

// Run after the site build. Only the local fixture knows what the hidden photo shows.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { unhide } = require('../astro/src/lib/again.mjs');
const { LOOK } = require('../astro/src/lib/next-pay.mjs');
const { id, x, y, r } = require('../data/zoom.json').find((photo) => unhide(photo.id) === 'hedgehog');
const picks = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, { width = 375, height = 812, motion = false, saved = true } = {}) {
    const context = await browser.newContext({ timezoneId: 'UTC', viewport: { width, height }, hasTouch: width < 760, isMobile: width < 760 && !safari, reducedMotion: motion ? 'no-preference' : 'reduce', serviceWorkers: 'block', locale: 'en-US' });
    t.after(() => context.close());
    const page = await context.newPage();
    const state = { page, began: true, at: 0, user: null, photos: [], guesses: [], claims: [], broken: [] };
    page.setDefaultTimeout(12000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) state.broken.push(error.message); });
    await page.clock.install({ time: dayStart(1) + 43200000 });
    await page.addInitScript(({ picks, saved }) => {
        delete window.PushManager;
        if (saved && !localStorage.getItem('abs-extreme-diff-1')) localStorage.setItem('abs-extreme-diff-1', JSON.stringify({ picks, score: 348, startedAt: null }));
    }, { picks, saved });
    await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.searchParams.get('action') === 'me') return route.fulfill({ json: { success: true, data: { user: state.user } } });
        return route.fulfill({ status: 401, json: {} });
    });
    await page.route('**/api/next/**', (route) => {
        const [, day, look] = /\/api\/next\/(\d+)(?:\/(\d)\.webp)?$/.exec(new URL(route.request().url()).pathname);
        if (!look) return route.fulfill({ json: state.began ? { day: Number(day), began: true, animal: 'hedgehog', at: state.at, x, y, r } : { day: Number(day), began: false } });
        state.photos.push([Number(day), Number(look)]);
        if (state.missing) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ path: path.join(__dirname, '..', 'images', 'zoom', id, look + '.webp'), contentType: 'image/webp' });
    });
    await page.route(/\/api\/auth\?action=next-/, (route) => {
        const request = route.request();
        assert.equal(request.method(), 'POST');
        const body = request.postDataJSON();
        if (request.url().endsWith('next-guess')) {
            state.guesses.push(body);
            if (state.closed) return route.fulfill({ status: 409, json: { data: { began: true } } });
            if (state.nap && state.guesses.length === 1) return route.fulfill({ status: 503, json: {} });
            return route.fulfill({ json: state.user ? { guess: body } : { receipt: 'example' } });
        }
        state.claims.push(body);
        return route.fulfill({ json: { success: true, data: { opened: [{ day: 2, animal: 'hedgehog', guess: 'hedgehog', right: true, coins: 299, xp: 59 }] } } });
    });
    return state;
}

const go = (page) => page.goto(origin + '/extreme-diff');
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('abs-next-2')));
const text = async (page, name) => (await page.locator('[data-' + name + ']').textContent()).trim();
async function fits(page, selectors) {
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await page.evaluate((selectors) => {
        const bad = [];
        if (document.documentElement.scrollWidth > innerWidth) bad.push('page');
        for (const selector of selectors) {
            const node = document.querySelector(selector);
            const box = node.getBoundingClientRect();
            if (!box.width || box.left < -1 || box.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1) bad.push(selector);
        }
        return bad;
    }, selectors), []);
}
async function lock(page, word) {
    await page.locator('[data-no-photo].ready').waitFor();
    await page.fill('#no-input', word);
    await page.locator('#no-list li').first().click();
    await page.locator('[data-no-pick] button').click();
    await page.locator('[data-no-locked]').waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-next-2'))?.receipt);
}

const direct = (page) => page.goto(origin + '/extreme-diff#guess');
// The page asks for it early and the game once more, which a browser answers from its cache.
// Of the next animal only that one look, and the whole photo only of the last one (day 1 has begun).
const onlyTheClose = (photos) => assert.ok(photos.some(([day]) => day === 2) && photos.every(([day, look]) => day === 2 ? look === LOOK : day === 1 && look === 6), JSON.stringify(photos));

test('the direct photo opens first, and the score comes without it', async (t) => {
    const { page, photos, broken } = await visit(t, { saved: false });
    await page.addInitScript(() => {
        window.sawIntro = false;
        function watch() {
            const intro = document.querySelector('.xd-intro');
            if (intro?.offsetWidth && getComputedStyle(intro).visibility === 'visible') window.sawIntro = true;
            else requestAnimationFrame(watch);
        }
        requestAnimationFrame(watch);
    });
    await direct(page);
    await page.locator('[data-screen="guess"] #no-input').waitFor();
    onlyTheClose(photos);
    assert.equal(await page.evaluate(() => window.sawIntro), false);
    assert.equal(await page.locator('[data-guess-play].btn-gold').count(), 0);
    await lock(page, 'hedgehog');
    assert.equal(await text(page, 'no-name'), 'Locked in: Hedgehog');
    assert.match(await text(page, 'no-wait'), /^You’ll know in /);
    await page.locator('[data-no-guest] [data-join-email]').waitFor();
    assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
    assert.ok(await page.locator('[data-guess-play].btn-gold').isVisible());
    assert.equal(await page.locator('.xd-guess .btn-gold:visible').count(), 1);
    await page.locator('[data-guess-play]').click();
    await page.locator('.xd-intro [data-play]:enabled').waitFor();
    assert.equal(await page.locator('.xd-example').isVisible(), true);
    await page.locator('[data-play]').tap({ force: true });
    for (let i = 0; i < 7; i++) {
        await page.locator('[data-phase="pick"]').waitFor();
        await page.clock.fastForward(31000);
        await page.clock.runFor(1500);
        await page.locator('[data-phase="verdict"] [data-next]').tap();
    }
    await page.locator('[data-phase="over"] [data-again].btn-gold').waitFor();
    assert.equal(await page.locator('[data-next-opponent]').isVisible(), false);
    await page.waitForFunction(() => document.querySelector('.xd-result > .xd-pay ~ [data-remind] + [data-league-card]'));
    assert.equal(await page.locator('.xd-result > [data-remind] .btn-gold').count(), 0);
    assert.deepEqual(broken, []);
});

for (const [width, height] of [[375, 812], [375, 664], [320, 568], [360, 740], [390, 844], [430, 932], [1366, 768]]) {
    test(`a finished day offers seven more fights and nothing of the guess at ${width} x ${height}`, async (t) => {
        const { page, photos, broken } = await visit(t, { width, height });
        await go(page);
        await page.locator('[data-phase="over"] [data-again]').waitFor();
        assert.equal(await page.locator('[data-next-opponent]').isVisible(), false);
        assert.deepEqual(photos, []);
        await fits(page, ['[data-again]', '[data-share]', '.no-paid']);
        const more = await page.locator('[data-again]').boundingBox();
        assert.ok(more.y + more.height <= height, 'on the first screen');
        assert.deepEqual(await page.locator('.xd-actions .btn-gold:visible').evaluateAll((all) => all.map((one) => one.hasAttribute('data-again'))), [true]);
        if (width < 760) {
            assert.equal(await page.locator('.dock').isVisible(), false);
            if (await page.locator('.hud-vip').count()) {
                await fits(page, ['.hud', '.brand img', '.hud-vip', '.hud-menu']);
                assert.ok(await page.locator('.hud-vip').evaluate(key => {
                    const rect = selector => document.querySelector(selector).getBoundingClientRect();
                    const vip = key.getBoundingClientRect();
                    return vip.left >= rect('.brand').right && vip.right <= rect('.hud-menu').left &&
                        vip.top >= rect('.hud').top && vip.bottom <= rect('.hud').bottom;
                }));
            }
        }
        await page.locator('[data-again]').click();
        await page.locator('[data-phase="pick"]').waitFor();
        assert.equal(await page.locator('body.xd-ending').count(), 0);
        assert.deepEqual(broken, []);
    });
}

test('the direct address shows the photo on a finished day too, and leads to seven more', async (t) => {
    const { page, photos, broken } = await visit(t);
    await direct(page);
    await page.locator('.xd-guess [data-no-photo].ready').waitFor();
    onlyTheClose(photos);
    assert.equal((await page.locator('[data-guess-play]').innerText()).toLowerCase(), 'play 7 more fights');
    await page.clock.fastForward(31000);
    assert.equal(await page.locator('.xd-guess').isVisible(), true);
    await page.locator('[data-guess-play]').click();
    await page.locator('[data-phase="pick"]').waitFor();
    assert.equal(new URL(page.url()).hash, '');
    assert.deepEqual(broken, []);
});

test('a guest with no extra left returns from the guess to the score and the limit', async t => {
    const { page, broken } = await visit(t);
    await page.addInitScript(() => localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day: 1, starts: ['ton-1'] } })));
    await direct(page);
    await page.locator('[data-guess-play]').click();
    await page.locator('[data-phase="over"] [data-limit]').waitFor();
    await page.locator('[data-limit] [data-limit-offer]').waitFor();
    assert.ok(await page.locator('.xd-join').isHidden());
    assert.equal(await page.locator('[data-limit] [data-join-with]:visible').count(), 0);
    assert.ok(await page.locator('[data-again]').isHidden());
    assert.ok(await page.locator('[data-limit] + [data-share]').isVisible());
    assert.deepEqual(broken, []);
});

test('the direct address gives the earlier answer first and a way to the new guess', async (t) => {
    const { page, photos, broken } = await visit(t, { saved: false });
    await page.addInitScript(() => localStorage.setItem('abs-next-1', JSON.stringify({ guess: 'hedgehog' })));
    await direct(page);
    await page.locator('[data-no-card]').waitFor();
    assert.equal(await text(page, 'no-answer'), 'You called it!');
    assert.ok(photos.every(([day]) => day === 1));
    await page.getByRole('link', { name: 'Guess the next one' }).click();
    await page.locator('.xd-guess #no-input').waitFor();
    assert.deepEqual(photos.at(-1), [2, LOOK]);
    assert.equal(await page.locator('[data-no-reveal]').isVisible(), false);
    assert.deepEqual(broken, []);
});

for (const fault of ['missing', 'closed']) {
    test('the direct address falls back to the opening when the photo is ' + fault, async (t) => {
        const state = await visit(t, { saved: false });
        const { page } = state;
        state[fault] = true;
        await direct(page);
        if (state.closed) {
            await page.fill('#no-input', 'hedgehog');
            await page.locator('[data-no-pick] button').click();
        }
        await page.locator('.xd-intro [data-play]:enabled').waitFor();
        onlyTheClose(state.photos);
        assert.equal(await page.locator('.xd-guess').isVisible(), false);
        assert.deepEqual(state.broken, []);
    });
}

test('an account guess opens locked and Play is gold when no reminder is offered', async (t) => {
    const state = await visit(t, { saved: false });
    const { page } = state;
    state.user = { id: 'p1', username: 'TestOtter', level: 1, battlePoints: 0, economy: { nextGuess: { day: 2, animal: 'hedgehog' } } };
    await page.addInitScript(() => localStorage.setItem('abs:remind', JSON.stringify({ used: true })));
    await direct(page);
    await page.locator('.xd-guess [data-no-locked]').waitFor();
    assert.equal(await text(page, 'no-name'), 'Locked in: Hedgehog');
    assert.equal(await page.locator('[data-guess-play].btn-gold').isVisible(), true);
    assert.equal(await page.locator('.xd-guess .btn-gold:visible').count(), 1);
    assert.equal(await page.locator('[data-no-guest]').isVisible(), false);
    assert.deepEqual(state.guesses, []);
    assert.deepEqual(state.broken, []);
});

test('a direct guess survives reload and offers Look when the day turns', async (t) => {
    const { page, guesses, broken } = await visit(t, { saved: false });
    await direct(page);
    await lock(page, 'hedgehog');
    const left = await text(page, 'no-wait');
    await page.reload();
    await page.locator('.xd-guess [data-no-locked]').waitFor();
    assert.equal(await text(page, 'no-wait'), left);
    assert.equal(guesses.length, 1);
    await page.clock.setSystemTime(dayStart(2) + 1000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.locator('[data-no-out]').waitFor();
    assert.equal(await text(page, 'no-wait'), 'The hidden animal is out');
    assert.equal(await page.locator('[data-no-guest]').isVisible(), false);
    await page.locator('[data-no-out]').click();
    await page.locator('[data-no-card]').waitFor();
    assert.equal(await text(page, 'no-answer'), 'You called it!');
    assert.deepEqual(broken, []);
});

test('an unlocked photo refreshes at midnight even with a half-typed name', async (t) => {
    const { page, broken } = await visit(t, { saved: false });
    await direct(page);
    await page.fill('#no-input', 'hedge');
    await page.clock.setSystemTime(dayStart(2) + 1000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.locator(`.xd-guess [data-no-photo].ready[src^="/api/next/3/${LOOK}.webp"]`).waitFor();
    assert.equal(new URL(page.url()).hash, '#guess');
    assert.deepEqual(broken, []);
});

test('the guess page names the last animal, with a guess and without one', async (t) => {
    const { page, broken } = await visit(t, { saved: false });
    await direct(page);
    const line = page.locator('.xd-guess [data-last]');
    await line.waitFor();
    assert.match(await line.innerText(), /^Last one: Hedgehog$/i);
    await page.waitForFunction(() => document.querySelector('[data-last-photo]').naturalWidth === 800);
    await page.fill('#no-input', 'lion');
    await page.keyboard.press('Enter');
    await page.locator('.xd-guess [data-no-locked]').waitFor();
    assert.ok(await line.isVisible());
    assert.deepEqual(broken, []);
});

for (const [width, height] of [[320, 568], [375, 812], [1366, 768]]) {
    test(`direct photo fits at ${width} x ${height}`, async (t) => {
        const { page, broken } = await visit(t, { width, height, saved: false });
        for (const lang of ['en', 'de', 'es', 'fr', 'it', 'ja', 'pl', 'pt', 'ru']) {
            await page.goto(origin + '/extreme-diff?lang=' + lang + '#guess');
            await page.locator('.xd-guess [data-no-photo].ready').waitFor();
            await page.locator('[data-last-name]').filter({ hasText: /\S/ }).waitFor();
            const visible = ['.hud', '[data-last]', '.no-pic', '.no label', '#no-input', '[data-no-pick] button'];
            if (lang !== 'en') assert.equal(await page.locator('[data-extreme]').getAttribute('lang'), lang);
            await fits(page, ['.xd-guess', '.no', '[data-guess-play]', ...visible]);
            if (width > 320) visible.push('[data-guess-play]');
            for (const selector of visible) {
                const rect = await page.locator(selector).boundingBox();
                assert.ok(rect.y >= -1 && rect.y + rect.height <= height + 1, lang + ' ' + selector + ' ' + JSON.stringify(rect));
            }
            const pic = await page.locator('.no-pic').boundingBox();
            const last = await page.locator('[data-last]').boundingBox();
            if (width === 375) assert.ok(Math.abs(pic.height + last.height - height * .4) <= 2);
            if (width > 760) assert.ok(Math.abs(pic.width - 560) <= 1 && Math.abs(pic.x * 2 + pic.width - width) < 20);
        }
        assert.deepEqual(broken, []);
    });
}

for (const [width, height] of [[375, 812], [375, 664], [320, 568], [1366, 768]]) {
    test(`lock, return and reveal at ${width} x ${height}`, async (t) => {
        const state = await visit(t, { width, height, motion: height === 812 });
        const { page } = state;
        state.nap = height === 812;
        await direct(page);
        await page.locator('[data-no-photo].ready').waitFor();
        onlyTheClose(state.photos);
        await fits(page, ['.no', '.no-pic', '#no-input', '[data-no-pick] button', '[data-guess-play]']);
        if (width < 760) assert.equal(await page.locator('.dock').isVisible(), false);
        await page.locator('[data-no-pick] button').click();
        assert.equal(await page.evaluate(() => document.activeElement.id), 'no-input');
        await page.fill('#no-input', 'zzzzzzz');
        await page.locator('[data-no-hint]').waitFor();
        const right = width !== 1366 && height !== 664;
        await lock(page, right ? 'hedgehog' : 'porcupine');
        assert.equal(state.guesses.length, state.nap ? 2 : 1);
        const guess = right ? 'hedgehog' : 'porcupine';
        assert.deepEqual(state.guesses[0], { day: 2, animal: guess });
        assert.equal(await text(page, 'no-name'), 'Locked in: ' + (right ? 'Hedgehog' : 'Porcupine'));
        await page.locator('[data-no-locked] [data-join-email]').waitFor();
        assert.equal(await page.locator('[data-remind] .btn:visible').count(), 0);
        assert.ok(await page.locator('[data-guess-play].btn-gold').isVisible());
        await page.reload();
        await page.locator('[data-no-locked]').waitFor();
        assert.equal(await page.locator('#no-input').isVisible(), false);
        assert.equal((await kept(page)).guess, guess);
        onlyTheClose(state.photos);
        await page.clock.setSystemTime(dayStart(2) + 60000);
        await page.goto(origin + '/');
        await page.locator('[data-dg-ask]').filter({ hasText: 'Were you right?' }).first().waitFor();
        assert.equal(await page.locator('[data-dg-go]').first().innerText().then((s) => s.toLowerCase()), 'look');
        assert.equal(await page.locator('[data-dg-art]').first().isVisible(), false, 'the card gives the animal away');
        assert.match(await page.locator('.dg-back').first().getAttribute('src'), /^\/api\/next\/2\/3\.webp\?clock=-?\d+$/);
        await go(page);
        if (height === 812) {
            await page.locator('[data-no-camera] img').first().waitFor();
            assert.equal(await text(page, 'no-who'), '???');
        }
        await page.locator('[data-no-card]').waitFor();
        await page.waitForFunction(() => document.querySelector('[data-no-art]').naturalWidth > 0);
        assert.equal(await text(page, 'no-who'), 'Hedgehog');
        assert.equal(await text(page, 'no-at'), 'Fight 1 of 7');
        assert.equal(await text(page, 'no-answer'), right ? 'You called it!' : 'It was a hedgehog. You said porcupine.');
        assert.equal(await text(page, 'no-value'), right ? '+300 BP\n+60 XP' : '+50 BP\n+10 XP');
        assert.equal((await kept(page)).opened, true);
        assert.equal(await text(page, 'play-text'), 'Fight it');
        await fits(page, ['.nr-card', '.nr-head', '.nr-art', '[data-no-question]', '[data-play]']);
        const button = await page.locator('[data-play]').boundingBox();
        assert.ok(button.y >= 0 && button.y + button.height <= height, JSON.stringify(button));
        assert.deepEqual([...new Set(state.photos.map(([, look]) => look))].sort(), [1, 2, 3, 4, 5, 6]);
        await page.locator('[data-play]').click();
        await page.locator('[data-phase="pick"]').waitFor();
        assert.equal(await page.locator('[data-no-reveal]').isVisible(), false);
        await page.reload();
        await page.locator('[data-play]:enabled').waitFor();
        assert.equal(await page.locator('[data-no-reveal]').isVisible(), false);
        assert.deepEqual(state.broken, []);
    });
}

test('the server still says tomorrow, then a missed day shows just the photo', async (t) => {
    const state = await visit(t);
    const { page } = state;
    await direct(page);
    await lock(page, 'hedgehog');
    state.began = false;
    await page.clock.setSystemTime(dayStart(2) + 1000);
    const checked = page.waitForResponse('**/api/next/2');
    await go(page);
    await checked;
    await page.locator('[data-play]:enabled').waitFor();
    assert.equal((await kept(page)).opened, false);
    onlyTheClose(state.photos);
    state.began = true;
    await page.clock.setSystemTime(dayStart(3) + 1000);
    await page.reload();
    await page.locator('[data-no-card]').waitFor();
    assert.equal(await text(page, 'no-at'), '');
    assert.equal(await text(page, 'play-text'), 'Play today’s fights');
    assert.equal(await page.locator('[data-no-art]').isVisible(), false);
    await page.locator('[data-no-camera] img').last().waitFor();
    assert.deepEqual(state.broken, []);
});

test('account guess from another device takes precedence and the card uses the payment', async (t) => {
    const state = await visit(t, { saved: false });
    const { page } = state;
    state.user = { id: 'p1', username: 'TestOtter', level: 1, battlePoints: 0, economy: { nextGuess: { day: 2, animal: 'hedgehog' } } };
    state.at = 4;
    await page.clock.setSystemTime(dayStart(2) + 1000);
    await go(page);
    await page.locator('[data-no-card]').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-no-value]').textContent.includes('299 BP'));
    assert.equal(await text(page, 'no-at'), 'Fight 5 of 7');
    assert.equal(await text(page, 'play-text'), 'Play today’s fights');
    assert.equal(await page.locator('[data-no-sign]').isVisible(), false);
    assert.deepEqual(state.claims, [{ guesses: [] }]);
    assert.deepEqual(state.broken, []);
});

test('signing in before midnight saves tomorrow’s guess to the account', async (t) => {
    const state = await visit(t);
    const { page } = state;
    await direct(page);
    await lock(page, 'hedgehog');
    state.user = { id: 'p1', username: 'TestOtter', level: 1, battlePoints: 0, economy: { nextGuess: null } };
    const posted = page.waitForResponse(/action=next-guess$/);
    await page.reload();
    await posted;
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-next-2')).receipt === null);
    assert.deepEqual(state.guesses, Array(2).fill({ day: 2, animal: 'hedgehog' }));
    assert.equal(await page.locator('[data-no-guest]').isVisible(), false);
    assert.deepEqual(state.broken, []);
});

test('a guest who already saw the card can still sign in and get paid once', async (t) => {
    const state = await visit(t);
    const { page } = state;
    await direct(page);
    await lock(page, 'hedgehog');
    await page.clock.setSystemTime(dayStart(2) + 1000);
    await go(page);
    await page.locator('[data-no-sign]').waitFor();
    assert.equal(new URL(await page.locator('[data-no-sign]').getAttribute('href'), origin).searchParams.get('returnTo'), '/extreme-diff');
    state.user = { id: 'p1', username: 'TestOtter', level: 1, battlePoints: 0, economy: { nextGuess: null } };
    await page.reload();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-next-2')).receipt === null);
    await page.reload();
    await page.locator('[data-play]:enabled').waitFor();
    assert.deepEqual(state.claims, [{ guesses: [{ day: 2, animal: 'hedgehog', receipt: 'example' }] }]);
    assert.equal(await page.locator('[data-no-card]').isVisible(), false);
    assert.deepEqual(state.broken, []);
});

test('a guess the server never heard of shows the answer and promises nothing', async (t) => {
    const state = await visit(t, { saved: false });
    const { page } = state;
    await page.addInitScript(() => { if (!localStorage.getItem('abs-next-2')) localStorage.setItem('abs-next-2', JSON.stringify({ guess: 'hedgehog', receipt: null })); });
    await page.clock.setSystemTime(dayStart(2) + 1000);
    await go(page);
    await page.locator('[data-no-card]').waitFor();
    assert.equal(await text(page, 'no-answer'), 'You called it!');
    assert.equal(await page.locator('[data-no-value]').isVisible(), false);
    assert.equal(await page.locator('[data-no-sign]').isVisible(), false);
    assert.deepEqual(state.broken, []);
});
