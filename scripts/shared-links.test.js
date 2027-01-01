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
const pagesOnly = require('./pages-only');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');

const proof = process.env.ABS_LINKS_PROOF;
if (proof) fs.mkdirSync(proof, { recursive: true });
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 84 });
const sent = p => p.evaluate(() => window.sent);

async function phones(t) {
    const server = http.createServer(pagesOnly);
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
        p.on('pageerror', error => { if (!LEFT.test(error.message)) problems.push(error.message); });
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

// What the foot of the Versus screen is showing, once no fight is running.
const foot = (page, now) => page.waitForFunction(state => !document.querySelector('.vs.is-fighting') && document.querySelector('[data-foot]')?.dataset.now === state, now, { timeout: 30000 });

test('a phone keeps guest calls across reloads and reads the account record separately', async t => {
    const { base, guest } = await phones(t);
    const fight = foe => base + '/compare?a=african-elephant&b=' + foe;
    const page = await guest(fight('honey-badger'), 844);
    const sign = page.locator('[data-call-streak]');
    const note = page.locator('[data-call-note]');
    async function pick(side, result) {
        await foot(page, 'ask');
        await page.locator('[data-vote-side=' + side + ']').tap();
        await foot(page, result);
        assert.ok(await note.evaluate(node => {
            const line = parseFloat(getComputedStyle(node).lineHeight);
            return node.offsetHeight - (node.querySelector('span')?.offsetHeight || 0) <= 2 * line + 1;
        }), 'at most two lines besides the waiting picks');
    }
    await pick('a', 'told');
    assert.equal(await sign.innerText(), 'Streak 1');
    await page.goto(fight('mongoose'));
    await pick('a', 'offer');
    assert.match(await note.innerText(), /2 right in a row/);
    await page.reload();
    await sign.waitFor();
    assert.equal(await sign.innerText(), 'Streak 2');
    await page.goto(fight('gorilla'));
    await pick('b', 'told');
    assert.match(await note.innerText(), /African Elephant won\. Your streak ends at 2\. That's your best so far\./);
    assert.equal(await sign.isVisible(), false);
    const record = async (right, calls, best, streak) => {
        await page.goto(base + '/profile#record');
        await page.locator('#record').getByRole('button', { name: 'Who would win?', exact: true }).click();
        assert.deepEqual(await page.locator('#record .pr-numbers > div').allTextContents(),
            [right + ' of ' + calls + 'Right calls', calls + 'Calls', best + 'Best streak', streak + 'Streak now']);
    };
    await record(2, 3, 2, 0);
    await page.goto(base + '/games');
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    const extreme = { day: 4, streak: 0, best: 0, played: 0, last: null, top: 0, average: 0, days: [], extra: { left: 10 } };
    const user = { id: 'test', username: 'TestEmu', displayName: 'TestEmu', level: 2, xp: 4, xpToNext: 500, titles: [], mains: [],
        collection: { count: 0, best: [] }, extreme, economy: { extreme, ready: 0, callStreak: 5 } };
    await page.route('**/api/battles?action=matchup_votes*', route => route.fulfill({ json: { success: true, duplicate: true, data: { totalVotes: 0 } } }));
    await page.route('**/api/auth?*', route => {
        const action = new URL(route.request().url()).searchParams.get('action');
        const data = {
            me: { user }, profile: { user }, record: require('../lib/extreme-record.mjs').addUp([]),
            'game-record': { calls: { rounds: 90, right: 61, best: 8, streak: 5 } }
        }[action];
        return data ? route.fulfill({ json: { success: true, data } }) : route.fallback();
    });
    await record(61, 90, 8, 5);
    await page.route('**/api/battles?action=matchup_votes*', route => {
        const response = route.request().method() === 'GET'
            ? { data: { totalVotes: 100, animal1Percentage: 23, animal2Percentage: 77 } }
            : { call: { votedFor: 'African Elephant', correct: true, winner: 'African Elephant' },
                reward: { call: { previous: 5, streak: 6, best: 8 }, economy: { ...user.economy, callStreak: 6 } } };
        return route.fulfill({ json: { success: true, ...response } });
    });
    await page.goto(fight('gorilla'));
    await sign.waitFor();
    assert.equal(await sign.innerText(), 'Streak 5');
    await page.locator('[data-fan-pa]', { hasText: '23% of fans' }).waitFor();
    await pick('a', 'told');
    assert.equal(await sign.innerText(), 'Streak 6');
    assert.equal(await note.innerText(), 'You called it! 6 right in a row. Only 23% of fans called that.');
    await page.tap('[data-send]');
    const share = await sent(page);
    assert.match(share.text, /^I called 6 fights in a row\. Who wins this one\?/);
    assert.doesNotMatch(share.url, /pick=/);
    assert.doesNotMatch(share.text, /I say|won|winner/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-calls')).calls), 3);
    await page.close();
});

test('A guest’s picks on Compare add up, and the page asks once to keep them', async t => {
    const { base, guest } = await phones(t);
    for (const [width, height, side, said] of [[390, 664, 'a', 'You called it! Megalodon won.'], [1366, 768, 'b', 'Megalodon won this one.']]) {
        const page = await guest(`${base}/compare?a=megalodon&b=mongoose`, height, width);
        await page.route('**/api/auth?action=name&*', route => route.fulfill({ json: { free: true, ideas: ['TestFox'] } }));
        await page.route('**/api/auth?action=providers*', route => route.fulfill({ status: 200, json: { success: true, data: { google: true, roblox: true } } }));
        const pick = which => page.locator(`[data-vote-side="${which}"]`).click();
        const note = async () => { await page.locator('[data-call-note] a').waitFor(); return (await page.locator('[data-call-note]').innerText()).trim(); };
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await foot(page, 'ask');
        assert.equal(await page.textContent('[data-fight] span'), 'Just watch');
        await shot(page, 'compare-ask-' + width);
        await pick(side);
        await foot(page, 'told');
        assert.equal((await note()).replace(/\s+/g, ' '), `${said} 25 BP, 10 XP and a card are waiting. Sign up`);
        assert.equal(await page.locator('[data-call-note] a').getAttribute('href'), `/signup?returnTo=${encodeURIComponent('/compare?a=megalodon&b=mongoose')}`);
        assert.equal(await page.locator('[data-pick-label]').isVisible(), false, 'no quest without an account');
        assert.equal(await page.locator('[data-keep]').isVisible(), false, 'one pick is no reason to ask');
        // Two are: the offer has the place to itself, and all of it is in reach.
        await page.locator('[data-pick-next]').click();
        await foot(page, 'ask');
        await pick('a');
        await foot(page, 'offer');
        await page.locator('[data-keep] [data-join-with=roblox]').waitFor();
        await page.waitForFunction(() => document.querySelector('[data-keep] [data-join-email]')?.textContent === 'Keep it as TestFox');
        await page.locator('[data-announcer] .big').waitFor({ state: 'detached' });
        assert.match((await page.locator('[data-keep]').innerText()).replace(/\s+/g, ' '), /^50 BattlePoints 20 XP 2 cards Make a free account to keep them\. Keep it as TestFox Continue with Google Continue with Roblox Another name Log in Next matchup$/);
        const { pathname, search } = new URL(page.url());
        const back = encodeURIComponent(pathname + search);
        assert.deepEqual(await page.locator('[data-keep] a:visible').evaluateAll(links => links.map(link => link.getAttribute('href'))),
            [`/api/auth?action=google-start&returnTo=${back}`, `/api/auth?action=roblox-start&returnTo=${back}`, `/login?returnTo=${back}`]);
        assert.deepEqual(await page.locator('[data-keep] :is(a, button):visible').evaluateAll(nodes => nodes.filter(node => {
            const box = node.getBoundingClientRect();
            return box.left < 0 || box.right > innerWidth || box.bottom > innerHeight || node.scrollWidth > node.clientWidth + 1 || !node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }).map(node => node.textContent.trim())), [], width + ': covered or cut off');
        await shot(page, 'compare-offer-' + width);
        await page.locator('[data-keep-close]').click();
        await foot(page, 'told');
        assert.match(await note(), /50 BP, 20 XP and 2 cards are waiting\. Sign up$/);
        await shot(page, 'compare-told-' + width);
        // Nobody is asked twice in a visit, and a fight that is only watched is worth nothing.
        await page.locator('[data-pick-next]').click();
        await foot(page, 'ask');
        await pick('b');
        await foot(page, 'told');
        assert.match(await note(), /75 BP, 30 XP and [23] cards are waiting\. Sign up$/);
        await page.locator('[data-pick-next]').click();
        await foot(page, 'ask');
        await page.locator('[data-fight]').click();
        await foot(page, 'seen');
        assert.equal(await page.locator('[data-pick-next]').isVisible(), true);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-pending-votes')).length), 3);
        await page.close();
    }
});

test('After a fight a friend is one tap away, and their round goes on to the next one', async t => {
    const { base, guest } = await phones(t);
    for (const [width, height] of [[390, 664], [320, 568], [1366, 768]]) {
        const page = await guest(`${base}/compare?a=megalodon&b=mongoose`, height, width);
        const send = page.locator('[data-send]');
        const reach = (on, selector) => on.locator(selector).evaluateAll(nodes => nodes.filter(node => {
            node.scrollIntoView({ block: 'nearest' });
            const box = node.getBoundingClientRect();
            return box.height < 44 || box.left < 0 || box.right > innerWidth || node.scrollWidth > node.clientWidth + 1;
        }).map(node => node.textContent.trim()));
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await foot(page, 'ask');
        assert.equal(await send.isVisible(), false, 'no fight yet, nothing to ask about');
        // A fight that was only watched goes out as an open question.
        await page.locator('[data-fight]').click();
        await foot(page, 'seen');
        assert.deepEqual(await reach(page, '[data-foot] .btn:visible'), [], width + ': cut off');
        await send.click();
        assert.deepEqual(await sent(page), { title: 'Megalodon vs Mongoose', text: 'Megalodon vs Mongoose. Who wins?', url: `${base}/compare?a=megalodon&b=mongoose&challenge=1` });
        // A call goes with it. How the fight ended doesn't.
        await page.locator('[data-pick-next]').click();
        await foot(page, 'ask');
        assert.equal(await send.isVisible(), false);
        await page.locator('[data-vote-side="b"]').click();
        await foot(page, 'told');
        await send.click();
        const { title, text, url } = await sent(page);
        const [one, two] = await page.locator('[data-fan-a], [data-fan-b]').allTextContents();
        assert.deepEqual([title, text], [`${one} vs ${two}`, `${one} vs ${two}: I say ${two}. Who do you pick?`]);
        assert.match(url, /&challenge=1&pick=b$/);
        await shot(page, 'compare-send-' + width);
        // Without a share menu the link is copied, and the button says so for a moment.
        await page.evaluate(() => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (words) => { window.sent = words; } } });
        });
        await send.click();
        await page.locator('[data-send]', { hasText: 'Link copied' }).waitFor();
        assert.equal(await sent(page), url);
        await page.locator('[data-send]', { hasText: 'Ask a friend' }).waitFor();
        await page.close();

        const friend = await guest(url, height, width);
        await friend.waitForFunction(() => window.ABS_AUTH === 'guest');
        await friend.locator('[data-friend-side=a]').click();
        // While it runs: what was picked, and beside it how to speed the fight up.
        await friend.locator('[data-fight]', { hasText: 'Hold to speed up' }).waitFor();
        assert.deepEqual(await friend.locator('[data-friend-side]:visible').allTextContents(), [one]);
        assert.deepEqual(await reach(friend, '[data-foot] button:visible'), [], width + ': cut off in the fight');
        await shot(friend, 'compare-friend-fight-' + width);
        await foot(friend, 'answered');
        // It is a pick like any other: it waits for an account, and it counts for the run.
        assert.deepEqual(await friend.evaluate(() => JSON.parse(localStorage.getItem('abs-pending-votes')).map((vote) => [vote.kind, vote.pick])), [['fight', one]]);
        assert.equal(await friend.evaluate(() => JSON.parse(localStorage.getItem('abs-calls')).calls), 1);
        assert.equal(await friend.locator('[data-send]:visible, [data-pick-next]:visible').count(), 0);
        assert.deepEqual(await reach(friend, '[data-foot] .btn:visible'), [], width + ': cut off');
        await shot(friend, 'compare-answered-' + width);
        await friend.locator('[data-friend-next]').click();
        await foot(friend, 'ask');
        assert.equal(new URL(friend.url()).searchParams.get('challenge'), null, 'a round of their own');
        assert.equal(await friend.locator('[data-friend-round]:visible, [data-challenge-note]:visible').count(), 0);
        await friend.close();
    }
});

test('A guest’s tournament ends with what its picks are worth', async t => {
    const { base, guest } = await phones(t);
    for (const [width, height] of [[390, 664], [1366, 768]]) {
        const page = await guest(`${base}/tournament`, height, width);
        await page.route('**/api/auth?action=name&*', route => route.fulfill({ json: { free: true, ideas: ['TestFox'] } }));
        await page.route('**/api/auth?action=providers*', route => route.fulfill({ status: 200, json: { success: true, data: { google: true, roblox: true } } }));
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        const stage = () => page.locator('[data-tourney]').getAttribute('data-stage');
        await page.locator('[data-size="8"]').click();
        await page.locator('[data-start]').click();
        for (let fight = 0; fight < 8; fight += 1) {
            await page.waitForFunction(() => { const { dataset } = document.querySelector('[data-tourney]'); return dataset.stage === 'done' || (dataset.stage === 'fight' && dataset.busy === undefined); });
            if (await stage() === 'done') break;
            await page.locator(`[data-side=${fight % 2 ? 'b' : 'a'}] .t-card`).click();
        }
        assert.equal(await stage(), 'done');
        // A dead even fight has nothing to call, so it isn't kept: the numbers are those of the picks that are.
        await page.locator('[data-keep] [data-join-with=roblox]').waitFor();
        await page.waitForFunction(() => document.querySelector('[data-keep] [data-join-email]')?.textContent === 'Keep it as TestFox');
        const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('abs-pending-votes')));
        assert.ok(kept.length >= 5 && kept.length <= 7, `${kept.length} picks`);
        const cards = new Set(kept.map(({ pick }) => pick)).size;
        const worth = `${kept.length * 25} BattlePoints ${kept.length * 10} XP ${cards} cards`;
        assert.equal((await page.locator('[data-keep]').innerText()).replace(/\s+/g, ' ').trim(), `${worth} Make a free account to keep them. Keep it as TestFox Continue with Google Continue with Roblox Another name Log in`);
        assert.deepEqual(await page.locator('[data-keep] a:visible').evaluateAll(links => links.map(link => new URL(link.href).searchParams.get('returnTo'))), Array(3).fill('/tournament'));
        assert.deepEqual(await page.locator('[data-keep] :is(a, [data-join-email]):visible').evaluateAll(links => links.filter(link => {
            const box = link.getBoundingClientRect();
            return box.bottom > innerHeight || !link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }).map(link => link.textContent.trim())), [], width + ': not in sight without scrolling');
        await shot(page, 'tournament-offer-' + width);
        await page.locator('[data-keep-close]').click();
        assert.equal((await page.locator('[data-reward]').innerText()).trim(), `${kept.length * 25} BP, ${kept.length * 10} XP and ${cards} cards are waiting. Sign up`);
        // Another one in the same visit doesn't ask again.
        await page.locator('[data-again]').click();
        await page.waitForFunction(() => document.querySelector('[data-tourney]').dataset.stage === 'fight');
        assert.equal(await page.locator('[data-keep]').isVisible(), false);
        await page.close();
    }
});

test('The picks from before the account are paid once there is one', async t => {
    const { base, guest } = await phones(t);
    const page = await guest(`${base}/games`);
    // Otherwise this page still asks who is there, hears of the account below and hands the picks in itself.
    await page.waitForFunction(() => window.ABS_AUTH === 'guest', null, { timeout: 20000 });
    const day = 24 * 60 * 60 * 1000;
    const keep = () => page.evaluate(([now, day]) => localStorage.setItem('abs-pending-votes', JSON.stringify([
        { kind: 'fight', a: 'Emu', b: 'Ostrich', pick: 'Emu', at: now - 8 * day }, // too old
        { kind: 'fight', a: 'Gorilla', b: 'Grizzly Bear', pick: 'Gorilla', at: now - 6 * day },
        { kind: 'fight', a: 'Megalodon', b: 'Mongoose', pick: 'Mongoose', at: now }
    ])), [Date.now(), day]);
    await keep();
    const calls = [];
    const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    // A real answer takes longer than the page's own code. This one could be there before Versus listens, and the pay would be told in a line.
    await page.route('**/api/auth?action=me*', async route => { await page.waitForLoadState('domcontentloaded'); await json(route, { success: true, data: { user: { username: 'TestFox', displayName: 'TestFox', level: 1, xp: 0, xpToNext: 100, battlePoints: 0, economy: null }, token: 't' } }); });
    await page.route('**/api/battles?action=matchup_votes*', route => {
        const call = { votedFor: 'Mongoose', winner: 'Megalodon', correct: false };
        if (route.request().method() !== 'POST') return json(route, { success: true, data: { totalVotes: 0 }, myCall: calls.length ? call : null });
        const { animal1, animal2, votedFor } = route.request().postDataJSON();
        calls.push([animal1, animal2, votedFor]);
        return json(route, { success: true, duplicate: false, call, card: { slug: 'x', name: votedFor, tier: 'B', from: 'call' }, reward: { action: 'matchup_call', awarded: true, coins: 25, xp: 10, wallet: 25 * calls.length, progression: { level: 1, xp: 10 * calls.length, xpToNext: 100 } } });
    });
    const sent = [['Gorilla', 'Grizzly Bear', 'Gorilla'], ['Megalodon', 'Mongoose', 'Mongoose']];
    // On Versus the screen says it itself, also when the animals come after the pay. The fight on it is one of them, so it
    // can't be called again.
    await page.route('**/data/animals-lite.json*', async route => { await new Promise(resolve => setTimeout(resolve, 1500)); await route.fallback(); });
    await page.goto(`${base}/compare?a=megalodon&b=mongoose`);
    await foot(page, 'offer');
    assert.match((await page.locator('[data-keep]').innerText()).replace(/\s+/g, ' '), /^50 BattlePoints 20 XP 2 cards On your account now\. See your cards Next matchup$/);
    assert.deepEqual(calls, sent);
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-pending-votes')), '[]');
    await shot(page, 'compare-paid');
    await page.locator('[data-keep-close]').click();
    await foot(page, 'told');
    assert.match(await page.locator('[data-call-note]').innerText(), /^You called Mongoose today and Megalodon won\./);
    // On any other page it is a line.
    calls.length = 0;
    await keep();
    await page.goto(`${base}/games`);
    await page.getByText('Your 2 picks are on your account: 50 BattlePoints and 20 XP.').waitFor();
    assert.deepEqual(calls, sent);
    await page.close();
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

test('A player’s answer to a friend is a call that pays, once and only where calls count', async t => {
    const { base, guest } = await phones(t);
    const page = await guest(`${base}/games`);
    const calls = [];
    const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route('**/api/auth?action=me*', route => json(route, { success: true, data: { user: { username: 'TestFox', displayName: 'TestFox', level: 2, xp: 1, xpToNext: 100, battlePoints: 5, economy: null }, token: 't' } }));
    await page.route('**/api/battles?action=matchup_votes*', route => {
        assert.equal(route.request().method(), 'POST', 'an earlier vote would tell the answer');
        calls.push(route.request().postDataJSON());
        return json(route, { success: true, call: { votedFor: 'Mongoose', winner: 'Megalodon', correct: false }, ...(calls.length > 1 ? { duplicate: true } : { reward: { coins: 25, xp: 10, wallet: 30 } }) });
    });
    for (const [query, pays] of [['a=megalodon&b=mongoose', true], ['a=megalodon&b=mongoose', false], ['a=megalodon&b=mongoose&nb=9', null], ['a=megalodon&b=mongoose&arena=land', null]]) {
        const before = calls.length;
        await page.goto(`${base}/compare?${query}&challenge=1&pick=a`);
        await page.waitForFunction(() => window.ABS_USER);
        await page.evaluate(() => new MutationObserver((list) => list.forEach((one) => one.addedNodes.forEach((node) => { if (node.className === 'reward-pill') window.paid = node.textContent; }))).observe(document.body, { childList: true }));
        await page.locator('[data-friend-side=b]').click();
        await foot(page, 'answered');
        assert.equal(calls.length - before, pays === null ? 0 : 1, query);
        if (pays) await page.waitForFunction(() => window.paid === '+25+10 XP');
        else assert.equal(await page.evaluate(() => window.paid), undefined, query);
    }
    assert.deepEqual(calls[0], { animal1: 'Megalodon', animal2: 'Mongoose', votedFor: 'Mongoose' });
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
        await p.locator('[data-friend-side]:visible').first().waitFor(); // under a finger one picture later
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
            if (origin === site && !pathname.startsWith('/api/')) return route.fulfill({ response: await route.fetch({ url: base + pathname + search, maxRetries: 2 }) });
            if (/google/.test(origin)) reached.push(origin + pathname);
            const body = pathname === '/gtag/js' ? "fetch('https://region1.google-analytics.com/g/collect', { method: 'POST' })" : '';
            return route.fulfill({ status: origin === site ? 401 : 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body });
        });
        await p.addInitScript(() => {
            Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
            Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sent = data; } });
        });
        await oneByOne(p);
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
    assert.deepEqual(await names(guest), ['challenge_open', 'challenge_response', 'challenge_play', 'matchup_play', 'guest_pick', 'share']);
    t.diagnostic('Open, start, play, pick, finish, share and return are all counted for the games and Compare');
});
