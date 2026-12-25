'use strict';

// On a phone a fight on Versus takes the room between the header and the buttons, with both animals big in the arena
// (.in-ring in components/VsScreen.astro, ring() in scripts/versus.js). After npm run build:
//   CHROME_CHANNEL=chrome node --test scripts/big-fight.test.js
// BROWSER=webkit is Safari's engine, ORIGIN=<address> asks a server that runs already, SHOTS=<folder> keeps photos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');

const safari = process.env.BROWSER === 'webkit';
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('../server/standalone').handle);
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await playwright[safari ? 'webkit' : 'chromium'].launch(safari ? {} : { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, at, width, height) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => { if (!/ViewTransition|Transition was|due to access control checks/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        return url.pathname.startsWith('/api/') ? route.fulfill({ status: 401, json: { success: false } }) : route.continue();
    });
    await page.goto(origin + at);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest' && document.fonts.status === 'loaded');
    return page;
}

const look = (page) => page.evaluate(() => {
    const at = (selector) => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
    const over = (selector) => { const box = at(selector); return Boolean(document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)?.closest(selector)); };
    const [hp, foot] = [at('.side-a [data-hp]'), at('[data-foot]')];
    return {
        a: at('.side-a [data-f-stage]'), b: at('.side-b [data-f-stage]'), ring: at('.ring'), hp, foot, head: at('.side-a .f-head'),
        // Its size without the jumps of the fight.
        wide: document.querySelector('.side-a [data-f-art] img').offsetWidth,
        middle: Boolean(document.elementFromPoint(innerWidth / 2, (hp.bottom + foot.top) / 2)?.closest('.console')),
        counts: over('.side-a [data-count-box]'), picture: getComputedStyle(document.querySelector('.ring')).backgroundImage, state: document.querySelector('.vs').className
    };
});
const begun = async (page) => {
    await page.locator('.vs.in-ring').waitFor();
    await page.waitForFunction(() => ['.ring', '.side-a [data-f-stage]', '.side-b [data-f-stage]'].every((one) => document.querySelector(one).getAnimations().every((each) => each.playState === 'finished')));
};
// Everything one can tap once a fight is over, and where a phone's bottom bar begins.
const under = (page) => page.evaluate(() => {
    const dock = document.querySelector('.dock');
    const from = dock.checkVisibility() ? dock.getBoundingClientRect().top : innerHeight;
    return [...document.querySelectorAll('[data-foot] button, [data-foot] a')].filter((one) => one.checkVisibility() && one.getBoundingClientRect().bottom > from).map((one) => `${one.textContent.trim()} ends ${Math.round(one.getBoundingClientRect().bottom - from)} px under it`);
});
const over = (page) => page.waitForFunction(() => !document.querySelector('.vs.is-fighting') && document.querySelector('.vs.has-fought'));
function fits(now, width, name) {
    for (const side of ['a', 'b']) assert.ok(now[side].left >= -1 && now[side].right <= width + 1, `${name}: ${side} is cut off at the side`);
    assert.ok(now.b.top >= now.hp.bottom - 1, `${name}: the back one covers the health bars`);
    assert.ok(now.a.bottom <= now.foot.top + 1, `${name}: the front one goes behind the buttons`);
    assert.ok(Math.abs(now.ring.bottom - now.foot.top) < 2, `${name}: the arena ends at ${now.ring.bottom}, the buttons begin at ${now.foot.top}`);
    assert.ok(now.ring.top < now.head.top && now.ring.left <= 0 && now.ring.right >= width, `${name}: the arena leaves something out`);
    assert.equal(now.middle, false, `${name}: the stats lie over the fight`);
}

for (const [width, height] of [[390, 664], [375, 553], [320, 568], [768, 954]]) {
    test(`${width} x ${height}: a fight is big, is seen from further down the page too, and leaves everything as it was`, async (t) => {
        const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', width, height);
        const before = await look(page);
        // Somebody reads the stats and taps the button that stays in sight.
        await page.evaluate(() => document.querySelector('[data-fact="weight"], .t-row.fact').scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.locator('[data-vote-side=a]').tap();
        await begun(page);
        const big = await look(page);
        fits(big, width, 'the first fight');
        assert.ok(big.head.top >= 0 && big.hp.bottom < height / 3, 'the fight is out of sight');
        assert.ok(big.wide > before.wide * 1.7 && big.wide > Math.min(width, 700) * 0.5, `the bear is ${big.wide} wide, before the fight ${before.wide}`);
        assert.match(big.picture, /land-800/);
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-${safari ? 'safari-' : ''}${width}.png`) });
        await over(page);
        const done = await look(page);
        assert.doesNotMatch(done.state, /in-ring/);
        assert.equal(done.counts, true, 'the count can’t be tapped after the fight');
        await page.locator('[data-send]').waitFor();
        assert.deepEqual(await under(page), [], 'the bottom bar covers what comes after a fight');
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-after-${safari ? 'safari-' : ''}${width}.png`) });
        assert.ok(done.wide < big.wide * 0.7);
        // The same again: the buttons are taller now, and the arena still ends at them.
        await page.locator('[data-fight]').tap();
        await begun(page);
        fits(await look(page), width, 'the same fight again');
        await over(page);
        assert.deepEqual(page.wrong, []);
    });
}

test('five against one in water: under water, and nobody stands outside', async (t) => {
    const page = await open(t, '/compare?a=gorilla&b=hippopotamus&na=5&arena=water', 390, 664);
    await page.locator('[data-fight]').tap();
    await begun(page);
    const now = await look(page);
    fits(now, 390, 'five gorillas');
    assert.match(now.picture, /water-800/);
    const five = await page.locator('.side-a [data-f-art] img').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
    assert.equal(five.length, 5);
    assert.ok(five.every((one) => one.left >= -40 && one.right <= 390 && one.width > 50), JSON.stringify(five));
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-water${safari ? '-safari' : ''}.png`) });
    assert.deepEqual(page.wrong, []);
});

test('a phone held sideways has no room for it: the fight stays where it was', async (t) => {
    const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', 664, 390);
    await page.locator('[data-vote-side=a]').tap();
    await page.locator('.vs.is-fighting').waitFor();
    const now = await look(page);
    assert.doesNotMatch(now.state, /in-ring/);
    assert.ok(now.a.top >= now.hp.bottom - 1 && now.a.bottom <= now.foot.top + 1);
    await over(page);
    assert.deepEqual(page.wrong, []);
});
