'use strict';

// After npm run build: node --test scripts/team-round.test.js
// Optional ABS_TEAM_ORIGIN is a local Worker. No accounts or outside requests.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { toModel } = require('../astro/src/scripts/fighter.js');
const model = require('../js/battle-engine');
const roster = require('../dist/data/animals-lite.json');
const { LEFT } = require('./page-errors');
const [orca, ...whales] = ['orca', 'sperm-whale', 'humpback-whale', 'fin-whale']
    .map(slug => toModel(roster.find(a => a.s === slug)));
const proof = process.env.ABS_TEAM_PROOF;
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 93 });
const route = '/pass-the-phone';
const counts = p => p.locator('.count b').allTextContents();

async function tabThroughFights(p, total) {
    for (let i = 0; i < total; i++) {
        await p.keyboard.press('Tab');
        assert.match(await p.locator('a:focus').getAttribute('aria-label'), /^Compare .+ vs .+ on neutral ground \(opens in a new tab\)$/);
    }
    await p.keyboard.press('Tab');
    assert.ok(await p.locator('#play:focus').count());
}

async function fits(p, selector) {
    assert.ok(await p.locator(selector).evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
            r.width >= 44 && r.height >= 44 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), selector + ' must fit and be tappable');
}

test('Pass the phone locks one split, scores one blind pick, swaps puzzles and keeps Share new round fresh', async t => {
    const server = http.createServer(pagesOnly);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const origin = process.env.ABS_TEAM_ORIGIN || 'http://127.0.0.1:' + server.address().port;
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const errors = [];
    async function guest(width, height, url) {
        const p = await browser.newPage({ viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000, reducedMotion: 'reduce' });
        p.setDefaultTimeout(4000);
        p.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
        await p.route('**/*', r => {
            const req = r.request(), u = new URL(req.url());
            if (p.url().includes(route) && !req.isNavigationRequest()) errors.push(req.url());
            if (u.origin !== origin || u.pathname.startsWith('/api/') || req.method() !== 'GET') return r.abort();
            return r.continue();
        });
        await p.addInitScript(() => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async url => { window.copied = url; } } });
        });
        await p.goto(url);
        await p.evaluate(() => document.fonts.ready);
        return p;
    }

    const noJS = await browser.newPage({ javaScriptEnabled: false });
    const wolves = '/nine-wolves';
    for (const page of [route, wolves]) {
        const staticPage = require('node:fs').readFileSync(path.join(__dirname, '../dist', page.slice(1) + '.html'), 'utf8');
        for (const agent of ['Mozilla/5.0', 'Twitterbot/1.0', 'facebookexternalhit/1.1']) {
            const response = await fetch(origin + page, { redirect: 'error', headers: { 'User-Agent': agent } });
            assert.equal(response.status, 200);
            assert.ok(await response.text() === staticPage, page + ' ' + agent);
        }
        await noJS.goto(origin + page);
        assert.match(await noJS.title(), page === wolves ? /Nine Wolves/ : /Pass the phone/i);
        assert.equal(await noJS.textContent('#status'), page === wolves ? '6 wolves left' : '3 orcas left');
        assert.ok(await noJS.isVisible('#turn'));
        assert.equal(await noJS.getAttribute('#games', 'href'), '/games');
    }
    await noJS.close();
    t.diagnostic('Direct guest, X and Facebook HTML match the static team page. Team mode visible without JS.');

    const p = await guest(320, 568, origin + '/games');
    const entry = p.getByRole('link', { name: /2 players.*pass the phone/i });
    assert.equal(await entry.getAttribute('href'), route);
    await fits(p, 'a[href="' + route + '"]');
    await shot(p, 'hub');
    await entry.tap();
    await p.waitForURL(origin + route);
    await p.evaluate(() => document.fonts.ready);
    const results = [];
    for (let a = 1; a <= 4; a++) {
        for (let b = 1; a + b < 6; b++) {
            const split = [a, b, 6 - a - b];
            const wins = split.filter((n, i) => model.outcome(model.compareGroups(orca, whales[i], n, 1, { arena: 'neutral' }).probability) === 'left').length;
            for (const pick of [0, 1]) {
                const example = !pick && a === 2 && b === 2;
                assert.deepEqual(await counts(p), ['1', '1', '1']);
                assert.ok(await p.isDisabled('#play'));
                assert.match(await p.innerText('#turn'), /player 1/i);
                assert.doesNotMatch(await p.innerText('body'), /%|correct|miss|\/4/i);
                if (example) await shot(p, 'split');
                for (const [i, n] of split.entries()) {
                    for (let j = 1; j < n; j++) await p.locator('[data-step="1"]').nth(i).tap();
                }
                await fits(p, '#play');
                await p.tap('#play');
                await p.dispatchEvent('#play', 'click');
                await p.dispatchEvent('[data-step="-1"]', 'click');
                assert.deepEqual(await counts(p), split.map(String));
                assert.equal(await p.textContent('#status'), 'Player 1 won ' + wins + ' of 3');
                assert.equal(await p.locator('.controls:visible, #duel:visible').count(), 0);
                await fits(p, '#pass');
                if (example) await shot(p, 'pass');
                await p.tap('#pass');
                assert.doesNotMatch(await p.innerText('body'), /%|correct|miss|won|loss|\/4/i);
                await fits(p, '.versus button:first-child');
                await fits(p, '.versus button:nth-child(2)');
                if (example) await shot(p, 'pick');
                await p.getByRole('button', { name: pick ? '1 Tuna' : '6 Geese' }).tap();
                await p.locator('.versus button').nth(1 - pick).dispatchEvent('click');
                assert.equal(await p.textContent('#title'), (wins + pick) + '/4');
                assert.match(await p.textContent('#fact'), /tuna beats all six geese in 64%/i);
                assert.ok((await p.textContent('#pick-score')).endsWith(pick + '/1'));
                assert.equal(await p.textContent('#call'), pick ? '1 Tuna · Correct' : '6 Geese · Miss');
                assert.equal(p.url(), origin + route);
                results.push([split.join(''), pick, wins + pick]);
                if (example) await shot(p, 'miss');
                if (wins === 3 && pick) await shot(p, 'perfect');
                await fits(p, '#play');
                if (results.length < 20) {
                    await p.getByRole('button', { name: /swap.*play again/i }).tap();
                    assert.equal(await p.textContent('#title'), 'Nine Wolves');
                    assert.match(await p.innerText('#turn'), /player 2/i);
                    assert.equal(p.url(), origin + wolves);
                    await p.goto(origin + route);
                }
            }
        }
    }
    assert.equal(results.length, 20);
    assert.ok(results.some(([split, pick, total]) => split === '321' && pick === 1 && total === 4));
    assert.ok(results.some(([split, pick, total]) => split === '222' && pick === 0 && total === 2));
    t.diagnostic(JSON.stringify(results));
    await p.tap('#share');
    const copied = await p.evaluate(() => window.copied);
    assert.equal(copied, origin + route);
    await p.tap('#games');
    await p.waitForURL(origin + '/games');

    const friend = await guest(390, 844, copied);
    assert.deepEqual(await counts(friend), ['1', '1', '1']);
    assert.doesNotMatch(await friend.innerText('body'), /%|\/4/i);
    await friend.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await friend.tap('#share');
    assert.equal(await friend.inputValue('#copy-link'), copied);
    assert.ok(await friend.locator('#copy-link').evaluate(el => el.selectionEnd - el.selectionStart === el.value.length));
    await friend.goto(copied + '?score=4&pick=tuna#private');
    await friend.setViewportSize({ width: 568, height: 320 });
    await fits(friend, '#play');
    for (const i of [0, 0, 1]) await friend.locator('[data-step="1"]').nth(i).tap();
    await friend.tap('#play');
    await friend.tap('#pass');
    await fits(friend, '.versus button:first-child');
    await friend.tap('.fish');
    assert.equal(await friend.textContent('#title'), '4/4');
    await fits(friend, '#play');
    await shot(friend, 'landscape');
    await friend.evaluate(() => Object.defineProperty(navigator, 'share', { value: async payload => { window.sent = payload; } }));
    await friend.tap('#share');
    const sent = await friend.evaluate(() => window.sent);
    assert.equal(sent.url, copied);
    assert.doesNotMatch(sent.text + sent.title, /tuna|geese|%|\/4|won|perfect/i);
    assert.deepEqual(await friend.context().cookies(), []);
    assert.equal(await friend.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await friend.reload();
    assert.deepEqual(await counts(friend), ['1', '1', '1']);
    await friend.goto(origin + '/six-orcas?team=1');
    assert.equal(await friend.textContent('#share'), 'Share puzzle');
    await friend.tap('#share');
    assert.equal(await friend.evaluate(() => window.copied), origin + '/six-orcas');

    const desktop = await guest(1366, 768, sent.url);
    // The VIP sign in the header is one more stop on the way to the game.
    const sign = await desktop.locator('.hud-vip').count() ? ['Tab'] : [];
    for (const key of [...sign, 'Tab', 'Tab', 'Tab', 'Enter', 'Space', 'Tab', 'Enter', 'Space', 'Tab', 'Enter', 'Tab', 'Tab', 'Enter']) {
        await desktop.keyboard.press(key);
    }
    assert.equal(await desktop.textContent('#title'), '4/4');
    await shot(desktop, 'keyboard');
    await tabThroughFights(desktop, 3);
    await desktop.keyboard.press('Space');
    assert.deepEqual(await counts(desktop), ['1', '1', '1']);
    assert.equal(await desktop.textContent('#title'), 'Nine Wolves');
    for (const key of ['Tab', 'Enter', 'Space', 'Tab', 'Enter', 'Tab', 'Enter', 'Space', 'Enter', 'Enter', 'Tab', 'Enter']) {
        await desktop.keyboard.press(key);
    }
    assert.equal(await desktop.textContent('#picker'), 'Player 1 · Final pick');
    assert.doesNotMatch(await desktop.innerText('body'), /%|correct|miss|won|loss|\/4|tuna|geese/i);
    await desktop.keyboard.press('Tab');
    await desktop.keyboard.press('Enter');
    assert.equal(await desktop.textContent('#title'), '4/4');
    assert.equal(await desktop.textContent('#call'), '1 Grizzly Bear · Correct');
    await shot(desktop, 'wolves-keyboard');
    await tabThroughFights(desktop, 4);
    await desktop.keyboard.press('Enter');
    assert.equal(await desktop.textContent('#title'), 'Six Orcas');
    assert.match(await desktop.textContent('#turn'), /Player 1/);
    assert.equal(await desktop.locator('#meter i').count(), 6);
    assert.deepEqual(await counts(desktop), ['1', '1', '1']);

    // A stranger can start with the wolves, then pass the orcas back.
    await desktop.goto(origin + wolves);
    assert.equal(await desktop.textContent('#status'), '6 wolves left');
    for (const key of [...sign, 'Tab', 'Tab', 'Tab', 'Enter', 'Space', 'Tab', 'Enter', 'Tab', 'Enter', 'Space', 'Enter', 'Enter', 'Tab', 'Enter', 'Tab', 'Enter']) {
        await desktop.keyboard.press(key);
    }
    assert.equal(await desktop.textContent('#status'), 'Player 1 · Nine Wolves · 3/3');
    assert.equal(await desktop.textContent('#title'), '4/4');
    await tabThroughFights(desktop, 4);
    await desktop.keyboard.press('Enter');
    assert.equal(desktop.url(), origin + route);
    assert.match(await desktop.textContent('#turn'), /Player 2/);
    assert.equal(await desktop.getAttribute('meta[property="og:url"]', 'content'), 'https://animalbattlestats.com' + route);
    for (const i of [0, 0, 1]) await desktop.locator('[data-step="1"]').nth(i).click();
    await desktop.click('#play');
    await desktop.click('#send-turn');
    assert.equal(await desktop.evaluate(() => window.copied), origin + route + '#v1-t2-321');
    await desktop.click('#pass');
    await desktop.click('.fish');
    await desktop.click('#play');
    assert.equal(desktop.url(), origin + wolves);
    assert.equal(await desktop.textContent('#status'), '6 wolves left');
    assert.match(await desktop.getAttribute('meta[property="og:image"]', 'content'), /\/nine-wolves\.jpg\?v=/);
    await desktop.reload();
    assert.equal(await desktop.textContent('#title'), 'Nine Wolves');
    assert.deepEqual(errors, []);
    t.diagnostic('Touch, swap, two fresh recipients, landscape, native share, manual copy, keyboard and solo fallback passed.');
});
