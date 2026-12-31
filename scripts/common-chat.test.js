'use strict';

// After npm run build. SITE=http://127.0.0.1:8799 also plays a real room against the rooms worker.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const boards = require('../data/boards.json');
const { question } = require('../astro/src/lib/common-chat.mjs');

const safari = process.env.BROWSER === 'webkit';
let browser, server, origin;
before(async () => {
    origin = process.env.SITE || process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });
const host = '[data-common-chat]';
const at = (page, key) => page.locator(`${host} [data-${key}]`).first();
const press = (page, key) => at(page, key).evaluate((button) => button.click());
const phase = (page, name) => page.locator(`${host}[data-phase="${name}"]`).waitFor({ state: 'attached' });
const says = (page, selector, words) => page.waitForFunction(([selector, words]) =>
    document.querySelector(selector)?.textContent.includes(words), [selector, words], { polling: 50 });
const board = async (page) => {
    const ask = await at(page, 'ask').textContent();
    const id = Object.keys(boards).find((id) => question(id, boards[id]) === ask);
    assert.ok(id, ask);
    return boards[id];
};
const shot = async (page, label) => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `common-chat-${label}-${safari ? 'webkit' : 'chrome'}.png`) });
};
async function open(t, width, height, url = '/common-spawn/chat', early = false) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) errors.push(error.message); });
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    // Pause before navigation. Network, font loading and room acknowledgements are always awaited separately.
    await page.clock.install({ time: new Date('2026-12-27T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-27T12:00:05Z'));
    if (early) {
        // Fixed dealer: stripes first. Test the inline queue before any module can run.
        await page.addInitScript(() => { Math.random = () => 12 / 27; });
        let release;
        const held = new Promise((resolve) => { release = resolve; });
        await page.route(/\.m?js(\?|$)/, async (route) => { await held; await route.continue(); });
        const loaded = page.goto(origin + url);
        try {
            await page.waitForFunction(() => window.commonChat, undefined, { polling: 50 });
            await page.evaluate(() => window.rareChat('Early', 'zebra'));
        } finally { release(); }
        await loaded;
    } else await page.goto(origin + url);
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(10); // Base.astro keeps every tap until a timer of its own says that the scripts are there.
    return page;
}
async function until(page, name) {
    for (let i = 0; i < 150; i++) {
        if (await page.locator(host).getAttribute('data-phase') === name) return;
        await page.clock.runFor(1000);
    }
    assert.fail('Never reached ' + name);
}

async function fits(page, safe = false) {
    const issues = await page.evaluate((safe) => {
        const view = document.querySelector('[data-common-chat] [data-view]:not([hidden])');
        const errors = [];
        for (const node of [view, ...view.querySelectorAll('*')]) {
            const box = node.getBoundingClientRect();
            if (!box.width || !box.height) continue;
            const [x, y, end] = safe ? [.13, .14, .61] : [0, 0, 1];
            const label = node.tagName + ' ' + node.textContent.slice(0, 40);
            const css = getComputedStyle(node);
            // Room for the tail of a letter, borrowed from the neighbour by a negative margin: nothing of the line itself stands there.
            const [above, below] = [css.marginTop, css.marginBottom].map((margin) => Math.max(0, -parseFloat(margin)));
            if (box.left < x * innerWidth - .5 || box.right > (1 - x) * innerWidth + .5 || box.top + above < y * innerHeight - .5 || box.bottom - below > end * innerHeight + .5) errors.push([label, box.toJSON()]);
            // The headline font's own box is a little higher than a tight line of it.
            if (node.matches('[data-animal], [data-says], [data-ask], [data-lines] li, [data-lines] li span, [data-best] li, .cc-url') &&
                (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1 + .2 * parseFloat(css.fontSize))) errors.push(['clipped', label]);
            if (node.matches('[data-ask]')) {
                const range = document.createRange();
                range.selectNodeContents(node);
                if (range.getClientRects().length > 2) errors.push(['too many lines', label]);
            }
            if (safe && node.matches('[data-lines] [data-animal], [data-lines] small') && parseFloat(css.fontSize) < (node.tagName === 'SMALL' ? 11 : 15)) errors.push(['too small', label]);
        }
        return errors;
    }, safe);
    assert.deepEqual(issues, []);
}

for (const [width, height] of [[360, 640], [1080, 1920], [1920, 1080], [1366, 768]]) {
    test(`twenty people on the stream at ${width} by ${height}, through the winner and into the next round`, async (t) => {
        const page = await open(t, width, height, '/common-spawn/chat?auto&seconds=30', true);
        const upright = width < height;
        await phase(page, 'ask');
        await says(page, '[data-lines] .found small', 'Early');
        assert.equal(await page.evaluate(() => window.commonChat === window.rareChat), true);
        const first = await board(page);
        await page.evaluate((top) => {
            window.commonChat('Nightbot', top[1][0]);
            for (let i = 0; i < 20; i++) {
                const name = ['ゆうた', 'Björn', 'user-x9k2lq7'.repeat(4), '<b>test</b>', String.fromCodePoint(0x1f44b).repeat(20)][i] || 'Viewer' + i;
                window.rareChat(name, top[1 + i % 7][0]);
            }
        }, first.top);
        await page.locator('[data-lines] li.found').nth(7).waitFor();
        assert.equal(await page.locator('[data-lines] small').nth(1).textContent(), 'ゆうた');
        assert.equal(await page.locator('[data-lines] small b').count(), 0);
        assert.equal(await page.locator('[data-lines] small').nth(4).textContent(), '<b>test</b>');
        await page.waitForFunction(() => [...document.querySelectorAll('[data-lines] .found img')].every((img) => img.naturalWidth), undefined, { polling: 50 });
        await page.clock.runFor(21000);
        assert.equal(await page.locator('[data-lines] [data-hint]').count(), 2);
        await fits(page, upright);
        await shot(page, String(width));
        await until(page, 'won');
        await fits(page, upright);
        await until(page, 'ask');
        assert.equal(await at(page, 'turn').textContent(), 'Board 2 of 3');
        await until(page, 'won');
        await until(page, 'ask');
        assert.ok(Number(await at(page, 'clock').textContent()) <= 16);
        await until(page, 'won');
        await until(page, 'over');
        assert.equal(await at(page, 'title').textContent(), 'Early');
        assert.equal(await page.locator('[data-best] li').count(), 5);
        assert.match(await at(page, 'best').textContent(), /1 line100/);
        assert.ok(await at(page, 'forgot-name').textContent());
        await fits(page, upright);
        await shot(page, 'over-' + width);
        await until(page, 'ask');
        assert.equal(await at(page, 'turn').textContent(), 'Board 1 of 3');
    });
}

test('live on YouTube: letters at once, full time on every board, and late answers still get their line', async (t) => {
    const page = await open(t, 360, 640, '/common-spawn/chat?auto&live&seconds=30', true);
    await phase(page, 'ask');
    await says(page, '[data-lines] .found small', 'Early');
    const first = await board(page);
    await page.clock.runFor(300);
    assert.equal(await page.locator('[data-lines] [data-hint]').count(), 9);
    await fits(page, true);
    await shot(page, 'live');
    await until(page, 'won');
    assert.equal(await page.locator('[data-lines] .left').count(), 9);
    // The line has turned over by itself and the time is long up: the name still goes on it, and only the first one.
    await page.evaluate((name) => { window.commonChat('Late', name); window.commonChat('Later', name); }, first.top[5][0]);
    await says(page, '[data-lines] li:nth-child(6) small', 'Late');
    assert.equal(await page.locator('[data-lines] li:nth-child(6) small').textContent(), 'Late');
    assert.match(await at(page, 'says').textContent(), /takes the board with 100/);
    await fits(page, true);
    await until(page, 'ask');
    const second = await board(page);
    const gone = first.top.map(([name]) => name).find((name, i) => i && !second.top.some(([other]) => other === name));
    await page.evaluate((name) => window.commonChat('Slow', name), gone);
    await says(page, '[data-says]', `${gone} was right, just too late.`);
    await until(page, 'won');
    await until(page, 'ask');
    assert.ok(Number(await at(page, 'clock').textContent()) >= 29, 'a quiet board doesn’t shorten the next one');
    const third = await board(page);
    await until(page, 'reveal');
    // Each answer lands just before its line would have turned over by itself. The name has to stay.
    const names = page.locator('[data-lines] small');
    for (const rank of [8, 7, 6, 5]) {
        await page.evaluate((name) => window.commonChat('Fast', name), third.top[rank - 1][0]);
        await says(page, `[data-lines] li:nth-child(${rank}) small`, 'Fast');
        await page.clock.runFor(450);
    }
    await until(page, 'won');
    assert.deepEqual((await names.allTextContents()).map(Boolean), [0, 0, 0, 0, 1, 1, 1, 1, 0, 0].map(Boolean));
    await until(page, 'over');
    assert.equal(await page.locator('[data-best] li').count(), 3);
    await page.evaluate((name) => window.commonChat('Last', name), third.top[0][0]);
    await says(page, '[data-best]', 'Last');
    assert.equal(await page.locator('[data-best] li').count(), 4);
    await fits(page, true);
});

test('the host box, paced reactions, long names and an early clear on small phones', async (t) => {
    const page = await open(t, 320, 568);
    await page.evaluate(() => { Math.random = () => 19 / 27; }); // O, sharks, South America
    await press(page, 'alone');
    await phase(page, 'ask');
    assert.equal(await at(page, 'clock').textContent(), '45');
    const one = await board(page);
    await at(page, 'text').fill(one.top[0][0]);
    await page.keyboard.press('Enter');
    await says(page, '[data-lines] li small', 'You');
    await page.evaluate((name) => {
        for (const user of ['First', 'Middle', 'Last']) window.commonChat(user, name);
    }, one.top[0][0]);
    await says(page, '[data-speaker]', 'First');
    await page.clock.runFor(1200);
    await says(page, '[data-speaker]', 'Last');
    await page.clock.runFor(4000);
    await says(page, '[data-says]', 'Type an animal');
    await page.clock.runFor(25000);
    assert.equal(await page.locator('[data-lines] [data-hint]').first().getAttribute('data-hint'), one.top[1][0].slice(0, 2));
    await page.evaluate((top) => top.slice(1).forEach(([name]) => window.commonChat('Kevin', name)), one.top);
    await page.locator('[data-lines] li.found').nth(9).waitFor();
    await page.clock.runFor(200);
    await phase(page, 'won');
    await press(page, 'next');
    await phase(page, 'ask');
    await page.evaluate(() => window.commonChat('Long name', 'hammerhead shark'));
    await says(page, '[data-lines] .found', 'Hammerhead shark');
    for (const [width, height] of [[320, 568], [360, 740], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.dispatchEvent(new Event('resize')));
        await fits(page);
    }
});

test('two phones in a real room keep their own lines and see their final place', { skip: !process.env.SITE, timeout: 150000 }, async (t) => {
    const page = await open(t, 1366, 768);
    await press(page, 'open');
    await at(page, 'code').waitFor();
    const code = await at(page, 'code').textContent();
    assert.match(code, /^\d{5}$/);
    const phones = [];
    for (let i = 0; i < 2; i++) {
        const phone = await open(t, 360, 740, '/join');
        await phone.locator('[data-door] [data-code]').fill(code);
        await says(phone, '[data-common-card]', 'You’re');
        phones.push(phone);
    }
    await says(page, '[data-inside]', '2 in the room');
    await press(page, 'play');
    for (let round = 0; round < 3; round++) {
        await phase(page, 'ask');
        const { top } = await board(page);
        for (const [i, phone] of phones.entries()) {
            await says(phone, '[data-common-ask]', await at(page, 'ask').textContent());
            await phone.locator('[data-common-text]').fill(top[i][0]);
            await phone.keyboard.press('Enter');
            await says(page, `[data-lines] li:nth-child(${i + 1}) small`, await phone.locator('[data-common-me]').textContent());
        }
        await press(page, 'lock');
        await until(page, 'won');
        for (const [i, phone] of phones.entries()) await says(phone, '[data-common-card]', `#${i + 1} ${top[i][0]}`);
        await press(page, 'next');
    }
    await phase(page, 'over');
    await says(phones[0], '[data-common-card]', '1st of 2 with 300 points');
    await says(phones[1], '[data-common-card]', '2nd of 2 with 270 points');
    await press(page, 'home');
    await press(page, 'close');
});
