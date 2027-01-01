'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { land } = require('./build-one-ton.mjs');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { rules, pounds, EXTRA } = require('../astro/src/lib/one-ton.mjs');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');
const game = rules(land);
const light = [...land.keys()].sort((a, b) => game.weight(a) - game.weight(b));
const live = 'https://animalbattlestats.com';
const day = 10;
let browser, origin, server;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

function account() {
    return { id: 'p1', username: 'RunTest', displayName: 'RunTest', level: 1, xp: 0, lifetimeXp: 0, xpToNext: 30,
        battlePoints: 0, economy: { ready: 0, extreme: { day, streak: 0, last: null, extra: { left: 0 } } } };
}
async function visit(t, { width = 375, height = 812, hash = '', blocked = false, motion = false, ...options } = {}) {
    const context = await browser.newContext({ timezoneId: 'UTC', viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760,
        reducedMotion: motion ? 'no-preference' : 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    const state = { page, user: null, posted: [], starts: [], signups: 0, errors: [], ...options };
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => { if (!LEFT.test(e.message)) state.errors.push(e.message); });
    await page.clock.setFixedTime(dayStart(day) + 3600000);
    await page.addInitScript(block => {
        if (block) Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        window.counts = [];
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, event) => {
            if (url === '/api/tally') window.counts.push(event);
            return true;
        } });
        Object.defineProperty(navigator, 'share', { value: async value => { window.shared = value; } });
    }, blocked);
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== live) return route.abort();
        if (!url.pathname.startsWith('/api/')) {
            const answer = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') || undefined,
                body: Buffer.from(await answer.arrayBuffer()) }).catch(() => {});
        }
        const q = url.searchParams, action = q.get('action');
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (action === 'me') return ok({ user: state.user });
        if (action === 'name') return route.fulfill({ json: { free: true, ideas: ['RunTest', 'AnotherRun'] } });
        if (action === 'signup') {
            state.signups++;
            await state.signup;
            state.user = account();
            if (req.postDataJSON().quick) state.user.needsPassword = true;
            return ok({ user: state.user });
        }
        if (action === 'providers') return ok({});
        if (action === 'allowance') {
            if (req.method() === 'GET') return ok(state.user.allowance || { left: null });
            const start = req.postDataJSON();
            state.starts.push(start);
            return ok({ accepted: true, position: state.starts.length, left: null });
        }
        if (action === 'ton' && req.method() === 'GET') {
            await state.hold;
            if (state.fail) return route.fulfill({ status: 503, json: {} });
            const you = { you: true, n: Number(q.get('n')), left: Number(q.get('left')), rank: 2 };
            return ok({ place: 2, players: 3, rows: [
                { rank: 1, n: you.n + 1, left: 12, username: 'First' }, you, { rank: 3, n: 0, left: 0, username: 'Third' }
            ] });
        }
        if (action === 'ton' || action === 'ton-extra') {
            const body = req.postDataJSON();
            state.posted.push({ action, ...body });
            if (state.saveFail) return route.fulfill({ status: 503, json: {} });
            if (action === 'ton') state.user.economy.ton = { game: body };
            return ok({ action, economy: state.user.economy, coins: 0, xp: 0, levelsGained: [] });
        }
        return route.fulfill({ status: 401, json: {} });
    });
    await oneByOne(page);
    await page.goto(live + '/one-ton' + hash);
    await page.locator('[data-ton] [data-input]:visible, [data-ton] [data-total]:visible').first().waitFor();
    return state;
}

const input = '#ton-input';
async function send(page, slug) {
    await page.fill(input, land.get(slug).name);
    const choice = page.locator('#ton-list [aria-selected=true]');
    assert.equal(await choice.getAttribute('data-slug'), slug);
    await page.press(input, 'Enter');
}
async function stop(page, yes = true) {
    page.once('dialog', dialog => yes ? dialog.accept() : dialog.dismiss());
    await page.locator('[data-ton] [data-stop]').press('Enter');
    if (yes) await page.locator('[data-total]:visible').waitFor();
}
async function fits(page, selectors) {
    // A screen that has just changed may still be finding its place.
    await page.waitForFunction(selectors => selectors.every(s => {
        const rect = document.querySelector(s).getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && rect.height && rect.width;
    }) && document.documentElement.scrollWidth <= innerWidth, selectors, { timeout: 5000 });
}

for (const [width, height] of [[375, 812], [320, 568], [1366, 768]]) {
    test('full keyboard run at ' + width + ', reload, share and guest join', async t => {
        const state = await visit(t, { width, height });
        const { page } = state;
        const visible = ['[data-ton] [data-foe] img', '[data-ton] [data-left]', '[data-ton] [data-name]', input];
        await fits(page, visible);
        assert.equal(await page.textContent('.ton-rule'), 'You get 2,000 lb of animals. Each one costs what it weighs and works only once. Lose three fights and it’s over.');
        await page.fill(input, 'bear');
        assert.ok(await page.locator('#ton-list li').evaluateAll(rows => rows.length > 1 && rows.every(row => {
            const img = row.querySelector('img');
            return img.width === 48 && img.height === 38 && getComputedStyle(img).objectFit === 'contain' && row.offsetHeight === rows[0].offsetHeight;
        })));
        await page.fill(input, 'Orca');
        assert.match(await page.textContent('#ton-list'), /fight on land/);
        await page.fill(input, 'African Elephant');
        assert.match(await page.textContent('#ton-list'), /too heavy/);
        if (width < 760) {
            await page.setViewportSize({ width, height: 330 });
            await fits(page, visible);
            await page.setViewportSize({ width, height });
        }
        let run = game.start(day);
        while (!run.over) {
            const slug = light.find(s => !game.blocked(run, s) && game.outcome(s, run.foe) === 'win');
            await send(page, slug);
            run = game.send(run, slug);
            if (run.n === 1) {
                assert.equal(await page.isVisible('.ton-rule'), false);
                if (width === 375) await fits(page, [...visible, '[data-used] li']);
                await page.reload();
                await page.locator(input).waitFor();
                assert.equal(await page.textContent('[data-ton] [data-left]'), pounds(run.left));
                await page.fill(input, land.get(slug).name);
                assert.match(await page.textContent('#ton-list'), /already used/);
            }
        }
        assert.equal(await page.textContent('[data-total]'), String(run.n));
        if (run.over === 'weight') assert.ok((await page.textContent('[data-insight]')).startsWith(pounds(run.left) + ' left. Nothing you could still send beats '));
        assert.ok(await page.locator('.ton nav a').evaluateAll(links => links.length === 3 && links.every(a => a.offsetHeight >= 44)));
        assert.ok(await page.locator('.ton [data-until]').evaluate(p => parseFloat(getComputedStyle(p).fontSize) >= 13));
        await page.locator('[data-ton] [data-share]').press('Enter');
        assert.equal(await page.evaluate(() => window.shared.url), live + '/one-ton#beat-' + run.n + '-' + day);
        await page.locator('[data-ton] [data-join]').press('Enter');
        await page.fill('.ton [name=username]', 'RunTest');
        assert.equal(await page.locator('.ton [name=password]').count(), 0);
        await page.press('.ton [name=username]', 'Enter');
        await page.locator('.ton .join-form').waitFor({ state: 'detached' });
        assert.deepEqual(state.posted, [{ action: 'ton', day, picks: run.picks, stopped: false }]);
        assert.deepEqual(state.errors, []);
    });
}

test('One Ton places daily earnings above the account wall and keeps the free option when pricing fails', {
    skip: process.env.PUBLIC_ABS_VIP !== 'on' && !require('node:fs').existsSync('dist/vip.html')
}, async t => {
    const user = { ...account(), allowance: { left: 0, used: 5 } };
    const { page } = await visit(t, { width: 320, user });
    await send(page, 'african-lion');
    await stop(page);
    await page.locator('[data-doors]').waitFor();
    await page.locator('[data-amount]').filter({ hasText: 'VIP' }).waitFor();
    assert.equal(await page.locator('[data-now-round]').getAttribute('href'), '/vip?back=%2Fone-ton%23more');
    assert.equal(await page.locator('[data-table] + [data-pay] + .ton-more').count(), 1);
    assert.ok(await page.locator('[data-until]').isHidden());
    assert.ok(await page.locator('[data-reset]').isHidden());
});

test('One Ton shows the free days notice only after play, even if the shop fails', {
    skip: process.env.PUBLIC_ABS_VIP !== 'on' && !require('node:fs').existsSync('dist/vip.html')
}, async t => {
    const now = dayStart(day) + 3600000;
    const user = { ...account(), allowance: { left: 5, ends: dayStart(day), now } };
    const { page, errors } = await visit(t, { width: 320, user });
    const line = page.locator('.ton [data-trial-end]');
    assert.equal(await line.count(), 0);
    await send(page, 'african-lion');
    assert.equal(await line.count(), 0);
    await stop(page);
    await line.waitFor();
    assert.equal(await line.innerText(), 'Your 3 days are over. The daily round and 5 extra rounds a day stay free. No limit forever');
    assert.equal(await line.locator('a').getAttribute('href'), '/vip?plan=forever&back=%2Fone-ton%23more');
    await line.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.counts.includes('trial_seen'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const before = await line.elementHandle();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(el => !el.isConnected, before);
    await line.waitFor();
    await line.locator('a').evaluate(el => el.addEventListener('click', event => event.preventDefault()));
    await line.locator('a').tap();
    await line.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.counts.filter(name => name.startsWith('trial_'))), ['trial_seen', 'trial_tap']);
    assert.deepEqual(errors, []);
});

test('a paid One Ton extra shows its points only at the account button', async t => {
    const state = await visit(t, { height: 667 });
    const { page } = state;
    await send(page, 'african-lion');
    await stop(page);
    await page.click('.ton [data-more]');
    await page.locator('.ton [data-extra]').waitFor();
    let run = game.start(new URL(page.url()).hash.slice(5));
    while (!run.over) {
        const slug = light.find(s => !game.blocked(run, s) && game.outcome(s, run.foe) === 'loss');
        await send(page, slug);
        run = game.send(run, slug);
    }
    const wall = page.locator('.ton [data-limit]');
    await wall.locator('[data-limit-offer]').waitFor();
    assert.equal(await wall.locator('[data-limit-points]').innerText(),
        `Your ${EXTRA.coins} BattlePoints and ${EXTRA.xp} XP come with you.`);
    assert.ok(await page.locator('.ton [data-pay]').isHidden());
    if (await wall.locator('[data-free-round]').count()) {
        await page.waitForFunction(() => document.querySelector('[data-limit-offer] b')?.textContent === 'RunTest');
        assert.equal(await wall.locator('form.join-form').count(), 0);
        assert.equal(await wall.locator('[data-join-with]:visible').count(), 0);
        await wall.locator('[data-free-round]').evaluate(button => { button.click(); button.click(); });
        await page.locator(input).waitFor();
        assert.equal(state.signups, 1);
        assert.deepEqual(state.posted.filter(row => row.action === 'ton-extra').map(row => row.picks), [run.picks]);
        assert.deepEqual(await page.evaluate(() => window.counts.filter(name =>
            ['guest_limit', 'limit_typed', 'quick_made', 'sign_up', 'limit_join'].includes(name))),
        ['guest_limit', 'quick_made', 'sign_up', 'limit_join']);
        assert.equal(await page.textContent('.ton [data-stage]'), 'Fight 1');
    } else await fits(page, ['[data-limit] [type=submit]']);
});

test('three losses with storage blocked, first extra and shared guest limit', async t => {
    const signup = Promise.withResolvers();
    const state = await visit(t, { blocked: true, height: 667, signup: signup.promise });
    const { page, errors } = state;
    assert.equal(await page.evaluate(() => window.counts.includes('ton_start')), false);
    let run = game.start(day);
    while (!run.over) {
        const slug = light.find(s => !game.blocked(run, s) && game.outcome(s, run.foe) === 'loss');
        await send(page, slug);
        assert.equal(await page.evaluate(() => window.counts.filter(name => name === 'ton_start').length), 1);
        run = game.send(run, slug);
        if (!run.over) assert.match(await page.textContent('[data-verdict]'), /still standing/);
    }
    assert.equal(await page.textContent('[data-total]'), '0');
    assert.match(await page.textContent('.ton [data-more]'), /1 left today/);
    await page.click('.ton [data-more]');
    await page.locator('.ton [data-extra]').waitFor();
    await send(page, 'african-lion');
    await stop(page, false);
    await stop(page);
    assert.equal(await page.isVisible('.ton [data-table]'), false);
    assert.match(await page.textContent('[data-insight]'), /^You stopped at the /);
    assert.equal(await page.isVisible('.ton [data-more]'), false);
    assert.match(await page.textContent('.ton [data-limit-text]'), /free extra round today/);
    const wall = page.locator('.ton [data-limit]');
    const door = wall.locator('[data-free-round]');
    if (await door.count()) {
        await door.waitFor();
        assert.doesNotMatch(await wall.innerText(), /No password needed|Another name/);
        assert.equal(await wall.locator('input').count(), 0);
        await door.click();
        assert.ok(await wall.locator('[name=username]').evaluate(node => node === document.activeElement));
    }
    await page.waitForFunction(() => document.querySelector('[data-limit] [name=username]')?.value === 'RunTest');
    assert.ok(await wall.locator('[data-continue]').isHidden());
    assert.equal(await wall.locator('[data-limit-points]').innerText(), 'Your 100 BattlePoints and 60 XP come with you.');
    assert.doesNotMatch(await page.innerText('.ton [data-pay]'), /Join to keep/);
    assert.equal(await wall.locator('[data-join-with]:visible').count(), 0);
    assert.equal(await wall.locator('[data-join-login]').getAttribute('href'), '/login?returnTo=%2Fone-ton%23more');
    await wall.locator('[type=submit]').scrollIntoViewIfNeeded();
    await fits(page, ['[data-limit] [type=submit]']);
    assert.ok(await wall.locator('input').evaluateAll(inputs => inputs.every(input =>
        input.offsetHeight >= 44 && parseFloat(getComputedStyle(input).fontSize) >= 16)));
    for (const event of ['ton_start', 'ton_finish', 'ton_extra_start', 'ton_extra_finish', 'guest_limit']) {
        assert.equal(await page.evaluate(name => window.counts.filter(value => value === name).length, event), 1, event);
    }
    assert.ok(!await page.evaluate(() => window.counts.includes('limit_typed')));
    const password = wall.locator('[name=password]');
    await password.fill('short');
    await password.press('Enter');
    assert.equal(await password.getAttribute('aria-invalid'), 'true');
    assert.equal(await wall.locator('[role=alert]').textContent(), 'Passwords need at least 8 characters.');
    assert.equal(state.signups, 0);
    await password.fill(require('node:crypto').randomBytes(10).toString('hex'));
    const button = wall.locator('[type=submit]');
    await button.evaluate(node => { node.click(); node.click(); });
    await page.waitForFunction(() => document.querySelector('[data-limit] [type=submit]').disabled);
    assert.equal(await button.textContent(), 'Creating account…');
    if (await door.count()) assert.equal(await door.locator('.btn').textContent(), 'Creating account…');
    assert.ok(await button.isDisabled());
    signup.resolve();
    await page.locator(input).waitFor();
    assert.equal(state.signups, 1);
    assert.equal(await wall.isVisible(), false);
    assert.equal(await page.textContent('.ton [data-stage]'), 'Fight 1');
    assert.deepEqual(state.posted.filter(row => row.action === 'ton-extra').map(row => row.picks), [['african-lion']]);
    assert.deepEqual(await page.evaluate(() => window.counts.filter(name => ['limit_typed', 'limit_join', 'sign_up'].includes(name))),
        ['limit_typed', 'sign_up', 'limit_join']);
    assert.deepEqual(errors, []);
});

test('a slow or failed table never traps a player, a tap skips the fight', async t => {
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    const state = await visit(t, { motion: true, hold, fail: true });
    const { page } = state;
    await send(page, 'african-lion');
    await page.click('.ton-arena');
    await stop(page);
    await page.locator('.ton [data-more]').waitFor();
    release();
    await page.getByText('Table unavailable.', { exact: false }).first().waitFor();
    state.fail = false;
    await page.click('.ton [data-table] button');
    await page.locator('.ton [data-join]').waitFor();
    assert.deepEqual(state.errors, []);
});

test('signed-in retry, earlier day and code challenges, only the first animal of an extra spends a start', async t => {
    const state = await visit(t, { hash: '#beat-14-10', user: account(), saveFail: true });
    const { page } = state;
    assert.equal(await page.textContent('.ton [data-goal]'), 'Beat 14');
    await send(page, 'african-lion');
    await stop(page);
    await page.getByText('Run not saved.', { exact: false }).waitFor();
    state.saveFail = false;
    await page.reload();
    await page.locator('.ton .is-me').waitFor();
    assert.equal(state.posted.length, 2);
    for (const key of [day - 1, 'bcdfg']) {
        await page.goto(live + '/one-ton?friend=' + key + '#beat-8-' + key);
        await page.locator('.ton [data-extra]').waitFor();
        assert.equal(await page.textContent('.ton [data-name]'), land.get(game.start(key).foe).name);
        await send(page, 'african-lion');
        await stop(page);
        assert.equal(await page.isVisible('.ton [data-table]'), false);
        assert.equal(state.starts.length, 0);
    }
    await page.click('.ton [data-more]');
    assert.equal(state.starts.length, 0);
    await send(page, 'african-lion');
    await page.locator('.ton [data-stop]').waitFor();
    assert.equal(state.starts.length, 1);
    assert.match(state.starts[0].round, /^ton-10-[a-f0-9]{24}$/);
    assert.equal(state.starts[0].first, 'african-lion');
    await page.reload();
    await send(page, 'siberian-tiger');
    await stop(page);
    assert.equal(new Set(state.starts.map(start => start.round)).size, 1, 'the same start, however often the server hears of it');
    await page.click('.ton [data-more]');
    assert.equal(state.posted.filter(r => r.action === 'ton').length, 2);
    assert.deepEqual(state.errors, []);
});
