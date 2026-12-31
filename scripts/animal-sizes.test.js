'use strict';

// /animal-size-comparison, used in a real browser: after npm run build, CHROME_CHANNEL=chrome node scripts/animal-sizes.test.js
// SHOTS=<folder> keeps photos of it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');

let server, browser, origin = process.env.ORIGIN;
before(async () => {
    if (!origin) {
        server = http.createServer(pagesOnly);
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, address, { width = 390, height = 664, motion = 'reduce', locale = 'en-US' } = {}) {
    const touch = width < 800;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, locale, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.wrong = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    page.setDefaultTimeout(10000);
    await page.goto(origin + address);
    await page.waitForFunction(() => document.fonts.status === 'loaded' && !document.querySelector('.sz.is-coming'));
    return page;
}
const who = (page) => page.locator('[data-line] [data-one]:not([data-gone])').evaluateAll((all) => all.map((one) => one.dataset.one));
const add = async (page, text) => { await page.locator('[data-find]').fill(text); await page.locator('[data-add]').first().waitFor(); await page.locator('[data-find]').press('Enter'); };
const photo = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `sizes-${name}.png`) }); };
// Names under names, names over animals, animals over animals, or anything outside the picture; and photos that aren't there or are pressed flat.
const wrong = (page) => page.evaluate(() => {
    const frame = document.querySelector('[data-stage]').getBoundingClientRect(), bad = [];
    const words = (item) => { const range = document.createRange(), boxes = [...item.querySelectorAll('.sz-tag b, .sz-tag small')].map((part) => { range.selectNodeContents(part); return range.getBoundingClientRect(); }); return { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)), top: boxes[0].top, bottom: boxes.at(-1).bottom }; };
    const all = [...document.querySelectorAll('[data-line] [data-one]')].filter((item) => !item.dataset.gone).map((item) => ({ name: item.dataset.one, img: item.querySelector('img'), pic: item.querySelector('.sz-pic').getBoundingClientRect(), words: words(item) }));
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    for (const one of all) {
        for (const box of [one.pic, one.words]) if (box.left < frame.left - 1 || box.right > frame.right + 1 || box.top < frame.top - 1 || box.bottom > frame.bottom + 1) bad.push(`${one.name} is outside`);
        if (one.name !== 'person') { const { offsetWidth: w, offsetHeight: h, naturalWidth: nw, naturalHeight: nh } = one.img; if (one.img.complete && nw && Math.abs(w * nh / nw - h) > 1.5 + h * 0.03) bad.push(`${one.name} is pressed: ${w}x${h} of ${nw}x${nh}`); }
        for (const other of all) if (one !== other) for (const [a, b, what] of [[one.pic, other.pic, 'on'], [one.words, other.words, 'name on name of'], [one.words, other.pic, 'name on']]) if (hit(a, b)) bad.push(`${one.name} ${what} ${other.name}`);
    }
    return bad;
});

test('every page opens with everybody in place, on a phone, a tablet and a computer', async (t) => {
    for (const [width, height] of [[390, 664], [320, 568], [768, 954], [1366, 768]]) {
        const page = await open(t, '/animal-size-comparison', { width, height });
        const pages = await page.locator('.sz-sets a').evaluateAll((all) => all.map((link) => link.getAttribute('href')));
        assert.ok(pages.length >= 17);
        for (const address of width === 390 ? pages : pages.slice(0, 4)) {
            await page.goto(origin + address);
            await page.waitForFunction(() => document.fonts.status === 'loaded' && [...document.querySelectorAll('[data-line] img')].every((img) => img.complete));
            assert.deepEqual(await wrong(page), [], `${address} at ${width}`);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${address} is as wide as the screen at ${width}`);
        }
        assert.deepEqual(page.wrong, []);
    }
});

test('somebody adds animals, takes one out and starts empty', async (t) => {
    const page = await open(t, '/animal-size-comparison/bears');
    const first = await who(page);
    assert.equal(first[0], 'person');
    await add(page, 'komodo');
    await page.waitForFunction(() => document.querySelector('[data-one="komodo-dragon"]'));
    assert.deepEqual((await who(page)).sort(), [...first, 'komodo-dragon'].sort());
    assert.ok(await page.locator('[data-row="komodo-dragon"]').textContent());
    assert.deepEqual(await wrong(page), []);
    // The whole picture is on the screen again, under the header.
    assert.ok(await page.evaluate(() => { const top = document.querySelector('[data-stage]').getBoundingClientRect().top; return top >= 50; }), 'the picture came into sight');
    await photo(page, 'added');
    await page.locator('[data-pick="komodo-dragon"]').tap();
    assert.equal(await page.locator('[data-bar-name]').textContent(), 'Komodo Dragon');
    await page.locator('[data-bar-out]').tap();
    await page.waitForFunction(() => !document.querySelector('[data-one="komodo-dragon"]:not([data-gone])'));
    assert.deepEqual((await who(page)).sort(), first.sort());
    await page.locator('[data-clear]').tap();
    await page.waitForFunction(() => document.querySelectorAll('[data-line] [data-one]:not([data-gone])').length === 1);
    assert.deepEqual(await who(page), ['person']);
    assert.ok(await page.locator('[data-clear]').isHidden());
    assert.deepEqual(page.wrong, []);
});

test('what is said about a tapped animal never lies on it, nor behind the header or the menu', async (t) => {
    for (const [address, slugs, size] of [['/animal-size-comparison/bears', ['kodiak-bear', 'polar-bear', 'sun-bear'], {}], ['/animal-size-comparison/whales', ['blue-whale', 'narwhal'], {}], ['/animal-size-comparison/bears', ['kodiak-bear', 'sun-bear'], { width: 1366, height: 768 }]]) {
        const page = await open(t, address, size);
        for (const slug of slugs) {
            await page.locator(`[data-pick="${slug}"]`).evaluate((button) => button.click());
            await page.waitForTimeout(100);
            const [bar, animal, top, bottom] = await page.evaluate((name) => {
                const box = (selector) => { const { top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { top, bottom }; };
                const menu = document.querySelector('.dock, [data-dock]')?.getBoundingClientRect();
                return [box('[data-bar]'), box(`[data-one="${name}"] .sz-pic`), box('.hud').bottom, menu?.height ? menu.top : innerHeight];
            }, slug);
            assert.ok(bar.top >= animal.bottom - 1 || bar.bottom <= animal.top + 1, `${slug}: ${JSON.stringify([bar, animal])}`);
            assert.ok(bar.top >= top - 1 && bar.bottom <= bottom + 1, `${slug}: ${JSON.stringify([bar, top, bottom])}`);
        }
        assert.deepEqual(page.wrong, []);
    }
});

test('the button brings animals until the picture is full, and never the same one twice', async (t) => {
    const page = await open(t, '/animal-size-comparison', { width: 1366, height: 768 });
    // (the picture grows and moves the button, so a click by its place can land beside it)
    const random = () => page.locator('[data-random]').evaluate((button) => button.click());
    let before = (await who(page)).length;
    for (let i = 0; i < 9 && before < 14; i += 1) {
        await random();
        await page.waitForFunction((many) => document.querySelectorAll('[data-line] [data-one]:not([data-gone])').length > many, before);
        const now = await who(page);
        assert.equal(new Set(now).size, now.length);
        assert.deepEqual(await wrong(page), [], now.join());
        before = now.length;
    }
    assert.equal(before, 14, 'thirteen animals and the person');
    // Full: the next one takes somebody's place, but never the place of one that was asked for by name.
    const full = await who(page);
    await random();
    await page.waitForFunction((was) => [...document.querySelectorAll('[data-line] [data-one]:not([data-gone])')].some((one) => !was.includes(one.dataset.one)), full);
    const now = await who(page);
    assert.equal(now.length, 14);
    assert.equal(now.filter((one) => !full.includes(one)).length, 1);
    assert.deepEqual(await wrong(page), [], now.join());
    // (one that chance hasn't brought already)
    await add(page, [['moo', 'moose'], ['giraf', 'giraffe'], ['walru', 'walrus'], ['cheet', 'cheetah'], ['ostri', 'ostrich'], ['jagu', 'jaguar'], ['snow leo', 'snow-leopard']].find(([, slug]) => !now.includes(slug))[0]);
    await page.waitForFunction(() => /as many as fit/.test(document.body.textContent));
    assert.equal((await who(page)).length, 14);
    assert.deepEqual(page.wrong, []);
});

test('a picture somebody made is still there after a reload, and the words below it are about who stands in it', async (t) => {
    const page = await open(t, '/animal-size-comparison/bears');
    const first = await who(page), about = () => page.locator('[data-about]:not([hidden])').count();
    const words = await about();
    assert.ok(words >= 6);
    assert.equal(new URL(page.url()).hash, '');
    await add(page, 'mountain lion'); // the cougar's other name
    await page.waitForFunction(() => document.querySelector('[data-one="cougar"]'));
    assert.equal(await about(), words, 'every bear is still there');
    await page.locator('[data-out="polar-bear"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-one="polar-bear"]:not([data-gone])'));
    assert.equal(await about(), 0);
    const made = await who(page);
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.sz.is-coming') && document.querySelector('[data-one="cougar"]'));
    assert.deepEqual((await who(page)).sort(), made.sort());
    assert.equal(await about(), 0);
    await page.locator('[data-clear]').tap();
    await page.waitForFunction(() => document.querySelectorAll('[data-line] [data-one]:not([data-gone])').length === 1);
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.sz.is-coming'));
    assert.deepEqual(await who(page), ['person'], 'empty stays empty');
    // The page's own picture has the page's own address.
    await page.goto(`${origin}/animal-size-comparison/bears`);
    assert.deepEqual(await who(page), first);
    // One letter wrong is no reason to find nothing, and the suggestions aren't behind the menu.
    await page.locator('[data-find]').fill('girafe');
    await page.locator('[data-add="giraffe"]').waitFor();
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => document.querySelector('[data-found]').getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top));
    await page.locator('[data-find]').fill('dinosaur');
    await page.waitForFunction(() => /No animal called/.test(document.querySelector('[data-found]').textContent));
    assert.deepEqual(page.wrong, []);
});

test('small animals stand next to something small, two animals can fight, and a link brings the same picture back', async (t) => {
    const page = await open(t, '/animal-size-comparison', { width: 1366, height: 768 });
    await page.locator('[data-clear]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-line] [data-one]:not([data-gone])').length === 1);
    await add(page, 'ladybug');
    await page.waitForFunction(() => document.querySelector('[data-one="ladybug"]'));
    assert.equal(await page.locator('[data-one="person"] b').textContent(), 'Paper clip');
    assert.ok(await page.locator('[data-fight]').isHidden());
    await add(page, 'moose');
    await page.waitForFunction(() => document.querySelector('[data-one="moose"]'));
    assert.equal(await page.locator('[data-one="person"] b').textContent(), 'Person');
    assert.equal(await page.locator('[data-fight]').getAttribute('href'), '/compare?a=ladybug&b=moose');
    // Their own height, only in the page.
    await page.locator('[data-you]').fill('120');
    await page.waitForFunction(() => document.querySelector('[data-one="person"] b').textContent === 'You');
    assert.match(await page.locator('[data-one="person"] small').textContent(), /1\.2 m tall3 ft 11 in tall/);
    assert.deepEqual(await wrong(page), []);
    await page.locator('[data-share]').click();
    const link = await page.waitForFunction(async () => (await navigator.clipboard.readText()).split('\n').at(-1)).then((value) => value.jsonValue());
    assert.equal(link, `${origin}/animal-size-comparison#ladybug,moose`);
    const other = await open(t, '/animal-size-comparison#ladybug,moose,no-such-animal');
    assert.deepEqual(await who(other), ['person', 'moose', 'ladybug']);
    assert.deepEqual(await wrong(other), []);
    assert.deepEqual([...page.wrong, ...other.wrong], []);
});

test('feet for the United States, meters for everybody else', async (t) => {
    const page = await open(t, '/animal-size-comparison/bears'), other = await open(t, '/animal-size-comparison/bears', { locale: 'en-GB' });
    const seen = (one) => one.locator('[data-one="polar-bear"] small').innerText();
    assert.match(await seen(page), /ft/);
    assert.match(await seen(other), /\dm|\d.m /);
    await other.locator('[data-unit-btn="ft"]').tap();
    assert.match(await seen(other), /ft/);
});

test('with motion everybody still ends in the right place', async (t) => {
    const page = await open(t, '/animal-size-comparison', { motion: 'no-preference' });
    await add(page, 'moose');
    await page.waitForFunction(() => document.querySelector('[data-one="moose"]') && document.getAnimations().filter((one) => one.effect?.target?.closest?.('[data-stage]')).every((one) => one.playState === 'finished'));
    assert.deepEqual(await wrong(page), []);
    assert.equal(await page.locator('[data-line] [data-gone]').count(), 0);
    assert.deepEqual(page.wrong, []);
});
