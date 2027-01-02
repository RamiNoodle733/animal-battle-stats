'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { payFor } = require('../lib/extreme-pay.mjs');
const { dayNumber, dayStart } = require('../lib/game-day.mjs');
const { FIRST } = require('../astro/src/lib/week.mjs');
const { LOOKS } = require('../astro/src/lib/zoom.mjs');
const { collectionState } = require('../lib/collection');
const { chromium, webkit } = require('playwright');
const { LEFT } = require('./page-errors');
const now = dayStart(1) + 43200000;
const wall = '/extreme-diff#continue-17';
const offer = '/extreme-diff';
const suggestion = 'WWWWWWWWWWWWWWWWWWWW';
const picks = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const daily = day => ({ day, score: 348, streak: 1, picks, ...payFor(348, 1) });
let browser, server, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

function account(username = 'QuietHeron', age = 0, day = 1) {
    const extreme = { day, played: 0, streak: 0, best: 0, average: 0, top: 0, last: null, days: [], extra: { left: 5 } };
    return { username, id: 'quick1', displayName: username, createdAt: new Date(dayStart(day) + 43200000 - age).toISOString(),
        needsPassword: true, hasPassword: false, hasEmail: false, authProviders: [], titles: [], mains: [],
        xp: 0, level: 1, xpToNext: 100, battlePoints: 0, allowance: { left: null, days: 3 },
        collection: { best: [], count: 0 }, extreme, economy: { extreme, ready: 0 } };
}

async function phone(t, width, path, options = {}) {
    const page = await browser.newPage({ timezoneId: 'UTC', viewport: { width, height: width === 320 ? 568 : width === 390 ? 664 : 667 },
        isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', locale: options.locale || 'en-US',
        ...(options.iphone && { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1' }) });
    if (options.iphone) await page.addInitScript(() => { delete window.PushManager; });
    page.setDefaultTimeout(20000);
    const errors = [];
    // Safari's engine also reports a file or a question that was still on its way when the page was left.
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    const state = { page, user: options.user, requests: [], suggestions: 0, saved: 0, plans: 0, taken: options.taken || 0, refused: new Set() };
    state.records = [];
    // Exercise the production counter locally. Intercept every request, including static assets.
    state.base = options.count ? 'https://test.animalbattlestats.com' : origin;
    if (options.count) await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, event) => {
            if (url === '/api/tally') sessionStorage.setItem('tally:' + event, String(Number(sessionStorage.getItem('tally:' + event)) + 1));
            return true;
        } });
    });
    const cards = { gorilla: { from: 'welcome', at: 1 } };
    const collection = () => collectionState({ cards, starter: state.starter });
    const time = options.week ? FIRST + 43200000 : now;
    const day = dayNumber(time);
    await page.clock.install({ time });
    await page.addInitScript(({ path, wall, offer, picks, been, inside, day, finished }) => {
        if (sessionStorage.getItem('setup')) return;
        sessionStorage.setItem('setup', '1');
        if (path.startsWith('/signup?returnTo=/collection')) sessionStorage.setItem('abs:first-card', 'harpy-eagle');
        if (been) localStorage.setItem('abs:been', '1');
        if (inside) localStorage.setItem('abs:in', '1');
        if (path === wall) localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day: 1, starts: ['extra-1-a'] } }));
        if (path === offer || finished) localStorage.setItem('abs-extreme-diff-' + day, JSON.stringify({ picks, score: 348, startedAt: null }));
    }, { path, wall, offer, picks, been: options.been, inside: options.inside, day, finished: options.finished });
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== new URL(state.base).origin) return route.abort();
        if (url.pathname === '/checkout-test') return route.fulfill({ contentType: 'text/html', body: '<p>Checkout</p>' });
        if (options.count && !url.pathname.startsWith('/api/')) {
            const response = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || undefined,
                body: Buffer.from(await response.arrayBuffer()) }).catch(() => {});
        }
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const q = url.searchParams;
        if (['vip', 'password', 'signup', 'login', 'providers'].includes(q.get('action'))) assert.equal(req.headers()['x-clock'], '0');
        // A name has no day, so asking for one stays a plain question.
        if (q.get('action') === 'name') assert.equal(req.headers()['x-clock'], undefined);
        const send = (json, status = 200) => route.fulfill({ json, status });
        const ok = data => send({ success: true, data });
        switch (q.get('action')) {
            case 'me':
                await options.me;
                return ok({ user: state.user || null });
            case 'extreme': {
                const game = daily(day);
                const extreme = { ...state.user.extreme, game, played: 1, last: day, streak: 1 };
                const economy = state.user.economy = { extreme, ready: 0 };
                return ok({ action: 'extreme_diff', coins: game.coins, xp: game.xp, wallet: game.coins,
                    days: [game], levelsGained: [], economy, progression: { level: 2, xp: game.xp - 100, xpToNext: 200 } });
            }
            case 'week': {
                const xp = Number(q.get('xp')) || payFor(348, 1).xp;
                const next = { rank: 18, rankedXp: xp + 1, username: 'QuietHeron' };
                const you = { rank: 19, rankedXp: xp, username: state.user?.username, you: true };
                return ok({ week: { began: true }, place: 19, xp, missing: 2, next, rows: [next, you] });
            }
            case 'profile': return ok({ user: state.user });
            case 'game-record': {
                assert.equal(req.headers()['x-clock'], '0');
                if (req.method() === 'GET') return ok(Object.fromEntries(state.records.map(({ game }) =>
                    [game, { rounds: state.records.filter(row => row.game === game).length, best: 0, found: 0 }])));
                const { rounds } = req.postDataJSON();
                state.records.push(...rounds);
                return ok({ kept: rounds.map((_, index) => index), refused: [] });
            }
            case 'providers': return ok({ google: true, roblox: true });
            case 'login':
                state.user = Object.assign(account(req.postDataJSON().login, 0, day), { needsPassword: false, hasPassword: true });
                return ok({ user: state.user });
            case 'name':
                if (q.get('name') === '') state.suggestions++;
                await options.idea;
                // The check of a name and the sign-up say the same about it, whichever answer comes last.
                return send({ success: true, free: !(q.get('name') && (state.taken > 0 || state.refused.has(q.get('name')))), ideas: [state.requests.length ? 'NewHeron' : suggestion] });
            case 'signup': {
                const body = req.postDataJSON();
                state.requests.push(body);
                if (state.taken-- > 0) {
                    state.refused.add(state.requests.at(-1).username);
                    return send({ success: false, error: 'An account with this username already exists' }, 400);
                }
                state.user = account(body.username, 0, day);
                if (options.finished) Object.assign(state.user.extreme, { game: daily(day), last: day, streak: 1, counted: true });
                return ok({ user: state.user });
            }
            case 'allowance': return ok({ left: null, days: 3, used: 1, accepted: true,
                ...(options.finished && { days: 1, now: time, ends: dayStart(day + 1) }) });
            case 'collection': return ok({ ...collection(), wallet: 0 });
            case 'collect':
                state.starter = req.postDataJSON().slug;
                cards[state.starter] = { from: 'starter', at: 2 };
                return ok({ collection: collection(), wallet: 0, added: true, from: 'starter', card: { slug: state.starter, name: 'Harpy Eagle' } });
            case 'password':
                state.saved++;
                delete state.user.needsPassword;
                state.user.hasPassword = true;
                return ok({ user: state.user });
            case 'logout':
                state.user = null;
                return ok({});
            case 'vip':
                if (q.has('calendar')) return ok({ days: [], replays: {} });
                if (q.has('paid') || q.has('take')) {
                    Object.assign(state.user, { vip: true, vipNumber: 2 });
                    return ok({ mine: true, number: 2 });
                }
                if (q.has('seats')) return ok({ seats: [] });
                if (q.get('plan')) {
                    state.plans++;
                    state.plan = q.get('plan');
                    state.recipient = q.get('name');
                    await options.payment;
                    return ok({ link: state.base + '/checkout-test' });
                }
                return ok({ offers: [{ plan: 'month', price: '$2.99' }, { plan: 'forever', price: '$4.99', left: 51, first: 100, later: '$9.99' },
                    { plan: 'friends', price: '$14.99', each: '$3.75' }], number: 1, forever: Boolean(state.user?.vip),
                    player: q.get('name') || state.user ? { username: q.get('name') || state.user.username } : undefined });
            default: return send({ success: false }, 400);
        }
    });
    await page.goto(state.base + path);
    if (!options.me) await page.waitForFunction(() => Boolean(window.ABS_AUTH));
    return state;
}

async function fits(page, selector) {
    await page.waitForFunction(selector => document.querySelector(selector)?.offsetHeight, selector);
    await page.evaluate(() => document.fonts.ready);
    const control = page.locator(selector).first();
    await control.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForFunction(selector => {
        const node = document.querySelector(selector);
        const r = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }, selector);
    assert.ok(await control.evaluate(node => {
        const r = node.getBoundingClientRect();
        return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 32 && parseFloat(getComputedStyle(node).fontSize) >= 13
            && node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= innerWidth + 1;
    }), selector);
}
const phase = (page, value) => page.waitForFunction(value => document.querySelector('[data-extreme]')?.dataset.phase === value, value);
async function finishSeven(page) {
    for (let n = 0; n < 7; n++) {
        await phase(page, 'pick');
        await page.clock.fastForward(31000);
        await page.clock.runFor(1500);
        await phase(page, 'verdict');
        await page.locator('[data-next]').evaluate(button => button.click());
    }
    await page.clock.runFor(1500);
    await phase(page, 'over');
}

async function firstScore(page, prefix = 'New fights in ') {
    await page.waitForFunction(prefix => document.querySelector('[data-countdown]')?.textContent.startsWith(prefix), prefix);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('[data-remind-new], [data-remind] .btn:visible').count(), 0);
    assert.ok(await page.locator('[data-again].btn-gold').isVisible());
    assert.ok(await page.locator('[data-countdown]').evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length === 1 && node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
    }));
}

async function fillPassword(page, inside = '') {
    const form = inside + ' .safe-name';
    await fits(page, form + ' [type=submit]');
    assert.ok(await page.locator(form + ' div button').evaluate(node => node.offsetHeight < 50), 'Show stays on one line');
    await page.fill(form + ' [name=password]', 'test-only-phrase');
    await page.locator(form + ' div button').evaluate(button => button.click());
    await page.waitForFunction(form => document.querySelector(form + ' [name=password]').type === 'text', form);
    await page.locator(form + ' [type=submit]').evaluate(button => button.click());
}

test('a weekly name somebody just took gives way to the next one, in the same tap', async t => {
    const state = await phone(t, 320, offer, { week: true, taken: 1 });
    const { page } = state;
    await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent.endsWith(name), suggestion);
    await page.locator('[data-week-join]').evaluate(button => button.click());
    await page.waitForFunction(() => window.ABS_USER?.username === 'NewHeron' &&
        document.querySelector('.week-place h3')?.textContent === 'You’re 19th this week');
    assert.deepEqual(state.requests, [{ username: suggestion, quick: true }, { username: 'NewHeron', quick: true }]);
});

test('the free door waits for one suggestion and resumes with that exact name even after Back', async t => {
    const pending = Promise.withResolvers();
    const state = await phone(t, 320, wall, { idea: pending.promise });
    const { page } = state;
    const button = page.locator('[data-free-round]');
    await button.waitFor();
    // One gold door as wide as the card, and waiting is a line under everything else.
    const [door, card, log, wait] = await Promise.all(['[data-free-round]', '[data-limit]', '[data-limit] [data-join-login]', '[data-wait]'].map(what => page.locator(what).boundingBox()));
    assert.ok(door.width > card.width - 2, 'the door fills the card');
    assert.ok(wait.y >= log.y + log.height - 1 && wait.height < 90, 'waiting comes last and stays small');
    assert.equal(await page.locator('[data-doors] [data-wait]').count(), 0);
    await button.click();
    assert.ok(await button.isDisabled());
    assert.equal(await button.locator('.btn').textContent(), 'Creating account…');
    assert.equal(await button.evaluate(node => getComputedStyle(node).filter), 'none');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    assert.ok(await button.isEnabled());
    assert.equal(await button.locator('.btn').textContent(), 'Play now');
    await button.evaluate(node => { node.click(); node.click(); });
    assert.deepEqual(state.requests, []);
    pending.resolve();
    await phase(page, 'pick');
    assert.equal(state.suggestions, 1);
    assert.deepEqual(state.requests, [{ username: suggestion, quick: true }]);
    await page.waitForFunction(name => window.ABS_USER?.username === name, suggestion);
});

test('another name survives a redraw and both buttons use that field even if it is taken', async t => {
    const state = await phone(t, 320, wall, { taken: 1 });
    const { page } = state;
    const box = page.locator('[data-limit]');
    await page.waitForFunction(name => document.querySelector('[data-limit-offer] b')?.textContent === name, suggestion);
    await box.getByText('Another name').click();
    const input = box.locator('[name=username]');
    assert.equal(await input.inputValue(), suggestion);
    await input.fill('MyHeron');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await box.locator('[data-free-round]').click();
    await box.getByText('An account with this username already exists').waitFor();
    assert.equal(await input.inputValue(), 'MyHeron');
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    await input.fill('MyHeron2');
    await box.locator('[type=submit]').click();
    await phase(page, 'pick');
    assert.deepEqual(state.requests, ['MyHeron', 'MyHeron2'].map(username => ({ username, quick: true })));
});

test('a guest at midnight gets Play in place of both the door and the open form', async t => {
    const { page } = await phone(t, 390, wall);
    await page.locator('[data-limit-offer] button').click();
    await page.locator('[data-limit] [name=username]').waitFor();
    await page.locator('[data-wait]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.flip b')?.textContent);
    await page.clock.setSystemTime(dayStart(2));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByText('Your new round is here.').waitFor();
    assert.ok(await page.locator('[data-limit-guest]').isHidden());
    assert.ok(await page.locator('[data-doors]').isHidden());
    assert.ok(await page.locator('[data-wait]').isHidden());
    const play = page.locator('[data-limit] [data-continue]');
    assert.equal(await play.innerText().then(text => text.toLowerCase()), 'play');
    assert.equal(await play.getAttribute('href'), '/extreme-diff#play');
});

for (const width of [320, 375]) {
    test(width + ' the offer under the place has a name and five taps claim the place here once', async t => {
        const state = await phone(t, width, offer, { week: true });
        const { page } = state;
        await page.waitForFunction(name => document.querySelector('[data-week-join]')?.textContent === 'Take 19th place\n' + name &&
            document.querySelector('.xd-join [data-join-email]')?.textContent === 'Keep it as ' + name, suggestion);
        assert.equal(state.suggestions, 1);
        await fits(page, '.join-free .join-other');
        await fits(page, '[data-week-join]');
        const take = page.locator('[data-week-join]');
        assert.ok(await take.evaluate(button => {
            const range = document.createRange();
            range.setStart(button.firstChild, button.textContent.indexOf('\n') + 1);
            range.setEnd(button.firstChild, button.textContent.length);
            const name = range.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return name.left >= box.left && name.right <= box.right && name.top >= box.top && name.bottom <= box.bottom;
        }), 'the entire name stands inside the button');
        await page.evaluate(() => { window.sameResult = true; });
        await take.evaluate(button => { for (let i = 0; i < 5; i++) button.click(); });
        await page.waitForFunction(name => window.ABS_USER?.username === name &&
            document.querySelector('.week-place h3')?.textContent === 'You’re 19th this week', suggestion);
        assert.equal(await page.evaluate(() => window.sameResult), true);
        assert.equal(await page.locator('[data-remind-new]').count(), 0);
        assert.equal(await take.count(), 0);
        assert.equal(state.suggestions, 1);
        assert.deepEqual(state.requests, [{ username: suggestion, quick: true }]);
    });
}

for (const width of [320, 390]) {
    for (const login of [false, true]) test(width + ' guest keeps Forever through ' + (login ? 'login' : 'one tap signup'), async t => {
        const payment = Promise.withResolvers();
        const state = await phone(t, width, '/vip', { count: true, payment: payment.promise });
        const { page, base } = state;
        t.after(() => payment.resolve());
        await page.locator('.plan').filter({ has: page.locator('input[value=forever]') }).click();
        await page.click('[data-checkout]');
        await page.waitForFunction(name => document.querySelector('[data-quick] [data-join-email]')?.textContent === 'Continue as ' + name, suggestion);
        assert.equal(await page.textContent('#auth-title'), 'Your VIP name');
        assert.equal(await page.textContent('.auth-offer .prize-name'), suggestion + ' VIP #1');
        assert.equal(await page.textContent('.auth-offer [data-plan]'), 'Forever, $4.99. You pay once.');
        assert.equal(await page.locator('.auth-benefits').isVisible(), false);
        assert.equal(await page.textContent('[data-quick] .join-free'), 'Next: payment. This also makes your free account, no password needed.');
        assert.ok(await page.locator('.auth-offer .prize-name').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
        for (const provider of ['roblox', 'google']) {
            const link = page.locator('[data-auth] [data-' + provider + ']');
            await link.waitFor();
            assert.equal(new URL(await link.getAttribute('href'), base).searchParams.get('returnTo'), '/vip?plan=forever');
        }
        const button = '[data-quick] [data-join-email]';
        await fits(page, button);
        assert.ok(await page.locator(button).evaluate(node => node.offsetHeight >= 44));
        assert.equal(state.plans, 0);
        if (login) {
            await page.click('.auth-seg a[href^="/login"]');
            await page.locator('.auth-offer [data-plan]').waitFor();
            assert.equal(await page.textContent('#auth-title'), 'Log in for VIP');
            assert.equal(await page.textContent('.auth-offer [data-plan]'), 'Forever, $4.99. You pay once.');
            await page.fill('[data-form] [name=login]', 'QuietHeron');
            await page.fill('[data-form] [name=password]', 'fixture-only');
            await page.click('[data-auth] [data-submit]:enabled');
        } else await page.click(button);
        await page.waitForURL(base + '/vip?plan=forever');
        await page.waitForFunction(() => document.querySelector('[data-checkout]')?.textContent === 'One moment...');
        assert.ok(await page.locator('[data-checkout]').isDisabled());
        payment.resolve();
        await page.waitForURL(base + '/checkout-test');
        assert.equal(state.plan, 'forever');
        assert.equal(state.recipient, null);
        assert.deepEqual(state.requests, login ? [] : [{ username: suggestion, quick: true }]);
        await page.goBack();
        await page.locator('[data-checkout]:enabled').waitFor();
        await page.reload();
        await page.locator('[data-checkout]:enabled').waitFor();
        assert.equal(await page.locator('.plan input:checked').inputValue(), 'forever');
        assert.equal(state.plans, 1);
        for (const step of ['tap', 'handoff']) {
            assert.equal(await page.evaluate(step => sessionStorage.getItem('tally:vip_' + step + '_forever'), step), '1');
        }
    });

    test(width + ' another name updates the gold preview and a plain signup keeps its free offer', async t => {
        const { page } = await phone(t, width, '/vip?plan=friends');
        await page.click('[data-checkout]');
        await page.click('[data-quick] .join-other');
        await page.fill('[data-quick] [name=username]', 'MyHeron');
        assert.equal(await page.textContent('.auth-offer .prize-name'), 'MyHeron VIP #1');
        assert.equal(await page.textContent('.auth-offer [data-plan]'), 'You and 3 friends, $14.99. Forever.');
        assert.equal(await page.textContent('[data-quick] [type=submit]'), 'Continue as MyHeron');
        await page.goto(origin + '/signup');
        await page.waitForFunction(name => document.querySelector('[data-quick] [data-join-email]')?.textContent === 'Play as ' + name, suggestion);
        assert.equal(await page.textContent('#auth-title'), 'Make a free account');
        assert.equal(await page.locator('.auth-benefits li:visible').count(), 3);
        assert.equal(await page.locator('.auth-offer').isVisible(), false);
    });

    test(width + ' wall starts the next round, five taps send once and the score keeps one countdown', async t => {
        const state = await phone(t, width, wall, { taken: 1, finished: true });
        const { page } = state;
        const action = await page.locator('[data-free-round]').count() ? '[data-free-round]' : '[data-limit] [type=submit]';
        await page.waitForFunction(name => (document.querySelector('[data-limit-offer] p b')?.textContent ||
            document.querySelector('[data-limit] [name=username]')?.value) === name, suggestion);
        assert.equal(await page.locator('[data-limit] [name=password]').count(), 0);
        await fits(page, action);
        await page.locator(action).evaluate(button => { for (let n = 0; n < 5; n++) button.click(); });
        await phase(page, 'pick');
        await page.waitForFunction(() => window.ABS_USER?.username === 'NewHeron');
        assert.deepEqual(state.requests, [suggestion, 'NewHeron'].map(username => ({ username, quick: true })));
        assert.equal(await page.locator('.safe-name').count(), 0);
        assert.equal(await page.locator('[data-remind-new], [data-remind]:visible, [data-visit]:visible').count(), 0);
        await finishSeven(page);
        await firstScore(page);
        await page.waitForFunction(() => document.querySelector('.safe-name [name=username]')?.value === 'NewHeron');
        await page.waitForFunction(() => document.querySelector('[data-pay] ~ [data-remind] + [data-league-card]'));
        assert.equal(await page.locator('[data-remind-new], [data-remind] .btn:visible').count(), 0);
        assert.ok(await page.locator('[data-again].btn-gold').isVisible());
        assert.match(await page.locator('[data-countdown]').textContent(), /^New fights in [^.]+$/);
        if (await page.locator('[data-doors]').count()) await page.waitForFunction(() => document.querySelector('[data-trial-end]')?.offsetHeight);
        await fillPassword(page);
        await page.waitForFunction(() => !window.ABS_USER.needsPassword && document.querySelector('.safe-name')?.textContent === 'NewHeron is safe now.');
        assert.equal(state.saved, 1);
    });

    test(width + ' German iPhone keeps a single countdown on a restored daily score', async t => {
        const user = account('QuietHeron', 120000);
        Object.assign(user.extreme, { game: daily(1), last: 1, streak: 1, counted: true });
        // Back from Google with a new account: the mark is there before the score, and nothing waits for the account.
        const pending = Promise.withResolvers();
        const { page } = await phone(t, width, offer + '?auth_event=sign_up&auth_method=google', { user, me: pending.promise, finished: true, iphone: true, locale: 'de-DE' });
        await phase(page, 'over');
        await firstScore(page, 'Neue Kämpfe in ');
        pending.resolve();
        await page.waitForFunction(() => window.ABS_USER);
        await page.locator('[data-phase=over] [data-round-safe]').waitFor();
        // The line is there a moment before its German words, and only a finished one is remembered.
        await page.waitForFunction(() => sessionStorage.getItem('abs:safe'));
        await page.reload();
        await firstScore(page, 'Neue Kämpfe in ');
        assert.equal(await page.locator('[data-round-safe]').count(), 0);
    });
}

for (const width of [320, 375]) {
    test(width + ' signup accepts an early tap once and returns with the chosen card', async t => {
        const pending = Promise.withResolvers();
        const state = await phone(t, width, '/signup?returnTo=/collection%3Fanimal%3Dorca', { idea: pending.promise, count: true });
        const { page } = state;
        const button = page.locator('[data-quick] [data-join-email]');
        await button.waitFor();
        assert.equal(await button.innerText(), 'Keep it');
        assert.ok(await page.locator('[data-first=harpy-eagle]').isVisible());
        assert.equal(await page.locator('[data-auth] .btn-gold:visible').count(), 1);
        await button.evaluate(node => { node.click(); node.click(); });
        assert.equal(await page.evaluate(() => sessionStorage.getItem('tally:signup_quick')), '1');
        assert.deepEqual(state.requests, []);
        pending.resolve();
        await page.waitForURL(state.base + '/collection?animal=orca');
        await page.waitForFunction(() => document.querySelector('[data-slug="harpy-eagle"].owned'));
        assert.equal(state.starter, 'harpy-eagle');
        assert.deepEqual(state.requests, [{ username: suggestion, quick: true }]);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs:quick')).id), state.user.id);
    });

    test(width + ' first card goes into the new collection', async t => {
        const state = await phone(t, width, '/collection');
        const { page } = state;
        await page.click('[data-first=harpy-eagle]');
        await page.waitForFunction(name => document.querySelector('.first-form [name=username]')?.value === name, suggestion);
        await fits(page, '.first-form [type=submit]');
        await page.click('.first-form [type=submit]');
        await page.waitForFunction(() => document.querySelector('[data-slug="harpy-eagle"].owned'));
        assert.equal(state.starter, 'harpy-eagle');
        assert.deepEqual(state.requests, [{ username: suggestion, quick: true }]);
    });

    test(width + ' result keeps its height, another name is editable and a typed name is never replaced', async t => {
        const pending = Promise.withResolvers();
        const { page, requests } = await phone(t, width, offer, { idea: pending.promise, taken: 3 });
        const selector = '.xd-join [data-join-email]';
        await page.waitForFunction(() => document.querySelector('.xd-join .join-other') && document.querySelector('.xd-join [data-join-email]').textContent === 'Keep it');
        await fits(page, selector);
        assert.ok(await page.evaluate(() => document.querySelector('.xd-join [data-join-email]').compareDocumentPosition(document.querySelector('.xd-join [data-join-with=google]')) & Node.DOCUMENT_POSITION_FOLLOWING), 'one tap stands above Google');
        const height = () => page.locator('.xd-join').evaluate(node => node.offsetHeight);
        const before = await height();
        pending.resolve();
        await page.waitForFunction(name => document.querySelector('.xd-join [data-join-email]').textContent === 'Keep it as ' + name, suggestion);
        assert.equal(await height(), before);
        await fits(page, selector);
        await fits(page, '.xd-join .join-other');
        await page.click('.xd-join .join-other');
        await page.waitForFunction(() => document.querySelector('.xd-join input[name=username]')?.value);
        await page.fill('.xd-join [name=username]', 'MyHeron');
        await page.click('.xd-join [type=submit]');
        await page.waitForFunction(() => document.querySelector('.xd-join [role=alert]')?.textContent.includes('already exists'));
        assert.deepEqual(requests, [{ username: 'MyHeron', quick: true }]);
        assert.equal(await page.locator('.xd-join [name=password]').count(), 0);
    });

    test(width + ' a tap while waiting keeps the score with one request', async t => {
        const pending = Promise.withResolvers();
        const { page, requests } = await phone(t, width, offer, { idea: pending.promise });
        await page.waitForFunction(() => document.querySelector('.xd-join button[data-join-email]')?.textContent === 'Keep it');
        await page.locator('.xd-join [data-join-email]').evaluate(node => { for (let i = 0; i < 5; i++) node.click(); });
        await page.waitForFunction(() => document.querySelector('.xd-join [data-join-email]').disabled);
        pending.resolve();
        await page.waitForFunction(() => window.ABS_USER?.needsPassword && document.querySelector('[data-phase=over] [data-pay=paid]'));
        await page.waitForFunction(coins => Number(document.querySelector('[data-pay-coins]').textContent) === coins, payFor(348, 1).coins);
        await firstScore(page);
        assert.deepEqual(requests, [{ username: suggestion, quick: true }]);
        assert.equal(await page.locator('.safe-name').count(), 0);
    });

    test(width + ' returning guests still see a password in all three places', async t => {
        const { page } = await phone(t, width, wall, { been: true });
        const door = page.locator('[data-free-round]');
        if (await door.count()) {
            await door.waitFor();
            assert.doesNotMatch(await page.locator('[data-limit]').innerText(), /No password needed|Another name/);
            await door.click();
            assert.ok(await page.locator('[data-limit] [name=username]').evaluate(node => node === document.activeElement));
        }
        await fits(page, '[data-limit] [name=password]');
        await page.goto(origin + '/collection');
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await page.click('[data-first=harpy-eagle]');
        await fits(page, '.first-form [name=password]');
        await page.evaluate(picks => localStorage.setItem('abs-extreme-diff-1', JSON.stringify({ picks, score: 348, startedAt: null })), picks);
        // With the extra round used up, the form stands on the score screen itself. Here it is a new day and a new visit.
        await page.evaluate(() => { sessionStorage.removeItem('abs:asked'); localStorage.removeItem('abs-extreme-rounds'); });
        await page.goto(origin + offer);
        await page.click('.xd-join button[data-join-email]');
        await fits(page, '.xd-join [name=password]');
    });

    test(width + ' a slow account check never shows the wall to a returning player', async t => {
        const pending = Promise.withResolvers();
        const state = await phone(t, width, wall, { user: account('QuietHeron', 8 * 86400000), me: pending.promise, inside: true });
        const { page } = state;
        await page.clock.runFor(3500);
        assert.equal(await page.locator('[data-limit] .join-form').count(), 0);
        pending.resolve();
        await phase(page, 'pick');
        await page.waitForFunction(() => window.ABS_USER?.username === 'QuietHeron');
        assert.deepEqual(state.requests, []);
    });

    test(width + ' profile and logout warn first, with a way out', async t => {
        const state = await phone(t, width, '/profile', { user: account() });
        const { page } = state;
        await fits(page, '[data-p-show] .safe-name [type=submit]');
        await page.goto(origin + '/profile?tab=account');
        await page.waitForFunction(() => document.querySelector('[data-p-logout]')?.offsetHeight);
        await page.click('[data-p-logout]');
        await page.waitForFunction(() => document.querySelector('[data-p-settings-view] .safe-name p')?.textContent.includes('not even you'));
        assert.ok(state.user);
        await fits(page, '[data-p-settings-view] .safe-name > button[type=button]');
        await page.getByText('Log out anyway').click();
        await page.waitForFunction(() => location.pathname === '/' && window.ABS_AUTH === 'guest');
        assert.equal(state.user, null);
    });

    test(width + ' a parent link and a gift both work without a password', async t => {
        const { page } = await phone(t, width, '/vip', { user: account() });
        await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sentLink = url; } }));
        await page.click('[data-parent]');
        await page.waitForFunction(() => window.sentLink === location.origin + '/vip/for/QuietHeron');
        assert.equal(await page.locator('.safe-name').count(), 0);
        await page.goto(origin + '/vip?gift=NewHeron');
        await page.click('[data-checkout]');
        await page.waitForURL(origin + '/checkout-test');
    });

    test(width + ' a signed-out parent pays for the right player', async t => {
        const state = await phone(t, width, '/vip/for/QuietHeron');
        await state.page.click('[data-checkout]');
        await state.page.waitForURL(origin + '/checkout-test');
        assert.equal(state.recipient, 'QuietHeron');
        assert.equal(state.saved, 0);
    });

    test(width + ' whoever has VIP forever reads that, has nothing to buy and gets to the past days', async t => {
        const user = Object.assign(account('QuietHeron', 8 * 86400000), { needsPassword: false, hasPassword: true, vip: true, vipNumber: 1 });
        const { page } = await phone(t, width, '/vip', { user });
        await page.waitForFunction(() => document.querySelector('[data-membership] [data-note]').textContent === 'You have VIP forever.');
        assert.equal(await page.locator('[data-offers] button:visible, [data-parent]:visible').count(), 0);
        await page.click('[data-past]');
        await page.waitForFunction(() => location.pathname === '/extreme-diff' && document.querySelector('[data-calendar]')?.open);
        assert.ok(await page.locator('[data-calendar] li button').count() > 0);
    });

    for (const place of [false, true]) test(width + (place ? ' shared place' : ' purchase') + ' protects VIP after confirmation', async t => {
        const state = await phone(t, width, place ? '/vip#take-' + 'a'.repeat(48) : '/vip', { user: account(), iphone: true, count: true });
        const { page } = state;
        assert.equal(await page.locator('.safe-name').count(), 0);
        if (place) await page.click('[data-take]');
        else {
            await page.click('[data-checkout]');
            await page.waitForURL(state.base + '/checkout-test');
            assert.equal(await page.evaluate(() => sessionStorage.getItem('tally:vip_tap_forever')), '1');
            assert.equal(state.plans, 1);
            await page.goto(state.base + '/vip?paid=cs_test');
        }
        const prompt = '.safe-name';
        const words = "Your VIP lives on this phone only. Choose a password and it's yours everywhere.";
        await page.locator('[data-result] + [data-safe-slot] .safe-name input[name=password]').waitFor();
        assert.equal(await page.textContent('[data-result]'), "You're VIP #2.");
        assert.equal(await page.textContent(prompt + ' p'), words);
        assert.equal(await page.locator(prompt + ' [type=email]').count(), 0);
        assert.equal(state.saved, 0);
        for (const path of ['/vip', '/profile']) {
            await page.locator(prompt + ' > button[type=button]').click();
            assert.equal(await page.locator(prompt).count(), 0);
            await page.goto(state.base + path);
            await page.locator(prompt + ' input[name=password]').waitFor();
            assert.equal(await page.textContent(prompt + ' p'), words);
        }
        await fillPassword(page);
        await page.waitForFunction(() => !window.ABS_USER.needsPassword);
        await page.goto(state.base + '/vip');
        await page.locator('[data-past]').waitFor();
        assert.equal(await page.locator(prompt).count(), 0);
        assert.equal(state.saved, 1);
    });

    test(width + ' a newly paid account sees the password prompt once per game day', async t => {
        const user = Object.assign(account(), { vip: true, vipNumber: 2 });
        Object.assign(user.extreme, { game: daily(1), last: 1, streak: 1, counted: true });
        const { page } = await phone(t, width, offer, { user, finished: true });
        await page.locator('[data-round-safe] input[name=password]').waitFor();
        await page.locator('[data-round-safe] .safe-name > button[type=button]').click();
        await page.reload();
        await firstScore(page);
        await page.waitForFunction(() => window.ABS_USER);
        assert.equal(await page.locator('[data-round-safe]').count(), 0);
        await page.evaluate(() => localStorage.setItem('abs:safe', window.ABS_USER.id + ':0'));
        await page.reload();
        await page.locator('[data-round-safe] input[name=password]').waitFor();
    });

    // The browser keeps the page while somebody is at the payment page, and shows it again as it was left.
    test(width + ' back from the payment page every buy button works again', async t => {
        const user = Object.assign(account(), { needsPassword: false, hasPassword: true });
        const { page } = await phone(t, width, '/vip', { user });
        const buy = page.locator('[data-checkout]');
        await buy.waitFor();
        assert.equal(await buy.textContent(), 'Get it for $4.99');
        await page.locator('.plan').first().click();
        assert.equal(await buy.textContent(), 'Get it for $2.99');
        await page.keyboard.press('ArrowRight');
        assert.equal(await buy.textContent(), 'Get it for $4.99');
        const off = () => page.evaluate(() => document.querySelectorAll('[data-membership] button:disabled').length);
        // An address on this very page stands in for the payment page: the shop stays as it was left.
        await page.route('**/api/auth?action=vip&plan=*', route => route.fulfill({ json: { success: true, data: { link: '#paying' } } }));
        await page.click('[data-offers] button');
        await page.waitForFunction(() => location.hash === '#paying');
        assert.ok(await off() > 2, 'nobody pays twice while the payment page loads');
        await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
        assert.equal(await off(), 0);
        assert.equal(await buy.textContent(), 'Get it for $4.99');
        assert.equal(await page.locator('.plan input:checked').inputValue(), 'forever');
    });
}

async function smallRound(page, game) {
    const zoom = game === 'zoom';
    const root = page.locator(zoom ? '[data-zoom]' : '[data-wrong-size]');
    for (let i = 0; i < 5; i++) {
        if (zoom) {
            for (let n = 0; n < LOOKS; n++) {
                await page.locator('[data-zoom][data-phase=ask] [data-panic]').click();
            }
        } else await root.locator('[data-submit]').click();
        await root.locator('[data-next]').click();
    }
    await root.locator('[data-end]').waitFor();
    await root.locator('[data-game-record]').waitFor();
}

for (const [game, path, again] of [['zoom', '/guess-the-animal', '[data-zoom] [data-more]'], ['size', '/wrong-size', '[data-wrong-size] [data-again]']]) {
    for (const keep of [false, true]) test(path + (keep ? ' keeps a guest score in one tap' : ' offers once and stays unlimited'), async t => {
        const state = await phone(t, keep ? 390 : 320, path, { count: true });
        const { page } = state;
        await smallRound(page, game);
        const button = page.locator('[data-score-offer] .join-quick.btn-gold');
        await button.waitFor();
        assert.equal(await page.textContent('[data-score-offer] [data-pay-why]'), 'Make a free account to keep it.');
        assert.equal(await page.evaluate(() => sessionStorage.getItem('tally:offer_seen')), '1');
        // The offer pushes the score screen about for a moment, so this asks until it stands still.
        await page.waitForFunction(again => {
            const offer = document.querySelector('[data-score-offer] .join-quick').getBoundingClientRect();
            const rect = document.querySelector(again).getBoundingClientRect();
            const dock = document.querySelector('.dock')?.getBoundingClientRect();
            return offer.bottom <= rect.top && rect.bottom <= (dock?.height ? dock.top : innerHeight) + 1 &&
                offer.left >= 0 && offer.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1;
        }, again, { timeout: 8000 });
        if (keep) {
            const sync = page.waitForRequest(req => req.method() === 'POST' && req.url().includes('action=game-record'));
            await button.click();
            const upload = await sync;
            assert.ok(upload.postDataJSON().rounds.some(row => row.game === game));
            assert.deepEqual(state.requests, [{ username: suggestion, quick: true }]);
            await page.waitForFunction(() => window.ABS_USER?.needsPassword);
        } else {
            await page.click(again);
            await page.reload();
        }
        await smallRound(page, game);
        assert.equal(await page.locator('[data-score-offer]:not([hidden]), [data-limit]').count(), 0);
        await page.click(again);
        await page.locator('[data-phase=ask]').waitFor();
    });
}

test('all three plans and the payment button fit a phone, including a chosen plan on return', async t => {
    const { page } = await phone(t, 390, '/vip', { user: account() });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-checkout]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.plan').count(), 3);
    const outside = () => page.evaluate(() => {
        const dock = document.querySelector('.dock')?.getBoundingClientRect();
        const bottom = dock?.height ? dock.top : innerHeight;
        return [...document.querySelectorAll(innerWidth === 320 ? '.plan' : '.plan, [data-checkout]')].flatMap(node => {
            const rect = node.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= bottom && node.scrollWidth <= node.clientWidth + 1 ? [] :
                [`${node.className}: ${Math.round(rect.top)} to ${Math.round(rect.bottom)} of ${Math.round(bottom)}, ${node.scrollWidth - node.clientWidth} px too wide`];
        });
    });
    assert.deepEqual(await outside(), []);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('.plans').evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    assert.deepEqual(await outside(), []);
    await page.goto(origin + '/vip?plan=friends');
    assert.equal(await page.locator('[data-checkout]').textContent(), 'Get it for $14.99');
    assert.equal(await page.locator('.plan input:checked').inputValue(), 'friends');
});
