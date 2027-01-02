'use strict';

// Rare Spawn in other languages, in a real browser: a whole day in each of them, a friend's link, the text to send, and nothing left in
// English. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/rare-abroad.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already, TONGUES=de,es only these languages.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { SIZE } = require('../astro/src/lib/rare.mjs');
const { roundOf } = require('../astro/src/lib/rare-day.mjs');
const { ABROAD, makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const { smallRoad } = require('../astro/src/lib/rare-editions.mjs');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
const CODES = (process.env.TONGUES || ABROAD.join()).split(',').filter(code => !smallRoad(code)); // Both engines play that edition in rare-road-ja.test.js
const read = (code, file) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'rare', 'abroad', code, `${file}.json`), 'utf8'));
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const text = async (page, name) => (await page.locator(`[data-${name}]`).first().textContent()).trim();
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-rare]').dataset.phase === want, name);
const press = (page, name) => page.locator(`[data-${name}]`).evaluate((button) => button.click());
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `rare-${called}${safari ? '-safari' : ''}.png`) }); };
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// The big button on a small and a normal phone: what stands on it, if any of it sticks out.
const cutOff = async (page) => {
    const found = [];
    for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 664 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // with less motion a new size takes a frame
        found.push(...await page.evaluate(() => [...document.querySelectorAll('.btn-lg')].filter((button) => {
            const words = document.createRange();
            words.selectNodeContents(button);
            const [inner, outer] = [words, button].map((box) => box.getBoundingClientRect());
            return button.offsetWidth && (inner.left < outer.left || inner.right > outer.right || outer.left < 0 || outer.right > window.innerWidth);
        }).map((button) => `${window.innerWidth}: ${button.textContent.trim()}`)));
    }
    return found;
};
const fill = (line, values) => line.replace(/\{(\w+)\}/g, (_, name) => values[name]);

async function open(t, address, day) {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: safari ? undefined : true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) {
            const action = url.searchParams.get('action');
            return action === 'me' ? route.fulfill({ status: 200, json: { success: true, data: { user: null } } }) : action === 'providers' ? route.fulfill({ status: 200, json: { success: true, data: { google: true, roblox: true } } }) : route.fulfill({ status: 503, json: { success: false } });
        }
        return route.continue();
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    await page.clock.setFixedTime(new Date(dayStart(day) + 15 * 3600000));
    await page.goto(`${origin}${address}`);
    return page;
}
// Every word of the game that somebody can see
const seen = (page) => page.evaluate(() => [...document.querySelectorAll('[data-rare] *')].filter((node) => !node.children.length && node.offsetWidth && node.textContent.trim()).map((node) => node.textContent.trim()));

for (const code of CODES) test(`${code}: a whole day, the score, the text for a friend, a round from a friend's link`, async (t) => {
    const game = read(code, 'game');
    const ladders = read(code, 'ladders');
    const { lines, plan, count } = game;
    const rules = makeTongue(code, game, count);
    const english = new Set(Object.keys(lines).filter((line) => lines[line] !== line).map((line) => line.toLowerCase()));
    const used = new Set();
    const answersTo = (questions) => questions.map((id) => { const one = ladders[id].find(([name]) => !used.has(name)); used.add(one[0]); return one; });
    const page = await open(t, `/${code}/rare-spawn`, plan.first);
    await page.waitForFunction((words) => document.querySelector('[data-play]').textContent === words, fill(lines['Play today’s {n}'], { n: SIZE }));
    assert.equal(await page.evaluate(() => document.documentElement.lang), code);
    assert.equal(await wide(page), 0);
    await photo(page, `${code}-start`);
    assert.deepEqual(await cutOff(page), [], 'words stick out of the button');
    await press(page, 'play');
    let score = 0;
    const questions = plan.days[0].split(' ');
    for (const [at, [name, looks]] of answersTo(questions).entries()) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'ask'), rules.askOf(questions[at])[0]);
        assert.equal(await text(page, 'turn'), fill(lines['{i} of {n}'], { i: at + 1, n: SIZE }));
        if (!at) await photo(page, `${code}-ask`);
        assert.deepEqual((await seen(page)).filter((words) => english.has(words.toLowerCase())), [], 'left in English');
        await page.locator('[data-text]').fill(name.toLocaleLowerCase(code));
        await page.keyboard.press('Enter');
        await phase(page, 'show');
        assert.equal(await text(page, 'name'), name);
        assert.equal(await text(page, 'points'), `+${rules.pointsOf(looks)}`);
        score += rules.pointsOf(looks);
        await page.locator('[data-next]').waitFor();
        assert.deepEqual((await seen(page)).filter((words) => english.has(words.toLowerCase())), [], 'left in English');
        assert.equal(await wide(page), 0);
        if (at === 1) await photo(page, `${code}-answer`);
        await press(page, 'next');
    }
    await phase(page, 'end');
    await page.waitForFunction((want) => document.querySelector('[data-total]').textContent === want, String(score));
    assert.ok(game.verdicts.includes(await text(page, 'verdict')));
    await page.locator('[data-pay-why]').waitFor(); // a guest sees what an account would bring
    assert.deepEqual((await seen(page)).filter((words) => english.has(words.toLowerCase())), [], 'left in English');
    assert.equal(await wide(page), 0);
    await photo(page, `${code}-end`);
    await press(page, 'share');
    await page.waitForFunction(() => window.copied.length === 1);
    const [words] = await page.evaluate(() => window.copied);
    assert.ok(words.endsWith(`/${code}/rare-spawn#beat-${score}-${plan.first}`) && words.includes(lines['Can you beat it?']), words);
    assert.deepEqual(page.wrong, []);
    // The round a friend sent, without a limit
    const other = await open(t, `/${code}/rare-spawn/unlimited#beat-150-k7m2x`, plan.first);
    await other.waitForFunction((want) => document.querySelector('[data-dare]').textContent === want, fill(lines['A friend got {points} with the same questions. Beat that.'], { points: 150 }));
    await press(other, 'play');
    await phase(other, 'ask');
    assert.equal(await text(other, 'ask'), rules.askOf(roundOf('k7m2x', plan)[0])[0]);
    await other.locator('[data-text]').fill('blorptonk');
    await other.keyboard.press('Enter');
    await other.waitForFunction((want) => document.querySelector('[data-says]').textContent === want, lines['We don’t know that one. Try another.']);
    assert.deepEqual(other.wrong, []);
});

test('the two pages keep their games apart, and the English one is as it was', async (t) => {
    const [code] = CODES;
    const { plan, lines } = read(code, 'game');
    const page = await open(t, `/${code}/rare-spawn`, plan.first);
    await page.waitForFunction((words) => document.querySelector('[data-play]').textContent === words, fill(lines['Play today’s {n}'], { n: SIZE }));
    await press(page, 'play');
    await phase(page, 'ask');
    const [[name]] = read(code, 'ladders')[plan.days[0].split(' ')[0]];
    await page.locator('[data-text]').fill(name);
    await page.keyboard.press('Enter');
    await phase(page, 'show');
    await page.goto(`${origin}/rare-spawn`);
    await page.waitForFunction(() => document.querySelector('[data-play]').textContent === 'Drive');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((key) => /^abs-rare-.*\d$/.test(key))), [`abs-rare-${code}-${plan.first}`]);
    assert.deepEqual(page.wrong, []);
});
