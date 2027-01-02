'use strict';

// Chromium and WebKit on a built site. Keep every account, answer and comment inside this test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');
const { dayStart } = require('../lib/game-day.mjs');
const { questionsOn } = require('../astro/src/lib/rare-day.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const best = require('../data/rare/abroad/ja/best.json');
const words = require('../data/rare/abroad/ja/talk.json');
const day = game.plan.first + 3, topic = 'ja-rare-' + day;
const now = dayStart(day) + 4 * 3600000;
const safari = process.env.BROWSER === 'webkit';
let origin, server, browser;
before(async () => {
    origin = process.env.ORIGIN?.replace(/\/$/, '');
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

for (const [width, height] of [[320, 568], [390, 664]]) test('Japanese daily comments at 130% on ' + width, async t => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], gets = [], posts = [];
    let member = false, reports = 0, hearted = false, removed = false;
    const row = i => ({
        id: String(i).padStart(24, '0'), name: i ? 'LongPublicNameForLayout' : 'RiverHeron',
        time: now - 60000 * i, text: i ? '<b>' + 'a'.repeat(70) : posts.at(-1).content,
        mine: !i, hearted: false, hearts: 3, reported: false
    });
    const player = { id: 'p1', username: 'RiverHeron', level: 1, xp: 0, xpToNext: 15, battlePoints: 0,
        createdAt: new Date(now).toISOString(), hasPassword: true, economy: { rare: { played: 0, game: null } } };
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await ctx.route('**/*', route => {
        const req = route.request(), url = new URL(req.url()), params = url.searchParams;
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const reply = (body, status = 200) => route.fulfill({ status, json: { success: status < 400, ...body } });
        if (url.pathname === '/api/comments') {
            if (req.method() === 'GET') {
                gets.push([params.get('topic'), params.get('limit'), params.get('before')]);
                const next = Boolean(params.get('before'));
                return reply({ data: Array.from({ length: next ? 30 : 8 }, (_, i) => row(i + (next ? 9 : 1))), before: next ? null : 'older',
                    ...(!next && { line: { id: row(1).id, picture: null, text: row(1).text } }) });
            }
            if (req.method() === 'POST') {
                posts.push(req.postDataJSON());
                return posts.length === 1 ? reply({ code: 'contact' }, 400) : reply({ data: row(0) }, 201);
            }
            if (req.method() === 'PATCH') {
                hearted = !hearted;
                return reply({ hearted, hearts: hearted ? 4 : 3 });
            }
            removed = req.method() === 'DELETE' && params.get('id') === row(0).id;
            return reply({});
        }
        const action = params.get('action');
        if (action === 'name') return reply({ ideas: ['RiverHeron'], free: true });
        if (action === 'signup') member = true;
        if (action === 'me' || action === 'signup') return reply({ data: { user: member ? player : null } });
        if (action === 'report') reports++;
        if (action === 'daily-games' || action === 'rare') return reply({ data: { days: [], coins: 0, xp: 0, wallet: 0, economy: player.economy } });
        return reply({ data: {} });
    });
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin + '/ja/rare-spawn');
    await page.locator('[data-number]:not(:empty)').waitFor();
    const root = page.locator('#ja-talk'), field = root.locator('textarea'), send = root.locator('[type=submit]');
    const line = page.locator('[data-talk]'), question = words["How were today's seven?"];
    const articles = root.locator('article'), more = root.locator('.jt-more');
    assert.equal(await field.count(), 0);
    assert.equal(await line.isVisible(), false);
    await page.evaluate(d => {
        const answers = Array(6).fill(null);
        localStorage.setItem('abs-rare-ja-' + d, JSON.stringify({ typed: answers, picks: answers }));
    }, day);
    await page.reload();
    await page.locator('[data-number]:not(:empty)').waitFor();
    await page.locator('[data-play]:visible').first().tap();
    const input = page.locator('[data-text]');
    await input.fill(best[questionsOn(day, game.plan)[6]][0][0]);
    await input.press('Enter');
    await page.locator('[data-result]').waitFor();
    assert.equal(await field.count(), 0);
    assert.deepEqual(gets, []);
    await page.locator('[data-next]:visible').tap();
    await page.locator('[data-rare][data-phase=end]').waitFor();
    // The box stands below the first screen. One comment of it stands under the buttons, the last of them, as plain text in one line.
    const below = () => root.evaluate(el => el.getBoundingClientRect().top >= el.closest('.screen').getBoundingClientRect().bottom);
    assert.ok(await below());
    await line.getByText(row(1).text).waitFor();
    assert.deepEqual(await line.evaluate(el => [el === el.parentElement.lastElementChild, el.querySelectorAll('b').length, el.scrollWidth <= el.clientWidth,
        el.offsetHeight < 90, el.querySelector('span').scrollWidth > el.querySelector('span').clientWidth]), [true, 1, true, true, true]);
    if (height > 600) assert.ok(await line.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'seen without scrolling');
    await line.tap();
    await page.waitForFunction(() => document.querySelector('#ja-talk').getBoundingClientRect().top < innerHeight / 2);
    assert.equal(await field.evaluate(el => el === document.activeElement), false, 'with comments there the keyboard stays away');
    await articles.nth(7).waitFor();
    assert.deepEqual(gets, [[topic, '8', null]]);
    assert.equal(await articles.count(), 8);
    assert.equal(await articles.locator('p b').count(), 0);
    await page.addStyleTag({ content: 'html { font-size:130% !important }' });
    const fits = () => root.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth &&
        [...el.querySelectorAll('button:not([hidden]),textarea')].every(one => one.offsetWidth >= 44 && one.offsetHeight >= 44));
    assert.ok(await fits());
    await more.tap();
    await articles.nth(37).waitFor();
    assert.deepEqual(gets[1], [topic, '30', 'older']);
    assert.equal(await more.isVisible(), false);
    const first = articles.first();
    await first.locator('.jt-dots').tap();
    const dialog = page.locator('.jt-menu[open]');
    await dialog.locator('[data-act=Report]').tap();
    assert.equal(reports, 0);
    assert.equal(await dialog.locator('h3').textContent(), words['Report this comment?']);
    await dialog.locator('[data-act=Report]').tap();
    await first.getByText(words['Thanks, we will look at it.']).waitFor();
    assert.equal(reports, 1);
    assert.equal(await line.locator('span').textContent(), question, 'what this player reported is gone from the line');
    const text = best[questionsOn(day, game.plan)[0]][0][0];
    await field.fill(text);
    await send.tap();
    const join = page.locator('.ja-join[open]');
    await join.waitFor();
    assert.equal(await join.locator('h2').textContent(), words['Pick a name first, then send.']);
    assert.equal(posts.length, 0);
    await Promise.all([page.waitForEvent('load'), join.locator('[type=submit]').tap()]);
    await page.waitForFunction(() => window.ABS_USER && document.activeElement === document.querySelector('#ja-talk [type=submit]'));
    assert.equal(await field.inputValue(), text);
    assert.equal(posts.length, 0);
    assert.ok(await send.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight));
    await page.addStyleTag({ content: 'html { font-size:130% !important }' });
    await send.tap();
    await root.getByText(words['Leave out contact details, ages and schools.']).waitFor();
    assert.equal(await field.inputValue(), text);
    await send.tap();
    await root.getByText(words['Your comment is up.']).waitFor();
    assert.deepEqual(posts, [{ topic, content: text }, { topic, content: text }]);
    assert.equal(await first.locator('bdi').textContent(), words.You);
    assert.equal(await first.locator('p').textContent(), text);
    assert.equal(await field.inputValue(), '');
    assert.ok(await fits());
    for (const on of [true, false]) {
        await first.locator('.jt-like').tap();
        await first.locator('button[aria-pressed="' + on + '"]').waitFor();
        assert.equal(await first.locator('.jt-like span').textContent(), on ? '4' : '3');
    }
    await first.locator('.jt-dots').tap();
    await dialog.locator('[data-act=Delete]').tap();
    assert.equal(removed, false);
    await dialog.locator('[data-act=Delete]').tap();
    await root.getByText(words['Deleted.']).waitFor();
    assert.ok(removed);
    await page.goto(origin + '/ja/rare-spawn#beat-120-' + (day - 1));
    await page.locator('[data-rare][data-phase=start]').waitFor();
    assert.deepEqual([await root.isVisible(), await line.isVisible()], [false, false]);
    await page.goto(origin + '/ja/rare-spawn/unlimited');
    assert.deepEqual([await root.count(), await line.count()], [0, 0]);
    assert.deepEqual(errors, []);
});

test('the line asks for the first comment, opens the field and remembers who came through it', async t => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: !safari, hasTouch: true, locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    let offline = true, gets = 0;
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/comments') {
            gets++;
            return offline ? route.abort() : route.fulfill({ json: { success: true, data: [], before: null } });
        }
        return route.fulfill({ json: { success: true, data: url.searchParams.get('action') === 'me' ? { user: null } : {} } });
    });
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin + '/ja/rare-spawn');
    await page.locator('[data-number]:not(:empty)').waitFor();
    await page.evaluate(d => {
        const typed = Array(7).fill(null);
        localStorage.setItem('abs-rare-ja-' + d, JSON.stringify({ typed, picks: typed, saved: true }));
    }, day);
    const line = page.locator('[data-talk]'), question = words["How were today's seven?"];
    const end = async () => {
        await page.reload(); // a finished day opens with its result
        await page.locator('[data-rare][data-phase=end]').waitFor();
    };
    // Nobody is told about a connection on the first screen. The line still leads down.
    await end();
    await line.getByText(question).waitFor();
    await page.waitForFunction(() => document.querySelector('.jt-error')?.textContent);
    assert.equal(gets, 1);
    offline = false;
    await end();
    await page.locator('.jt-empty:not([hidden])').waitFor({ state: 'attached' });
    assert.equal(await line.locator('span').textContent(), question);
    await line.tap();
    await page.waitForFunction(() => document.activeElement === document.querySelector('#ja-talk textarea'));
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:talk-line')), String(day));
});

test('Community only asks for the Japanese feed and 24-hour count after the guest opens it', async t => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, serviceWorkers: 'block' });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const calls = [];
    const game = require('../astro/src/lib/heard.mjs').TITLE;
    const sample = { id: '1'.repeat(24), game, date: '2027-01-02', time: now, name: 'RiverHeron', text: words['Just now'] };
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/comments') {
            calls.push(url.searchParams.get('from'));
            return route.fulfill({ json: { success: true, data: [sample], count: 1, before: null } });
        }
        const data = url.pathname === '/api/chat' ? [] : { user: null };
        return route.fulfill({ json: { success: true, data } });
    });
    await page.goto(origin + '/community#comments');
    const button = page.locator('[data-from-japan]');
    const normal = page.locator('[data-english-comments]');
    await normal.getByText('No comments yet.').waitFor();
    assert.deepEqual(calls, []);
    await button.tap();
    const japan = page.locator('#japan-comments');
    await japan.locator('p[lang=ja]').waitFor();
    assert.equal(await japan.locator('p[lang=ja]').textContent(), sample.text);
    assert.equal(await japan.locator('.cm-subject').textContent(), game + ' · ' + sample.date);
    assert.match(await button.textContent(), /1 in 24 hours/);
    assert.equal(await normal.isVisible(), false);
    assert.equal(await japan.getByText('Delete').count(), 0);
    await button.tap();
    assert.equal(await normal.isVisible(), true);
    assert.equal(await japan.isVisible(), false);
    assert.deepEqual(calls, ['ja']);
});
