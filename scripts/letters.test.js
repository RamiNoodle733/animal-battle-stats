'use strict';

// "Animals that start with N" in a real browser: the box that says what your animal is worth, the way into the game, and a small phone.
//   node --test scripts/letters.test.js        ORIGIN=<address> tests a running site
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');

let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const at = (page, name) => page.locator(`[data-letter-try] [data-${name}]`);
async function open(t, address, size = { width: 360, height: 640 }) {
    const context = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    await page.route(/google-analytics|googletagmanager|\/api\//, (route) => route.abort());
    await page.goto(origin + address);
    return page;
}
const type = async (page, words) => { await at(page, 'word').fill(words); await at(page, 'word').press('Enter'); };
const says = (page, words) => page.waitForFunction((want) => document.querySelector('[data-letter-try] [data-says]').textContent.includes(want), words);

for (const [width, height] of [[390, 844], [320, 568], [768, 1024], [1366, 768]]) {
    test(`Rare animals at ${width} by ${height}: read the names, jump by letter and try an answer`, async (t) => {
        const page = await open(t, '/rare-animals', { width, height });
        await page.evaluate(() => document.fonts.ready);
        const article = page.locator('.rar');
        const layout = await article.evaluate((root) => {
            const tiles = [...root.querySelectorAll('.rar-tiles li')].map((tile) => tile.getBoundingClientRect());
            const bottom = document.querySelector('.dock').getBoundingClientRect().top || innerHeight;
            return {
                columns: tiles.filter((tile) => tile.top === tiles[0].top).length,
                firstScreen: root.querySelector('.rar-first img').getBoundingClientRect().top >= 0 && tiles[0].top < bottom
            };
        });
        assert.equal(layout.columns, width >= 860 ? 4 : 2);
        if (width === 390) assert.ok(layout.firstScreen);
        await article.locator('.rar-jump a[href="#letters"]').click();
        const grid = article.locator('.rar-grid');
        assert.equal(await grid.isVisible(), width < 860);
        if (width < 860) {
            const links = grid.locator('a');
            assert.equal(await links.count(), 26);
            assert.ok(await links.evaluateAll((items) => items.every((a) => a.offsetWidth >= 44 && a.offsetHeight >= 44)));
            await grid.locator('a[href="#letter-n"]').click();
            await page.waitForFunction(() => {
                const box = document.querySelector('#letter-n h3').getBoundingClientRect();
                return location.hash === '#letter-n' && box.top >= document.querySelector('.hud').getBoundingClientRect().bottom &&
                    box.bottom <= (document.querySelector('.dock').getBoundingClientRect().top || innerHeight);
            });
            assert.equal(await page.locator('#letter-n h3 a').getAttribute('href'), '/animals-that-start-with-n');
        }

        await type(page, 'numbat');
        await at(page, 'got').waitFor();
        assert.equal(await at(page, 'name').textContent(), 'Numbat');
        assert.equal(await at(page, 'comparison').textContent(), 'Rarer than 3 of the 48 here.');
        await article.locator('.ln-credits summary').click();
        const clipped = await article.evaluate((root) => {
            const main = root.closest('main');
            const bad = [];
            if (document.documentElement.scrollWidth > innerWidth || main.scrollWidth > main.clientWidth) bad.push('page');
            for (const node of root.querySelectorAll('[data-rare-name], [data-name], .rar-left strong')) {
                const range = document.createRange();
                range.selectNodeContents(node);
                const parent = node.parentElement.getBoundingClientRect();
                for (const rect of range.getClientRects()) {
                    if (rect.left < Math.max(0, parent.left) - 1 || rect.right > Math.min(innerWidth, parent.right) + 1) bad.push(node.textContent);
                }
            }
            return bad;
        });
        assert.deepEqual(clipped, []);
        await article.evaluate(async (root) => {
            for (const img of root.querySelectorAll('img')) {
                if (!img.complete) {
                    img.scrollIntoView({ block: 'center' });
                    await new Promise((resolve) => requestAnimationFrame(resolve));
                }
            }
        });
        await page.waitForFunction(() => [...document.querySelectorAll('.rar img[src*="/images/rare/"]')].every((img) => img.complete && img.naturalWidth > 0));
        assert.deepEqual(page.wrong, []);
        await at(page, 'letter-play').click();
        await page.waitForURL(/\/rare-spawn$/);
    });
}

test('type an animal and see its points, then play', async (t) => {
    const page = await open(t, '/animals-that-start-with-n');
    await type(page, 'wolf');
    await says(page, 'That doesn’t start with N.');
    assert.equal(await at(page, 'got').isVisible(), false);
    await type(page, 'zzgrbl');
    await says(page, 'We don’t know that one.');
    await type(page, 'nurse shark');
    await at(page, 'got').waitFor();
    const { OPEN } = require('../astro/src/lib/heard.mjs');
    const { milesOf, stepOf } = require('../astro/src/lib/rare-scale.mjs');
    const miles = milesOf(require('../data/rare/names/n.json').animals.find(row => row[0] === 'Nurse shark')[1]);
    await page.waitForFunction(expected => document.querySelector('[data-letter-try] [data-points]').textContent === expected, OPEN ? '+' + miles + ' miles' : '+45');
    assert.equal(await at(page, 'name').textContent(), 'Nurse shark');
    assert.equal(await at(page, 'kind').textContent(), OPEN ? stepOf(miles).name : 'Uncommon');
    assert.match(await at(page, 'looks').textContent(), /^[\d,]+ look-ups on Wikipedia in November$/);
    assert.match(await at(page, 'photo').getAttribute('src'), /^\/images\/rare\/\w+\.webp$/);
    assert.deepEqual(page.wrong, []);
    await page.locator('[data-letter-try] [data-letter-play]').click();
    await page.waitForURL(/\/rare-spawn$/);
});

test('baby animal names work both ways on a 320 px phone', async (t) => {
    const page = await open(t, '/baby-animal-names', { width: 320, height: 568 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    for (const [typed, answer] of [
        ['hare', 'A baby hare is a leveret.'], ['labrador', 'A baby labrador is a puppy or a pup.'], ['what is a baby swan called', 'A baby swan is a cygnet.'],
        ['leveret', 'A leveret is a baby hare.'], ['asdfgh', 'We don’t know that one. Try another.'],
        ['pig', 'No pigs in this one. Try another.'], ['human', 'nice try.'], ['sloth', 'We don’t know a word for that one.']
    ]) {
        await type(page, typed);
        await says(page, answer);
        assert.equal(await at(page, 'got').isVisible(), /hare|leveret|swan/.test(typed));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, typed);
    }
    await page.locator('.ln-credits summary').click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.deepEqual(page.wrong, []);
});

test('X asks for a first letter too, not only for an X somewhere', async (t) => {
    const page = await open(t, '/animals-that-start-with-x');
    await type(page, 'fox');
    await says(page, 'That doesn’t start with X.');
    await type(page, 'x-ray tetra');
    await at(page, 'got').waitFor();
    assert.equal(await at(page, 'name').textContent(), 'X-ray tetra');
    assert.deepEqual(page.wrong, []);
});

test('animals with stripes: the page’s own list decides', async (t) => {
    const page = await open(t, '/animals-with-stripes');
    await type(page, 'polar bear');
    await says(page, 'We don’t have that one on this list.');
    await type(page, 'numbat');
    await at(page, 'got').waitFor();
    assert.equal(await at(page, 'name').textContent(), 'Numbat');
    assert.deepEqual(page.wrong, []);
    const sharks = await open(t, '/rare-sharks');
    await type(sharks, 'wolf');
    await says(sharks, 'That’s no shark.');
    await type(sharks, 'goblin');
    await at(sharks, 'got').waitFor();
    assert.equal(await at(sharks, 'name').textContent(), 'Goblin shark');
    assert.deepEqual(sharks.wrong, []);
});

test('the question fits both the hint and the box', async (t) => {
    for (const [path, wanted, answer, box] of [['/spiny-animals', 'a spiny animal', 'hedgehog'], ['/rare-crustaceans', 'a crustacean', 'lobster'], ['/animals-with-a-color-in-their-name', 'an animal with a color in its name', 'red panda', 'With a color in its name']]) {
        const page = await open(t, path);
        assert.equal(await at(page, 'word').getAttribute('placeholder'), box || wanted[0].toUpperCase() + wanted.slice(1));
        assert.equal(await page.locator('.kh h2').textContent(), `Stuck on ${wanted} in Krillion?`);
        await type(page, answer);
        await at(page, 'got').waitFor();
        assert.deepEqual(page.wrong, []);
    }
});

test('without a connection it says so, and the next try works', async (t) => {
    const page = await open(t, '/animals-that-start-with-n');
    let down = true;
    await page.route(/\/data\/rare\/names\//, (route) => (down ? route.abort() : route.continue()));
    await type(page, 'numbat');
    await says(page, 'No connection. Tap Go again.');
    down = false;
    await at(page, 'word').press('Enter');
    await at(page, 'got').waitFor();
    assert.equal(await at(page, 'name').textContent(), 'Numbat');
});

test('nothing is wider than a small phone, and every letter leads to its page', async (t) => {
    for (const address of ['/animals-a-to-z', '/animals-that-start-with-n', '/animals-that-start-with-x', '/animals-that-start-with-q', '/animals-with-horns-or-antlers', '/animals-native-to-south-america', '/animals-that-run-faster-than-humans', '/rare-ants-bees-and-wasps', '/']) {
        const page = await open(t, address, { width: 320, height: 568 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, address);
        if (address === '/animals-a-to-z') assert.equal(await page.locator('.az li a[href^="/animals-that-start-with-"]').count(), 26);
        assert.deepEqual(page.wrong, []);
    }
});
