'use strict';

// On a phone Versus is an arena: two big animals before the fight, a tap on one is the pick, the fight takes the room between the
// header and the buttons, and the result leaves them the rest (.ring in components/VsScreen.astro, ring() in scripts/versus.js).
// After npm run build:
//   CHROME_CHANNEL=chrome node --test scripts/big-fight.test.js
// BROWSER=webkit is Safari's engine, ORIGIN=<address> asks a server that runs already, SHOTS=<folder> keeps photos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const { LEFT } = require('./page-errors');

const safari = process.env.BROWSER === 'webkit';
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

async function open(t, at, width, height, before, reducedMotion = 'reduce') {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion, serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        return url.pathname.startsWith('/api/') ? route.fulfill({ status: 401, json: { success: false } }) : route.continue();
    });
    await before?.(page);
    await page.goto(origin + at, { waitUntil: before ? 'commit' : 'load' });
    if (before) return page;
    await page.waitForFunction(() => window.ABS_AUTH === 'guest' && document.fonts.status === 'loaded');
    return page;
}

const look = (page) => page.evaluate(() => {
    const at = (selector) => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
    const over = (selector) => { const box = at(selector); return Boolean(document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)?.closest(selector)); };
    const [hp, foot] = [at('.side-a [data-hp]'), at('[data-foot]')];
    return {
        a: at('.side-a [data-f-stage]'), b: at('.side-b [data-f-stage]'), ring: at('.ring'), hp, foot, head: at('.side-a .f-head'), count: at('.side-a [data-count-box]'), band: at('.vs-band'),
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
// Over, and the arena is small again: with motion switched off a size changes one frame later than its class.
const over = (page) => page.waitForFunction(() => !document.querySelector('.vs.is-fighting') && document.querySelector('.vs.has-fought')
    && !(document.querySelector('.ring').getBoundingClientRect().bottom > document.querySelector('[data-foot]').getBoundingClientRect().top));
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
        assert.ok(before.wide > Math.min(width, 700) * 0.4, `the bear is ${before.wide} wide on the first screen`);
        assert.ok(before.b.top >= before.hp.bottom - 1 && Math.max(before.a.bottom, before.b.bottom) <= before.count.top, 'an animal covers the bars or the numbers');
        assert.ok(before.ring.top < before.head.top && before.ring.left <= 0 && before.ring.right >= width && before.ring.bottom >= before.count.bottom, 'the arena leaves something out');
        assert.ok(before.band.bottom <= before.foot.top, 'the question covers the Extreme Diff band');
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-before-${safari ? 'safari-' : ''}${width}.png`) });
        // Somebody reads the stats and taps the button that stays in sight.
        await page.evaluate(() => document.querySelector('[data-fact="weight"], .t-row.fact').scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.locator('[data-vote-side=a]').tap();
        await begun(page);
        const big = await look(page);
        fits(big, width, 'the first fight');
        assert.ok(big.head.top >= 0 && big.hp.bottom < height / 3, 'the fight is out of sight');
        assert.ok(big.wide >= before.wide && big.wide > Math.min(width, 700) * 0.5, `the bear is ${big.wide} wide, before the fight ${before.wide}`);
        assert.match(big.picture, /land-800/);
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-${safari ? 'safari-' : ''}${width}.png`) });
        await over(page);
        const done = await look(page);
        assert.doesNotMatch(done.state, /in-ring/);
        assert.equal(done.band.bottom, 0, 'the band leaves with the fight');
        const gap = await page.locator('.console').evaluate(node => node.getBoundingClientRect().top) - done.ring.bottom;
        assert.ok(gap >= 0 && gap <= 5, 'no empty row after the fight');
        assert.equal(done.counts, true, 'the count can’t be tapped after the fight');
        await page.locator('[data-send]').waitFor();
        assert.deepEqual(await under(page), [], 'the bottom bar covers what comes after a fight');
        if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-after-${safari ? 'safari-' : ''}${width}.png`) });
        assert.ok(done.wide < big.wide, `the bear is still ${done.wide} wide`);
        // The same again: the buttons are taller now, and the arena still ends at them.
        await page.locator('[data-fight]').tap();
        await begun(page);
        fits(await look(page), width, 'the same fight again');
        await over(page);
        assert.deepEqual(page.wrong, []);
    });
}

test('a tap on an animal is the pick, and opens the list where nobody can pick', async (t) => {
    const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', 390, 664, null, 'no-preference');
    await page.locator('.side-b [data-f-art]').tap();
    await begun(page);
    assert.equal(await page.locator('[data-vote-side=b].picked').count(), 1);
    // On its way back the animal flies over the numbers: a tap there is for them.
    const way = await page.waitForFunction(() => {
        const stage = document.querySelector('.vs.left-ring .side-a [data-f-stage]');
        if (!stage?.getAnimations().some((each) => each.animationName?.startsWith('step-back'))) return false;
        const { left, right, top, bottom } = document.querySelector('.side-a [data-count-box]').getBoundingClientRect();
        return { hit: Boolean(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)?.closest('[data-count-box]')) };
    });
    assert.equal((await way.jsonValue()).hit, true, 'the animal catches a tap on the numbers');
    await page.locator('.c-foot[data-now=told]').waitFor();
    await page.waitForFunction(() => !document.querySelector('.side-a [data-f-stage]').getAnimations().length);
    await page.locator('.side-a [data-f-art]').tap();
    await page.locator('[data-picker]').waitFor();
    await page.locator('[data-pk-close]').tap();
    // The next two come in, and one of them is the pick again.
    await page.locator('[data-pick-next]').tap();
    await page.locator('.vs:not(.has-fought)').waitFor();
    await page.locator('.side-a [data-f-art]').tap();
    await page.locator('[data-vote-side=a].picked').waitFor();
    await begun(page);
    await over(page);
    // Five of one: no pick, so the list opens.
    await page.goto(origin + '/compare?a=gorilla&b=hippopotamus&na=5');
    await page.waitForFunction(() => window.ABS_AUTH === 'guest' && document.querySelector('[data-foot]').dataset.now === 'fight');
    await page.locator('.side-a [data-f-art]').tap();
    await page.locator('[data-picker]').waitFor();
    assert.deepEqual(page.wrong, []);
});

test('a tap on an animal from before the animals are here counts', async (t) => {
    let come;
    const wait = new Promise((resolve) => { come = resolve; });
    const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', 390, 664, (one) => one.route('**/data/animals-lite.json', async (route) => { await wait; await route.fallback(); }));
    await page.locator('[data-vote-side=b]').waitFor({ state: 'attached' }); // the page may still be arriving
    await page.locator('.side-b [data-f-art]').evaluate((art) => art.click());
    await page.locator('[data-vote-side=b].is-waiting').waitFor();
    come();
    await begun(page);
    assert.equal(await page.locator('[data-vote-side=b].picked').count(), 1);
    assert.equal(await page.locator('.is-waiting').count(), 0);
});

test('twenty wolves are twenty wolves: all of them in the arena, before, during and after the fight', async (t) => {
    const page = await open(t, '/compare?a=gray-wolf&b=polar-bear&na=20&nb=1', 390, 664);
    const count = page.locator('[data-count=b]');
    const pack = () => page.evaluate(() => {
        const ring = document.querySelector('.ring').getBoundingClientRect();
        return [...document.querySelectorAll('.side-a [data-f-art] img')].map((one) => { const box = one.getBoundingClientRect(); return box.width > 20 && box.left >= -8 && box.right <= innerWidth + 8 && box.top >= ring.top && box.bottom <= ring.bottom; });
    });
    await page.waitForFunction(() => document.querySelectorAll('.side-a [data-f-art] img').length === 20);
    assert.deepEqual(await pack(), Array(20).fill(true));
    // Above thirty it stays at thirty, and from a thousand on the number stands beside them.
    for (const [many, badge] of [[1000000, '×1,000,000'], [100, ''], [1, '']]) {
        await count.fill(String(many));
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('.side-b [data-f-art] img').count(), Math.min(many, 30));
        assert.equal(await page.locator('.side-b [data-crowd]').evaluate((node) => (node.hidden ? '' : node.textContent)), badge);
    }
    // A crowd keeps the same band and the same room as a single fighter.
    const band = () => page.evaluate(() => {
        const [arena, below] = ['.ring', '.console'].map((name) => document.querySelector(name).getBoundingClientRect());
        return { button: document.querySelector('.vs-band').offsetHeight, empty: Math.round(below.top - arena.bottom), below: Math.round(below.top) };
    });
    const still = () => page.waitForFunction(() => document.querySelector('.ring').getAnimations().every((each) => each.playState === 'finished'));
    await still();
    const crowd = await band();
    assert.equal(crowd.button, 50);
    assert.ok(crowd.empty >= crowd.button);
    await page.locator('[data-count=a]').fill('1');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.vs-band').offsetHeight > 40);
    await still();
    assert.equal((await band()).below, crowd.below);
    await page.locator('[data-count=a]').fill('20');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.side-a [data-f-art] img').length === 20);
    await page.waitForFunction((below) => Math.round(document.querySelector('.console').getBoundingClientRect().top) === below, crowd.below); // without motion a new size comes one picture later
    await still();
    assert.deepEqual(await band(), crowd);
    await page.locator('[data-fight]').tap();
    await begun(page);
    assert.deepEqual(await pack(), Array(20).fill(true));
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-pack${safari ? '-safari' : ''}.png`) });
    await over(page);
    assert.deepEqual(await pack(), Array(20).fill(true));
    await still();
    const after = await band();
    assert.ok(after.button === 0 && after.empty < 20, `${after.empty} empty after the fight`);
});

test('whoever lost brings as many as it takes, and then the other side does', async (t) => {
    const page = await open(t, '/compare?a=gray-wolf&b=polar-bear&na=2&nb=1', 390, 664);
    const bring = (side) => page.locator(`.side-${side} [data-more]`);
    const chance = async () => Number((await page.textContent('[data-chance-a]')).replace('%', ''));
    assert.equal(await page.locator('[data-more]:visible').count(), 0, 'nobody has lost yet');
    await page.locator('[data-fight]').tap();
    await over(page);
    assert.equal(await bring('b').isVisible(), false, 'the winner needs nobody');
    const many = Number((await bring('a').textContent()).match(/^Bring (\d+)$/)[1]);
    assert.ok(many > 2);
    await page.waitForFunction(() => document.querySelector('.side-a [data-more]').getAnimations().every((each) => each.playState === 'finished')); // it pops up
    const box = await bring('a').boundingBox();
    assert.ok(box.height >= 44 && box.y + box.height <= await page.evaluate(() => document.querySelector('.ring').getBoundingClientRect().bottom), 'too small, or under the arena');
    await bring('a').tap();
    await begun(page);
    assert.equal(await page.locator('[data-picker]').isVisible(), false, 'the tap went through to the animal under it');
    assert.equal(await page.inputValue('[data-count=a]'), String(many));
    assert.equal(await page.locator('[data-more]:visible').count(), 0);
    await over(page);
    assert.equal(await page.locator('.side-a.winner').count(), 1, 'it takes more than that');
    const enough = await chance();
    assert.ok(enough >= 50, String(enough));
    assert.match(await bring('b').textContent(), /^Bring \d+$/);
    assert.equal(await bring('a').isVisible(), false);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-bring${safari ? '-safari' : ''}.png`) });
    // One less would not have been enough.
    await page.locator('[data-count=a]').fill(String(many - 1));
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-more]:visible').count(), 0, 'a new fight, and nobody has lost it yet');
    await page.locator('[data-reveal-btn]').tap();
    assert.ok(await chance() <= 50 && await chance() < enough + 1);
});

test('two animals in one sentence, every number whole, and the verdict says how many the button brings', async (t) => {
    const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', 390, 664);
    const short = () => page.textContent('[data-in-short]');
    const cut = () => page.evaluate(() => [...document.querySelectorAll('.t-row b')].filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent));
    assert.equal(await short(), 'The Polar Bear is 2.6 times as heavy, the Siberian Tiger is 1.9 times as fast.');
    assert.match(await page.evaluate(async () => (await fetch(location.href)).text()), /data-in-short[^>]*>The Polar Bear is 2\.6 times as heavy, the Siberian Tiger is 1\.9 times as fast\.</, 'not the words Google reads');
    assert.ok(await page.locator('[data-in-short]').isVisible());
    assert.deepEqual(await cut(), []);

    const answer = (question) => page.locator('.faq details', { hasText: question }).locator('p').textContent();
    const said = (await answer('How many Siberian Tigers does it take to beat one Polar Bear?')).match(/^(\d+)\. One Siberian Tiger alone wins (\d+)% .+ together win (\d+)%/);
    assert.ok(Number(said[2]) < 50 && Number(said[3]) >= 50, said[0]);
    await page.locator('[data-vote-side=a]').tap();
    await over(page);
    assert.equal(await page.textContent('.side-b [data-more]'), `Bring ${said[1]}`);
    // The daily's three animals stand under the result, but not in the way of whoever reads.
    await page.locator('.wb-vs').waitFor();
    await page.locator('[data-ctab=verdict]').tap();
    await page.locator('.wb-vs').waitFor({ state: 'hidden' });
    // On a phone the words began under the buttons, and a tap on the tab seemed to do nothing.
    await page.waitForFunction(() => {
        const [tabs, first, foot, header] = ['.c-tabs', '[data-verdict-text] p', '[data-foot]', '.hud'].map((part) => document.querySelector(part).getBoundingClientRect());
        return tabs.top >= header.bottom && first.top > tabs.bottom && first.bottom < foot.top;
    });
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `big-fight-verdict${safari ? '-safari' : ''}.png`) });
    await page.locator('[data-ctab=tape]').tap();
    await page.locator('.wb-vs').waitFor();

    await page.goto(`${origin}/compare/human-vs-gorilla`);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    const men = (await answer('How many humans would it take to beat a gorilla?')).match(/^([\d,]+)\. /)[1];
    assert.match(await answer('Would 100 men beat a gorilla?'), /^(No|Probably not|More often than not, yes|Yes)\. .+ To watch 100 men vs 1 gorilla, put 100 next to the Human and press Fight\./);
    await page.locator('[data-fight]').tap();
    await over(page);
    assert.equal(await page.textContent('.side-a [data-more]'), `Bring ${men}`);

    await page.goto(`${origin}/compare?a=megalodon&b=peregrine-falcon`);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest' && document.fonts.status === 'loaded');
    assert.match(await short(), /^The Megalodon is [\d,]+ times as heavy, the Peregrine Falcon is [\d.]+ times as fast\.$/);
    assert.deepEqual(await cut(), []);
    assert.deepEqual(page.wrong, []);
});

test('"who wins?" on the home page: a tap on a name starts that fight, with the pick made', async (t) => {
    const page = await open(t, '/', 390, 664);
    const pick = page.locator('[data-daily-side=b]');
    const name = await pick.textContent();
    const size = await pick.boundingBox();
    assert.ok(size.height >= 44 && size.width >= 120, JSON.stringify(size));
    await pick.tap();
    await page.waitForURL(/\/compare/, { waitUntil: 'commit' });
    await begun(page);
    // The fight's own page can have the two the other way round.
    const [side, other] = await page.textContent('.side-b [data-f-name]') === name ? ['b', 'a'] : ['a', 'b'];
    assert.equal(await page.textContent(`.side-${side} [data-f-name]`), name);
    assert.equal(new URL(page.url()).hash, '', 'loading the page again would start it again');
    await over(page);
    assert.match(await page.getAttribute(`[data-vote-side=${side}]`, 'class'), /picked/);
    assert.doesNotMatch(await page.getAttribute(`[data-vote-side=${other}]`, 'class'), /picked/);
    assert.equal(await page.getAttribute('[data-call]', 'data-state'), 'called');
    await page.reload();
    await page.waitForFunction(() => window.ABS_AUTH === 'guest');
    await page.waitForTimeout(700);
    assert.equal(await page.locator('.vs.is-fighting, .vs.has-fought').count(), 0);
    assert.deepEqual(page.wrong, []);
});

test('a phone that can buzz feels the hits, but not with the sound off', async (t) => {
    const felt = async (sound) => {
        const page = await open(t, '/compare/polar-bear-vs-siberian-tiger', 390, 664, (fresh) => fresh.addInitScript((set) => {
            localStorage.setItem('abs-sfx', set);
            window.felt = [];
            Object.defineProperty(navigator, 'vibrate', { value: (pattern) => window.felt.push(pattern) });
        }, sound), 'no-preference');
        await page.waitForFunction(() => window.ABS_AUTH === 'guest');
        await page.locator('[data-vote-side=a]').tap();
        await over(page);
        return page.evaluate(() => window.felt);
    };
    const [on, off] = await Promise.all([felt('on'), felt('off')]);
    assert.ok(on.length >= 4 && on.slice(0, -1).every((each) => each < 50), JSON.stringify(on));
    assert.equal(on.at(-1).length, 3, 'the last one is the knockout');
    assert.deepEqual(off, []);
});

test('five against one in water: under water, and nobody stands outside', async (t) => {
    const page = await open(t, '/compare?a=gorilla&b=hippopotamus&na=5&arena=water', 390, 664);
    // In Safari they once grew over the name and the numbers.
    const inside = () => page.evaluate(() => {
        const stage = document.querySelector('.side-a [data-f-stage]').getBoundingClientRect();
        return [...document.querySelectorAll('.side-a [data-f-art] img')].filter((one) => { const box = one.getBoundingClientRect(); return box.top < stage.top - 2 || box.bottom > stage.bottom + 2; }).length;
    });
    await page.waitForFunction(() => document.querySelectorAll('.side-a [data-f-art] img').length === 5);
    assert.equal(await inside(), 0, 'before the fight some of the five stand outside');
    await page.locator('[data-fight]').tap();
    await begun(page);
    const now = await look(page);
    fits(now, 390, 'five gorillas');
    assert.match(now.picture, /water-800/);
    const five = await page.locator('.side-a [data-f-art] img').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
    assert.equal(five.length, 5);
    assert.ok(five.every((one) => one.left >= -40 && one.right <= 390 && one.width > 40), JSON.stringify(five));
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
