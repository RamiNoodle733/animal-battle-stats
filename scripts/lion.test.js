'use strict';

// Don't Wake the Lion the way friends play it: real browsers at phone size on a real room (edge/party-room.mjs), one of them on a slow line, one
// that closes the page in the middle, one that comes late, and one without friends. docs/party.md says how to start the site here. Then:
//   node --test scripts/lion.test.js        BROWSER=webkit: Safari's engine, SITE=<address>, SHOTS=<folder> keeps photos
const assert = require('node:assert/strict');
const path = require('node:path');
const { after, before, describe, test } = require('node:test');
const playwright = require('playwright');
const cardUnder = require('./on-roblox-card');
const known = require('../data/lion.json');
const { payFor } = require('../lib/lion-pay.mjs');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const safari = process.env.BROWSER === 'webkit';
const PAGE = '/dont-wake-the-lion';
let browser;
let asks; // the words of a question -> its id
before(async () => {
    const { ASKS } = await import('../astro/src/lib/rare.mjs');
    asks = Object.fromEntries(Object.keys(known).map((id) => [ASKS[id][0], id]));
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(() => browser?.close());

// One friend's phone. late: how long every message of theirs takes, each way. user: somebody who is logged in, and what the server answers them.
async function phone(t, { width = 390, height = 700, late = 0, address = PAGE, context = null, user = null, pays = null } = {}) {
    if (!context) {
        context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: safari ? undefined : true, reducedMotion: 'reduce', serviceWorkers: 'block' });
        t.after(() => context.close());
        await context.addInitScript(() => {
            window.sent = [];
            Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.sent.push(words); } }, configurable: true });
        });
        await context.route(/\/api\/auth/, (route) => {
            const action = new URL(route.request().url()).searchParams.get('action');
            const [status, data] = action === 'me' ? [200, { user }] : action === 'providers' ? [200, { google: true, roblox: true }] : action === 'lion' && pays ? pays(route.request().postDataJSON()) : [503, null];
            return route.fulfill({ status, json: { success: status === 200, data } });
        });
        await context.route(/googletagmanager|google-analytics/, (route) => route.abort());
    }
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.wrong = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    if (late) {
        await page.routeWebSocket(/\/api\/party\//, (here) => {
            const room = here.connectToServer();
            here.onMessage((words) => setTimeout(() => room.send(words), late));
            room.onMessage((words) => setTimeout(() => here.send(words), late));
        });
    }
    await page.goto(SITE + address);
    page.at = (view) => page.waitForFunction((want) => document.querySelector('[data-lion]').dataset.at === want, view);
    page.phase = (phase, timeout = 45000) => page.waitForFunction((want) => document.querySelector('[data-stage]').dataset.phase === want, phase, { timeout });
    page.press = (name) => page.locator(`[data-${name}]:visible`).first().tap();
    page.words = async (name) => (await page.locator(`[data-${name}]`).first().textContent()).replace(/\s+/g, ' ').trim();
    page.mine = () => page.evaluate(() => { const stage = document.querySelector('[data-stage]'); return stage.dataset.phase === 'turn' && stage.classList.contains('yours'); });
    page.hint = () => page.locator('[data-text]').getAttribute('placeholder');
    page.type = async (words) => { await page.locator('[data-text]').fill(words); await page.locator('[data-text]').press('Enter'); };
    page.right = async (skip = 0) => { const said = page.said || []; return known[asks[await page.words('ask')]].map(([name]) => name).filter((name) => !said.includes(name))[skip]; };
    page.shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `lion-${name}${safari ? '-safari' : ''}.png`) }); };
    return page;
}
const until = async (is, what, ms = 40000) => { const end = Date.now() + ms; for (;;) { const got = await is(); if (got) return got; if (Date.now() > end) throw new Error(`${what} never came`); await new Promise((done) => setTimeout(done, 60)); } };
// Names animals whenever it's their turn, until the page shows what is asked for.
async function plays(page, is, ms) {
    let round = '';
    await until(async () => {
        const ask = await page.words('ask');
        if (ask !== round) [round, page.said] = [ask, []];
        if (await page.mine()) { const name = await page.right(3).catch(() => null); if (name) { page.said.push(name); await page.type(name).catch(() => {}); } }
        await page.waitForTimeout(300);
        return page.evaluate(is);
    }, 'what they play for', ms);
}
const card = (page, name) => page.waitForFunction((want) => !document.querySelector('[data-card]').hidden && document.querySelector('[data-name]').textContent === want, name);

describe('Don’t Wake the Lion', { concurrency: true, timeout: 240000 }, () => {
    test('friends play a whole game: one on a slow line, one closes the page, one comes late, two think of the same animal', async (t) => {
        const ann = await phone(t);
        await ann.press('open');
        await ann.at('door');
        const code = await ann.words('code');
        assert.match(code, /^[1-9]\d{4}$/);
        assert.equal(new URL(ann.url()).hash, `#${code}`);
        assert.equal(await ann.locator('[data-qr] svg').count(), 1);
        assert.equal(await ann.words('door-note'), 'Nobody else is here yet.');
        await ann.press('send');
        assert.equal((await ann.evaluate(() => window.sent)).at(-1), `Don’t wake the lion. Get in here: ${SITE}${PAGE}#${code}`);

        // Ben's phone is small and every message of his takes most of a second.
        const ben = await phone(t, { width: 360, height: 640, late: 700, address: `${PAGE}#${code}` });
        await ben.at('door');
        const annIs = (await ann.words('mine'));
        const benIs = (await ben.words('mine'));
        assert.notEqual(annIs, benIs);
        assert.equal(await ben.words('door-note'), `${annIs} is here.`);
        await ben.press('in');
        await ben.at('stage');
        await ben.type('shoebill'); // warming up
        await card(ben, 'Shoebill');
        assert.equal(await ben.words('whose'), `Waiting for ${annIs}`);
        await ann.press('in');
        await Promise.all([ann.phase('turn'), ben.phase('turn')]); // by itself, five seconds after everybody is in
        await ann.shot('turn');

        // Whoever starts tries something wrong. The other has the same animal ready before it's said.
        const [first, second] = (await until(async () => [await ann.mine(), await ben.mine()].some(Boolean) && [await ann.mine()], 'a turn'))[0] ? [ann, ben] : [ben, ann];
        await first.type('blorptonk toaster');
        await until(async () => /don’t know/.test(await first.hint()), 'the wrong one');
        const animal = await first.right(2);
        await second.type(animal);
        await second.waitForFunction(() => document.querySelector('[data-box]').classList.contains('next'));
        await first.type(animal);
        await Promise.all([card(first, animal), card(second, animal)]);
        assert.equal(await second.hint(), `${first === ann ? annIs : benIs} already said that.`);
        assert.ok(!(await second.content()).includes('blorptonk'), 'nobody reads what somebody else typed');
        await second.waitForFunction(() => document.querySelector('[data-stage]').classList.contains('yours'));

        // Cat opens the link while they play.
        const cat = await phone(t, { width: 375, height: 600, address: `${PAGE}#${code}` });
        await cat.at('door');
        const catIs = await cat.words('mine');
        assert.equal(await cat.words('door-note'), 'They’re playing right now. You’re in from the next question.');
        await cat.press('in');
        await cat.at('stage');
        assert.equal(await cat.words('aside'), 'You’re in from the next question.');
        assert.equal(await cat.locator('[data-box]').isVisible(), false);

        // Ben's page is closed in the middle of the game. When it's his turn the others don't wait the whole time.
        const his = ben.context();
        await ben.close();
        await plays(ann, () => document.querySelector('[data-stage]').dataset.phase === 'woke', 60000);
        assert.equal(await ann.words('woke-who'), `${benIs} woke the lion!`);
        assert.equal(await ann.locator('[data-hints] li').count(), 3);
        await ann.shot('woke');
        await cat.phase('turn');
        assert.equal(await cat.locator('[data-people] li').count(), 3);
        assert.equal(await cat.locator('[data-box]').isVisible(), true);

        // Ben opens the link again: his own animal, and a life less.
        const back = await phone(t, { context: his, address: `${PAGE}#${code}` });
        await back.at('stage');
        const seat = back.locator('[data-people] li', { hasText: 'You' });
        await seat.waitFor();
        assert.equal(await seat.locator('.lw-lives svg:not(.gone)').count(), 2);
        assert.equal(await ann.locator('[data-people] li', { hasText: benIs }).count(), 1);

        // Only Ann goes on naming animals, so she wins.
        await plays(ann, () => document.querySelector('[data-lion]').dataset.at === 'over', 200000);
        await Promise.all([back.at('over'), cat.at('over')]);
        assert.equal(await ann.words('won'), 'You win!');
        assert.equal(await cat.words('won'), `${annIs} wins!`);
        assert.equal(await cat.locator('[data-table] li').count(), 3);
        for (const page of [ann, cat]) assert.ok((await page.locator('[data-table] li').evaluateAll((rows) => rows.map((row) => row.offsetHeight))).every((height) => height < 90), 'every row is one line');
        const points = Number(await ann.locator('[data-table] .me strong').textContent());
        await ann.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === coins, String(payFor({ points }).coins));
        await ann.locator('[data-pay-part="join"]').waitFor(); // it comes with the place in the week
        await ann.shot('over');
        await cardUnder(ann, 'Enough animals?', 'lion');

        // Again, with the three of them.
        for (const page of [ann, back, cat]) await page.press('again');
        await Promise.all([ann, back, cat].map((page) => page.phase('ready')));
        assert.equal(await cat.locator('[data-people] .lw-lives svg:not(.gone)').count(), 6);
        for (const page of [ann, ben, back, cat]) assert.deepEqual(page.wrong, []);
        assert.ok(catIs);
    });

    test('alone: the lion wakes up three times, and a friend gets the number', async (t) => {
        const page = await phone(t, { height: 420 });
        await page.press('alone');
        await page.phase('turn');
        await page.type('toaster');
        await until(async () => /don’t know/.test(await page.hint()), 'the wrong one');
        page.said = [];
        for (const skip of [4, 7]) { const name = await page.right(skip); page.said.push(name); await page.type(name); await card(page, name); }
        await page.type(page.said[0]);
        await until(async () => (await page.hint()) === 'You already said that.', 'said before');
        for (let wake = 0; wake < 3; wake += 1) { await page.phase('woke'); assert.equal(await page.words('woke-who'), 'You woke the lion!'); if (wake < 2) await page.phase('turn'); }
        await page.at('over');
        assert.equal(await page.words('won'), '2 animals');
        assert.equal(await page.locator('[data-pay-part="sum"]').isVisible(), false, 'alone pays nothing');
        await page.press('share');
        assert.equal((await page.evaluate(() => window.sent)).at(-1), `I named 2 animals before the lion had enough. Beat that: ${SITE}${PAGE}#beat-2`);
        assert.deepEqual(page.wrong, []);

        const friend = await phone(t, { address: `${PAGE}#beat-2` });
        assert.equal(await friend.words('alone'), 'Beat 2');
        assert.match(await friend.words('pitch'), /^Your friend named 2 animals/);
    });

    test('everything fits above a phone’s keyboard', async (t) => {
        for (const [width, height] of [[390, 360], [375, 337], [320, 290], [768, 560]]) {
            const page = await phone(t, { width, height: 700 });
            await page.press('alone');
            await page.setViewportSize({ width, height });
            await page.phase('turn');
            page.said = [];
            const name = await page.right();
            await page.type(name);
            await card(page, name);
            const boxes = await page.evaluate(() => Object.fromEntries(['ask', 'clock', 'card', 'box'].map((what) => { const { left, top, right, bottom } = document.querySelector(`[data-${what}]`).getBoundingClientRect(); return [what, [left, top, right, bottom].map(Math.round)]; })));
            for (const [what, [left, top, right, bottom]] of Object.entries(boxes)) assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height && right > left, `${what} at ${width}x${height}: ${[left, top, right, bottom]}`);
            assert.ok(boxes.card[1] >= boxes.ask[3] - 4, `the card covers the question at ${width}x${height}: ${JSON.stringify(boxes)}`);
            assert.ok(boxes.ask[2] <= boxes.clock[0], `the clock covers the question at ${width}x${height}: ${JSON.stringify(boxes)}`);
            assert.ok(boxes.card[3] <= boxes.box[1], `the card covers the field at ${width}x${height}`);
            await page.shot(`keyboard-${width}`);
        }
    });

    test('a logged-in player gets paid under the result, and an old code says so', async (t) => {
        const user = { id: 'u1', username: 'Tester', level: 4, xp: 20, xpToNext: 400, economy: {} };
        const asked = [];
        const pays = (body) => { asked.push(body.games); return [200, { action: 'lion', coins: 113, xp: 61, levelCoins: 0, newLevel: 4, levelsGained: [], progression: { level: 4, xp: 81, xpToNext: 400 }, wallet: 900, games: [{ coins: 113, xp: 61 }], economy: {} }]; };
        const ann = await phone(t, { user, pays });
        await ann.press('open');
        await ann.at('door');
        const ben = await phone(t);
        await ben.locator('[data-code-in]').fill(await ann.words('code'));
        await ben.locator('[data-knock] button').tap();
        await ben.at('door');
        // Somebody else only has the link open. Two are enough, so nobody has to wait for them.
        const cat = await phone(t, { address: `${PAGE}#${await ann.words('code')}` });
        await cat.at('door');
        for (const page of [ann, ben]) await page.press('in');
        await until(async () => (await ann.words('whose')) === `Waiting for ${await cat.words('mine')}`, 'the wait');
        await ann.press('now');
        await ann.phase('turn', 9000);
        await ben.goto('about:blank'); // and Ben is gone, so it's over soon
        await plays(ann, () => document.querySelector('[data-lion]').dataset.at === 'over', 150000);
        await until(() => asked.length, 'the pay');
        assert.equal(asked[0].length, 1);
        await ann.locator('[data-pay-part="sum"]').waitFor();
        await ann.waitForFunction(() => document.querySelector('[data-pay-coins]').textContent === '113' && document.querySelector('[data-pay-level]').textContent === 'Level 4');
        assert.equal(await ann.locator('[data-pay-part="join"]').isVisible(), false);
        assert.deepEqual(ann.wrong, []);

        // (No reload: he comes from an empty page, and the address loses its old code as soon as the page knows.)
        await ben.goto(`${SITE}${PAGE}#10101`);
        await until(async () => (await ben.words('note')) === 'That party is over. Start a new one.', 'the old code');
    });
});
