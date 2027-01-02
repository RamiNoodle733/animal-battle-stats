'use strict';

// "Who barely beats an African Lion?" on the animal pages, the tier list, the rankings and Versus, tapped in a real browser:
// after npm run build, CHROME_CHANNEL=chrome node --test scripts/who-barely.test.js (BROWSER=webkit for Safari's engine).
// ORIGIN=https://animalbattlestats.com plays it there (nothing is sent). SHOTS=<folder> keeps photos. test/who-barely.test.js checks the rules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium, webkit } = require('playwright');
const pagesOnly = require('./pages-only');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const { LEFT } = require('./page-errors');

const dist = path.join(__dirname, '..', 'dist');
const DAY = 86400000;
let server, browser, origin, rules, animals, models, midnight;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(pagesOnly);
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    const read = async (file) => (process.env.ORIGIN ? (await fetch(`${origin}/${file.replace(/\.html$/, '')}`)).text() : fs.readFileSync(path.join(dist, file), 'utf8'));
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    rules = { ...await import('../astro/src/lib/extreme-diff.mjs'), ...await import('../astro/src/lib/barely.mjs') };
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    animals = new Map(JSON.parse(await read('data/animals-lite.json')).map((animal) => [animal.s, animal]));
    models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map([...animals.values()].filter((animal) => rules.canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    midnight = Number((await read('stats/african-lion.html')).match(/midnight = (\d+)/)[1]);
});
after(async () => { await browser?.close(); server?.close(); });

// The first noon from the day of the build on when nobody of these is an answer to that day's or the next day's fights.
function noon(...slugs) {
    for (let day = rules.dayNumber(midnight); ; day += 1) if (!slugs.some((slug) => rules.secretOn(day, pools).has(slug))) return rules.dayStart(day) + DAY / 2;
}
// What a visitor would see of the game before the tapped animal walks in: the opening screen, or the box to type in.
const SEEN = `window.seen = new Set(); (function look() { for (const [name, what] of [['.xd-intro', 'the opening screen'], ['[data-pick]', 'the box to type in']]) if (document.querySelector(name)?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) window.seen.add(what); requestAnimationFrame(look); })();`;
async function open(t, address, { now, width = 390, height = 664, script = '', motion = 'reduce' } = {}) {
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.wrong = [];
    // Safari's engine calls a request that was cut off (nobody answers for the accounts here) an error of the page.
    page.on('pageerror', (error) => { if (!LEFT.test(error.message)) page.wrong.push(error.message); });
    page.setDefaultTimeout(20000);
    await page.clock.install({ time: now });
    await page.addInitScript(SEEN + script);
    await page.goto(origin + address);
    return page;
}
const photo = async (page, name) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(500); // whatever comes in is in
    await page.screenshot({ path: path.join(process.env.SHOTS, `barely-${name}.png`) });
};
// The site's own letters are there, and whatever slides in has arrived.
const settled = (page) => page.waitForFunction(() => document.fonts.status === 'loaded' && document.getAnimations().every((one) => one.playState !== 'running' || one.effect.getComputedTiming().iterations === Infinity));
// Says where it got stuck: a page that was never left means the press went nowhere.
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-extreme]')?.dataset.phase === want, name).catch(async (error) => {
    const now = await page.evaluate(() => document.querySelector('[data-extreme]')?.dataset.phase || 'no game').catch(() => 'no answer');
    throw new Error(`${name} never came: ${page.url().replace(origin, '')} shows ${now} (${error.message.split('\n')[0]})`);
});

// Taps one of the three. The fight plays at once, ends the way the engine says, and leads to today's seven.
async function tapAndWatch(page, link) {
    const [, foe, mine] = (await link.getAttribute('href')).match(/^\/extreme-diff#([a-z0-9-]+)\/([a-z0-9-]+)$/);
    const arena = rules.arenaOf(engine, models, foe, pools);
    assert.match(await link.textContent(), new RegExp(`${animals.get(mine).n}$`));
    await link.evaluate((one) => one.click()); // a slow machine can't miss it
    await phase(page, 'verdict');
    assert.deepEqual(await page.evaluate(() => [...window.seen]), [], `${foe}/${mine}: neither on the way to the fight`);
    const fought = rules.fight(engine, models[arena].get(mine), models[arena].get(foe), arena);
    const said = await page.locator('[data-line]').textContent();
    if (fought.end === 'win') {
        assert.ok(said.includes(animals.get(mine).n + ' won'));
        assert.ok((await page.locator('[data-fight-math]').textContent()).startsWith(fought.hp + ' HP left'));
    } else if (fought.end === 'loss') assert.ok(said.includes(`${animals.get(foe).n} won with ${fought.hp} HP left`));
    assert.match(said, new RegExp(`^${fought.points ? `\\+${fought.points}` : 0} ${fought.points === 1 ? '' : 'points'}`.trimEnd()));
    assert.equal(await page.locator('[data-next]').textContent(), 'Play today’s 7 fights');
    assert.deepEqual(page.wrong, []);
    return fought;
}

test('an animal page: the question stands after the facts, seen without scrolling, and one tap is a fight', async (t) => {
    const now = noon('african-lion');
    const grades = [];
    for (let which = 0; which < 3; which += 1) {
        const page = await open(t, '/stats/african-lion', { now, motion: which ? 'reduce' : 'no-preference' });
        const card = page.locator('.wb').filter({ visible: true }).first();
        assert.equal(await card.locator('p.wb-q').textContent(), 'Who barely beats an African Lion?');
        assert.equal(await card.getByRole('group', { name: 'Who barely beats an African Lion?' }).getByRole('link').count(), 3, 'heard with its question');
        await settled(page);
        const [facts, box, bar] = [await page.locator('.quick-strength').filter({ visible: true }).first().boundingBox(), await card.locator('.wb-ask').boundingBox(), await page.locator('.dock').boundingBox().catch(() => null)];
        assert.ok(box.y >= facts.y + facts.height, 'after the facts they searched for');
        const names = await card.locator('.wb-three').boundingBox();
        assert.ok(bar && names.y + names.height <= bar.y, `on a small phone the three end at ${Math.round(names.y + names.height)}, the bar begins at ${Math.round(bar?.y || 0)}`);
        if (!which) await photo(page, 'lion-phone');
        const fought = await tapAndWatch(page, card.locator('.wb-three a').nth(which));
        grades.push(fought.grade);
        if (!which) await photo(page, 'lion-fought');
        if (which === 2) {
            await page.locator('[data-next]').click();
            await phase(page, 'pick');
            const [first] = rules.deal(rules.dayNumber(now), pools);
            assert.ok((await page.locator('[data-ask]').textContent()).includes(animals.get(first.slug).n), 'today’s first opponent');
        }
    }
    assert.equal(grades.filter((grade) => grade === 'extreme').length, 1, `one of the three barely wins: ${grades}`);
});

test('an animal page: "any other animal" opens the same question to type in, and on a laptop the card is there too', async (t) => {
    const page = await open(t, '/stats/polar-bear', { now: noon('polar-bear'), width: 1366, height: 768 });
    const card = page.locator('.wb').filter({ visible: true }).first();
    assert.ok((await card.boundingBox()).y < 600);
    await photo(page, 'polar-laptop');
    await card.locator('.wb-any').click();
    await phase(page, 'pick');
    assert.equal(await page.locator('[data-ask]').textContent(), 'Who barely beats a Polar Bear?');
    assert.deepEqual(page.wrong, []);
});

test('today’s and tomorrow’s opponents, and whoever nobody barely beats, lead to the day’s game instead', async (t) => {
    const today = rules.dayNumber(midnight);
    for (const [slug, day] of [[rules.deal(today, pools)[0].slug, today], [rules.deal(today + 1, pools)[6].slug, today], [rules.deal(today + 9, pools)[2].slug, today + 9], ['african-elephant', today]]) {
        const page = await open(t, `/stats/${slug}`, { now: rules.dayStart(day) + DAY / 2 });
        const card = page.locator('.wb').filter({ visible: true }).first();
        assert.equal(await card.locator('.wb-ask').count(), 0, `${slug} gives an answer away`);
        assert.equal(await card.locator('.wb-day').getAttribute('href'), '/extreme-diff');
        assert.ok(!(await page.content()).includes(`/extreme-diff#${slug}/`), slug);
        if (slug === 'african-elephant') await photo(page, 'elephant-phone');
        await card.locator('.wb-day').click();
        await page.waitForSelector('[data-play]:not([disabled])');
        assert.equal(await page.evaluate(() => document.querySelector('[data-extreme]').dataset.phase), 'intro');
        assert.deepEqual(page.wrong, []);
    }
});

test('a list asks about one of its own animals, takes no more room on a phone than the button did, and one tap is a fight', async (t) => {
    for (const [path, width, height] of [['/animals-with-stripes', 390, 664], ['/animals-that-start-with-n', 320, 568], ['/farm-animals', 1366, 768]]) {
        const html = process.env.ORIGIN ? await (await fetch(origin + path)).text() : fs.readFileSync(dist + path + '.html', 'utf8');
        const slug = html.match(/data-barely="([a-z0-9-]+)"/)[1];
        const page = await open(t, path, { now: noon(slug), width, height });
        const card = page.locator('.ln header .wb');
        assert.ok(await page.locator(`.ln :is(.ln-photos, .ln-names) a[href="/stats/${slug}"]`).count() || width < 760, `${slug} is on ${path}`);
        assert.match(await card.locator('.wb-q').first().textContent(), new RegExp(`^Who barely beats an? ${animals.get(slug).n}( underwater)?\\?$`));
        await settled(page);
        const [list, tile] = [await page.locator('.ln-three').boundingBox(), await card.boundingBox()];
        const seen = list.y + (width < 390 ? list.height / 2 : list.height);
        assert.ok(seen <= height - (width < 760 ? 58 : 0) && list.y + list.height < tile.y + (width < 760 ? 0 : 400), `${path}: the first animals of the list stand at ${Math.round(list.y)} to ${Math.round(list.y + list.height)}`);
        if (width < 760) assert.ok(tile.height <= 112, `${path}: ${tile.height} px`);
        else assert.ok(tile.y + tile.height <= list.y + list.height, 'beside the photos, so the list stays where it was');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        await photo(page, 'list-' + width);
        await tapAndWatch(page, card.locator('.wb-three a').first());
    }
});

test('the tier list asks about an animal of the tier just above, and it plays at once', async (t) => {
    for (const [width, height] of [[390, 664], [320, 568], [1366, 768]]) {
        const page = await open(t, '/tier-list', { now: noon('saltwater-crocodile'), width, height });
        const cards = await page.locator('.wb').evaluateAll((all) => all.map((card) => ({ slug: card.dataset.barely, above: Boolean(card.previousElementSibling.querySelector(`[href="/stats/${card.dataset.barely}"]`)) })));
        assert.ok(cards.length >= 4 && cards.length <= 7, `${cards.length} cards`);
        assert.deepEqual(cards.filter((card) => !card.above).map((card) => card.slug), [], 'it is about an animal they have just seen');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        const first = page.locator('.wb').first();
        await first.scrollIntoViewIfNeeded();
        await photo(page, `tiers-${width}`);
        if (width < 700) {
            // Wherever you are in a tier, its letter is on the screen, and the animals use the whole width.
            const seen = await page.evaluate(() => {
                const top = document.querySelector('.hud').getBoundingClientRect().bottom, bottom = innerHeight - 60, lost = [];
                for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 250) {
                    scrollTo(0, y);
                    for (const row of document.querySelectorAll('.tier-row')) {
                        const box = row.getBoundingClientRect(), letter = row.querySelector('.tier-badge').getBoundingClientRect();
                        const from = Math.max(top, box.top), to = Math.min(bottom, box.bottom);
                        if (to - from > 90 && (letter.top < from || letter.bottom > to)) lost.push(`${row.id} at ${y}`);
                    }
                }
                scrollTo(0, 0);
                const chips = [...document.querySelectorAll('.tier-row li')], line = chips.filter((chip) => chip.offsetTop === chips[0].offsetTop);
                return { lost, across: line.length, free: Math.round(chips[0].parentElement.getBoundingClientRect().right - line.at(-1).getBoundingClientRect().right) };
            });
            assert.deepEqual(seen, { lost: [], across: width === 390 ? 4 : 3, free: 6 });
        }
        if (width === 390) await tapAndWatch(page, first.locator('.wb-three a').nth(1));
    }
});

test('the tier list in Portuguese: a tap on an animal is a fight in Portuguese, and so are the three under a tier', async (t) => {
    const now = noon('gorilla', 'moose');
    const page = await open(t, '/pt/tier-list', { now, width: 320, height: 568 });
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    const cut = await page.evaluate(() => [...document.querySelectorAll('.tl-name, .tier-board .wb-three b')].filter((name) => name.checkVisibility({ contentVisibilityAuto: true }) && name.scrollWidth > name.clientWidth + 1).map((name) => name.textContent));
    assert.deepEqual(cut, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is too wide');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'tiers-pt-320.png') });
    const gorilla = page.locator('.tchip[href="/extreme-diff?lang=pt#gorilla"]');
    assert.match(await gorilla.textContent(), /Gorila/);
    await gorilla.tap();
    await page.waitForURL('**/extreme-diff?lang=pt#gorilla', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('[data-ask]')?.checkVisibility() && /Gorila/.test(document.querySelector('[data-ask]').textContent));
    assert.match(await page.locator('[data-ask]').textContent(), /^Quem ganha no sufoco/);
    assert.deepEqual(page.wrong, []);
});

test('somebody whose browser speaks Portuguese gets the way from the English tier list, nobody else', async (t) => {
    for (const [locale, line] of [['pt-BR', 'Tier list de animais'], ['en-US', null], ['sv-SE', null]]) {
        const context = await browser.newContext({ locale, viewport: { width: 390, height: 664 }, serviceWorkers: 'block' });
        t.after(() => context.close());
        await context.route('**/*', (route) => (new URL(route.request().url()).origin === origin && !route.request().url().includes('/api/') ? route.continue() : route.abort()));
        const page = await context.newPage();
        await page.goto(`${origin}/tier-list`);
        const own = page.locator('.tl-own');
        assert.equal(await own.isVisible(), Boolean(line), locale);
        if (line) assert.deepEqual([await own.textContent(), await own.getAttribute('href')], [line, '/pt/tier-list']);
    }
});

test('the strongest animals lead straight into a fight', async (t) => {
    const page = await open(t, '/rankings/strongest', { now: noon('orca') });
    await tapAndWatch(page, page.locator('[data-barely="orca"] .wb-three a').first());
});

test('a ranking asks under its first five, and the card follows sorting, filters and search', async (t) => {
    const page = await open(t, '/rankings/toughest', { now: noon('blue-whale') });
    const at = () => page.evaluate(() => {
        const row = document.querySelector('[data-ask-row]');
        const shown = [...row.parentElement.children].filter((one) => !one.hidden);
        return { hidden: row.hidden, place: shown.indexOf(row), before: shown.slice(0, Math.max(0, shown.indexOf(row))).map((one) => one.dataset.slug), about: row.dataset.about };
    });
    const start = await at();
    assert.equal(start.hidden, false);
    assert.ok(await page.evaluate(() => document.querySelector('.db-filters').offsetHeight) < 70, 'the filters are one line');
    assert.equal(start.place, 5);
    assert.ok(start.before.includes(start.about), 'about one of the five above it');
    await page.locator('[data-ask-row]').scrollIntoViewIfNeeded();
    await photo(page, 'toughest-phone');
    const room = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-ask-row] td')).padding);
    assert.equal(await room(), '8px 6px 9px', 'not stuck to its neighbours');
    await page.locator('[data-ask-row] p.wb-q').click();
    assert.match(page.url(), /rankings\/toughest$/, 'the row itself leads nowhere');
    assert.equal(await room(), '8px 6px 9px', 'and nothing jumps on a tap');
    // The blue whale is outside the opening rows by name and speed, but visible by attack.
    for (const [what, hidden] of [['name', true], ['speed', true], ['attack', false]]) {
        await page.locator(`[data-rank-by="${what}"]`).click();
        await page.clock.runFor(100); // the list follows one picture after the button
        const now = await at();
        assert.equal(now.hidden, hidden, `${what}: ${JSON.stringify(now)}`);
        if (!hidden) assert.equal(now.place, Math.max(5, now.before.indexOf(now.about) + 1), `${what}: ${JSON.stringify(now)}`);
    }
    const search = page.locator('.db-search input');
    await search.fill(animals.get(start.about).n);
    await page.clock.runFor(600);
    assert.equal((await at()).hidden, false);
    await search.fill('gecko');
    await page.clock.runFor(600);
    assert.equal((await at()).hidden, true, 'its animal is not in the list now');
    await search.fill('');
    await page.clock.runFor(600);
    assert.equal((await at()).hidden, false);
    await tapAndWatch(page, page.locator('[data-ask-row] .wb-three a').first());
});

test('Versus: somebody new gets the three under the result, whoever knows the game their next fight, and nothing covers anything', async (t) => {
    const now = noon('siberian-tiger', 'african-lion');
    for (const [width, height] of [[390, 664], [320, 568], [768, 1024], [1366, 650]]) {
        const page = await open(t, '/compare', { now, width, height });
        assert.equal(await page.locator('[data-next-three]').isVisible(), false, 'not before the fight');
        assert.equal(await page.locator('.vs-under p.wb-q').textContent(), 'Who barely beats an African Lion?');
        const gap = await page.evaluate(() => document.querySelector('.vs-under').getBoundingClientRect().top - document.querySelector('.vs').getBoundingClientRect().bottom);
        assert.ok(Math.abs(gap - 14) < 1, `${width}: ${gap} pixels between the fight screen and the card under it`);
        await page.locator('[data-fight]').evaluate((button) => button.click());
        const card = page.locator('[data-next-three]');
        await card.filter({ visible: true }).waitFor({ timeout: 60000 });
        await page.locator('.vs.has-fought').waitFor({ timeout: 60000 });
        assert.equal(await card.locator('.wb-q').textContent(), 'Who barely beats a Siberian Tiger?');
        assert.equal(await page.locator('.vs-under').isVisible(), false, 'not the same thing twice');
        await page.waitForTimeout(400);
        await photo(page, `versus-${width}`);
        const covered = await card.locator('a').evaluateAll((all) => all.filter((link) => { const box = link.getBoundingClientRect(); const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return !link.contains(top); }).length);
        assert.equal(covered, 0, `${width}: all three can be tapped`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        if (width === 390) await tapAndWatch(page, card.locator('a').first());
        assert.deepEqual(page.wrong, []);
    }
    // Another animal: the card under the screen was about the page's own two.
    const other = await open(t, '/compare?a=gorilla&b=cheetah', { now });
    await other.waitForFunction(() => document.querySelector('.vs') && !document.querySelector('.vs-under:not([hidden])'));
});

test('a matchup page and a human page have it too', async (t) => {
    for (const [address, about] of [['/compare/grizzly-bear-vs-gorilla', 'grizzly-bear'], ['/compare/human-vs-gorilla', 'gorilla']]) {
        const page = await open(t, address, { now: noon('gorilla', 'grizzly-bear') });
        assert.equal(await page.locator('.vs-under').getAttribute('data-barely'), about, address);
        await page.locator('[data-fight]').evaluate((button) => button.click());
        await page.locator('[data-next-three]').filter({ visible: true }).waitFor({ timeout: 60000 });
        await page.locator('.vs.has-fought').waitFor({ timeout: 60000 });
        await tapAndWatch(page, page.locator('[data-next-three] a').last());
    }
});

// The page of an animal used to be one screen tall here, and the card left its tabs no room at all.
test('an upright tablet keeps its tabs, and the whole page scrolls', async (t) => {
    for (const [width, height] of [[768, 954], [820, 1106]]) {
        const page = await open(t, '/stats/african-lion', { now: noon('african-lion'), width, height });
        for (const what of ['Stats', 'Sources']) {
            await page.locator('.profile [role=tab]', { hasText: what }).click();
            const pane = await page.locator('.profile [role=tabpanel]').filter({ visible: true }).boundingBox();
            assert.ok(pane.height > 200, `${width}: ${what} is ${pane.height} pixels tall`);
        }
        await page.locator('.profile [role=tab]', { hasText: 'Stats' }).click();
        await page.locator('#pane-stats .summary').scrollIntoViewIfNeeded();
        const [end, screen] = await page.evaluate(() => [document.querySelector('#pane-stats .summary').getBoundingClientRect().bottom, innerHeight]);
        assert.ok(end <= screen, `${width}: the end of the page is at ${end} of ${screen}`);
    }
});

test('the result says nothing untrue: a wild pig gets closer to a pygmy hippo than anybody we name, and one point is no "points"', async (t) => {
    for (const [fight, title, points] of [['pygmy-hippopotamus/ostrich', 'These barely win:', '+94 points'], ['african-lion/grizzly-bear', 'Nobody gets closer. Next best:', '+100 points'], ['bison/african-elephant', 'Closest wins you missed:', '+1']]) {
        const page = await open(t, `/extreme-diff#${fight}`, { now: noon('pygmy-hippopotamus', 'african-lion', 'bison') });
        await phase(page, 'verdict');
        assert.equal(await page.locator('[data-missed-title]').textContent(), title, fight);
        assert.equal(await page.locator('[data-line] > b').textContent(), points, fight);
        assert.deepEqual(page.wrong, []);
    }
});
