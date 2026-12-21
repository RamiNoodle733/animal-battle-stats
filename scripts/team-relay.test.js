'use strict';

// After npm run build: node --test scripts/team-relay.test.js
// Two separate guest contexts. All shares and clipboard writes are intercepted.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { handle } = require('../server/standalone');

const proof = process.env.ABS_RELAY_PROOF;
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 93 });
const split = p => p.locator('.count b').evaluateAll(nodes => nodes.map(n => n.textContent).join(''));
const pick = p => p.locator('.versus button');

async function fits(p, selector) {
    assert.ok(await p.locator(selector).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 && r.width >= 44 &&
            document.documentElement.scrollWidth <= innerWidth && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), selector);
}

async function blind(p, player, expected) {
    await p.waitForSelector('#duel');
    assert.equal(await split(p), expected);
    assert.equal(await p.textContent('#picker'), 'Player ' + player + ' · Final pick');
    assert.doesNotMatch(await p.innerText('body'), /%|won|loss|miss|correct|\/[134]|score/i);
    assert.equal(await p.locator('#send-turn:visible,#send-result:visible,.controls:visible,#recap:visible').count(), 0);
    assert.equal(await p.textContent('#fact'), '');
    await fits(p, '.versus button:first-child');
    await fits(p, '.versus button:nth-child(2)');
}

async function link(p, button, mode, expected) {
    await p.evaluate(mode => {
        window.mode = mode;
        window.sent = null;
        window.copied = null;
    }, mode);
    await fits(p, button);
    await p.tap(button);
    const { sent, copied } = await p.evaluate(() => ({ sent: window.sent, copied: window.copied }));
    if (mode === 'manual') {
        assert.equal(await p.inputValue('#copy-link'), expected);
        assert.ok(await p.locator('#copy-link').evaluate(el => el.selectionEnd - el.selectionStart === el.value.length));
    } else assert.ok(await p.isHidden('#copy-link'));
    if (mode === 'cancel') assert.equal(await p.textContent('#message'), '');
    if (mode === 'native') assert.doesNotMatch(sent.title + sent.text, /%|tuna|geese|321|\/4/i);
    assert.equal(sent?.url ?? null, mode === 'native' ? expected : null);
    assert.equal(copied, mode === 'copy' ? expected : null);
    return sent?.url || copied;
}

test('A locked turn crosses phones blind and the chosen side returns a recomputed recap', async t => {
    const server = http.createServer(handle);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const origin = process.env.ABS_TEAM_ORIGIN || 'http://127.0.0.1:' + server.address().port;
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const url = origin + '/pass-the-phone';
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const errors = [];
    async function guest(width, height, entry) {
        const p = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000, reducedMotion: 'reduce' });
        p.setDefaultTimeout(4000);
        p.on('pageerror', error => errors.push(error.message));
        await p.route('**/*', r => {
            if (r.request().isNavigationRequest() && r.request().url().split('#')[0] === url) return r.continue();
            errors.push(r.request().url().slice(0, 90));
            return r.abort();
        });
        await p.addInitScript(() => {
            window.copied = null;
            Object.defineProperty(navigator, 'share', { value: async data => {
                if (window.mode === 'native') window.sent = data;
                else if (window.mode === 'pending') await new Promise((resolve, reject) => { window.rejectShare = reject; });
                else throw new DOMException('Share mock', window.mode === 'cancel' ? 'AbortError' : 'NotAllowedError');
            } });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => {
                if (window.mode === 'manual') throw new Error('Denied');
                window.copied = value;
            } } });
        });
        await p.goto(entry);
        await p.evaluate(() => document.fonts.ready);
        return p;
    }

    const a = await guest(320, 568, url);
    for (const i of [0, 0, 1]) await a.locator('[data-step="1"]').nth(i).tap();
    await a.tap('#play');
    assert.equal(await a.textContent('#status'), 'Player 1 won 3 of 3');
    await fits(a, '#pass');
    await shot(a, 'send-turn-320');
    const turn = await link(a, '#send-turn', 'copy', url + '#v1-t1-321');
    await link(a, '#send-turn', 'manual', turn);
    await link(a, '#send-turn', 'cancel');
    await link(a, '#share', 'native', url);
    assert.equal(await a.textContent('#status'), 'Player 1 won 3 of 3');

    const b = await guest(390, 844, turn);
    await blind(b, 2, '321');
    await b.reload();
    await blind(b, 2, '321');
    await shot(b, 'blind-390');
    await pick(b).nth(1).tap();
    await pick(b).first().dispatchEvent('click');
    assert.equal(await b.textContent('#title'), '4/4');
    assert.equal(b.url(), url);
    await shot(b, 'send-result-390');
    const recap = await link(b, '#send-result', 'native', url + '#v1-r1-321-b');
    await link(b, '#send-result', 'manual', recap);
    await link(b, '#send-result', 'cancel');
    await link(b, '#share', 'copy', url);

    // The sender may still have the original page open. Only the fragment changes.
    await a.goto(recap);
    await a.waitForSelector('#recap');
    await a.reload();
    assert.equal(await a.textContent('#title'), '4/4');
    assert.equal(await a.textContent('#status'), 'Player 1 · Six Orcas · 3/3');
    assert.equal(await a.textContent('#pick-score'), 'Player 2 · Final pick · 1/1');
    assert.deepEqual(await a.locator('.outcome span').allTextContents(), ['3 orcas', '2 orcas', '1 orca']);
    await shot(a, 'returned-320');
    await a.tap('#play');
    assert.equal(a.url(), url);
    assert.equal(await split(a), '111');
    for (const add of await a.locator('[data-step="1"]').all()) await add.tap();
    await a.tap('#play');
    const swapped = await link(a, '#send-turn', 'native', url + '#v1-t2-222');
    await b.goto(swapped);
    await blind(b, 1, '222');
    await pick(b).first().tap();
    const miss = await link(b, '#send-result', 'copy', url + '#v1-r2-222-a');
    const desktop = await guest(1366, 768, miss);
    assert.equal(await desktop.textContent('#title'), '2/4');
    assert.equal(await desktop.textContent('#status'), 'Player 2 · Six Orcas · 2/3');
    assert.equal(await desktop.textContent('#call'), '6 Geese · Miss');
    await shot(desktop, 'returned-miss');
    await desktop.goto(turn);
    await blind(desktop, 2, '321');
    await desktop.evaluate(() => { window.mode = 'native'; });
    for (const key of ['Tab', 'Tab', 'Enter', 'Tab', 'Tab', 'Space']) await desktop.keyboard.press(key);
    assert.equal(await desktop.evaluate(() => window.sent.url), recap);
    t.diagnostic('320 → 390 → 320 and reversed roles → desktop. 321 + tuna = 4/4, 222 + geese = 2/4. Keyboard and all share paths passed.');

    // A denied share from an earlier screen cannot surface a stale link.
    await desktop.evaluate(() => { window.mode = 'pending'; });
    await desktop.click('#send-result');
    await desktop.goto(swapped);
    await blind(desktop, 1, '222');
    await desktop.evaluate(() => window.rejectShare(new Error('Late dismissal')));
    assert.equal(await desktop.evaluate(() => window.copied), null);
    assert.ok(await desktop.isHidden('#copy-link'));
    for (const fragment of ['v2-t1-321', 'v1-t1-321-a', 'v1-t1-111', 'v1-t1-501', 'v1-t3-321',
        'v1-r1-321', 'v1-r1-321-c', 'v1-r1-321-b&score=4', 'v1-t1-%3321', 'v1-r1-321-b-extra', '']) {
        await desktop.goto(recap);
        await desktop.waitForSelector('#recap');
        await desktop.goto(url + (fragment ? '#' + fragment : ''));
        await desktop.waitForSelector('.controls');
        assert.equal(await split(desktop), '111');
        assert.ok(await desktop.isDisabled('#play'));
        assert.equal(await desktop.textContent('#fact'), '');
        assert.equal(desktop.url(), url);
    }
    for (const p of [a, b, desktop]) {
        assert.deepEqual(await p.context().cookies(), []);
        assert.equal(await p.evaluate(() => sessionStorage.length + localStorage.length), 0);
    }
    assert.deepEqual(errors, []);
    t.diagnostic('Replay, hash updates, reload, malformed links and stale share rejection passed. No extra requests, cookies or storage.');
});
