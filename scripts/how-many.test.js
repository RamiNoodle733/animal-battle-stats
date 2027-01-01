'use strict';

// After the site build. BROWSER=webkit for Safari, SHOTS=<directory> to keep the four states.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const playwright = require('playwright');
const { pictureWidths } = require('./page-ready');

const safari = process.env.BROWSER === 'webkit';
const shots = process.env.SHOTS;
let server, browser, origin;
before(async () => {
    if (shots) fs.mkdirSync(shots, { recursive: true });
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : {
        channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined)
    });
});
after(async () => { await browser?.close(); server?.close(); });

const cases = [
    { at: '/compare/hyena-vs-gray-wolf', number: 2, odds: 53, side: 'b', word: 'gray wolves' },
    { at: '/compare/python-vs-reticulated-python', number: 2, odds: 69, side: 'a', word: 'pythons' },
    { at: '/compare/monarch-butterfly-vs-goblin-shark', number: null, odds: 3, side: 'a', word: 'monarch butterflies' },
    { at: '/de/gorilla-gegen-loewe', number: 3, odds: 62, side: 'a', word: 'Gorillas', german: true }
];

async function open(t, at, width, javaScriptEnabled = true) {
    const context = await browser.newContext({
        viewport: { width, height: width === 320 ? 568 : 844 }, isMobile: width < 500, hasTouch: width < 500,
        reducedMotion: 'reduce', serviceWorkers: 'block', javaScriptEnabled
    });
    t.after(() => context.close());
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        return url.pathname.startsWith('/api/') ? route.fulfill({ status: 401, json: {} }) : route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin + at);
    const box = page.locator('[data-many]');
    await box.scrollIntoViewIfNeeded();
    if (javaScriptEnabled) await page.locator('[data-many][data-ready]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    return { page, box };
}

for (const width of [320, 390, 1366]) for (const { at, number, odds, side, word, german } of cases) {
    test(`${at} at ${width}: guess, reveal and watch the same counts`, async t => {
        const { page, box } = await open(t, at, width);
        const input = box.locator('input');
        const play = box.locator('[data-try]');
        const status = box.locator('[role=status]');
        const answer = box.locator('[data-answer]');
        const watch = box.locator('[data-watch]');
        const stage = box.locator('.stage');
        async function check(state) {
            assert.ok((await pictureWidths(box.locator('img'))).every(Boolean), state + ': every photo is there');
            const clipped = await box.evaluate(root => {
                const nodes = [root, ...root.querySelectorAll('h2, h2 span, button, input, .stage, img, summary, p, strong')];
                return nodes.filter(el => {
                    const r = el.getBoundingClientRect();
                    return r.width && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0);
                }).map(el => el.tagName + '.' + el.className);
            });
            assert.deepEqual(clipped, [], state);
            if (shots) await box.screenshot({ path: path.join(shots, [safari ? 'webkit' : 'chrome', at.split('/').pop(), width, state].join('-') + '.png') });
        }
        assert.equal(await input.inputValue(), '1');
        assert.equal(await answer.isVisible(), false);
        assert.equal(await watch.isVisible(), false);
        assert.equal(await box.locator('[data-question]').isVisible(), Boolean(german));
        await check('before');
        const stageHeight = (await stage.boundingBox()).height;
        await play.click();
        assert.match(await status.innerText(), !number ? /Not even 1,000/ : german ? /Zu wenig/ : /Not enough/);
        assert.ok((await box.locator('[data-question]').innerText()).includes(word));
        await check('not-enough');
        await box.locator('.steps button').last().click();
        assert.equal(await input.inputValue(), '2');
        assert.equal(await watch.isVisible(), false);
        await box.locator('.steps button').first().click();
        assert.equal(await input.inputValue(), '1');
        await input.fill('11');
        assert.equal(await stage.locator('img').count(), 12);
        await input.fill('23');
        assert.equal(await stage.locator('img').count(), 2);
        assert.equal(await stage.locator('strong:visible').innerText(), '×23');
        await check('multiplier');
        if (number) {
            await input.fill(String(number + 4));
            await play.click();
            assert.match(await status.innerText(), german ? /4 mehr/ : /4 more/);
        }
        await input.fill(String(number || 1000));
        await play.click();
        assert.match(await status.innerText(), new RegExp('\\b' + odds + ' (?:times out of|von) 100'));
        assert.match(await status.innerText(), number ? german ? /Genau genug/ : /Just enough/ : /Not even 1,000/);
        assert.equal((await stage.boundingBox()).height, stageHeight);
        await check(number ? 'just-enough' : 'limit');
        await box.locator('summary').click();
        assert.ok(await answer.isVisible());
        assert.ok((await answer.innerText()).includes(number ? number + ' ' + word : 'Not even 1,000'));
        await check('answer');
        await watch.click();
        await page.locator('[data-vs].is-fighting').waitFor();
        for (const key of ['a', 'b']) assert.equal(await page.locator(`[data-count="${key}"]`).inputValue(), key === side ? String(number || 1000) : '1');
    });
}

test('the folded answer works before any script runs', async t => {
    const { box } = await open(t, cases[0].at, 320, false);
    assert.equal(await box.locator('.play').isVisible(), false);
    assert.equal(await box.locator('.blind').isVisible(), false);
    assert.ok(await box.locator('[data-question]').isVisible());
    assert.equal(await box.locator('[data-question]').innerText(), 'How many gray wolves beat one hyena?');
    await box.locator('summary').click();
    assert.equal(await box.locator('[data-answer]').innerText(), 'It takes 2 gray wolves to beat one hyena in our battle calc.');
});

test('Enter keeps the result through blur, and the button submits a new count', async t => {
    const { box } = await open(t, cases[0].at, 390);
    const input = box.locator('input');
    const status = box.locator('[role=status]');
    await input.fill('2');
    await input.press('Enter');
    assert.match(await status.innerText(), /Just enough/);
    await input.blur();
    assert.match(await status.innerText(), /Just enough/);
    assert.ok(await box.locator('[data-watch]').isVisible());
    await input.fill('3');
    assert.equal(await box.locator('[data-watch]').isVisible(), false);
    await box.locator('[data-try]').click();
    assert.match(await status.innerText(), /1 more than it takes/);
});

test('changing arena reverses the underdog and clears a previous answer', async t => {
    const { page, box } = await open(t, '/compare/great-white-shark-vs-saltwater-crocodile', 390);
    await box.locator('[data-try]').click();
    assert.match(await box.locator('[data-question]').innerText(), /How many saltwater crocodiles/);
    await box.locator('summary').click();
    await page.locator('[data-arena=land]').click();
    assert.equal(await box.locator('[data-answer]').isVisible(), false);
    assert.equal(await box.locator('[data-watch]').isVisible(), false);
    await box.locator('[data-try]').click();
    assert.match(await box.locator('[data-question]').innerText(), /How many great white sharks/);
    assert.match(await box.locator('[role=status]').innerText(), /Not even 1,000/);
});
