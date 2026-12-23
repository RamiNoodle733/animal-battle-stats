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
    return { base, guest };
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
        assert.equal(await friend.locator('[data-vs] a[href^="/login"]:visible').count(), 0);
        await shot(friend, 'compare-result-' + names.split(' ')[0]);
        await friend.tap('[data-reply]');
        assert.equal((await sent(friend)).url, first.url + '&pick=b');
        await friend.close();
        t.diagnostic(names + ' · picked, played and shared as a guest');
    }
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
