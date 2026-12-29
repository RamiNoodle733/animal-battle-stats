'use strict';

// After npm run build, run node --test scripts/six-orcas.test.js.
// ABS_ORCA_PROOF optionally saves the playable offline file, screenshots and split table.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { loadImage } = require('@napi-rs/canvas');
const pagesOnly = require('./pages-only');
const { toModel } = require('../astro/src/scripts/fighter.js');
const model = require('../js/battle-engine');
const roster = require('../dist/data/animals-lite.json');
const { LEFT } = require('./page-errors');
const [orca, ...whales] = ['orca', 'sperm-whale', 'humpback-whale', 'fin-whale']
    .map(slug => toModel(roster.find(animal => animal.s === slug)));
const proof = process.env.ABS_ORCA_PROOF;
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 93 });
const step = (p, i, n = 1) => p.locator('[data-step="' + n + '"]').nth(i);
const counts = p => p.locator('.count b').evaluateAll(nodes => nodes.map(node => Number(node.textContent)));

async function checkStart(p) {
    await p.evaluate(() => document.fonts.ready);
    assert.deepEqual(await counts(p), [1, 1, 1]);
    assert.equal(await p.textContent('#status'), '3 orcas left');
    assert.equal(await p.locator('.outcome:visible').count(), 0);
    assert.equal(await p.locator('[data-step="-1"]:disabled').count(), 3);
    assert.ok(await p.isDisabled('#play'));
    assert.doesNotMatch(await p.innerText('body'), /%|you won/i);
    assert.deepEqual(await p.locator('h3').allTextContents(), whales.map(w => w.name));
    assert.ok(await p.evaluate(() => Array.from(document.images).every(img => img.naturalWidth > 0)));
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('#play').getBoundingClientRect().bottom <= innerHeight));
}

async function fight(p, split) {
    assert.deepEqual(await counts(p), split);
    assert.equal(await p.locator('[data-step="1"]:disabled').count(), 3);
    assert.equal(await p.textContent('#status'), 'All 6 assigned');
    await p.tap('#play');
    // Use Compare's browser-side models independently of the static puzzle's build-time catalogue.
    const expected = split.map((n, i) => {
        const { probability, margin } = model.compareGroups(orca, whales[i], n, 1, { arena: 'neutral' });
        return { outcome: model.outcome(probability), chance: model.percent(margin) };
    });
    const wins = expected.filter(r => r.outcome === 'left').length;
    assert.equal(await p.textContent('#status'), wins === 3 ? 'You won all three!' : 'You won ' + wins + ' of 3');
    assert.deepEqual(await p.locator('.outcome strong').allTextContents(),
        expected.map(r => ({ left: 'Win', right: 'Loss', draw: 'Draw' })[r.outcome]));
    assert.deepEqual(await p.locator('.outcome span').allTextContents(),
        expected.map((r, i) => split[i] + (split[i] === 1 ? ' orca' : ' orcas') + ' · ' + r.chance + '%'));
    assert.equal(await p.locator('.controls:visible').count(), 0);
    return { split, wins, expected };
}

test('Six Orcas matches Compare for all ten splits, shares a fresh game and works offline', async t => {
    if (proof) fs.mkdirSync(proof, { recursive: true });
    const server = http.createServer(pagesOnly);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const url = 'http://127.0.0.1:' + server.address().port + '/six-orcas';
    const card = await fetch(url + '.jpg');
    assert.equal(card.status, 200);
    assert.match(card.headers.get('content-type'), /image\/jpeg/);
    const image = await loadImage(Buffer.from(await card.arrayBuffer()));
    assert.deepEqual([image.width, image.height], [1200, 630]);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const errors = [];
    async function guest(offline = false) {
        const p = await browser.newPage(offline ? { offline, viewport: { width: 1280, height: 800 } } :
            { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        p.setDefaultTimeout(4000);
        p.on('pageerror', e => { if (!LEFT.test(e.message)) errors.push(e.message); });
        await p.route('**/*', route => {
            const req = route.request();
            if (req.isNavigationRequest() && (offline ? req.url().startsWith('file:') : req.url().split('?')[0] === url)) return route.continue();
            errors.push(req.url().slice(0, 100));
            return route.abort();
        });
        await p.addInitScript(() => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async str => { window.copied = str; } } });
        });
        return p;
    }

    const phone = await guest();
    await phone.goto(url + '?source=test#private');
    await checkStart(phone);
    assert.match(await phone.locator('meta[name=robots]').getAttribute('content'), /noindex/);
    assert.equal(await phone.locator('meta[property="og:image"]').getAttribute('content'), 'https://animalbattlestats.com/six-orcas.jpg');
    await shot(phone, 'phone');
    const table = [];
    for (let a = 1; a <= 4; a++) {
        for (let b = 1; b < 6 - a; b++) {
            const split = [a, b, 6 - a - b];
            await phone.reload();
            for (const [i, n] of split.entries()) {
                for (let j = 1; j < n; j++) await step(phone, i).tap();
            }
            table.push(await fight(phone, split));
        }
    }
    assert.equal(table.length, 10);
    assert.deepEqual(table.filter(s => s.wins === 3).map(s => s.split), [[3, 2, 1]]);
    if (proof) fs.writeFileSync(path.join(proof, 'checks.json'), JSON.stringify(table, null, 2));
    t.diagnostic('All 30 fight results and percentages matched neutral Compare. Exactly one split swept the board.');
    await phone.tap('#share');
    const copied = await phone.evaluate(() => window.copied);
    assert.equal(copied, url);
    await phone.close();

    const friend = await guest();
    await friend.goto(copied);
    await checkStart(friend);
    await friend.setViewportSize({ width: 320, height: 568 });
    await checkStart(friend);
    await shot(friend, 'small');
    for (const i of [0, 1, 2]) await step(friend, i).tap();
    await fight(friend, [2, 2, 2]);
    await shot(friend, 'result');
    await friend.tap('#play');
    assert.deepEqual(await counts(friend), [2, 2, 2]);
    await step(friend, 2, -1).tap();
    assert.ok(await friend.isDisabled('#play'));
    assert.equal(await friend.textContent('#status'), '1 orca left');
    await step(friend, 0).tap();
    await friend.setViewportSize({ width: 390, height: 844 });
    await fight(friend, [3, 2, 1]);
    await shot(friend, 'solved');
    await friend.evaluate(() => Object.defineProperty(navigator, 'share', { value: async data => { window.sent = data; } }));
    await friend.tap('#share');
    const sent = await friend.evaluate(() => window.sent);
    assert.equal(sent.url, url);
    assert.doesNotMatch(sent.title + sent.text, /%|\d|won|loss/i);
    await friend.close();
    t.diagnostic('Two clean touch guests, 390 and 320 px. Clipboard and native share mocks sent only the fresh puzzle. Retry retained the split.');

    const desktop = await guest(true);
    const built = path.resolve(__dirname, '../dist/six-orcas.html');
    const file = proof ? path.join(proof, 'Six Orcas.html') : built;
    if (proof) fs.copyFileSync(built, file);
    await desktop.goto(pathToFileURL(file).href);
    await checkStart(desktop);
    const key = k => desktop.keyboard.press(k);
    await key('Tab');
    assert.ok(await step(desktop, 0).evaluate(el => el === document.activeElement));
    for (const k of ['Enter', 'Space', 'Tab', 'Enter', 'Space']) await key(k);
    assert.equal(await desktop.textContent('#status'), 'You won all three!');
    assert.equal(await desktop.locator('a[href="/games"]').isVisible(), false, 'no broken navigation in the offline file');
    await desktop.focus('#play');
    await key('Enter');
    assert.deepEqual(await counts(desktop), [3, 2, 1]);
    await desktop.focus('#play');
    await key('Enter');
    await desktop.focus('#share');
    await key('Space');
    await checkStart(desktop);
    assert.deepEqual(errors, []);
    t.diagnostic('Offline HTML, keyboard-only play, adjust and pass to a friend passed. No external requests or page errors.');
});
