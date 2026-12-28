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
    test(width + ' signup uses only the name and password', async t => {
        const { page, sent } = await phone(t, size);
        await page.goto(origin + '/signup?returnTo=/games');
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

    for (const [value, opens] of [['14', true], ['9', false]]) test(width + ' settings ask only after Add email, answer ' + value, async t => {
        const { page, sent } = await phone(t, size, { id: '42', username: 'Reef_34', displayName: 'Reef_34', profileAnimal: 'Orca', level: 1, hasEmail: false, authProviders: [], economy: { extreme: { streak: 0, last: null } } });
        await page.goto(origin + '/profile?tab=account');
        const button = page.locator('[data-replace-email]');
        await button.waitFor();
        assert.equal(await button.textContent(), 'Add email');
        assert.equal(await page.locator('[data-visit]').count(), 0);
        assert.ok(!await page.locator('[data-remove-email]').isVisible());
        await button.click();
        await page.fill('[data-visit] input', value);
        await page.click('[data-visit] button');
        if (opens) await page.waitForSelector('[data-add-email] [name=email]');
        else await page.getByText("You're all set. Ask a parent to help if you forget your password.").waitFor();
        assert.equal(await page.locator('[data-add-email] [name=email]').isVisible(), opens);
        assert.deepEqual(sent, opens ? [['allow-email', { emailAllowed: true }]] : []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });

    for (const provider of ['google', 'github', 'roblox']) test(width + ' connect ' + provider, async t => {
        const { page, sent } = await phone(t, size, {
            id: '42', username: 'Reef_34', profileAnimal: 'Orca', level: 1, needsPublicName: true,
            connectProvider: provider, hasEmail: false, economy: { extreme: { streak: 0, last: null } }
        });
        await page.goto(origin + '/games?auth_event=sign_up&auth_method=' + provider);
        await page.getByText('Played here before? Connect your old account.').click();
        await page.getByText('Log in to your old account. Then this button works for it, too.').waitFor();
        await page.fill('[name=login]', 'Older_34');
        await page.fill('[name=password]', 'reef-test-only');
        await page.click('[data-submit]');
        await page.waitForURL(url => url.searchParams.get('action') === 'link-' + provider && url.searchParams.get('connect') === '1');
        assert.equal(sent.at(-1)[1].connect, provider);
    });
}
