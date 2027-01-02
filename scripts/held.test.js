'use strict';

// Run against a local build with Chrome or BROWSER=webkit. No requests leave localhost.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { answers, deal } = require('../astro/src/lib/extreme-diff.mjs');
const { addUp } = require('../lib/extreme-record.mjs');
const { showcase } = require('../lib/player-profile');
const { utcDay } = require('../lib/game-day.mjs');
const { fightersOf } = require('../lib/extreme-replay.mjs');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const { LEFT } = require('./page-errors');
const { fontsReady } = require('./page-ready');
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
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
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
const photo = async (page, name) => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `held-${name}.png`) });
};
// The plaque, the animal on it, the card and what comes after the card.
const rects = page => page.evaluate(() => {
    const plate = document.querySelector('[data-held-plate]');
    const card = plate.closest('.cb-frame');
    return [plate, card.querySelector('.podium img'), card, card.nextElementSibling].map(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y + scrollY, width, height];
    });
});

const LONG = 'TheRealPowerscaler99';
for (const [width, height] of [[320, 568], [390, 664], [390, 844], [844, 390], [768, 1024], [1366, 650], [1366, 768]]) {
    test('the animal stands on its plaque, and no answer moves anything, at ' + width + ' by ' + height, enabled, async t => {
        let gate;
        const page = await visit(t, width, height, params => {
            if (params.get('animal') !== 'ostrich') return null;
            return gate.promise;
        });
        for (const [name, answer, words] of [
            ['held', { month, holder }, ['Held by rhino_szn · 3 HP', 'Take it']],
            ['long', { month, holder: { ...holder, username: LONG, hp: 15 } }, ['Held by ' + LONG + ' · 15 HP', 'Take it']],
            ['yours', { month, holder: { ...holder, you: true } }, TAKE ? ['Yours · 3 HP', 'Dare a friend'] : ['Held by rhino_szn · 3 HP', 'Yours']],
            ['free', { month, holder: null }, ['Nobody holds it yet', 'Take it']],
            ['silent', null, ['It can carry your name', 'Take it']]
        ]) {
            gate = Promise.withResolvers();
            const response = page.waitForResponse(r => r.url().includes('action=held'));
            await page.goto(origin + '/stats/ostrich', { waitUntil: 'domcontentloaded' });
            const plate = page.locator('[data-held-plate][data-nosnippet]');
            const play = plate.locator('[data-held-play]');
            await plate.waitFor();
            // With its own font the power takes one line instead of two, and the animal above the plaque is taller. Once Safari’s engine
            // had the font and kept the old two lines until the answer came, so the page is laid out afresh until the one line stands.
            await page.waitForLoadState('load');
            await fontsReady(page);
            await page.waitForFunction(() => {
                if (innerWidth > 760 || document.querySelector('.cb-power').offsetHeight < 40) return true;
                const root = document.documentElement;
                root.style.fontSize = '17px';
                root.getBoundingClientRect();
                root.style.fontSize = '';
                return false;
            });
            await page.waitForFunction(() => document.querySelector('.cb-frame .podium img').complete);
            // Once more with the picture in place: Safari's engine kept the animal as small as the two lines had made it.
            await page.evaluate(() => { const root = document.documentElement; root.style.fontSize = '17px'; root.getBoundingClientRect(); root.style.fontSize = ''; root.getBoundingClientRect(); });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            // And it may go on growing for a moment: "before" is only what stands still.
            for (let last = '', same = 0, tries = 0; same < 3 && tries < 40; tries += 1) {
                const now = JSON.stringify(await rects(page));
                same = now === last ? same + 1 : 0;
                last = now;
                await page.evaluate(() => { const root = document.documentElement; root.style.fontSize = '17px'; root.getBoundingClientRect(); root.style.fontSize = ''; root.getBoundingClientRect(); });
                await page.waitForTimeout(60);
            }
            const before = await rects(page);
            const said = () => play.evaluate(a => [...a.children].map(part => part.textContent.replace('›', '').replace(/\s+/g, ' ').trim()));
            assert.deepEqual(await said(), ['It can carry your name', 'Take it'], 'it claims nothing before the answer');
            gate.resolve(answer);
            await response;
            if (answer) await page.waitForFunction(() => document.querySelector('[data-held-play]').firstElementChild.textContent !== 'It can carry your name');
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            assert.deepEqual(await said(), words);
            assert.deepEqual(await rects(page), before, 'nothing moves');
            assert.ok(await fits(page));
            assert.equal(await play.getAttribute('href'), TAKE ? '/extreme-diff#take-ostrich' : '/extreme-diff');
            assert.match(await play.getAttribute('title'), { held: /^Held by rhino_szn in January, won with 3 HP left/, long: /with 15 HP left/, yours: /^Yours in January/, free: /carries your name/, silent: /can carry your name/ }[name]);
            const look = await plate.evaluate(el => {
                const box = part => part.getBoundingClientRect(), field = box(el.closest('.cb-field')), link = box(el.querySelector('a'));
                const [who, take] = [...el.querySelector('a').children].map(box), animal = box(el.closest('.cb-field').querySelector('.podium img')), player = el.querySelector('b');
                return { tall: link.height, inside: link.left >= field.left && link.right <= field.right && link.bottom <= field.bottom, line: who.right <= take.left && take.right <= link.right && who.height < 34,
                    feet: Math.round(link.bottom - animal.bottom), animal: Math.round(animal.height), cut: player && player.scrollWidth > player.clientWidth };
            });
            assert.ok(look.tall >= 44 && look.inside && look.line, JSON.stringify(look));
            assert.ok(look.feet >= 30 && look.animal >= 56, 'the whole animal is above the metal: ' + JSON.stringify(look));
            if (name === 'held') assert.equal(look.cut, false, 'an ordinary name fits');
            await photo(page, [name, width, height].join('-'));
            if (name === 'yours' && TAKE) {
                await page.evaluate(() => {
                    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
                    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async words => { window.copied = words; } }, configurable: true });
                });
                await play.click();
                await page.locator('.toast.show').waitFor();
                assert.equal(await page.evaluate(() => window.copied), 'i hold the Ostrich on animal battle stats with 3 HP left. take it from me\nhttps://animalbattlestats.com/take/ostrich');
                assert.equal(new URL(page.url()).pathname, '/stats/ostrich');
                assert.deepEqual(await rects(page), before, 'the dare moves nothing either');
            }
            if (name === 'held') {
                await play.focus();
                assert.ok(await play.evaluate(a => a === document.activeElement));
            }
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
    await line.scrollIntoViewIfNeeded();
    await photo(page, 'finish-' + (member ? 'member' : 'guest'));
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

// How many animals can carry a name: the first 347 and, since January 2, 2027, the ones that came later.
const everybody = async box => Number(await box.getAttribute('data-total')) + Number(await box.getAttribute('data-extra'));

for (const width of [320, 390, 768, 1366]) test('six well-known animals nobody holds, under the list and in an empty month, at ' + width, enabled, async t => {
    const rows = [{ username: LONG, profileUrl: '/profile/' + LONG, count: 2, animals: ['bengal-tiger', 'gorilla'], rank: 1 }];
    let table = { month, rows, count: 2, taken: ['bengal-tiger', 'gorilla'] };
    const page = await visit(t, width, 800, () => table);
    await page.goto(origin + '/community#held');
    const box = page.locator('[data-mid="held"]');
    const free = box.locator('.still-free');
    await free.waitFor();
    const total = await everybody(box);
    const look = () => free.evaluate(el => ({
        title: el.querySelector('h3').textContent,
        links: [...el.querySelectorAll('a')].map(a => a.getAttribute('href')),
        columns: new Set([...el.querySelectorAll('li')].map(li => Math.round(li.getBoundingClientRect().left))).size,
        tall: [...el.querySelectorAll('.btn')].every(b => b.getBoundingClientRect().height >= 44 && b.scrollWidth <= b.clientWidth && /^take it$/i.test(b.innerText.trim())),
        small: [...el.querySelectorAll('h3, span, .btn')].filter(part => parseFloat(getComputedStyle(part).fontSize) < 13).length,
        below: [...el.parentElement.children].slice(0, [...el.parentElement.children].indexOf(el)).every(one => one.getBoundingClientRect().bottom <= el.getBoundingClientRect().top)
    }));
    const to = slugs => slugs.map(slug => TAKE ? '/extreme-diff#take-' + slug : '/extreme-diff');
    const columns = width < 700 ? 2 : 3;
    assert.deepEqual(await look(), { title: (total - 2) + ' animals are still free', columns, tall: true, small: 0, below: true,
        links: to(['african-lion', 'polar-bear', 'gray-wolf', 'king-cobra', 'komodo-dragon', 'bald-eagle']) });
    assert.equal(await box.getByText('Nobody holds an animal yet').isVisible(), false);
    assert.ok(await fits(page));
    await photo(page, 'free-' + width);
    table = { month, rows: [], count: 0, taken: [] };
    await page.reload();
    await box.getByText('Nobody holds an animal yet this month.').waitFor();
    assert.deepEqual(await look(), { title: total + ' animals are still free', columns, tall: true, small: 0, below: true,
        links: to(['bengal-tiger', 'african-lion', 'gorilla', 'polar-bear', 'gray-wolf', 'king-cobra']) });
    assert.ok(await fits(page));
    await photo(page, 'free-empty-' + width);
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
    assert.ok((await box.innerText()).includes((await everybody(box) - table.count) + ' animals are still free'));
    assert.ok(await fits(page));
    await photo(page, 'list');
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

for (const width of [320, 390]) test('a long name stays on one line in the list at ' + width, enabled, async t => {
    const names = ['mako', 'AverageOceanSunfish', 'TheAverageOceanSunfish24'];
    const rows = names.map((username, i) => ({ username, profileUrl: '/profile/' + username, count: 12 - i, animals: ['ostrich'], rank: i + 1 }));
    const page = await visit(t, width, 664, () => ({ month, rows, count: 33, taken: [] }));
    await page.goto(origin + '/community#held');
    await page.locator('.held-row').nth(2).waitFor();
    await fontsReady(page);
    const look = await page.locator('.held-row .pname b').evaluateAll(list => list.map(el => {
        const range = document.createRange(), cell = el.closest('.pname');
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()];
        return { lines: lines.length, inside: lines[0].right <= cell.getBoundingClientRect().right + .5, size: parseFloat(getComputedStyle(el).fontSize) };
    }));
    assert.equal(look.length, 3);
    assert.ok(look.every(({ lines, inside, size }) => lines === 1 && inside && size >= 9), JSON.stringify(look));
    assert.ok(await fits(page));
});
