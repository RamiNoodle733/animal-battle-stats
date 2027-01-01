'use strict';

// Run against a local build with Chrome or BROWSER=webkit. No requests leave localhost.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { answers, deal } = require('../astro/src/lib/extreme-diff.mjs');
const { addUp } = require('../lib/extreme-record.mjs');
const { showcase } = require('../lib/player-profile');
const { utcDay } = require('../lib/game-day.mjs');
const { fightersOf } = require('../lib/extreme-replay.mjs');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const now = Date.UTC(2027, 0, 7, 15);
const today = utcDay(now);
const month = '2027-01';
const holder = { username: 'rhino_szn', profileUrl: '/profile/rhino_szn', hp: 3 };
let server, browser, origin, picks;
const enabled = { skip: !HELD };

before(async () => {
    if (!HELD) return;
    const roster = require('../dist/data/animals-lite.json');
    picks = answers(engine, fightersOf(roster), deal(today, pools)).map(a => a.slug);
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, width, height, reply, { member = false, completed = false } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760,
        reducedMotion: 'reduce', timezoneId: 'UTC', locale: 'en-US', serviceWorkers: 'block' });
    const errors = [];
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.on('pageerror', error => { if (!/ResizeObserver loop|ViewTransition/.test(error.message)) errors.push(error.message); });
    await page.clock.install({ time: now });
    await page.addInitScript(({ today, picks }) => {
        localStorage.setItem('abs-rounds-import', 'done');
        if (picks) localStorage.setItem('abs-extreme-diff-' + today, JSON.stringify({ picks }));
    }, { today, picks: completed ? picks : null });
    const account = { id: 'collector', username: 'Collector', displayName: 'Collector', profileAnimal: 'Bengal Tiger',
        level: 1, xp: 0, xpToNext: 500, ...showcase({}, { own: true, now, kept: {} }) };
    account.economy = { extreme: account.extreme, ready: 0 };
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const ok = data => route.fulfill({ json: { success: true, data } });
        switch (url.searchParams.get('action')) {
            case 'held': {
                if (req.headers()['x-clock'] === undefined) errors.push('Missing X-Clock');
                const result = await reply(url.searchParams);
                if (result) return ok(result);
                break;
            }
            case 'me': return ok({ user: member ? account : null });
            case 'providers': return ok({});
            case 'user':
            case 'profile': return ok({ user: account });
            case 'record': return ok(req.method() === 'POST' ? { kept: ['D' + today], refused: [] } : addUp([]));
        }
        return route.fulfill({ status: 503, json: { success: false } });
    });
    return page;
}

const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const rects = page => page.evaluate(() => {
    const plate = document.querySelector('[data-held-plate]');
    const next = plate.closest('.cb-plate').parentElement.nextElementSibling;
    const rect = el => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y + scrollY, width, height]; };
    return [rect(plate), rect(next)];
});

for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) {
    test('held, free and unavailable plates stay put at ' + width, enabled, async t => {
        let gate;
        const page = await visit(t, width, height, params => {
            if (params.get('animal') !== 'ostrich') return null;
            return gate.promise;
        });
        for (const answer of [{ month, holder }, { month, holder: null }, null]) {
            gate = Promise.withResolvers();
            const response = page.waitForResponse(r => r.url().includes('action=held'));
            await page.goto(origin + '/stats/ostrich', { waitUntil: 'domcontentloaded' });
            const plate = page.locator('[data-held-plate][data-nosnippet]');
            await plate.waitFor();
            await page.evaluate(() => document.fonts.ready);
            const before = await rects(page);
            assert.match(await plate.innerText(), /can carry your name/i);
            gate.resolve(answer);
            await response;
            if (answer) await plate.locator('b').waitFor();
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            assert.deepEqual(await rects(page), before);
            assert.ok(await fits(page));
            const play = plate.locator('[data-held-play]');
            assert.equal(await play.getAttribute('href'), TAKE ? '/extreme-diff#take-ostrich' : '/extreme-diff');
            assert.ok((await play.boundingBox()).height >= 44);
            const text = await plate.innerText();
            if (answer?.holder) {
                const name = plate.locator('b a');
                assert.equal(await name.getAttribute('href'), holder.profileUrl);
                assert.ok((await name.boundingBox()).height >= 44);
                assert.match(text, /rhino_szn/i);
                assert.match(text, /Won with 3 HP left/);
                await name.focus();
                await page.keyboard.press('Tab');
                assert.ok(await play.evaluate(a => a === document.activeElement));
            } else if (answer) assert.match(text, /nobody holds it yet/i);
            else assert.doesNotMatch(text, /nobody|held by/i);
        }
        await page.goto(origin + '/stats/orca');
        assert.equal(await page.locator('[data-held-plate]').count(), 0);
    });
}

for (const member of [true, false]) test('a close daily finish for a ' + (member ? 'member' : 'guest'), enabled, async t => {
    const page = await visit(t, 320, 568, params => params.has('targets') ? { month, targets: {} } : null,
        { member, completed: true });
    await page.goto(origin + '/extreme-diff');
    const line = page.locator('[data-held-result]');
    await line.waitFor();
    assert.equal(await line.count(), 1);
    assert.match(await line.innerText(), member ? /carries your name tomorrow/ : /can carry your name/);
    if (!member) {
        const link = line.getByRole('link', { name: 'Make a free account' });
        assert.ok((await link.boundingBox()).height >= 44);
        await page.locator('.join-quick:visible, .wp-quick [data-week-join]:visible').first().waitFor();
        await page.evaluate(() => document.addEventListener('click', e => {
            if (!e.target.closest('.join-quick, .wp-quick [data-week-join]')) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            document.body.dataset.joined = 'yes';
        }, true));
        await link.click();
        assert.equal(await page.getAttribute('body', 'data-joined'), 'yes');
    }
    assert.ok(await fits(page));
});

test('ten leaders, the player below them, the profile link and the empty month', enabled, async t => {
    const animals = ['ostrich', 'leopard', 'jaguar', 'black-bear', 'polar-bear'];
    const rows = Array.from({ length: 10 }, (_, i) => ({ username: 'Player' + i, profileUrl: '/profile/Player' + i,
        count: 5, animals, rank: i + 1 }));
    const own = { username: 'Collector', profileUrl: '/profile/Collector', rank: 11, count: 1, animals: ['emu'], you: true };
    let table = { month, rows, own, count: 51 };
    const page = await visit(t, 390, 844, params => params.has('player') ? { month, ...own } : table, { member: true });
    await page.goto(origin + '/community#held');
    const box = page.locator('[data-mid="held"]');
    await box.locator('.is-me').waitFor();
    assert.match(await box.innerText(), /Held in January/);
    assert.equal(await box.locator('li').count(), 11);
    assert.equal(await box.locator('li').first().locator('img').count(), 5);
    assert.ok((await box.innerText()).includes((Number(await box.getAttribute('data-total')) - table.count) + ' animals are still free'));
    assert.ok(await fits(page));
    await box.locator('.is-me').click();
    const profile = page.locator('[data-p-held]');
    await profile.waitFor();
    assert.match(await profile.innerText(), /Holds 1 animal in January/);
    assert.equal(await profile.getAttribute('href'), '/community#held');
    table = { month, rows: [], count: 0 };
    await profile.click();
    await box.getByText('Nobody holds an animal yet this month.').waitFor();
    assert.equal(await box.locator('a').getAttribute('href'), '/extreme-diff');
});
