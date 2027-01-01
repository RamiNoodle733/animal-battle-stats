'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');
const guests = require('../data/guest-animals.json').animals;
const { codesBuy, gameRanking, fight, fullHealth, closePairs, packFight, packLink, packName, packNeeded, packRows, packWords, resultWords, shown, startHealth, format } = require('../astro/src/lib/game-fight.mjs');
const { upgrades, standings, siteSlugs, packSize } = require('../test/helpers/game-cards.cjs');
const { gameCodes } = require('../astro/src/lib/game-codes.mjs');
const { FIGHTS } = require('../discord/src/setup.mjs');
const { LEFT } = require('./page-errors');
const oneByOne = require('./one-by-one');
const ready = games.filter(game => gameRanking(game.animals.map(slug => ({ slug })), numbers[game.code]));
let browser, server, origin;

before(async () => {
    if (!ready.length) return;
    const playwright = require('playwright');
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function fits(page) {
    assert.ok(await page.evaluate(() => {
        const board = document.querySelector('.board-scroll');
        return document.documentElement.scrollWidth <= innerWidth && board.scrollWidth <= board.clientWidth + 1;
    }));
}

for (const game of games) for (const width of [320, 375, 1366]) {
    test(`${game.short} fight, shared pair, table and facts at ${width}px`, { skip: !ready.includes(game) && 'Cards not complete' }, async t => {
        const page = await browser.newPage({ viewport: { width, height: 812 }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
        t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (!url.pathname.startsWith('/api/')) return route.continue();
            return route.fulfill({ json: url.pathname === '/api/tally' ? { people: 0, animals: {} } : { success: true, data: { user: null } } });
        });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'share', { value: undefined });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
        });
        const path = '/tier-list/' + game.key;
        await page.goto(origin + path);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const box = page.locator('[data-game-fight]');
        const button = box.locator('[data-fight]');
        const picks = box.locator('select');
        const names = new Map(JSON.parse(await page.locator('[data-game-rate]').getAttribute('data-roster')));
        const cards = numbers[game.code];
        const slugs = siteSlugs(game);
        const ranked = gameRanking(slugs.map(slug => ({ slug })), cards);
        const animal = slug => ranked.find(entry => entry.slug === slug);
        for (const entry of ranked) assert.equal(names.get(entry.slug), entry.photo === false ? undefined : entry.name);
        const [a, b] = game.first.map(animal);
        assert.deepEqual(await picks.evaluateAll(list => list.map(el => el.value)), [a.slug, b.slug]);
        assert.deepEqual(await box.locator('.gf-photo').evaluateAll(list => list.map(el => Boolean(el.querySelector('img')) || el.textContent.trim())), [a, b].map(entry => entry.photo !== false || Boolean(guests[entry.slug]) || 'No photo yet'));
        const pool = closePairs(ranked);
        const armor = ranked.some(entry => entry.plates != null);
        if (a.grow != null && !armor) assert.doesNotMatch((await page.locator('.gf, .gn').allTextContents()).join(' ').replace('in 6 seconds', ''), /bite|second|amber|stamina/i);
        const result = fight(a, b);
        const words = resultWords(result, game.short, game.close);
        const bars = () => box.locator('.gf-health span').allTextContents();
        const labels = () => box.locator('.gf-card b span').allTextContents();
        const counts = () => box.locator('.gf-art').evaluateAll(list => list.map(el => el.dataset.many || ''));
        const heading = () => box.locator('#gf-title').textContent();
        assert.equal(await heading(), `Who wins a 1v1 in ${game.short}?`);
        const inView = locator => locator.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight);
        const pack = box.locator('[data-pack]');
        // “Send 5 Wolves” is there as soon as one of two has lost.
        const offer = (x, y) => {
            const { winner } = fight(x, y);
            const loser = winner?.animal === x ? y : x;
            const n = winner && packSize(winner.animal, loser);
            return n ? [`Send ${packName(loser, n)}`, 'That’s how many it takes'] : [];
        };
        const offered = async () => await pack.isVisible() ? pack.locator('b, small').allTextContents() : [];
        await fits(page);
        if (width === 375) {
            const dock = await page.locator('.dock').boundingBox();
            const rect = await button.boundingBox();
            assert.ok(rect.y > 0 && rect.y + rect.height <= (dock?.y ?? 812), JSON.stringify(rect));
            assert.ok(await button.evaluate(el => {
                const r = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
            }));
        }
        const options = await picks.first().locator('option').allTextContents();
        assert.deepEqual(options, ranked.map(entry => entry.name).sort((x, y) => x.localeCompare(y, 'en')));
        if (game.code === 'feral') {
            await picks.nth(0).selectOption('elephant-seal');
            await picks.nth(1).selectOption('polar-bear');
            assert.deepEqual(await bars(), ['elephant-seal', 'polar-bear'].map(slug => {
                const card = cards.animals[slug], armor = cards.classes[card.class].armor;
                return String(card.health) + (armor ? ' + ' + Number((card.health * armor).toPrecision(13)) + ' armor' : '');
            }));
        }
        await picks.nth(0).selectOption(a.slug);
        await picks.nth(1).selectOption(b.slug);
        // In one go, so that a slow machine can't finish the fight in between.
        assert.deepEqual(await button.evaluate(el => {
            el.click();
            const seen = [el.disabled, document.querySelector('[data-outcome]').hidden];
            el.click();
            return seen;
        }), [true, true]);
        await box.locator('[data-outcome]').waitFor();
        assert.equal(await box.locator('h3').textContent(), words.title);
        assert.equal(await box.locator('[data-outcome] p').first().textContent(), words.detail);
        assert.deepEqual(await bars(), result.sides.map(side => String(shown(side.left))));
        assert.equal(await box.locator('[data-compare]').getAttribute('href'), `/compare?a=${a.slug}&b=${b.slug}`);
        assert.deepEqual(await offered(), offer(a, b));
        await fits(page);
        await box.locator('[data-send]').click();
        const url = origin + path + '#' + a.slug + '/' + b.slug;
        assert.equal(await page.evaluate(() => window.copied), words.share + '\n' + url);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        let previous = [a.slug, b.slug];
        for (let i = 0; i < 3; i++) {
            const next = box.getByRole('button', { name: 'Next fight' });
            await next.scrollIntoViewIfNeeded();
            const thumb = await next.boundingBox();
            await next.click();
            const target = await button.boundingBox();
            assert.ok(Math.abs(thumb.y - target.y) < 3);
            assert.ok(thumb.x + thumb.width / 2 <= target.x + target.width);
            const pair = await picks.evaluateAll(list => list.map(el => el.value));
            assert.notDeepEqual([...pair].sort(), [...previous].sort());
            const fighters = pair.map(animal);
            if (game.then) assert.deepEqual(pair, game.then[i]); // the fights players ask for come first
            else {
                assert.ok(fighters.every(entry => ranked.indexOf(entry) < 25));
                assert.ok(fight(...fighters).winner && pool.some(([x, y]) => x === pair[0] && y === pair[1]));
            }
            assert.deepEqual(await bars(), fighters.map(startHealth));
            assert.ok(await button.isEnabled());
            await button.click();
            // Five taps in a row hit it five times, whatever the words above it and the button under it say.
            const again = await next.boundingBox();
            assert.ok(Math.abs(thumb.y - again.y) < 3, JSON.stringify([pair, thumb, again]));
            assert.deepEqual(await offered(), offer(...fighters));
            assert.ok((await pack.boundingBox()).y >= again.y + again.height);
            previous = pair;
        }
        await picks.nth(0).selectOption(a.slug);
        await picks.nth(1).selectOption(a.slug);
        assert.deepEqual(await bars(), [startHealth(a), startHealth(a)]);
        await button.click();
        assert.match(await box.locator('h3').textContent(), /draw/);
        assert.equal(await box.locator('[data-outcome] p').first().textContent(), resultWords(fight(a, a), game.short).detail);
        assert.deepEqual(await offered(), []);
        // The loser comes back with as many as it takes, from either side.
        const [small, big] = game.packs.map(pair => pair.map(animal)).find(([a, b]) => fight(a, b).winner?.animal === b && packSize(b, a) > 1);
        const n = packSize(big, small);
        for (const side of [0, 1]) {
            const inOrder = (x, y) => side ? [y, x] : [x, y];
            await page.emulateMedia({ reducedMotion: 'no-preference' });
            await picks.nth(side).selectOption(small.slug);
            await picks.nth(1 - side).selectOption(big.slug);
            await button.click();
            await box.locator('h3').waitFor();
            assert.deepEqual(await offered(), ['Send ' + packName(small, n), 'That’s how many it takes']);
            await pack.scrollIntoViewIfNeeded();
            assert.deepEqual(await pack.evaluate(el => {
                el.click();
                const root = el.closest('.gf');
                return [root.querySelector('[data-fight]').hidden, getComputedStyle(el.closest('[data-outcome]')).visibility,
                    [...root.querySelectorAll('.gf-card b span')].map(el => el.textContent), [...root.querySelectorAll('.gf-health span')].map(el => el.textContent),
                    [...root.querySelectorAll('.gf-art')].map(el => getComputedStyle(el, '::after').content)];
            }), [true, 'hidden', inOrder(packName(small, n), big.name), inOrder(shown(n * fullHealth(small)) + '', startHealth(big)), inOrder(`"×${n}"`, '""')]);
            await box.locator('h3').waitFor();
            assert.equal(await heading(), inOrder(n, 1).join(' vs ') + ' in ' + game.short);
            const ended = packFight(big, small, n), said = packWords(ended, n, game.short), link = packLink(big, small, n);
            assert.match(said.title, / win$/);
            assert.equal(await box.locator('h3').textContent(), said.title);
            assert.equal(await box.locator('[data-outcome] p').first().textContent(), said.detail);
            assert.deepEqual(await bars(), inOrder(shown(ended.winner.left) + '', '0'));
            assert.deepEqual(await counts(), inOrder('×' + ended.standing, ''));
            assert.deepEqual(await offered(), []);
            assert.equal(await box.locator('[data-compare]').getAttribute('href'), `/compare?a=${inOrder(small, big)[0].slug}&b=${inOrder(small, big)[1].slug}&n${'ab'[side]}=${n}`);
            assert.equal(new URL(page.url()).hash, link);
            if (width < 1000) assert.ok(await inView(box.locator('.gf-card').first()) && await inView(box.locator('h3')));
            await fits(page);
            await box.locator('[data-send]').click();
            assert.equal(await page.evaluate(() => window.copied), said.share + '\n' + origin + path + link);
            // Another animal or another fight is one against one again.
            if (side) await picks.nth(0).selectOption(a.slug);
            else await box.getByRole('button', { name: 'Next fight' }).click();
            const now = (await picks.evaluateAll(list => list.map(el => el.value))).map(animal);
            assert.deepEqual([await labels(), await bars(), await counts()], [now.map(entry => entry.name), now.map(startHealth), ['', '']]);
            assert.equal(await heading(), `Who wins a 1v1 in ${game.short}?`);
            assert.ok(await button.isVisible());
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        // An animal that isn’t one of ours has its own picture, looks at the other one from both sides, and has no page to compare.
        for (const guest of ranked.filter(entry => entry.photo === false)) for (const side of [0, 1]) {
            await picks.nth(1 - side).selectOption(ranked.find(entry => entry.photo !== false).slug);
            await picks.nth(side).selectOption(guest.slug);
            const art = box.locator('.gf-photo').nth(side), img = art.locator('img');
            assert.match(await img.evaluate(el => el.decode().then(() => el.naturalWidth > 100 && el.currentSrc)), new RegExp(`/images/animals/v/${guest.slug}-`));
            assert.equal(await art.evaluate(el => el.classList.contains('flip')), guests[guest.slug].left !== Boolean(side));
            assert.equal(await img.getAttribute('sizes'), await box.locator('.gf-photo').nth(1 - side).locator('img').getAttribute('sizes'));
            await button.click();
            assert.ok(await box.locator('[data-outcome]').isVisible() && await box.locator('[data-compare]').isHidden());
        }
        await page.goto('about:blank');
        await page.goto(url);
        assert.deepEqual(await picks.evaluateAll(list => list.map(el => el.value)), [a.slug, b.slug]);
        assert.ok(await button.isEnabled() && await button.isVisible());
        assert.ok(await inView(button));
        // A pack in the link stands ready, and nothing else with a number does.
        const last = packRows(ranked).at(-1)[1].at(-1), most = packNeeded(ranked[0], last), full = packLink(ranked[0], last, most);
        const open = async hash => {
            await page.goto('about:blank');
            await page.goto(origin + path + hash);
            return [await picks.evaluateAll(list => list.map(el => el.value)), await labels()];
        };
        assert.deepEqual(await open(full), [[last.slug, ranked[0].slug], [packName(last, most), ranked[0].name]]);
        assert.deepEqual(await counts(), ['×' + most, '']);
        assert.equal(await heading(), `${most} vs 1 in ${game.short}`);
        assert.ok(await button.isEnabled() && await inView(button));
        await button.click();
        assert.equal(await box.locator('h3').textContent(), packName(last, most) + ' win');
        // Too few of them: the button has the right number.
        await open(packLink(ranked[0], last, most - 1));
        await button.click();
        assert.deepEqual(await offered(), ['Send ' + packName(last, most), 'That’s how many it takes']);
        const pair = last.slug + '/' + ranked[0].slug;
        for (const hash of ['#0-' + pair, '#1-' + pair, '#51-' + pair, '#05-' + pair, '#five-' + pair, '#5-unicorn/' + ranked[0].slug, '#5-' + last.slug + '/unicorn', '#5-' + last.slug]) {
            assert.deepEqual(await open(hash), [[a.slug, b.slug], [a.name, b.name]], hash);
        }
        // The list under the tiers: a tap sets the same fight.
        const tiles = page.locator('.gn-packs .tchip');
        assert.equal(await tiles.count(), ranked.slice(1).filter(a => packSize(ranked[0], a)).length);
        assert.deepEqual(await page.locator('.gn-packs').evaluate(el => {
            for (const item of el.querySelectorAll('li')) item.style.contentVisibility = 'visible';
            // Nothing is cut off, and a word never breaks in the middle, only at its own hyphen.
            return [...el.querySelectorAll('.tl-name, .tier-label')].filter(item => {
                const range = document.createRange();
                range.selectNodeContents(item.lastChild);
                const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
                return item.scrollWidth > item.clientWidth + 1 || lines > item.lastChild.textContent.trim().split(/[\s\u00ad-]+/).length;
            }).map(item => item.textContent);
        }), []);
        await tiles.last().scrollIntoViewIfNeeded();
        await tiles.last().click();
        await page.waitForFunction(name => document.querySelector('.gf-card b span').textContent === name, packName(last, most));
        assert.ok(await inView(button));
        const table = page.locator('table[data-stats]');
        const own = armor ? [['Armor', 'plates', 5], ['Stamina', 'stamina', 7]] : [['Special', 'special', 5], ['Swimming', 'swim', 7]];
        const columns = a.grow != null ? [['Wins', 'wins', 2], ['Damage', 'damage', 4], ['Speed', 'speed', 6], ...own, ['Grown up in', 'grow', 8],
            [cards.currency.replace(/^./, letter => letter.toUpperCase()), 'price', 9]] : [[cards.currency, 'price', 10]];
        for (const [header, key, column] of [['Health', 'health', 3], ...columns]) {
            if (!header) continue;
            // Its name gets an arrow as soon as the table is sorted by it.
            const sort = table.locator('thead button').filter({ hasText: new RegExp(`^${header}$`) });
            // In the middle of the screen: elsewhere the menu, the head or the table's fixed first column can lie on it.
            const press = async () => {
                await sort.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'end' }));
                await sort.click();
            };
            const values = () => table.locator(`tbody td:nth-child(${column})`).allTextContents();
            const sorted = ranked.map(entry => entry[key]).filter(Number.isFinite).sort((x, y) => y - x)
                .map(value => key === 'grow' ? value + ' min' : format(value));
            const missing = Array(ranked.length - sorted.length).fill('–');
            await press();
            assert.deepEqual(await values(), sorted.concat(missing));
            await press();
            assert.deepEqual(await values(), sorted.reverse().concat(missing));
        }
        const byName = table.getByRole('button', { name: 'Animal', exact: true });
        await byName.evaluate(el => el.scrollIntoView({ block: 'center' }));
        await byName.click();
        assert.deepEqual(await table.locator('tbody th').allTextContents(), options);
        const expected = standings(cards, slugs);
        assert.deepEqual(await page.locator('.gn-buys tbody a').allTextContents(), ['price', 'grow'].flatMap(key => upgrades(expected, key).map(entry => entry.name)));
        if (width <= 375) assert.equal((await table.locator('tbody th').first().boundingBox()).width, 150);
        assert.equal(await page.locator('.board-scroll .faq details[open]').count(), 1);
        assert.equal(await page.locator('.side .faq').count(), 0);
        const linked = a.photo === false ? ranked.find(entry => entry.photo !== false) : a;
        if (game.pages) {
            await table.locator(`a[href="${path}/${linked.slug}"]`).click();
            await page.locator(`[data-game-animal][data-slug="${linked.slug}"]`).waitFor();
            await page.goto(origin + path);
            await page.locator(`[data-game-board] a[href="#${linked.slug}"]`).click();
        } else await table.locator(`a[href="#${linked.slug}"]`).click();
        const detail = page.locator(`.gn details#${linked.slug}[open]`);
        await detail.waitFor();
        await fits(page);
        assert.equal(await detail.locator('a').count(), 1);
        assert.equal(await detail.locator('a').getAttribute('href'), '/stats/' + linked.slug);
        await page.goto(origin + path + '#' + b.slug);
        await page.locator(`.gn details#${b.slug}[open]`).waitFor();
        await page.goto(origin + path + '#real-animals');
        await page.locator('[data-other-boards] .tier-board').waitFor();
        assert.equal(await page.locator('[data-real]').getAttribute('aria-pressed'), 'true');
        await fits(page);
    });
}

// The local pages under the real address, because only there a copied code is counted.
for (const game of games) for (const width of [320, 390, 1366]) test(`${game.short} codes at ${width}px`, async t => {
    const live = 'https://animalbattlestats.com', phone = width < 760, sent = [], errors = [];
    const page = await browser.newPage({ viewport: { width, height: phone ? 664 : 768 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.exposeFunction('told', name => { sent.push(name); });
    await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'sendBeacon', { value: (url, name) => { window.told(String(name)); return true; } });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => {
            if (window.refused) throw new Error('Not allowed');
            window.copied = text;
        } } });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== live) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: url.pathname === '/api/tally' ? { people: 0, animals: {} } : { success: true, data: { user: null } } });
        return route.fulfill({ response: await route.fetch({ url: origin + url.pathname + url.search }) });
    });
    await oneByOne(page);
    await page.goto(live + '/tier-list/' + game.key);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const command = Object.keys(FIGHTS).find(name => FIGHTS[name].code === game.code);
    const enabled = process.env.PUBLIC_ABS_DISCORD === 'on' && game.daily && command;
    const discord = page.locator('[data-discord]');
    assert.equal(await discord.count(), enabled ? 1 : 0);
    if (enabled && width === 390) {
        const add = 'https://play.animalbattlestats.com/add';
        assert.equal(await discord.getAttribute('aria-label'), 'Add our Discord app, then type /' + command);
        assert.equal(await discord.getAttribute('rel'), 'noopener nofollow');
        assert.equal(await discord.getAttribute('href'), add);
        assert.ok(await discord.evaluate(el => {
            const r = el.getBoundingClientRect();
            return el.previousElementSibling.matches('[data-day-start]') && el.nextElementSibling.matches('.gf-rules')
                && r.height >= 44 && r.bottom <= document.querySelector('.dock').getBoundingClientRect().top;
        }));
        await page.context().route(add, route => route.fulfill({ contentType: 'text/html', body: '' }));
        const [tab] = await Promise.all([page.context().waitForEvent('page', { timeout: 8000 }), discord.tap()]);
        await tab.waitForURL(add);
        await tab.close();
        assert.deepEqual(sent.filter(name => name.endsWith('_discord')), [`fight_${game.code}_discord`]);
    }
    const codes = gameCodes(game), chip = page.locator('.tl-codes'), block = page.locator('#codes'), rows = block.locator('li');
    await fits(page);
    if (!codes) return assert.equal(await chip.count() + await block.count(), 0);
    const { works } = codes, last = works.length - 1;
    const head = await chip.evaluate(el => {
        const box = el.getBoundingClientRect(), title = document.getElementById('tl-title'), range = document.createRange();
        range.selectNodeContents(title);
        return { tall: box.height >= 44, wide: box.width >= 44, inside: box.left >= 0 && box.right <= innerWidth,
            lines: new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size, beside: box.top < title.getBoundingClientRect().bottom };
    });
    assert.deepEqual(head, { tall: true, wide: true, inside: true, lines: 1, beside: width > 320 || head.beside });
    // It leads there, and a second time too.
    for (let i = 0; i < 2; i++) {
        await chip.click();
        await page.waitForFunction(() => {
            const title = document.querySelector('#codes h2'), { left, top, width, height } = title.getBoundingClientRect();
            return document.elementFromPoint(left + width / 2, top + height / 2) === title;
        });
        await page.evaluate(() => { document.querySelector('.board-scroll').scrollTop = 0; scrollTo(0, 0); });
    }
    // “Who does the Wolf beat?” puts the two into the fight at the top, also a second time and after another one was picked.
    const buy = codesBuy(game, gameRanking(game.animals.map(slug => ({ slug })), numbers[game.code]), numbers[game.code].currency);
    const picks = page.locator('[data-game-fight] select'), ask = block.locator('.gc-buy a');
    assert.equal(await ask.count(), Number(Boolean(buy?.rival)));
    if (buy?.rival) for (let i = 0; i < 2; i++) {
        assert.ok(await ask.evaluate(el => el.offsetHeight >= 44 && el.scrollWidth <= el.clientWidth + 1));
        // A picture that loads late, still out of sight, never answers decode() in Safari: the whole group hung on that for 20 minutes.
        await block.locator('.gc-buy img').scrollIntoViewIfNeeded();
        await page.waitForFunction(() => { const img = document.querySelector('#codes .gc-buy img'); return img.complete && img.naturalWidth > 0; });
        await ask.click();
        const fighters = [buy.animal, buy.rival];
        await page.waitForFunction(() => { const { top, bottom } = document.querySelector('[data-fight]').getBoundingClientRect(); return top > 0 && bottom < innerHeight; });
        assert.deepEqual(await picks.evaluateAll(list => list.map(pick => pick.value)), fighters.map(({ slug }) => slug));
        await page.locator('[data-fight]').click();
        const { title } = resultWords(fight(...fighters), game.short, game.close);
        await page.waitForFunction(title => document.querySelector('[data-outcome] h3').textContent === title, title);
        await picks.nth(0).selectOption(game.animals.find(slug => slug !== buy.animal.slug));
    }
    assert.deepEqual(await rows.evaluateAll(list => list.map(row => {
        const code = row.querySelector('code'), button = row.querySelector('button'), look = getComputedStyle(code);
        return [code.textContent, look.userSelect || look.webkitUserSelect, parseFloat(look.fontSize) >= 17, button.offsetHeight >= 44 && button.offsetWidth >= 44, row.scrollWidth <= row.clientWidth + 1];
    })), works.map(({ code }) => [code, 'all', true, true, true]));
    const press = async (i, word) => {
        await rows.nth(i).getByRole('button').click();
        await page.waitForFunction(([i, word]) => document.querySelectorAll('#codes [data-say]')[i].textContent === word, [i, word]);
        assert.deepEqual(await block.locator('[data-say]').allTextContents(), works.map((_, at) => at === i ? word : 'Copy'));
    };
    for (const i of [0, last]) {
        await press(i, 'Copied');
        assert.equal(await page.evaluate(() => window.copied), works[i].code);
    }
    await fits(page);
    // Once per visit, also on the same page opened again.
    await page.reload();
    await press(0, 'Copied');
    assert.deepEqual(sent.filter(name => name.startsWith('codes_')), [`codes_${game.code}_copy`]);
    // Where the clipboard is closed the code stands there selected, and the old way to copy is tried.
    for (const word of ['Copied', 'Selected']) {
        await page.evaluate(old => { window.refused = true; document.execCommand = () => old; getSelection().removeAllRanges(); }, word === 'Copied');
        await press(last, word);
        assert.equal(await page.evaluate(() => getSelection().toString()), works[last].code);
    }
});
