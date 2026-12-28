'use strict';

// Run after building the site. Only local pages and fake sign-ins are used.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const http = require('node:http');
const server = http.createServer(require('./pages-only'));
let browser, origin;

before(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => {
    await browser?.close();
    server.close();
});

async function phone(t, viewport, user = null) {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: 'en-US', reducedMotion: 'reduce' });
    t.after(() => context.close());
    const sent = [];
    const leaks = [];
    context.on('request', request => {
        const url = new URL(request.url());
        if (/[?&](age|email)=|@/i.test(decodeURIComponent(url.href))) leaks.push(url.pathname);
        if (/"age"\s*:/i.test(request.postData() || '')) leaks.push('body');
    });
    t.after(() => assert.deepEqual(leaks, []));
    await context.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = url.searchParams.get('action');
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (action === 'providers') return ok({ google: true, github: true, roblox: true, email: true });
        if (action === 'me' || action === 'profile') return ok({ user });
        if (action === 'name') return route.fulfill({ json: { free: true } });
        if (action === 'signup' || action === 'login' || action === 'allow-email') {
            sent.push([action, request.postDataJSON()]);
            return ok({});
        }
        if (action?.startsWith('link-')) return route.fulfill({ contentType: 'text/html', body: 'Connected' });
        return route.fulfill({ status: 401, json: {} });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    return { page, sent };
}

for (const [width, height] of [[375, 667], [320, 568]]) {
    const size = { width, height };
    test(width + ' a fresh card signup sends only a name and the one tap choice', async t => {
        const { page, sent } = await phone(t, size);
        await page.goto(origin + '/collection');
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await page.click('[data-first=harpy-eagle]');
        await page.fill('.first-form [name=username]', 'Reef_34');
        await page.click('.first-form [type=submit]');
        await page.waitForFunction(() => localStorage.getItem('abs:been') === '1');
        assert.deepEqual(sent, [['signup', { username: 'Reef_34', quick: true }]]);
    });

    for (const been of [false, true]) test(width + (been ? ' returning device starts on the form' : ' guest chooses the password form'), async t => {
        const { page, sent } = await phone(t, size);
        if (been) await page.addInitScript(() => localStorage.setItem('abs:been', '1'));
        await page.goto(origin + '/signup?returnTo=/games');
        if (!been) {
            const choice = page.getByRole('button', { name: 'Choose a name and a password' });
            await choice.waitFor();
            assert.equal(await page.locator('[data-form]').isVisible(), false);
            await choice.press('Enter');
            assert.ok(await page.locator('[name=username]').evaluate(input => input === document.activeElement));
        }
        await page.waitForSelector('[data-form]');
        assert.equal(await page.locator('[data-quick]:visible, [data-password-choice]:visible').count(), 0);
        assert.equal(await page.locator('[data-auth] .btn-gold:visible').count(), 1);
        await page.waitForSelector('[data-google]');
        assert.equal(await page.locator('input[type=email]').count(), 0);
        const credentials = { username: 'Reef_34', password: 'reef-test-only' };
        for (const [name, value] of Object.entries(credentials)) await page.fill('[name=' + name + ']', value);
        await page.click('[data-submit]');
        await page.waitForURL(origin + '/games'); // not **/games: the sign-up's own address ends that way, too
        assert.deepEqual(sent, [['signup', credentials]]);
    });

    test(width + ' the answer stays on the device through Back and a second tab', async t => {
        const { page, sent } = await phone(t, size);
        const forgot = origin + '/forgot-password';
        await page.goto(forgot);
        const box = page.locator('[data-visit] input');
        assert.equal(await box.inputValue(), '');
        assert.equal(await box.getAttribute('placeholder'), null);
        assert.equal(await box.getAttribute('name'), null);
        for (const value of ['121', '0', '-1', '', 'abc', '13.5']) {
            await box.fill('');
            await box.pressSequentially(value);
            await page.click('[data-visit] button');
            await page.getByText('Type your age as a number.').waitFor();
            assert.ok(!await page.locator('[name=email]').isVisible());
        }
        await box.fill('12');
        await page.click('[data-visit] button');
        const closed = 'Type your username on the login page and tap "Forgot password?" there. A parent can help, too.';
        await page.getByText(closed).waitFor();
        assert.ok(!await page.locator('[type=email]').isVisible());
        const other = await page.context().newPage();
        await other.goto(forgot);
        await other.getByText(closed).waitFor();
        await page.goto(origin + '/login');
        await page.goBack();
        await page.getByText(closed).waitFor();
        assert.equal(await page.locator('[data-visit]:visible, [type=email]:visible').count(), 0);
        assert.deepEqual(sent, []);
    });

    for (const value of ['13', '17', '120']) test(width + ' email opens at ' + value, async t => {
        const { page, sent } = await phone(t, size);
        await page.goto(origin + '/forgot-password');
        await page.fill('[data-visit] input', value);
        await page.click('[data-visit] button');
        await page.waitForSelector('input[type=email]');
        assert.deepEqual(sent, []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });

    for (const provider of ['google', 'github', 'roblox']) test(width + ' connect ' + provider, async t => {
        const { page, sent } = await phone(t, size, {
            id: '42', username: 'Reef_34', profileAnimal: 'Orca', level: 1, needsPublicName: true,
            connectProvider: provider, hasEmail: false, economy: { extreme: { streak: 0, last: null } }
        });
        await page.goto(origin + '/games?auth_event=sign_up&auth_method=' + provider);
        await page.getByText('Played here before? Connect your old account.').click();
        await page.getByText('Log in to your old account once. After that, ' + { google: 'Google', github: 'GitHub', roblox: 'Roblox' }[provider] + ' opens it, too.').waitFor();
        await page.fill('[name=login]', 'Older_34');
        await page.fill('[name=password]', 'reef-test-only');
        await page.click('[data-submit]');
        await page.waitForURL(url => url.searchParams.get('action') === 'link-' + provider && url.searchParams.get('connect') === '1');
        assert.equal(sent.at(-1)[1].connect, provider);
    });
}

for (const [width, height] of [[390, 844], [360, 640]]) test(width + ' login shows the offered logos and fits above the dock', async t => {
    const { page } = await phone(t, { width, height });
    await page.goto(origin + '/login');
    await page.waitForSelector('[data-github] svg');
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await page.locator('.provider:visible').allTextContents().then(labels => labels.map(s => s.trim())), ['Roblox', 'Google', 'GitHub']);
    assert.equal(await page.locator('.provider:visible svg').count(), 3);
    assert.ok(await page.locator(height === 640 ? '[data-submit]' : '[data-tongue] summary').evaluate(node => {
        const box = node.getBoundingClientRect();
        return !scrollY && !node.closest('.auth-body').scrollTop && box.height >= 44 &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 2));
    }));
    await page.route('**/api/auth?action=providers', route => route.fulfill({ json: { data: { roblox: true } } }));
    await page.reload();
    await page.waitForSelector('[data-roblox]');
    assert.equal(await page.locator('.provider:visible').count(), 1);
    assert.ok(await page.locator('[data-provider-help]').isVisible());
});

// Right after a release a late piece can be missing for a moment (scripts/site.js, vite:preloadError).
for (const [name, missing, tapped, asks] of [['comes back by itself', 1, false, 2], ['starts over only once', 99, false, 2], ['is left alone once somebody has touched it', 99, true, 1]]) {
    test('a page with a missing piece ' + name, async t => {
        const { page } = await phone(t, { width: 375, height: 667 });
        let asked = 0;
        let touched = () => {};
        const touch = new Promise(done => { touched = done; });
        await page.route(/_astro\/visit[^/]*\.js/, async route => {
            asked += 1;
            if (tapped) await touch;
            return asked > missing ? route.fallback() : route.fulfill({ status: 404, body: '' });
        });
        await page.goto(origin + '/forgot-password');
        if (tapped) {
            await page.waitForFunction(() => window.ABS_AUTH);
            await page.locator('#auth-title').tap();
            touched();
        }
        if (missing === 1) await page.waitForSelector('[data-visit] input');
        await page.waitForTimeout(5000);
        assert.equal(asked, asks);
    });
}
