'use strict';

// After npm run build: node --test scripts/shared-links.test.js
// Follows links from phone to phone as guests. Shares and clipboard writes are
// intercepted, and nothing outside the local production handler is requested.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { handle } = require('../server/standalone');

const proof = process.env.ABS_LINKS_PROOF;
if (proof) fs.mkdirSync(proof, { recursive: true });
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 84 });
const sent = p => p.evaluate(() => window.sent);

async function phones(t) {
    const server = http.createServer(handle);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const problems = [];
    t.after(() => assert.deepEqual(problems, []));
    async function guest(url, height = 664, width = 390) {
        const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
        p.setDefaultTimeout(20000);
        p.on('pageerror', error => problems.push(error.message));
        await p.route('**/*', route => {
            const { origin, pathname } = new URL(route.request().url());
            return origin === base && !pathname.startsWith('/api/') ? route.continue() : route.fulfill({ status: 401, json: { success: false } });
        });
        await p.addInitScript(() => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        });
        await p.goto(url);
        return p;
    }
    return { base, browser, guest };
}

test('Share link on any fight lets a guest pick a winner and pass it on without an account', async t => {
    const { base, guest } = await phones(t);
    for (const [start, query, names] of [
        ['/compare?a=grizzly-bear&b=gorilla', 'a=grizzly-bear&b=gorilla', 'Grizzly Bear vs Gorilla'],
        ['/compare/grizzly-bear-vs-gorilla', 'a=grizzly-bear&b=gorilla', 'Grizzly Bear vs Gorilla'],
        ['/compare?a=gray-wolf&b=hyena&na=5&nb=3&arena=land', 'a=gray-wolf&b=hyena&na=5&nb=3&arena=land', '5 Gray Wolves vs 3 Hyenas on land']
    ]) {
        const sender = await guest(base + start);
        await sender.tap('[data-share-open]');
        await sender.tap('[data-ss-share]');
        const first = await sent(sender);
        assert.equal(first.url, base + '/compare?' + query + '&challenge=1');
        assert.equal(first.title, names);
        assert.doesNotMatch(first.text, /%|won|winner|pick=/i);
        await sender.close();

        const friend = await guest(first.url);
        const pick = friend.locator('[data-friend-side=b]');
        await pick.waitFor();
        await shot(friend, 'compare-received-' + names.split(' ')[0]);
        assert.equal(await friend.locator('[data-vs].is-sealed').count(), 1);
        await pick.tap();
        await friend.locator('[data-reply]:visible').waitFor();
        assert.equal(await friend.locator('[data-vs] a:is([href^="/login"], [href^="/signup"]):visible').count(), 0);
        await shot(friend, 'compare-result-' + names.split(' ')[0]);
        await friend.tap('[data-reply]');
        assert.equal((await sent(friend)).url, first.url + '&pick=b');
        await friend.close();
        t.diagnostic(names + ' · picked, played and shared as a guest');
    }
});

test('A guest who calls a fight on Compare gets the fight and the answer, on a phone and a computer', async t => {
    const { base, guest } = await phones(t);
    for (const [width, side, said] of [[390, 'a', /^You called it! Megalodon won\. Sign up and every call pays/], [1366, 'b', /^Megalodon won this one\. Sign up and every call pays/]]) {
        const page = await guest(`${base}/compare?a=megalodon&b=mongoose`, 768, width);
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await page.locator(`[data-vote-side="${side}"]`).click();
        await page.waitForFunction(() => document.querySelector('[data-call]').dataset.state === 'called', null, { timeout: 30000 });
        const note = page.locator('[data-call-note]');
        assert.ok(await note.isVisible(), `${width}: the answer is in sight`);
        assert.match((await note.innerText()).trim(), said);
        assert.equal(await note.locator('a').getAttribute('href'), `/signup?returnTo=${encodeURIComponent('/compare?a=megalodon&b=mongoose')}`);
        assert.equal(await page.locator('[data-pick-label]').isVisible(), false, 'no quest without an account');
        // One tap to the next one, which can be called again.
        await page.locator('[data-pick-next]').click();
        await page.waitForFunction(() => document.querySelector('[data-call]').dataset.state !== 'called');
        assert.equal(await page.locator('[data-pick-goal]').isVisible(), false);
        await page.close();
    }
});

test('A player who taps before Compare knows them still makes a real call', async t => {
    const { base, guest } = await phones(t);
    const page = await guest(`${base}/games`);
    let answer;
    const known = new Promise(resolve => { answer = resolve; });
    const calls = [];
    const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route('**/api/auth?action=me*', async route => { await known; await json(route, { success: true, data: { user: { username: 'TestFox', displayName: 'TestFox', level: 2, xp: 1, xpToNext: 100, battlePoints: 5, economy: null }, token: 't' } }); });
    await page.route('**/api/battles?action=matchup_votes*', route => {
        const call = { votedFor: 'Megalodon', winner: 'Megalodon', correct: true };
        if (route.request().method() === 'POST') { calls.push(route.request().postDataJSON().votedFor); return json(route, { success: true, call }); }
        // The votes come back after the call has reached the server, so they already have it: that must not end the fight early.
        return json(route, { success: true, data: { totalVotes: 0 }, myCall: call });
    });
    await page.goto(`${base}/compare?a=megalodon&b=mongoose`);
    const mine = page.locator('[data-vote-side="a"]');
    await page.waitForFunction(() => document.querySelector('[data-fan-a]').textContent === 'Megalodon');
    await mine.click();
    assert.deepEqual(calls, [], 'nothing is sent before the page knows');
    assert.match(await mine.getAttribute('class'), /picked/, 'the tap is seen');
    answer();
    await page.waitForFunction(() => document.querySelector('[data-call]').dataset.state === 'called', null, { timeout: 30000 });
    assert.deepEqual(calls, ['Megalodon']);
    assert.doesNotMatch(await page.locator('[data-call-note]').textContent(), /Log in|Sign up/);
    await page.close();
});

test('A friend’s challenge asks for a pick before anything can show the answer', async t => {
    const { base, guest } = await phones(t);
    const url = base + '/compare?a=gray-wolf&b=hyena&na=5&nb=3&challenge=1';
    for (const height of [664, 540]) {
        const p = await guest(url + '&pick=a', height);
        const picks = p.locator('[data-friend-side]');
        await picks.first().waitFor();
        await shot(p, 'challenge-first-screen-' + height);
        // Nothing on the first screen starts the fight without a pick.
        assert.equal(await p.locator('[data-fight]').isVisible(), false);
        assert.ok(await picks.evaluateAll(nodes => nodes.every(el => {
            const r = el.getBoundingClientRect();
            return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1 &&
                el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })));
        assert.doesNotMatch(await p.innerText('#main'), /%|\bwon\b/i);
        await picks.nth(1).tap();
        await p.locator('[data-reply]:visible').waitFor();
        await shot(p, 'challenge-result-' + height);
        assert.equal(await p.textContent('[data-challenge-note]'), 'You called it! 3 Hyenas won.');
        assert.equal(await p.textContent('[data-fight] span'), 'Fight again');
        assert.ok(await p.isVisible('[data-fight]'));
        // Hiding the chance again must not take the replay away.
        await p.tap('[data-hide-chance]');
        assert.ok(await p.isVisible('[data-fight]'));
        // The friend's own new matchup can be watched, picked or sent.
        await p.tap('[data-add-one]');
        assert.equal(await p.locator('[data-fight]:visible, [data-friend-side]:visible, [data-reply]:visible').count(), 4);
        await p.close();
    }
    const ordinary = await guest(base + '/compare?a=gray-wolf&b=hyena&na=5&nb=3');
    await ordinary.locator('[data-fight]').waitFor();
});

test('A friend who finishes a sent turn is led to send the result back', async t => {
    const { base, guest } = await phones(t);
    const gold = (p, id) => p.locator(id).evaluate(el => {
        const steel = getComputedStyle(document.body).getPropertyValue('--steel').slice(5, -2);
        return !getComputedStyle(el).borderImageSource.includes(steel);
    });
    for (const [route, code, split, winner, ...size] of [['/nine-wolves', 'v2-w', '324', 0, 664, 390], ['/pass-the-phone', 'v1', '222', 1, 568, 320]]) {
        const turn = base + route + '#' + code + '-t1-' + split;
        const friend = await guest(turn, ...size);
        await friend.locator('.versus button').nth(winner).tap();
        await shot(friend, 'turn-result' + route.replace('/', '-'));
        assert.equal(await friend.textContent('#goal'), 'Send it back to Player 1.');
        assert.deepEqual([await gold(friend, '#send-result'), await gold(friend, '#play')], [true, false]);
        assert.ok(await friend.locator('#send-result, #play').evaluateAll(nodes => nodes.every(el => {
            const r = el.getBoundingClientRect();
            return r.height >= 44 && r.right <= innerWidth && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
        })));
        // A cancelled share keeps asking. A sent one moves on to the next round.
        await friend.evaluate(() => {
            const share = navigator.share;
            window.restore = () => Object.defineProperty(navigator, 'share', { value: share });
            Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); } });
        });
        await friend.tap('#send-result');
        assert.ok(await gold(friend, '#send-result'));
        await friend.evaluate(() => window.restore());
        await friend.tap('#send-result');
        const result = await sent(friend);
        assert.equal(result.url, base + route + '#' + code + '-r1-' + split + '-' + 'ab'[winner]);
        assert.doesNotMatch(result.title + result.text, /%|\/4|correct|miss|grizzly|gorilla|geese|tuna/i);
        assert.deepEqual([await gold(friend, '#send-result'), await gold(friend, '#play')], [false, true]);

        // The sender sees the same team score, then the other puzzle.
        const sender = await guest(result.url, ...size);
        assert.equal(await sender.textContent('#title'), await friend.textContent('#title'));
        assert.ok(await gold(sender, '#play'));
        await sender.tap('#play');
        assert.equal(new URL(sender.url()).pathname, route === '/nine-wolves' ? '/pass-the-phone' : '/nine-wolves');

        // Two players on one phone have nobody to send it to.
        const together = await guest(base + route, ...size);
        const total = [...split].map(Number);
        for (const [i, n] of total.entries()) for (let k = 1; k < n; k++) await together.locator('[data-step="1"]').nth(i).tap();
        await together.tap('#play');
        await together.tap('#pass');
        await together.locator('.versus button').nth(winner).tap();
        assert.deepEqual([await gold(together, '#send-result'), await gold(together, '#play')], [false, true]);
        for (const p of [friend, sender, together]) await p.close();
    }
});

// The counters run only on the live address, so the local build answers for it here.
// Google's script is a stand-in and no request leaves this process.
test('Every step of a shared round is counted, without the moves or a person', async t => {
    const { base, browser } = await phones(t);
    const site = 'https://animalbattlestats.com';
    const reached = [], blocked = [];
    async function phone(url) {
        const p = await browser.newPage({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
        p.setDefaultTimeout(20000);
        p.on('console', message => /Content Security Policy/i.test(message.text()) && blocked.push(message.text()));
        await p.route('**/*', async route => {
            const { origin, pathname, search } = new URL(route.request().url());
            if (origin === site && !pathname.startsWith('/api/')) return route.fulfill({ response: await route.fetch({ url: base + pathname + search }) });
            if (/google/.test(origin)) reached.push(origin + pathname);
            const body = pathname === '/gtag/js' ? "fetch('https://region1.google-analytics.com/g/collect', { method: 'POST' })" : '';
            return route.fulfill({ status: origin === site ? 401 : 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body });
        });
        await p.addInitScript(() => {
            Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
            Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        });
        await p.goto(url);
        return p;
    }
    const queue = p => p.evaluate(() => Array.from(window.dataLayer, entry => Array.from(entry)).filter(([kind]) => kind !== 'js'));
    const steps = async p => (await queue(p)).filter(([kind]) => kind === 'event').map(([, name, { page_location, ...rest }]) => [name, rest, new URL(page_location).pathname]);

    const game = '/nine-wolves', type = { content_type: 'nine_wolves' };
    const sender = await phone(site + game + '?utm_source=test&email=private');
    assert.deepEqual((await queue(sender)).map(([kind, , value]) => [kind, value.page_location]), [['config', site + game + '?utm_source=test']]);
    for (const [i, n] of [2, 1, 3].entries()) for (let k = 0; k < n; k++) await sender.locator('[data-step="1"]').nth(i).tap();
    await sender.tap('#play');
    await sender.tap('#send-turn');
    assert.deepEqual(await steps(sender), [
        ['puzzle_start', { ...type, mode: 'team' }, game],
        ['challenge_play', type, game],
        ['share', { ...type, method: 'native', format: 'turn' }, game]
    ]);
    const turn = await sent(sender);

    const friend = await phone(turn.url);
    await friend.locator('.versus button').first().tap();
    await friend.tap('#send-result');
    await friend.tap('#play');
    await friend.locator('[data-step="1"]').first().tap();
    assert.deepEqual(await steps(friend), [
        ['challenge_open', { ...type, format: 'turn' }, game],
        ['challenge_response', type, game],
        ['puzzle_finish', { ...type, mode: 'friend', score: 4 }, game],
        ['share', { ...type, method: 'native', format: 'result' }, game],
        ['puzzle_start', { content_type: 'pass_the_phone', mode: 'team' }, '/pass-the-phone']
    ]);
    const back = await phone((await sent(friend)).url);
    assert.deepEqual(await steps(back), [['challenge_open', { ...type, format: 'result' }, game]]);
    for (const p of [sender, friend, back]) {
        await p.waitForFunction(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/g/collect')));
        assert.doesNotMatch(JSON.stringify(await queue(p)), /#|v2-w|324|private|grizzly|gorilla/i);
        await p.close();
    }
    assert.deepEqual([...new Set(reached)], ['https://www.googletagmanager.com/gtag/js', 'https://region1.google-analytics.com/g/collect']);
    assert.deepEqual(blocked, []);

    // Compare: the same names, from an ordinary fight to the next friend.
    const fight = await phone(site + '/compare?a=grizzly-bear&b=gorilla');
    await fight.tap('[data-share-open]');
    await fight.tap('[data-ss-share]');
    const invite = await sent(fight);
    const names = async p => (await queue(p)).filter(([kind, name]) => kind === 'event' && !['slow_tap', 'web_vitals'].includes(name)).map(([, name]) => name);
    assert.deepEqual(await names(fight), ['share']);
    const guest = await phone(invite.url);
    await guest.tap('[data-friend-side=a]');
    await guest.locator('[data-reply]:visible').waitFor();
    await guest.tap('[data-reply]');
    assert.deepEqual(await names(guest), ['challenge_open', 'challenge_response', 'challenge_play', 'matchup_play', 'share']);
    t.diagnostic('Open, start, play, pick, finish, share and return are all counted for the games and Compare');
});
