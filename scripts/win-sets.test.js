'use strict';

// Run after a local site build. All player data is synthetic and network
// requests stay on the local server, including both sizes of arena artwork.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium, webkit } = require('playwright');
const { SETS, setsDone, WIN_KEEP } = require('../astro/src/lib/win-keep.mjs');
const { collectionState } = require('../lib/collection');
const { showcase } = require('../lib/player-profile');
const { economyForUser } = require('../lib/rewards');
const { addUp } = require('../lib/extreme-record.mjs');
const { LEFT } = require('./page-errors');

const bears = SETS[0].animals;
const cats = SETS[1].animals;
const cards = slugs => Object.fromEntries(slugs.map((slug, i) => [slug, [i % 3 === 0 ? 1 : i % 3 === 1 ? 3 : 12, 4]]));
const guestRound = { d: 4, r: null, p: bears.slice(0, 2), o: ['elk', 'emu'], g: 'eexxxxx', h: [1, 3], s: 200 };
let server, origin, browser;
before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, width, height, { guest = false, rows = [], kept = {} } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 760, hasTouch: width < 760,
        timezoneId: 'UTC', locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    const choices = [];
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    await page.addInitScript(saved => {
        localStorage.setItem('abs-rounds-import', 'done');
        if (!localStorage.getItem('abs-rounds')) localStorage.setItem('abs-rounds', JSON.stringify(saved));
    }, rows);
    const sets = setsDone(kept);
    const eco = { starter: 'african-lion', cards: { orca: { from: 'daily', at: 1 } }, extreme: { sets } };
    const account = { id: 'collector', username: 'Collector', displayName: 'Collector', profileAnimal: 'Bengal Tiger',
        level: 1, xp: 0, xpToNext: 500, ...showcase(eco, { own: true, kept }), set: sets.at(-1) };
    account.economy = { extreme: account.extreme, ready: 0, gold: sets.includes('bears') };
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = url.searchParams.get('action');
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (['collection', 'profile', 'hub', 'record', 'place'].includes(action) && request.headers()['x-clock'] === undefined) errors.push('Missing clock on ' + action);
        switch (action) {
            case 'me': return ok({ user: guest ? null : account });
            case 'providers': return ok({});
            case 'collection': return ok({ ...collectionState(eco, Date.now(), kept), username: account.username, player: account.displayName, wallet: 1000 });
            case 'profile':
            case 'user': return ok({ user: account });
            case 'record': return ok({ ...addUp([]), kept });
            case 'hub': return ok(economyForUser({ ...account, economy: eco }, Date.now(), kept));
            case 'place': {
                const { slug } = request.postDataJSON();
                choices.push(slug);
                account.economy.place = eco.place = slug;
                return ok({ place: slug });
            }
            default: return route.fulfill({ status: 503, json: { success: false } });
        }
    });
    const go = async path => {
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        if (path.startsWith('/collection')) await page.locator('[data-col][data-state="ready"]').waitFor();
        await page.evaluate(() => document.fonts.ready);
    };
    const fits = async () => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal page scroll');
        for (const link of await page.locator('[data-win-card]:visible, [data-win-sets] summary:visible').all()) {
            const rect = await link.boundingBox();
            assert.ok(rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width + 1);
        }
    };
    return { page, go, fits, choices };
}

for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) {
    test('device wins, first screen and keyboard at ' + width, async t => {
        const { page, go, fits } = await visit(t, width, height, { guest: true, rows: [guestRound] });
        await go('/collection#bears');
        if (!WIN_KEEP) {
            assert.equal(await page.locator('[data-win-sets], [data-win-rim], [data-col-more]').count(), 0);
            return;
        }
        assert.equal(await page.locator('[data-col-count]').textContent(), '2');
        assert.equal(await page.locator('#bears strong').innerText(), 'Bears 2 of 5');
        assert.equal(await page.locator('#bears [data-win-rim]').count(), 2);
        assert.equal(await page.locator('#bears a:not([data-win-rim])').count(), 3);
        assert.ok(await page.locator('[data-win-device]').isVisible());
        assert.ok((await page.locator('[data-binder] .slot-card').first().boundingBox()).y < height - 60);
        await fits();
        await page.locator('[data-show="need"]').click();
        await page.locator('[data-win-card="grizzly-bear"]').press('Enter');
        const slot = page.locator('[data-slug="grizzly-bear"]');
        assert.ok(await slot.locator('.slot-card[data-win-rim="silver"]:focus').count());
        assert.equal(await slot.locator('.win-hp').textContent(), 'won with 3 HP left');
        assert.equal(await page.locator('[data-get]:visible').count(), 0);
        await go('/collection?u=Collector#bears');
        assert.equal(await page.locator('[data-col-count]').textContent(), '1');
        assert.equal(await page.locator('[data-win-rim], [data-get]:visible').count(), 0);
        assert.match(await page.locator('[data-win-card="polar-bear"]').getAttribute('href'), /u=Collector&animal=polar-bear/);
    });

    test('finished bears, shop and profile at ' + width, { skip: !WIN_KEEP }, async t => {
        const { page, go, fits, choices } = await visit(t, width, height, { kept: cards([...bears, 'leopard']) });
        await go('/collection#big-cats');
        assert.equal(await page.locator('#bears').getAttribute('open'), null);
        assert.match(await page.locator('#big-cats strong').textContent(), /1 of 8/);
        assert.equal(await page.locator('#big-cats a:visible').count(), 8);
        assert.ok(await page.locator('[data-slug="leopard"] [data-get]').isHidden());
        assert.equal(await page.locator('[data-slug="orca"] [data-win-rim]').count(), 0);
        await fits();
        await go('/rewards#shop');
        await page.locator('[data-gold-place] button:visible').click();
        await page.locator('[data-try] [data-ground="gold"]').waitFor();
        assert.deepEqual(choices, ['gold']);
        await go('/profile');
        await page.locator('[data-p-name] img[alt="All five bears"]').waitFor();
        await page.locator('[data-win-card]').last().waitFor();
        assert.equal(await page.locator('[data-win-card]:visible').count(), 13);
        assert.equal(await page.locator('[data-p-cards-n]').textContent(), '7');
        assert.equal(await page.locator('[data-place="gold"]').getAttribute('aria-pressed'), 'true');
        await fits();
    });
}

test('old rounds count: said once, until the next round starts', { skip: !WIN_KEEP }, async t => {
    const { page, go } = await visit(t, 320, 568, { guest: true, rows: [guestRound] });
    await go('/extreme-diff');
    const goal = page.locator('[data-goal]');
    await page.waitForFunction(() => /2 animals are already yours/.test(document.querySelector('[data-goal]').innerText));
    assert.equal(await goal.getAttribute('href'), '/collection');
    const play = await page.locator('[data-play]').boundingBox();
    assert.ok(play.y + play.height <= 505, 'the button stays above the bottom bar');
    await page.locator('[data-play]').click();
    await page.locator('[data-extreme][data-phase="pick"]').waitFor();
    await go('/extreme-diff');
    await page.waitForFunction(() => /Bears 2 of 5/.test(document.querySelector('[data-goal]')?.innerText) || document.querySelector('[data-extreme]')?.dataset.phase === 'pick');
    assert.ok(!/already yours/.test(await goal.innerText().catch(() => '')));
});

test('a guest starts with the original first card and gold cannot be bought', { skip: !WIN_KEEP }, async t => {
    const { page, go } = await visit(t, 390, 844, { guest: true });
    await go('/collection');
    assert.ok(await page.locator('[data-col-first]').isVisible());
    assert.ok(await page.locator('[data-win-device]').isHidden());
    assert.match(await page.locator('.col-how li:first-child').textContent(), /Win barely:/);
    await go('/rewards#shop');
    await page.locator('[data-gold-place] a[href="/collection#bears"]').waitFor();
    assert.equal(await page.locator('[data-gold-place] [data-buy], [data-gold-place] button:visible').count(), 0);
});

test('the tiger replaces the bear and the profile links to the right binder', { skip: !WIN_KEEP }, async t => {
    const { page, go } = await visit(t, 320, 568, { guest: true, kept: cards([...bears, ...cats]) });
    await go('/profile/Collector');
    await page.locator('[data-p-name] img[title="All eight big cats"]').waitFor();
    assert.equal(await page.locator('[data-p-name] img').count(), 1);
    await page.locator('[data-win-card="leopard"]').click();
    await page.locator('[data-col][data-state="ready"] .slot[data-slug="leopard"]:visible').waitFor();
    assert.equal(await page.locator('.slot:visible').count(), 1);
    assert.equal(new URL(page.url()).searchParams.get('u'), 'Collector');
});

// These two exercise the game's dynamic import as well as the module itself.
// Run after the game builder has connected the saved/device wins.
for (const [width, height] of [[390, 844], [1366, 768]]) {
    test('only a complete set loads gold at ' + width, async t => {
        const { page, go } = await visit(t, width, height, { guest: true, rows: [guestRound] });
        const gold = new Set();
        page.on('request', request => {
            const { pathname } = new URL(request.url());
            if (pathname.includes('/images/games/extreme-diff/gold-')) gold.add(pathname);
        });
        await go('/extreme-diff');
        await page.waitForLoadState('load');
        assert.equal(gold.size, 0);
        assert.equal(await page.locator('[data-stage][data-gold]').count(), 0);
        if (!WIN_KEEP) return;
        const round = { d: 5, r: 42, p: [...bears, 'emu', 'elk'], o: Array(7).fill('moose'),
            g: 'eeeeexx', h: [1, 2, 3, 4, 5, 0, 0], x: 5, s: 500 };
        await page.evaluate(saved => localStorage.setItem('abs-rounds', JSON.stringify([saved])), round);
        await go('/extreme-diff');
        await page.locator('[data-play]:enabled').click();
        const stage = page.locator('[data-stage][data-gold]');
        await stage.waitFor({ state: 'attached' });
        for (const arena of ['land', 'water']) {
            const picture = stage.locator('.xd-' + arena);
            const base = '/images/games/extreme-diff/gold-' + arena;
            assert.equal(await picture.locator('source').getAttribute('srcset'), base + '-800.webp');
            assert.equal(await picture.locator('img').getAttribute('src'), base + '.webp');
            assert.ok(gold.has(base + (width < 760 ? '-800' : '') + '.webp'));
        }
    });
}

test('a guest on a phone gets the three free cards first, and the bears first when they came for them', { skip: !WIN_KEEP }, async t => {
    const { page, go, fits } = await visit(t, 390, 844, { guest: true });
    const top = selector => page.locator(selector).evaluate(node => node.getBoundingClientRect().top);
    await go('/collection#bears');
    const bearsAt = await top('#bears');
    assert.ok(bearsAt >= 0 && bearsAt < 160 && bearsAt < await top('[data-col-first]'), String(bearsAt));
    await fits();
    await go('/whats-new');
    await go('/collection');
    assert.ok(await top('[data-col-first]') < await top('[data-win-sets]'));
    await fits();
});
