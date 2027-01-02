'use strict';

// After npm run build, in Chromium and with BROWSER=webkit. Only the local site serves these visits.
const assert = require('node:assert/strict');
const { test: always, before, after } = require('node:test');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const { dayStart, deal, canFight, closest, SECONDS } = require('../astro/src/lib/extreme-diff.mjs');
const { saveKey } = require('../astro/src/lib/extreme-diff-day.mjs');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { WIN_KEEP } = require('../astro/src/lib/win-keep.mjs');
const { addUp } = require('../lib/extreme-record.mjs');
const { LEFT } = require('./page-errors');

const day = 10; // Sugar Glider, with a close win available in each of the seven fights.
const noon = dayStart(day) + 12 * 3600000;
const rounds = deal(day, pools);
const field = '#home-animal';
const fight = '[data-home-first] button';
const options = '#home-options li';
const stage = '[data-daily-game]';
const game = '/extreme-diff';
const phone = [390, 664];
const safari = process.env.BROWSER === 'webkit';
let server, origin, browser, roster;
// TYPE_HERE in index.astro can take the field off the tile.
const typeHere = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8').includes('data-home-first');
const test = typeHere ? always : always.skip;

before(async () => {
    roster = JSON.parse(fs.readFileSync(path.join(__dirname, '../dist/data/animals-lite.json'), 'utf8'));
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = safari ? await webkit.launch() : await chromium.launch({
        channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined)
    });
});
after(async () => { await browser?.close(); server?.close(); });

async function visit(t, [width, height] = phone, { motion = 'reduce', js = true, keep, guess } = {}) {
    const touch = width < 900;
    const context = await browser.newContext({
        viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: motion,
        javaScriptEnabled: js, serviceWorkers: 'block', timezoneId: 'UTC', locale: 'en-US'
    });
    t.after(() => context.close());
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(safari ? 30000 : 15000); // (the first page of a fresh Safari engine can take half a minute)
    page.requests = [];
    page.on('request', req => page.requests.push(new URL(req.url()).pathname));
    const errors = [];
    page.on('pageerror', error => {
        if (!LEFT.test(error.message)) errors.push(error.message);
    });
    t.after(() => assert.deepEqual(errors, []));
    if (js) {
        await page.clock.install({ time: noon });
        await page.addInitScript(({ key, day, keep, guess }) => {
            if (keep && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(keep));
            if (guess) localStorage.setItem('abs-next-' + day, JSON.stringify({ guess }));
            window.shift = 0;
            if (PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) {
                new PerformanceObserver(entries => {
                    for (const entry of entries.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value;
                }).observe({ type: 'layout-shift', buffered: true });
            }
            if (location.pathname !== '/extreme-diff') return;
            window.flashes = [];
            function frame() {
                for (const selector of ['.xd-intro', '[data-pick]', '[data-clock]']) {
                    const node = document.querySelector(selector);
                    if (node?.getClientRects().length && getComputedStyle(node).visibility === 'visible') window.flashes.push(selector);
                }
                if (!document.querySelector('[data-phase="verdict"]')) requestAnimationFrame(frame);
            }
            if (location.hash.startsWith('#home-')) requestAnimationFrame(frame);
            window.finishedSaves = 0;
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (name, value) {
                if (name === key && JSON.parse(value)?.picks?.length === 7) window.finishedSaves++;
                return set.call(this, name, value);
            };
        }, { key: saveKey(day), day, keep, guess });
    }
    await page.goto(origin + '/', { timeout: 40000 }); // the first page of a fresh Safari on a busy machine
    if (js) {
        await page.locator(stage + '[data-day="' + day + '"]').waitFor();
        await page.evaluate(() => document.fonts.ready.then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))));
    }
    return page;
}

const phase = (page, name) => page.locator('[data-extreme][data-phase="' + name + '"]').waitFor();
const saved = (page, which = day) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey(which));
const slugOf = (page, side) => page.locator('[data-side="' + side + '"] [data-art]').getAttribute('data-slug');
const intro = page => page.locator('[data-screen="intro"] [data-play][data-awake]:enabled').waitFor();
const handoff = slug => '#home-' + day + '/' + rounds[0].slug + '/' + slug;
async function arriveLate(page, hash) {
    if (new URL(page.url()).pathname !== '/') await page.goto(origin + '/');
    await page.evaluate(value => sessionStorage.setItem('abs:home-fight', value), hash);
    await page.goto(origin + game + hash);
    await intro(page);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:home-fight')), null);
}
// The list stands still: no finger hits an animal while the page still scrolls to the tile.
const steady = item => item.evaluate(node => new Promise(done => {
    let last = null, same = 0;
    (function look() {
        const { top } = node.getBoundingClientRect();
        same = top === last ? same + 1 : 0;
        last = top;
        if (same > 4) done(); else requestAnimationFrame(look);
    })();
}));
async function shot(page, name) {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'home-' + name + (safari ? '-webkit' : '') + '.png') });
}
async function verdict(page, slug) {
    await phase(page, 'verdict');
    assert.equal(new URL(page.url()).pathname, game);
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:home-fight')), null);
    assert.deepEqual(await page.evaluate(() => window.flashes), [], 'no intro, question or clock before the first verdict');
    assert.equal(await slugOf(page, 'you'), slug);
    assert.equal(await slugOf(page, 'them'), rounds[0].slug);
    assert.deepEqual(await saved(page), { picks: [slug], startedAt: null });
    assert.equal(await page.locator('[data-clock]').isVisible(), false);
}

always('without the field the whole tile leads to the game', { skip: typeHere }, async t => {
    for (const size of [[320, 480], phone, [1366, 768]]) {
        const page = await visit(t, size);
        assert.equal(await page.locator('.dg-stage').getAttribute('href'), game);
        assert.ok(await page.locator('.dg-stage [data-dg-go]').isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
});

for (const size of [[320, 480], [360, 560], [375, 553], phone, [412, 780], [1366, 768], [664, 390]]) {
    test('home to first verdict at ' + size.join('x'), { timeout: safari ? 90000 : 60000 }, async t => {
        const [width, height] = size;
        const page = await visit(t, size, { motion: size === phone ? 'no-preference' : 'reduce' });
        assert.equal(await page.locator(stage).getAttribute('href'), game);
        assert.equal(await page.locator('[data-dg-ask]').textContent(), 'Who barely beats a Sugar Glider?');
        assert.equal(await page.getByRole('combobox', { name: 'Type an animal' }).isVisible(), true);
        // Nothing jumps on a phone (a thousandth is less than a pixel). A computer's other tiles settle by a hair when their font arrives; Google calls up to 0.1 good.
        const shift = await page.evaluate(() => window.shift);
        // On a computer the line above the menu takes three rows instead of two until its font is there (0.02 to 0.05).
        assert.ok(shift <= (width < 900 ? 0.001 : 0.06), 'the page jumped by ' + shift);
        assert.ok(!page.requests.some(file => /\/(home-first|fight-picker)\./.test(file)), 'search waits for focus');
        if (size === phone) {
            assert.ok((await page.locator(stage).boundingBox()).height <= 223);
            await shot(page, 'opener');
        }
        const input = page.locator(field);
        if (width < 900) await input.tap(); else await input.click();
        await input.fill('bear');
        await page.locator(options).nth(2).waitFor();
        await page.waitForFunction(() => document.querySelector('[data-daily-game]').getBoundingClientRect().top < 100);
        const boxes = await page.locator(field + ', ' + fight + ', ' + options + ':nth-child(-n+3), [data-dg-art] img').evaluateAll(nodes => nodes.map(node => {
            const { top, bottom, left, right } = node.getBoundingClientRect();
            const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
            return { top, bottom, left, right, visible: node.contains(hit), name: node.tagName };
        }));
        assert.equal(boxes.length, 6);
        for (const box of boxes) {
            assert.ok(box.visible && box.left >= -1 && box.right <= width + 1 && box.top >= -1 && box.bottom <= height * .52, JSON.stringify(box));
        }
        if (size === phone) await shot(page, 'typing');
        const second = page.locator(options).nth(1);
        const slug = await second.getAttribute('data-slug');
        assert.equal(await second.locator('img').getAttribute('src'), roster.find(row => row.s === slug).i);
        if (width === 1366) {
            await input.press('ArrowDown');
            assert.equal(await input.getAttribute('aria-activedescendant'), await second.getAttribute('id'));
            await input.press('Enter');
        } else await second.tap();
        if (size === phone) {
            await phase(page, 'fight');
            assert.deepEqual(await saved(page), { picks: [slug], startedAt: null });
        }
        await verdict(page, slug);
        await page.locator('[data-next]').click();
        await phase(page, 'pick');
        assert.equal(await slugOf(page, 'them'), rounds[1].slug);
        assert.equal(await page.locator('[data-clock]').isVisible(), true);
        assert.equal(await page.locator('[data-clock] b').textContent(), String(SECONDS));
    });
}

test('Fight starts the daily seven, with one score and one record of the animals won', { timeout: 90000 }, async t => {
    const page = await visit(t);
    const picks = [];
    let total = 0;
    for (const [index, { slug, arena }] of rounds.entries()) {
        const models = new Map(roster.filter(animal => canFight(animal, arena)).map(animal => [animal.s, toModel(animal)]));
        const [best] = closest(engine, models, slug, arena, picks);
        const name = roster.find(animal => animal.s === best.slug).n;
        if (!index) {
            await page.fill(field, name);
            await page.locator(fight).click(); // also covers a tap while the picker is downloading
            await verdict(page, best.slug);
            if (WIN_KEEP) assert.match(await page.locator('[data-fight-math]').textContent(), /finish the round to keep it/);
        } else {
            await phase(page, 'pick');
            assert.equal(await slugOf(page, 'them'), slug);
            await page.fill('[data-input]', name);
            await page.locator('[data-input]').press('Enter');
            await phase(page, 'verdict');
        }
        picks.push(best.slug);
        total += best.points;
        assert.deepEqual((await saved(page)).picks, picks);
        assert.equal(await page.locator('[data-score]').textContent(), String(total));
        await page.locator('[data-next]').click();
    }
    await phase(page, 'over');
    await page.waitForFunction(total => document.querySelector('[data-total]').textContent === String(total), total);
    assert.deepEqual(await saved(page), { picks, startedAt: null, score: total });
    assert.equal(await page.evaluate(() => window.finishedSaves), 1);
    const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('abs-rounds')));
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].o, rounds.map(round => round.slug));
    assert.deepEqual(rows[0].p, picks);
    assert.equal(rows[0].r, null);
    if (WIN_KEEP) assert.ok(addUp(rows).kept[picks[0]]);
    await page.goto(origin + '/');
    assert.equal(await page.locator(field).isVisible(), false);
    assert.match(await page.locator('[data-dg-ask]').textContent(), new RegExp('You got ' + total));
});

test('misses, disabled animals, spelling help and keyboard submit', async t => {
    const page = await visit(t, phone, { motion: 'no-preference' });
    const input = page.locator(field);
    await input.evaluate(node => {
        const animate = node.animate.bind(node);
        node.animate = (...args) => { node.dataset.shook = 'yes'; return animate(...args); };
    });
    await input.fill('zzzzqqzz');
    await input.press('Enter');
    await page.locator('#home-hint').filter({ hasText: 'No animal by that name. Try another.' }).waitFor();
    assert.equal(await input.getAttribute('data-shook'), 'yes');
    for (const [name, slug] of [['Sugar Glider', rounds[0].slug], ['Orca', 'orca']]) {
        await input.fill(name);
        const item = page.locator(options + '[data-slug="' + slug + '"][aria-disabled="true"]');
        await item.waitFor();
        await steady(item);
        await item.tap({ force: true }); // Playwright waits for what says aria-disabled, a finger doesn't
        await page.locator('#home-hint').filter({ hasText: /fighting|on land/ }).waitFor();
        assert.equal(page.url(), origin + '/');
        assert.equal(await saved(page), null);
    }
    await input.fill('gorila');
    await page.locator(options + '[data-slug="gorilla"][aria-selected="true"]').waitFor();
    await input.press('Enter');
    await verdict(page, 'gorilla');
});

test('a copied link, a mismatched opponent and an ineligible animal cannot make a daily pick', async t => {
    const page = await visit(t);
    await page.goto(origin + game + handoff('gorilla'));
    await intro(page);
    await arriveLate(page, handoff('gorilla').replace(rounds[0].slug, 'leopard'));
    await arriveLate(page, handoff(rounds[0].slug));
    await arriveLate(page, handoff('orca'));
    assert.equal(await saved(page), null);
});

test('reload, Back and another tab cannot replay or replace the first pick', async t => {
    const page = await visit(t);
    await page.fill(field, 'gorilla');
    await page.locator(options + '[data-slug="gorilla"]').click();
    await verdict(page, 'gorilla');
    const second = await page.context().newPage();
    await second.clock.install({ time: noon });
    await second.goto(origin + '/');
    assert.equal(await second.locator(field).isVisible(), false);
    await arriveLate(second, handoff('leopard'));
    assert.match(await second.locator('[data-play-text]').textContent(), /fight 2/i);
    await second.close();
    await page.reload();
    await intro(page);
    assert.match(await page.locator('[data-play-text]').textContent(), /fight 2/i);
    await page.goBack();
    await page.locator('[data-dg-go]').filter({ hasText: 'Keep going' }).waitFor();
    assert.equal(await page.locator(field).isVisible(), false);
    await page.locator('[data-dg-go]').click();
    await intro(page);
    await page.locator('[data-play]').click();
    await phase(page, 'pick');
    assert.equal(await slugOf(page, 'them'), rounds[1].slug);
    assert.deepEqual((await saved(page)).picks, ['gorilla']);
});

test('an existing clock and a locked guess each keep the old tile', async t => {
    const timed = await visit(t, phone, { keep: { picks: [], startedAt: noon } });
    assert.equal(await timed.locator(field).isVisible(), false);
    const locked = await visit(t, phone, { guess: 'leopard' });
    await locked.locator('[data-dg-go]').filter({ hasText: 'Look' }).waitFor();
    assert.equal(await locked.locator(field).isVisible(), false);
    assert.equal(await locked.locator('[data-dg-art]').isVisible(), false);
});

test('midnight between the pages discards the old pick', async t => {
    const page = await visit(t);
    await page.fill(field, 'gorilla');
    await page.locator(options + '[data-slug="gorilla"]').waitFor();
    await page.clock.setFixedTime(dayStart(day + 1) + 1000);
    await page.locator(fight).click();
    await intro(page);
    await arriveLate(page, handoff('gorilla'));
    assert.equal(await saved(page), null);
    assert.equal(await saved(page, day + 1), null);
    assert.equal(new URL(page.url()).hash, '');
});

test('the logo, opponent and empty Fight still open the explanation', async t => {
    const page = await visit(t);
    for (const target of ['.dg-logo', '[data-dg-art] img', fight]) {
        await page.locator(target).tap();
        await intro(page);
        assert.equal(await saved(page), null);
        await page.goBack();
    }
});

test('without scripts the form goes to the game without sending the words', async t => {
    const page = await visit(t, phone, { js: false });
    await page.fill(field, 'gorilla');
    await page.locator(fight).click();
    await page.waitForURL(url => url.pathname === game);
    assert.equal(new URL(page.url()).search, '');
    assert.equal(await page.locator('.xd-intro').isVisible(), true);
});
