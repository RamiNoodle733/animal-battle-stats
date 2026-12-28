'use strict';

// Run after building. The API is local to each browser context. Database writes are in own-round.proof.cjs.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { opponents, chosen } = require('../astro/src/lib/own-round.mjs');
const pool = opponents(require('../data/extreme-diff-fighters.json'));
const code = 'bc23456';
const marks = '?utm_source=live&utm_medium=short-address&utm_campaign=live';
let browser, server, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, path, width, account = null) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    const errors = [];
    const state = { calls: [], rounds: [], played: false };
    page.on('pageerror', error => errors.push(error.message));
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } }, configurable: true });
    });
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (url.searchParams.get('action') !== 'own-round') return reply({ user: null });
        const sent = request.postDataJSON();
        state.calls.push(sent);
        switch (sent.do) {
            case 'mine': return reply({ account, rounds: state.rounds });
            case 'make':
                state.rounds.push({ code, slugs: sent.slugs, count: 0 });
                return reply({ code });
            case 'see':
                if (sent.code !== code) return route.fulfill({ status: 404, json: { why: 'gone' } });
                return reply({ maker: 'Gold Team', played: state.played, first: 'goose', lead: { name: 'Blue', score: 600, you: false } });
            case 'play': return reply({ fights: chosen(state.rounds[0]?.slugs || [...pool.keys()].slice(0, 7), pool) });
            case 'finish':
                if (!state.played && !account) return reply({ needsName: true, played: true, rows: [] });
                break;
            case 'scores':
                return reply({ played: true, count: 5000, place: 4812, rows: Array.from({ length: 101 }, (_, i) => ({
                    name: 'Team ' + i, animal: 'goose', score: 600 - i, you: i === 100
                })) });
            case 'name': break;
            default: return route.abort();
        }
        state.played = true;
        return reply({ played: true, needsName: false, rows: Array.from({ length: 12 }, (_, i) => ({
            name: i ? 'Team ' + i : account || 'Blue', score: 600 - i, animal: 'goose', you: i === 0, made: i === 1
        })) });
    });
    await page.goto(origin + path);
    return { page, state };
}

async function fits(page) {
    const bad = await page.locator('[data-own]').evaluate(root => {
        const problems = [...root.querySelectorAll('button,a,input,summary,[role=option]')].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width && (rect.width < 43.9 || rect.height < 43.9 || rect.left < -0.5 || rect.right > innerWidth + 0.5);
        });
        return [document.documentElement.scrollWidth > innerWidth, ...problems.map(node => node.outerHTML.slice(0, 55))];
    });
    assert.deepEqual(bad, [false]);
}

test('pick, remove, surprise, send, resend and play the same seven with the keyboard', async t => {
    const { page, state } = await open(t, '/make-a-round', 390);
    const input = page.locator('[data-own] [data-input]');
    await input.waitFor();
    assert.equal(await page.locator('[data-mine]').isVisible(), false);
    await input.fill('African Elephant');
    await page.locator('[data-list] [aria-disabled=true]').first().waitFor();
    assert.match(await page.locator('[data-own] [data-list]').innerText(), /Pick another one/);
    await input.fill('Goose');
    await input.press('Enter');
    await page.locator('[data-remove]').waitFor();
    await input.fill('Goose');
    await input.press('Enter');
    assert.equal(await page.locator('[data-remove]').count(), 1);
    await page.locator('[data-remove]').click();
    await input.fill('Goose');
    await input.press('Enter');
    await page.locator('[data-surprise]').click();
    assert.equal(await page.locator('[data-slots] img').count(), 7);
    assert.equal(await page.locator('[data-slots] small').count(), 7);
    await page.locator('[data-make] input').fill('Blue');
    await page.locator('[value=send]').click();
    await page.waitForFunction(() => window.copied?.includes('/round/bc23456'));
    assert.equal(await page.evaluate(() => window.copied), 'I picked 7 animals. Can you beat them, but only barely?\n' + origin + '/round/' + code);
    assert.equal(new Set(state.rounds[0].slugs).size, 7);
    assert.equal(state.rounds[0].slugs[0], 'goose');
    await page.locator('[data-send]').click();
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page);
    }
    await page.locator('[value=play]').click();
    await page.locator('[data-play]').waitFor();
    assert.equal(state.calls.filter(c => c.do === 'make').length, 1);
    assert.equal(state.calls.filter(c => c.do === 'play').length, 0);
    assert.equal(await page.locator('[data-maker]').innerText(), 'Gold Team made this round');
    assert.equal(await page.locator('[data-first] img').getAttribute('alt'), 'Goose');
    assert.equal(await page.locator('[data-lead]').innerText(), 'Blue leads with 600.');
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content').then(v => v.includes('noindex')), true);
    await page.locator('[data-play]').click();
    await page.locator('[data-ask]').waitFor();
    assert.match(await page.locator('[data-ask]').innerText(), /Goose underwater/);
});

async function finish(page) {
    for (let i = 0; i < 7; i++) {
        const input = page.locator('[data-own] [data-input]');
        await input.fill('bear');
        const option = page.locator('[data-own] [data-list] li:not([aria-disabled])').first();
        if (await option.count()) await option.click();
        else {
            await page.waitForTimeout(450);
            await page.locator('[data-own] [data-panic]').click();
        }
        await page.locator('[data-next]').click();
    }
    await page.locator('[data-result]').waitFor();
}

test('seven fights from a live link, one guest name, a plain share link and practice', async t => {
    const { page, state } = await open(t, '/round/' + code + marks, 320);
    await page.locator('[data-play]').click();
    await finish(page);
    await page.locator('[data-name] input').fill('Blue');
    await page.locator('[data-name] input').press('Enter');
    await page.locator('tr.mine').waitFor();
    assert.equal(await page.locator('[data-own] tbody tr').count(), 10);
    assert.match(await page.locator('[data-more]').innerText(), /See 2 more/);
    await page.locator('[data-more]').click();
    assert.equal(await page.locator('[data-own] tbody tr').count(), 12);
    assert.match(await page.locator('[data-own] tbody').innerText(), /made it/);
    await page.locator('[data-own] [data-share]').click();
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied.split('\n').at(-1)), origin + '/round/' + code);
    assert.equal(await page.locator('[data-again]').getAttribute('href'), '/make-a-round');
    assert.equal(await page.locator('[data-league-card], [data-reminder], [data-world]').count(), 0);
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page);
    }
    await page.locator('[data-practice]').click();
    await finish(page);
    assert.match(await page.locator('[data-rank]').innerText(), /Practice/);
    assert.equal(state.calls.filter(c => c.do === 'name').length, 1);
    assert.equal(state.calls.find(c => c.do === 'finish').picks.length, 7);
    await page.locator('[data-practice]:enabled').waitFor();
    await page.reload();
    await page.locator('[data-scores]').click();
    await page.locator('tr.mine').waitFor();
    assert.match(await page.locator('[data-own] caption').innerText(), /4812 of 5000/);
    assert.match(await page.locator('tr.mine').innerText(), /4812/);
    assert.equal(await page.locator('[data-more]').innerText(), 'See 90 more');
    await page.locator('[data-more]').click();
    assert.equal(await page.locator('[data-own] tbody tr').count(), 101);
    assert.equal(await page.locator('tr.mine').count(), 1);
    await fits(page);
});

test('account maker needs no name, and an unknown code has both exits', async t => {
    const { page } = await open(t, '/make-a-round', 375, 'Gold Team');
    await page.locator('[data-surprise]').click();
    await page.locator('[data-account]').waitFor();
    assert.equal(await page.locator('[data-make] input').isVisible(), false);
    await page.goto(origin + '/round/missing');
    await page.locator('[data-gone]').waitFor();
    assert.deepEqual(await page.locator('[data-gone] a').evaluateAll(nodes => nodes.map(node => node.pathname)), ['/make-a-round', '/extreme-diff']);
});
