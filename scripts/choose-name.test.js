'use strict';

// Run against the built site. Only the local static files and the answers below are used.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { dayNumber, saveKey } = require('../astro/src/lib/extreme-diff-day.mjs');
const dist = path.resolve(__dirname, '../dist');
const site = 'https://abs.test';
const day = dayNumber(Date.now());
const sample = {
    id: '7824', username: 'Megalodon7824', displayName: 'Megalodon7824', hasStandIn: true,
    profileAnimal: 'Megalodon', hasEmail: true, needsPublicName: true, level: 3,
    lifetimeXp: 397, economy: { extreme: { day, last: null, streak: 0 } }
};
let browser;
before(async () => { browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) }); });
after(async () => { await browser?.close(); });

async function phone(t, state) {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await context.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== site) return route.abort();
        if (!url.pathname.startsWith('/api/')) {
            const file = path.resolve(dist, '.' + (url.pathname === '/' ? '/index' : url.pathname));
            if (!file.startsWith(dist + path.sep)) return route.abort();
            const asset = [file, file + '.html', path.join(file, 'index.html')].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
            return asset ? route.fulfill({ path: asset }) : route.fulfill({ status: 404, body: '' });
        }
        const action = url.searchParams.get('action');
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (action === 'me') return reply({ user: state.user });
        if (action === 'providers') return reply({ google: true, roblox: true });
        if (action === 'week') return reply(state.week || { place: null, xp: 0 });
        if (action === 'name') {
            const name = url.searchParams.get('name');
            return route.fulfill({ json: { free: name !== 'Taken99', error: null,
                ideas: name ? ['CapybaraMain', 'NoDiffCapybara'] : ['Capybara27', 'RedFox89'] } });
        }
        if (action === 'extreme') {
            state.saving = true;
            await state.wait;
            return reply({ economy: sample.economy });
        }
        if (action === 'profile' && req.method() === 'PUT') {
            const body = req.postDataJSON();
            state.choice = body;
            if (state.fail) return route.fulfill({ status: 400, json: { success: false, error: 'Username is already taken' } });
            state.user = { ...state.user, ...body, needsPublicName: false };
            return reply({ user: state.user });
        }
        return reply([]);
    });
    await context.addInitScript(() => {
        document.addEventListener('abs:ready', () => { window.readyForPlay = true; });
    });
    return context;
}

const selected = input => input.evaluate(node => node === document.activeElement && node.selectionStart === 0 && node.selectionEnd === node.value.length);
const panel = '.name-dialog[open]';
test('saved first, selected, mandatory, live at phone width and answered once across tabs', async t => {
    let finish;
    const state = { user: sample, week: { place: 7, xp: 136 }, wait: new Promise(resolve => { finish = resolve; }) };
    const context = await phone(t, state);
    const page = await context.newPage();
    await page.addInitScript(key => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ picks: Array(7).fill('lynx') }));
    }, saveKey(day));
    const sent = page.waitForRequest('**/api/auth?action=extreme');
    await page.goto(site + '/about');
    await sent;
    assert.equal(await page.locator(panel).count(), 0);
    finish();
    await page.waitForSelector(panel);
    assert.ok(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).saved, saveKey(day)));
    const input = page.locator('[name=handle]');
    assert.equal(await input.inputValue(), sample.username);
    assert.ok(await selected(input));
    assert.match(await page.locator(panel).innerText(), /You’re Megalodon7824 right now/);
    assert.equal(await page.locator('[name=updates]').isChecked(), false);
    assert.equal(await page.locator('[data-keep],[data-later]').count(), 0);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator(panel).isVisible());
    await page.waitForSelector('.name-preview img:not([hidden])');
    await page.locator('.name-preview').getByText('7', { exact: true }).waitFor();
    assert.match(await page.locator('.name-preview').innerText(), /136 XP/);
    await input.fill('Taken99');
    await page.locator('.name-feedback').getByText('Taken', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'NoDiffCapybara' }).click();
    await page.locator('.name-feedback').getByText('Free', { exact: true }).waitFor();
    assert.equal(await page.locator('.name-preview b').innerText(), 'NoDiffCapybara');
    await page.setViewportSize({ width: 360, height: 320 });
    const button = page.getByRole('button', { name: 'That’s me' });
    await button.scrollIntoViewIfNeeded();
    assert.ok(await button.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.bottom <= innerHeight && node.contains(document.elementFromPoint(rect.x + 10, rect.y + 10));
    }));
    state.fail = true;
    await button.click();
    await page.locator(panel + ' [role=alert]').waitFor();
    assert.ok(await page.locator(panel).isVisible());
    state.fail = false;
    const other = await context.newPage();
    await other.goto(site + '/about');
    await other.waitForSelector(panel);
    await page.bringToFront();
    await button.click();
    await page.waitForFunction(() => window.readyForPlay);
    assert.equal(state.choice.username, 'NoDiffCapybara');
    assert.ok(!state.choice.updates);
    await other.bringToFront();
    await other.waitForFunction(() => window.readyForPlay);
    assert.equal(await other.locator(panel).count(), 0);
});

test('no rank guessed, old dismissal ignored, no interruption of a round or chat', async t => {
    const context = await phone(t, { user: sample });
    const page = await context.newPage();
    await page.addInitScript(() => {
        sessionStorage.setItem('abs-name-later-7824', '1');
        document.addEventListener('abs:user', () => { document.body.dataset.phase = 'fight'; });
    });
    await page.goto(site + '/about');
    await page.waitForFunction(() => window.ABS_USER);
    assert.equal(await page.locator(panel).count(), 0);
    await page.evaluate(() => { document.body.dataset.phase = 'over'; });
    await page.waitForSelector(panel);
    assert.equal(await page.locator('.name-preview span').isVisible(), false);
    assert.match(await page.locator('.name-preview').innerText(), /397 XP/);
    await page.goto(site + '/games');
    await page.waitForFunction(() => window.ABS_USER);
    await page.evaluate(() => { document.body.dataset.phase = 'over'; });
    await page.waitForSelector(panel);
    for (const link of ['/vs-chat', '/rare-spawn/chat', '/common-spawn/chat', '/join']) {
        await page.goto(site + link);
        await page.waitForFunction(() => !document.querySelector('[data-player-chip]') || window.readyForPlay);
        assert.equal(await page.locator(panel).count(), 0);
    }
});

test('signup and the game offer both start selected and use the same suggestions', async t => {
    const context = await phone(t, { user: null });
    const page = await context.newPage();
    // One clock for both pages: the day a browser has seen never goes back.
    await page.clock.install({ time: Date.UTC(2026, 11, 23, 12) });
    for (const link of ['/signup', '/extreme-diff']) {
        if (link === '/extreme-diff') {
            await page.addInitScript(() => localStorage.setItem('abs-extreme-diff-1', JSON.stringify({
                picks: ['lynx', 'pangolin', 'kangaroo', 'otter', 'jaguar', 'narwhal', 'elk'], score: 342, startedAt: null
            })));
        }
        await page.goto(site + link);
        await page.locator('.join-other:visible').first().click();
        const field = page.locator('input[name=username]:visible');
        await page.locator('.name-feedback .free').waitFor();
        assert.equal(await field.inputValue(), 'Capybara27');
        assert.ok(await selected(field));
        await page.keyboard.type('Taken99');
        await page.locator('.name-feedback').getByText('Taken').waitFor();
        await page.getByRole('button', { name: 'CapybaraMain' }).click();
        assert.equal(await field.inputValue(), 'CapybaraMain');
    }
});
