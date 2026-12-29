'use strict';

// The bell in a real browser: the number, the list, the way to the answer, the report.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');

const live = 'https://animalbattlestats.com';
const at = '2026-12-27T10:00:00Z';
const [me, other, root, answer] = ['1', '2', '3', '4'].map(n => n.repeat(24));
const post = (id, authorUsername, content, more = {}) => ({ _id: id, authorUsername, content, createdAt: at,
    lastActivityAt: at, profileUrl: '/profile/' + authorUsername, profileAnimal: null, upvoteCount: 0,
    downvoteCount: 0, score: 0, replies: [], replyCount: 0, animalName: 'Goose', ...more });

for (const width of [375, 320]) test(`${width}px · a reply rings the bell, one tap leads to it, and it can be reported`, async t => {
    let origin = process.env.ORIGIN;
    if (!origin) {
        const server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true,
        reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    page.setDefaultTimeout(12000);
    let unseen = 2;
    const reports = [], errors = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== live) return route.abort();
        if (!url.pathname.startsWith('/api/')) {
            const response = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || undefined,
                body: Buffer.from(await response.arrayBuffer()) }).catch(() => {});
        }
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (url.pathname === '/api/comments') return ok([post(root, 'GooseFan', 'the goose wins', { replyCount: 1, latestReplyAt: at,
            replies: [post(answer, 'SwanFan', 'the swan would like a word', { parentId: root, parentUsername: 'GooseFan' })] })]);
        switch (url.searchParams.get('action')) {
            case 'me': return ok({ user: { id: me, username: 'GooseFan', level: 1, economy: {}, unseen } });
            case 'news': {
                assert.equal(request.method(), 'POST');
                unseen = 0;
                const person = { authorUsername: 'SwanFan', profileUrl: '/profile/SwanFan', profileAnimal: null };
                return ok([
                    { kind: 'reply', count: 1, href: `/community?thread=${answer}&reply=${answer}`, createdAt: at, unseen: true, person, said: '<b>the swan</b> would like a word' },
                    { kind: 'line', words: 'Something new for everybody', href: '/rewards', createdAt: at, unseen: true }
                ]);
            }
            case 'report': case 'unreport': reports.push({ action: url.searchParams.get('action'), ...request.postDataJSON() }); return ok({});
            default: return ok([]);
        }
    });
    const fits = async where => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where + ' fits the phone');
    await page.goto(live + '/about');
    const bell = page.locator('[data-bell]');
    await bell.locator('.rw-badge', { hasText: '2' }).waitFor();
    await fits('the header');
    await bell.click();
    const rows = page.locator('[data-news] article');
    await rows.nth(1).waitFor();
    assert.match(await rows.nth(0).innerText(), /SwanFan[^]*replied to you[^]*<b>the swan<\/b> would like a word/);
    assert.match(await rows.nth(1).innerText(), /Something new for everybody/);
    await bell.locator('.rw-badge').waitFor({ state: 'hidden' });
    await fits('the list');
    await rows.nth(0).locator('.news-link').click();
    await page.waitForURL(url => url.pathname === '/community');
    const reply = page.locator(`[data-id="${answer}"]`).last();
    await reply.waitFor();
    await page.waitForFunction(id => [...document.querySelectorAll(`[data-id="${id}"]`)].some(node => {
        const { top, bottom, height } = node.getBoundingClientRect();
        return height && top >= 0 && bottom <= innerHeight;
    }), answer);
    await fits('the thread');
    assert.equal(await reply.locator('footer [data-report], footer [data-delete]').count(), 0);
    const dots = reply.locator('[data-options]');
    await dots.click();
    await page.locator('dialog[open] [data-report]').click();
    assert.equal(await page.locator('[data-cancel]:focus').count(), 1);
    assert.deepEqual(reports, []);
    await page.keyboard.press('Escape');
    await dots.click();
    await page.locator('dialog[open] [data-report]').click();
    await page.locator('[data-confirm-report]').click();
    await reply.getByRole('button', { name: 'Undo' }).click();
    await reply.getByText('Report taken back').waitFor();
    assert.deepEqual(reports, ['report', 'unreport'].map(action => ({ action, type: 'comment', id: answer })));
    assert.deepEqual(errors, []);
});
