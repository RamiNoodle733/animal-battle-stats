'use strict';

// /animal-bracket in a real browser: whole brackets on a phone and a laptop, with the server's answers made up here. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/animal-bracket.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const engine = require('../js/battle-engine.js');
const { brackets, themes } = require('../data/animal-brackets.json');
const { PAY, ROUNDS, encode, factsOf, play, score, whyOf, winnersOf } = require('../astro/src/lib/bracket.mjs');
const { fightersOf } = require('../lib/extreme.js');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin, animals, models;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    const roster = await (await fetch(`${origin}/data/animals-lite.json`)).json();
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    models = fightersOf(roster);
});
after(async () => { await browser?.close(); server?.close(); });

const PHONE = { width: 390, height: 664 };
const LAPTOP = { width: 1366, height: 650 };
const name = (slug) => animals.get(slug).n;
const really = (id) => { const { theme, animals: list } = brackets[id - 1]; const { arena } = themes[theme]; return { list, fights: play(engine, models[arena], list, arena) }; };
const perfect = (id) => really(id).fights.map(({ pair, winner }) => pair.indexOf(winner));
const result = (id, picks) => { const { list, fights } = really(id); return score(winnersOf(list, picks), fights); };
const text = async (page, selector) => (await page.locator(selector).first().textContent()).trim();
const phase = (page, ...names) => page.waitForFunction((wanted) => wanted.includes(document.querySelector('[data-bracket]').dataset.phase), names);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `bracket-${called}${safari ? '-safari' : ''}.png`) }); };
const slot = (page, place) => page.locator(`[data-place="${place}"]`);

// answers: { 'POST bracket': (body, n) => [status, data] }. Nothing ever reaches a real server.
// early: tapped before the page's scripts are there.
async function open(t, { size = PHONE, hash = '', motion = 'reduce', user = null, answers = {}, slow = 0, early = null } = {}) {
    let come;
    const held = new Promise((resolve) => { come = resolve; });
    const touch = size.width < 760;
    const context = await browser.newContext({ viewport: size, isMobile: touch && !safari ? true : undefined, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.asked = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (early && /^\/_astro\/.*\.js$/.test(url.pathname)) return held.then(() => route.continue()).catch(() => {});
        if (slow && /animals-lite/.test(url.pathname)) return new Promise((done) => { setTimeout(done, slow); }).then(() => route.continue());
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const action = `${route.request().method()} ${url.searchParams.get('action')}`;
        const body = route.request().postDataJSON?.() ?? null;
        page.asked.push([action, body]);
        const [status, data] = answers[action]?.(body, page.asked.filter(([each]) => each === action).length)
            || (action === 'GET me' ? [200, { user }] : action === 'GET providers' ? [200, { google: true, roblox: true }] : [503, null]);
        return route.fulfill({ status, json: { success: status === 200, data } });
    });
    await page.addInitScript(() => {
        window.copied = [];
        window.printed = [];
        window.print = () => { window.printed.push([...document.querySelectorAll('[data-paper-place]')].map((line) => line.textContent)); window.dispatchEvent(new Event('afterprint')); };
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    await page.goto(`${origin}/animal-bracket${hash}`, { waitUntil: early ? 'commit' : 'load' });
    if (early) {
        await page.locator(early).click();
        assert.equal(await page.locator(`${early}.is-waiting`).count(), 1, 'the tap shows on its button');
        come();
    }
    await page.waitForFunction(() => document.querySelector('[data-bracket]').dataset.phase !== 'wait');
    return page;
}
async function fill(page, picks) {
    for (const [index, side] of picks.entries()) {
        await page.locator(`[data-side-pick="${side}"]`).click();
        await page.waitForFunction((place) => !document.querySelector(`[data-place="${place}"]`).disabled, 16 + index);
    }
    await phase(page, 'ready');
}
async function fight(page, rounds = 4) {
    for (let round = 0; round < rounds; round += 1) {
        await page.locator('[data-go]').evaluate((button) => button.click());
        await page.waitForFunction((left) => { const { phase: now } = document.querySelector('[data-bracket]').dataset; return left ? now === 'rest' : now === 'over'; }, round < 3);
    }
}
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out at the side');

test('a guest fills in all 15 on a phone, changes one, sees the fights and what it pays, and a reload keeps it', async (t) => {
    const page = await open(t);
    assert.equal(await text(page, '[data-title]'), `No. 1: ${themes[brackets[0].theme].name}`);
    assert.equal(await text(page, '[data-where]'), 'Round 1, fight 1 of 8');
    assert.equal(await text(page, '[data-line]'), 'Who’s stronger?');
    // Both answers come with what there is to go by.
    const facts = factsOf(brackets[0].animals.slice(0, 2).map((slug) => animals.get(slug)));
    for (const side of [0, 1]) {
        assert.equal(await text(page, `[data-side-pick="${side}"] b`), name(brackets[0].animals[side]));
        assert.equal((await text(page, `[data-side-pick="${side}"] small`)).replaceAll('\u00a0', ' '), [facts[side].weight, facts[side].size, facts[side].speed].filter(Boolean).join(', '));
    }
    // The daily fights' clock and "Finish here" mean nothing in a bracket, and the question keeps its distance from the buttons.
    for (const theirs of ['.xd-clock', '.xd-aim', '.xd-goal']) assert.equal(await page.locator(`[data-bracket] ${theirs}`).first().isVisible(), false, theirs);
    assert.ok(await page.evaluate(() => document.querySelector('[data-side-pick]').getBoundingClientRect().top - document.querySelector('[data-line]').getBoundingClientRect().bottom) >= 6);
    await fits(page);
    await photo(page, 'phone-start');
    const picks = perfect(1).map((side, index) => ([2, 9].includes(index) ? 1 - side : side));
    await fill(page, picks);
    assert.equal(await text(page, '[data-line]'), `Your champion: ${name(winnersOf(brackets[0].animals, picks)[14])}`);
    await photo(page, 'phone-filled');
    // Tapping the other animal of the first fight sends that one on, and asks again wherever the first one had won.
    await slot(page, 1 - picks[0]).click();
    await page.waitForFunction((place) => document.querySelector(`[data-place="${place}"]`).classList.contains('off'), picks[0]);
    await slot(page, picks[0]).click();
    await phase(page, 'pick', 'ready');
    for (let more = 0; more < 6; more += 1) {
        const open = await page.evaluate(() => document.querySelector('[data-bracket]').dataset.phase === 'pick' && [...document.querySelectorAll('[data-place]')].map((node) => Number(node.dataset.place)).filter((place) => place > 15 && document.querySelector(`[data-place="${place}"]`).disabled).sort((a, b) => a - b)[0]);
        if (!open) break;
        await page.locator(`[data-side-pick="${picks[open - 16]}"]`).click();
        await page.waitForFunction((place) => !document.querySelector(`[data-place="${place}"]`).disabled, open);
        await page.waitForTimeout(40);
    }
    await phase(page, 'ready');
    const { count, points, right } = result(1, picks);
    await page.locator('[data-go]').evaluate((button) => button.click());
    await phase(page, 'rest');
    assert.equal(await text(page, '[data-line]'), `${right.slice(0, 8).filter(Boolean).length} of 8 right`);
    assert.deepEqual(await page.evaluate(() => Array.from({ length: 8 }, (_, index) => document.querySelector(`[data-place="${16 + index}"]`).classList.contains('yes'))), right.slice(0, 8));
    await photo(page, 'phone-round-1');
    // The next day: it goes on with the quarterfinals.
    await page.reload();
    await phase(page, 'rest');
    assert.equal(await text(page, '[data-go]'), 'Play the quarterfinals');
    for (const wanted of ['rest', 'rest', 'over']) { const was = await text(page, '[data-go]'); await page.locator('[data-go]').evaluate((button) => button.click()); await page.waitForFunction(([before, now]) => document.querySelector('[data-bracket]').dataset.phase === now && (now === 'over' || document.querySelector('[data-go]').textContent !== before), [was, wanted]); }
    assert.equal(await text(page, '[data-where]'), `${count} of 15 right, ${points} of 32 points`);
    assert.equal(await text(page, '[data-line]'), `${name(really(1).fights[14].winner)} wins the bracket`);
    await page.waitForFunction((coins) => document.querySelector('[data-pay-coins]').textContent === String(coins), PAY.coins);
    assert.equal(await text(page, '[data-pay-xp]'), `${PAY.xp} XP`);
    for (const how of ['google', 'roblox']) assert.match(await page.locator(`[data-join-with="${how}"]`).getAttribute('href'), /returnTo=%2Fanimal-bracket/);
    assert.equal(await text(page, '[data-next].btn-gold small'), themes[brackets[1].theme].name);
    await fits(page);
    await photo(page, 'phone-end');
    await page.locator('[data-share]').click({ force: true });
    const [said] = await page.evaluate(() => window.copied);
    assert.ok(said.startsWith(`Animal Bracket No. 1, ${themes[brackets[0].theme].name}: I got ${count} of 15 right\n`));
    assert.ok(said.endsWith(`${origin}/animal-bracket#1-${encode(picks)}`));
    assert.deepEqual(said.split('\n').slice(1, 5).map((row) => [...row].length), ROUNDS.map(({ from, to }) => to - from));
    for (const slug of brackets[0].animals) assert.ok(!said.includes(name(slug)), 'the message names no winner');
    // One fight again, by tapping its winner.
    await slot(page, 16).click();
    await page.waitForFunction(() => /health left/.test(document.querySelector('[data-said]').textContent));
    const { fights } = really(1);
    assert.ok((await text(page, '[data-said]')).endsWith(whyOf(engine, models[themes[brackets[0].theme].arena], fights[0], themes[brackets[0].theme].arena)));
    await phase(page, 'over');
    await page.reload();
    await phase(page, 'over');
    assert.equal(await text(page, '[data-where]'), `${count} of 15 right, ${points} of 32 points`);
    assert.ok(await page.locator('[data-number="1"].done').count());
    await page.locator('[data-next]').click();
    await phase(page, 'pick');
    assert.equal(await text(page, '[data-title]'), `No. 2: ${themes[brackets[1].theme].name}`);
    assert.equal(new URL(page.url()).hash, '#2');
    assert.deepEqual(page.wrong, []);
});

test('a friend’s link: the same 16 animals, their answers stay hidden until the end, and then who knew more', async (t) => {
    const theirs = perfect(5).map((side, index) => (index % 4 ? side : 1 - side));
    const page = await open(t, { size: LAPTOP, hash: `#5-${encode(theirs)}` });
    assert.equal(await text(page, '[data-title]'), `No. 5: ${themes[brackets[4].theme].name}`);
    assert.match(await text(page, '[data-small]'), /friend/);
    // Arrow keys and taps on the bracket do the same as the two buttons.
    const picks = perfect(5);
    await page.keyboard.press(picks[0] ? 'ArrowRight' : 'ArrowLeft');
    await page.waitForFunction(() => !document.querySelector('[data-place="16"]').disabled);
    await page.waitForTimeout(40);
    await slot(page, 2 + picks[1]).click();
    await page.waitForFunction(() => !document.querySelector('[data-place="17"]').disabled);
    for (let index = 2; index < 15; index += 1) { await page.waitForTimeout(40); await page.locator(`[data-side-pick="${picks[index]}"]`).click(); await page.waitForFunction((place) => !document.querySelector(`[data-place="${place}"]`).disabled, 16 + index); }
    await phase(page, 'ready');
    await fight(page);
    const friend = result(5, theirs);
    assert.equal(await text(page, '[data-where]'), '15 of 15 right, 32 of 32 points');
    assert.equal(await text(page, '[data-small]'), `Your friend got ${friend.count} right and ${friend.points} points. You knew more.`);
    assert.equal(await page.locator('.ab-slot.yes').count(), 15);
    await photo(page, 'laptop-end');
    await fits(page);
    assert.deepEqual(page.wrong, []);
});

test('a class only watches: nothing to fill in, nothing paid, and it can stop after a round', async (t) => {
    const page = await open(t, { size: LAPTOP, hash: '#2' });
    await page.locator('[data-watch]').click();
    await phase(page, 'rest');
    assert.equal(await text(page, '[data-line]'), '8 are left');
    assert.equal(await page.locator('.ab-slot.yes, .ab-slot.no').count(), 0);
    // Who comes after that isn't shown before it is fought.
    assert.ok(await slot(page, 24).isDisabled());
    await page.reload();
    await phase(page, 'rest');
    await fight(page, 0);
    for (const wanted of ['Play the semifinals', 'Play the final', '']) {
        await page.locator('[data-go]').evaluate((button) => button.click());
        await page.waitForFunction((word) => { const root = document.querySelector('[data-bracket]'); return word ? root.dataset.phase === 'rest' && root.querySelector('[data-go]').textContent === word : root.dataset.phase === 'over'; }, wanted);
    }
    assert.equal(await text(page, '[data-line]'), `${name(really(2).fights[14].winner)} wins the bracket`);
    assert.ok(await page.locator('[data-pay]').isHidden());
    await page.locator('.ab-links [data-print="results"]').click();
    const [sheet] = await page.evaluate(() => window.printed);
    const { list, fights } = really(2);
    assert.deepEqual(sheet, [...list, ...fights.map(({ winner }) => winner)].map(name));
    // Start over, and it can be filled in like any other.
    await page.locator('[data-again]').click();
    await phase(page, 'pick');
    assert.deepEqual(page.wrong, []);
});

const player = (bracket) => ({ id: 'u1', username: 'player', displayName: 'player', level: 4, xp: 20, xpToNext: 300, battlePoints: 1000, economy: { bracket, extreme: { day: 0, game: null }, quests: [] } });
test('a signed-in player gets paid by the server, once a day', async (t) => {
    const picks = perfect(1);
    const paid = PAY;
    const sent = [];
    const answers = { 'POST bracket': (body, times) => {
        sent.push(body);
        const first = times === 1;
        return [200, { ...(first ? paid : { coins: 0, xp: 0 }), levelCoins: 0, levelsGained: [], wallet: 1740, progression: { level: 4, xp: 144, xpToNext: 300 }, bracket: first ? paid : null, economy: player({ paid: true, done: first ? [1] : [1, 2] }).economy }];
    } };
    const page = await open(t, { user: player({ paid: false, done: [] }), answers });
    await fill(page, picks);
    await fight(page);
    await page.waitForFunction(() => document.querySelector('[data-pay-coins]').textContent === '400');
    assert.deepEqual(sent, [{ brackets: [{ id: 1, picks: encode(picks) }] }]);
    assert.ok(await page.locator('[data-pay-part="levels"]').isVisible() && await page.locator('[data-pay-part="join"]').isHidden());
    await page.locator('[data-next]').click();
    await fill(page, perfect(2));
    await fight(page);
    await page.waitForFunction(() => /Only your first bracket each day earns BattlePoints/.test(document.querySelector('[data-pay-part="say"]').textContent));
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].brackets.map(({ id }) => id), [2]);
    assert.deepEqual(page.wrong, []);
});

test('somebody who makes an account after the bracket still gets it, whichever one is open now', async (t) => {
    const page = await open(t);
    await fill(page, perfect(1));
    await fight(page);
    const saved = await page.evaluate(() => ({ ...localStorage }));
    const sent = [];
    const paid = PAY;
    // Here the account answers long before the animals are there.
    const next = await open(t, { slow: 900, user: player({ paid: false, done: [] }), answers: { 'POST bracket': (body) => { sent.push(body); return [200, { ...paid, levelCoins: 0, levelsGained: [], wallet: 1740, progression: { level: 4, xp: 144, xpToNext: 300 }, bracket: paid, economy: player({ paid: true, done: [1] }).economy }]; } } });
    assert.deepEqual(sent, []);
    await next.evaluate((all) => { for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value); }, saved);
    // Back from the sign-up, without a number in the address.
    await next.goto('about:blank');
    await next.goto(`${origin}/animal-bracket`);
    await phase(next, 'pick');
    await next.waitForFunction(() => JSON.parse(localStorage.getItem('abs-bracket-1')).saved === true);
    assert.equal(sent.length, 1);
    assert.equal(await text(next, '[data-title]'), `No. 2: ${themes[brackets[1].theme].name}`);
    assert.deepEqual(next.wrong, []);
});

test('an old forwarded link opens the ordinary bracket, and the one finished on that page still gets paid', async (t) => {
    const sent = [];
    const page = await open(t, { hash: '?team=bills#nfl-1a2b', user: player({ paid: false, done: [] }), answers: { 'POST bracket': (body) => { sent.push(body); return [200, { ...PAY, levelCoins: 0, levelsGained: [], wallet: 1740, progression: { level: 4, xp: 144, xpToNext: 300 }, economy: { bracket: { done: ['nfl'], paid: true } } }]; } } });
    assert.equal(new URL(page.url()).search + new URL(page.url()).hash, '#1');
    assert.equal(await text(page, '[data-title]'), `No. 1: ${themes[brackets[0].theme].name}`);
    assert.deepEqual(sent, []);
    await page.evaluate(() => localStorage.setItem('abs-bracket-nfl', JSON.stringify({ picks: '010101010101010', shown: 15, watch: false, saved: false })));
    await page.reload();
    await phase(page, 'pick');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('abs-bracket-nfl')).saved === true);
    assert.deepEqual(sent.map((body) => body.brackets?.map(({ id }) => id) ?? body), [['nfl']]);
    assert.equal(await text(page, '[data-title]'), `No. 1: ${themes[brackets[0].theme].name}`);
    assert.deepEqual(page.wrong, []);
});

test('the paper: one page, words only, with the names of the bracket on screen', async (t) => {
    const page = await open(t, { size: LAPTOP, hash: '#8' });
    await page.locator('.ab-links [data-print="blank"]').click();
    const [sheet] = await page.evaluate(() => window.printed);
    assert.deepEqual(sheet, [...brackets[7].animals.map(name), ...Array(15).fill('')]);
    await page.emulateMedia({ media: 'print' });
    // Letter without its margins is 191 x 255 millimeters, A4 186 x 273. The smaller of both has to do.
    await page.setViewportSize({ width: 703, height: 964 });
    const seen = await page.evaluate(() => ({
        shown: [...document.body.querySelectorAll('*')].filter((node) => node.checkVisibility() && node.closest('[data-paper]') === null && !node.contains(document.querySelector('[data-paper]'))).map((node) => node.className || node.tagName),
        pictures: [...document.images].filter((img) => img.checkVisibility()).length,
        paper: document.querySelector('[data-paper]').getBoundingClientRect().toJSON(),
        wide: [...document.querySelectorAll('[data-paper-place]')].filter((line) => line.scrollWidth > line.clientWidth + 1 && getComputedStyle(line).display !== 'inline').length
    }));
    assert.deepEqual(seen.shown, []);
    assert.equal(seen.pictures, 0);
    assert.ok(seen.paper.bottom <= 964, `ends at ${seen.paper.bottom}`);
    assert.ok(seen.paper.right <= 703);
    // Every name of every bracket has one line, and its weight under it.
    const tall = await page.evaluate(async (many) => {
        const found = [];
        for (let id = 1; id <= many; id += 1) {
            window.location.hash = `#${id}`;
            await new Promise((done) => { setTimeout(done, 40); });
            for (const line of document.querySelectorAll('[data-paper-weight]')) {
                const label = document.querySelector(`[data-paper-place="${line.dataset.paperWeight}"]`);
                if (label.getBoundingClientRect().height > 22 || !/^[\d.,]+ (lb|oz|g)$/.test(line.textContent)) found.push(`${id}: ${label.textContent}, ${line.textContent}`);
            }
        }
        return found;
    }, brackets.length);
    assert.deepEqual(tall, []);
    await page.evaluate(() => { window.location.hash = '#8'; });
    await page.waitForFunction(() => /^No\. 8:/.test(document.querySelector('[data-paper-title]').textContent));
    if (!safari) assert.equal((await page.pdf({ format: 'Letter' })).toString('latin1').match(/\/Type\s*\/Page[^s]/g).length, 1);
    await photo(page, 'paper');
    assert.deepEqual(page.wrong, []);
});

test('a tap from before the page is ready counts, but only for the animal it was on', async (t) => {
    const page = await open(t, { early: '[data-side-pick="1"]' });
    // The kept tap counts a moment after the page is ready.
    const second = (one) => one.waitForFunction(() => document.querySelector('[data-where]').textContent.trim() === 'Round 1, fight 2 of 8');
    await phase(page, 'pick');
    await second(page);
    assert.equal(await text(page, '[data-place="16"]'), await text(page, '[data-place="1"]'));
    assert.equal(await page.locator('.is-waiting').count(), 0);
    // The small pictures of the bracket are buttons too.
    const tree = await open(t, { early: '[data-place="1"]' });
    await phase(tree, 'pick');
    await second(tree);
    // The page is built with No. 1 on screen. Whoever comes for No. 2 hasn't seen its animals yet.
    for (const early of ['[data-side-pick="1"]', '[data-place="1"]']) {
        const other = await open(t, { hash: '#2', early });
        await phase(other, 'pick');
        assert.equal(await text(other, '[data-where]'), 'Round 1, fight 1 of 8');
        assert.equal(await other.locator('.is-waiting').count(), 0);
    }
});

test('quick fingers: another answer and the start in the same moment', async (t) => {
    const page = await open(t, { motion: 'no-preference' });
    const picks = perfect(1);
    for (const side of picks) await page.locator(`[data-side-pick="${side}"]`).click({ delay: 0 }).then(() => page.waitForTimeout(340));
    await phase(page, 'ready');
    // The champion of its half is thrown out in round 1, so the bracket isn't full any more: the fights must not start.
    const { list, fights } = really(1);
    const first = list.indexOf(fights[14].winner);
    await page.evaluate((other) => { document.querySelector(`[data-place="${other}"]`).click(); document.querySelector('[data-go]').click(); }, first ^ 1);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.querySelector('[data-bracket]').dataset.phase), 'pick');
    // Put back, and filled in again: now they start, and nothing calls them off.
    await slot(page, first).click();
    await page.waitForTimeout(400);
    // The phase and the open place are read in one moment: on a slow machine the last answer lands between two looks.
    for (let more = 0; more < 5; more += 1) {
        const open = await page.evaluate(() => document.querySelector('[data-bracket]').dataset.phase === 'pick' && [...document.querySelectorAll('[data-place]')].map((node) => Number(node.dataset.place)).filter((place) => place > 15 && document.querySelector(`[data-place="${place}"]`).disabled).sort((a, b) => a - b)[0]);
        if (!open) break;
        await page.locator(`[data-side-pick="${picks[open - 16]}"]`).click();
        await page.waitForTimeout(400);
    }
    await phase(page, 'ready');
    await page.evaluate((loser) => { document.querySelector(`[data-place="${loser}"]`).click(); document.querySelector('[data-go]').click(); }, list.indexOf(fights[0].winner));
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => document.querySelector('[data-bracket]').dataset.phase), 'fight');
    assert.deepEqual(page.wrong, []);
});

test('every bracket opens with its 16 animals, on land or in the water', async (t) => {
    const page = await open(t);
    for (const [index, { theme, animals: list }] of brackets.entries()) {
        await page.evaluate((id) => { location.hash = `#${id}`; }, index + 1);
        await page.waitForFunction((title) => document.querySelector('[data-title]').textContent === title, `No. ${index + 1}: ${themes[theme].name}`);
        const seen = await page.evaluate(() => ({ arena: document.querySelector('[data-bracket]').dataset.arena, names: Array.from({ length: 16 }, (_, place) => document.querySelector(`[data-place="${place}"] b`).textContent), pictures: Array.from({ length: 16 }, (_, place) => document.querySelector(`[data-place="${place}"] img`).getAttribute('src')) }));
        assert.equal(seen.arena, themes[theme].arena);
        assert.deepEqual(seen.names, list.map(name));
        assert.ok(seen.pictures.every(Boolean));
    }
    assert.deepEqual(page.wrong, []);
});

test('with everything moving: a tap skips a fight, and the final is shown in full', async (t) => {
    const page = await open(t, { motion: 'no-preference' });
    const picks = perfect(1);
    for (const [index, side] of picks.entries()) {
        await page.locator(`[data-side-pick="${side}"]`).click();
        await page.waitForFunction((next) => { const root = document.querySelector('[data-bracket]'); return next < 15 ? root.querySelectorAll('.ab-slot.now').length === 2 && root.querySelector(`[data-place="${next < 8 ? next * 2 : 16 + (next - 8) * 2}"]`).classList.contains('now') : root.dataset.phase === 'ready'; }, index + 1);
    }
    const start = Date.now();
    for (const last of [false, false, false, true]) {
        await page.locator('[data-go]').evaluate((button) => button.click());
        await page.waitForFunction(() => document.querySelector('[data-bracket]').dataset.phase === 'fight');
        for (let tap = 0; tap < 90 && await page.evaluate(() => document.querySelector('[data-bracket]').dataset.phase) === 'fight'; tap += 1) { await page.locator('[data-pit]').click({ position: { x: 190, y: 100 } }).catch(() => {}); await page.waitForTimeout(120); }
        await phase(page, last ? 'over' : 'rest');
    }
    assert.ok(Date.now() - start < 40000, `${Date.now() - start} ms with taps`);
    assert.equal(await text(page, '[data-where]'), '15 of 15 right, 32 of 32 points');
    await photo(page, 'phone-moving-end');
    assert.deepEqual(page.wrong, []);
});
