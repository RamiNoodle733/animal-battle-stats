'use strict';
// The seven fights of the day in every language: a picture of each step on a phone and a laptop, and a list of what doesn't
// fit, what is still English and what reads the same as on the English page. The server's answers are made up here, so nobody
// is counted. The page to make an account comes last. Needs the built site on 8799 (or SITE=http://…). node scripts/daily-pictures.cjs <folder> [languages]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const sharp = require('sharp');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const folder = path.join(__dirname, '..', 'data', 'tongues');
const read = (...file) => JSON.parse(fs.readFileSync(path.join(folder, ...file), 'utf8'));
const all = fs.readdirSync(path.join(folder, 'daily')).map((name) => name.slice(0, 2));
const codes = process.argv[3] ? process.argv[3].split(',') : all;
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true };
const LAPTOP = { viewport: { width: 1366, height: 768 } };
const NOW = Date.UTC(2026, 11, 24, 12);

// Everything somebody can read now, with what sticks out of its box or off the screen.
const look = () => {
    const seen = (box) => { const { width, height } = box.getBoundingClientRect(); return width > 2 && height > 2 && box.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
    const [words, wrong] = [[], []];
    if (document.documentElement.scrollWidth > innerWidth + 1) wrong.push(`the page is ${document.documentElement.scrollWidth} wide`);
    for (const box of document.querySelectorAll('.xd *, .about *, .auth *')) {
        const own = [...box.childNodes].filter((node) => node.nodeType === 3 && node.data.trim()).map((node) => node.data.trim().replace(/\s+/g, ' ')).join(' ');
        if (!own || !seen(box) || box.closest('[aria-hidden="true"], .visually-hidden, noscript, .xd-chat, [data-tongues]')) continue;
        words.push(own);
        const { left, right } = box.getBoundingClientRect();
        if (left < -1 || right > innerWidth + 1) wrong.push(`off the screen: ${own.slice(0, 60)}`);
        if (box.scrollWidth > box.clientWidth + 2 && getComputedStyle(box).display !== 'inline') wrong.push(`${box.scrollWidth - box.clientWidth} px too long: ${own.slice(0, 60)}`);
    }
    return { words, wrong };
};

(async () => {
    const rules = await import('../astro/src/lib/extreme-diff.mjs');
    const { packGrades } = await import('../lib/extreme-pay.mjs');
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const DAY = rules.dayNumber(NOW);
    const animals = await (await fetch(`${SITE}/data/animals-lite.json`)).json();
    const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(animals.filter((animal) => rules.canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    // Today's seven: the closest win, one that is far too strong, one that is far too weak, and four ordinary ones.
    const rounds = rules.deal(DAY, pools);
    const used = new Set();
    const picks = rounds.map(({ slug, arena }, index) => {
        const ways = [...models[arena].keys()].filter((each) => each !== slug && !used.has(each)).map((each) => ({ slug: each, ...rules.fight(engine, models[arena].get(each), models[arena].get(slug), arena) }));
        const wins = ways.filter(({ end }) => end === 'win').sort((a, b) => a.hp - b.hp);
        const best = [wins[0], wins.at(-1), ways.filter(({ end }) => end === 'loss').sort((a, b) => b.hp - a.hp)[0], wins[Math.floor(wins.length / 5)], wins[Math.floor(wins.length / 3)], wins[1], wins[2]][index] || wins[0];
        used.add(best.slug);
        return best.slug;
    });
    const results = picks.map((slug, index) => rules.fight(engine, models[rounds[index].arena].get(slug), models[rounds[index].arena].get(rounds[index].slug), rounds[index].arena));
    const [score, grades] = [rules.totalOf(results), packGrades(results.map(({ grade }) => grade))];

    /* what the server says: a guest on one side, a player with rivals on the other */
    const row = (place, points, name, more = {}) => ({ place, score: points, name, username: name, animal: 'Gorilla', number: null, you: false, ...more });
    const top = [row(1, 655, 'Moss', { number: 4 }), row(2, 612, 'Pebble', { animal: 'African Lion' }), row(3, 590, null, { username: null, animal: null }), row(4, score, null, { username: null, animal: null, you: true })];
    const world = (mine) => ({ day: DAY, finished: 31, best: 655, mine, top, next: 37 });
    const extreme = (more) => ({ day: DAY, streak: 3, saving: false, last: DAY - 1, played: 3, top: 512, average: 430, game: null, ...more });
    const me = (more) => ({ id: 'p1', username: 'Me', displayName: 'Me', profileAnimal: 'Gorilla', level: 3, xp: 5, xpToNext: 150, battlePoints: 900, economy: { extreme: extreme(more), ready: 0, next: { id: 'frame-reef', name: 'Reef', kind: 'frame', price: 2500 } } });
    const paid = { day: DAY, picks, score, coins: 200 + score + 80, xp: 160, streak: 4, shielded: false, lines: [{ key: 'finish', coins: 200, xp: 100 }, { key: 'score', coins: score, xp: 40 }, { key: 'streak', coins: 80, xp: 20 }] };
    const rival = (name, animal, today, more = {}) => ({ username: name, displayName: name, animal, streak: 2, won: 1, lost: 2, today, ...more });
    const rivals = { most: 20, rivals: [rival('Moss', 'African Lion', { score: 655, grades }), rival('Pebble', 'Polar Bear', null), rival('Fern', 'Great White Shark', { score: 120, grades }, { won: 2, lost: 2 })], added: [rival('Birch', 'Gray Wolf', null)] };
    const GUEST = { 'GET me': { user: null }, 'GET providers': { google: true, roblox: true }, 'GET world': world(null), 'POST world': world({ place: 14, score, below: 17, staff: false }) };
    const PLAYER = { ...GUEST, 'GET me': { user: me() }, 'GET rivals': rivals, 'POST extreme': { action: 'extreme_diff', coins: paid.coins, xp: paid.xp, days: [paid], levelsGained: [], progression: { level: 3, xp: 145, xpToNext: 150 }, wallet: 900 + paid.coins, economy: { ...me().economy, extreme: extreme({ last: DAY, streak: 4, game: paid }) }, number: 37 } };

    const spoken = new Set(); // every text of the English page
    async function run(browser, code) {
        const names = code === 'en' ? Object.fromEntries(animals.map(({ s, n }) => [s, { name: n }])) : read(`${code}.json`).names;
        const ours = new Set(Object.values(names).map(({ name }) => name.toLowerCase()));
        const account = code === 'en' || fs.existsSync(path.join(folder, 'account', `${code}.json`));
        const lines = code === 'en' ? {} : { ...read(`${code}.json`).lines, ...read('daily', `${code}.json`).lines, ...(account ? read('account', `${code}.json`).lines : {}) };
        const english = new Set(Object.entries(lines).filter(([line, said]) => line !== said).map(([line]) => line));
        const same = (text) => spoken.has(text) && /\p{L}{3}/u.test(text) && !ours.has(text.toLowerCase()) && !/^(extreme|diff|high|mid|low|no|double|afk|battlepoints|community|level|moss|pebble|fern|birch|vs)\b/i.test(text) && lines[text] !== text;
        const shots = { phone: [], laptop: [] };
        const notes = new Set();
        const open = async (address, options, answers, script) => {
            const context = await browser.newContext({ ...options, locale: code === 'en' ? 'en-US' : code });
            if (script) await context.addInitScript(script);
            const page = await context.newPage();
            page.setDefaultTimeout(25000);
            page.on('pageerror', (error) => notes.add(`error: ${error}`));
            await page.clock.setFixedTime(NOW);
            await page.route(({ hostname }) => /googletagmanager|google-analytics/.test(hostname), (route) => route.abort());
            await page.route('**/api/**', (route) => {
                const data = answers[`${route.request().method()} ${new URL(route.request().url()).searchParams.get('action')}`];
                route.fulfill({ status: data ? 200 : 503, json: { success: Boolean(data), data: data || null } });
            });
            await page.goto(`${SITE}${address}`);
            if (code !== 'en') await page.waitForFunction((lang) => document.querySelector('.xd, .auth').lang === lang, code);
            await page.waitForFunction(() => document.querySelector('.auth') || ['over', 'pick'].includes(document.querySelector('.xd').dataset.phase) || document.querySelector('[data-play]:not([disabled])')); // a finished day opens on its score, a warm-up in its fight
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(500);
            return page;
        };
        const shoot = async (page, kind, step) => {
            await page.waitForTimeout(300);
            const { words, wrong } = await page.evaluate(look);
            for (const each of wrong) notes.add(`${kind} ${step}: ${each}`);
            for (const each of words) {
                if (code === 'en') spoken.add(each);
                else if (english.has(each)) notes.add(`${kind} ${step}: English: ${each.slice(0, 80)}`);
                else if (same(each)) notes.add(`${kind} ${step}: the same as in English: ${each.slice(0, 80)}`);
            }
            shots[kind].push(await page.screenshot({ type: 'png' }));
        };
        // Down the page, a screen at a time.
        const down = async (page, kind, step, screens) => {
            for (let screen = 0; screen < screens; screen += 1) {
                await shoot(page, kind, `${step} ${screen + 1}`);
                const more = await page.evaluate(() => { const box = document.querySelector('.auth-body') || document.querySelector('.screen') || document.scrollingElement; const scroller = box.scrollHeight > box.clientHeight + 4 ? box : document.scrollingElement; const before = scroller.scrollTop; scroller.scrollBy({ top: innerHeight * 0.86, behavior: 'instant' }); return scroller.scrollTop > before + 4; });
                if (!more) break;
            }
        };
        const phase = (page, want) => page.waitForFunction((name) => document.querySelector('.xd').dataset.phase === name, want);
        const skip = async (page) => { while (await page.evaluate(() => document.querySelector('.xd').dataset.phase === 'fight')) { await page.locator('[data-pit]').click({ force: true, timeout: 900 }).catch(() => {}); await page.waitForTimeout(60); } };
        const play = async (page, kind) => {
            await page.locator('[data-play]').click({ force: true });
            for (const [index, slug] of picks.entries()) {
                await phase(page, 'pick');
                if (!index) await shoot(page, kind, 'pick');
                await page.locator('[data-input]').fill(names[slug].name.slice(0, 3));
                if (index === 1) await shoot(page, kind, 'typing');
                await page.locator('[data-input]').fill(names[slug].name);
                const first = await page.locator('[data-list] li').first().getAttribute('data-slug');
                if (first !== slug) notes.add(`${names[slug].name} finds ${first}`);
                await page.locator(`[data-list] li[data-slug="${slug}"]`).click();
                if (index === 3) { await page.waitForTimeout(1500); await shoot(page, kind, 'fight'); }
                await skip(page);
                await page.waitForTimeout(700);
                if (index < 3) await shoot(page, kind, `verdict ${index + 1}`);
                await page.locator('[data-next]').click();
            }
            await phase(page, 'over');
            await page.waitForTimeout(3200);
        };

        // A guest: the start, the questions under it, the ten best.
        const start = await open('/extreme-diff', PHONE, GUEST);
        await down(start, 'phone', 'start', 4);
        await start.evaluate(() => (document.querySelector('.screen') || document.scrollingElement).scrollTo({ top: 0, behavior: 'instant' }));
        await start.locator('[data-best-open]').click();
        await shoot(start, 'phone', 'the best');
        // A friend's link, played to the end, and yesterday's answers.
        const guest = await open(`/extreme-diff?beat=612&day=${DAY + 1}`, PHONE, GUEST);
        await shoot(guest, 'phone', 'a friend’s link');
        await play(guest, 'phone');
        await down(guest, 'phone', 'score', 4);
        await guest.locator('[data-yesterday]').click();
        await shoot(guest, 'phone', 'answers');
        // Somebody with an account and rivals, whose last day was yesterday.
        const player = await open('/extreme-diff', PHONE, PLAYER);
        await player.waitForSelector('[data-lobby]:not([hidden])');
        await shoot(player, 'phone', 'player start');
        await player.context().close();
        const warm = await open('/extreme-diff#african-lion', PHONE, GUEST);
        await shoot(warm, 'phone', 'warm-up');
        await warm.context().close();
        const kept = `localStorage.setItem('abs-extreme-diff-${DAY}', JSON.stringify(${JSON.stringify({ picks, startedAt: null, score })}))`;
        const scored = await open('/extreme-diff', PHONE, PLAYER, kept);
        await phase(scored, 'over');
        await scored.waitForTimeout(3500);
        await down(scored, 'phone', 'player score', 3);
        // The same on a laptop.
        const wide = await open('/extreme-diff', LAPTOP, GUEST);
        await shoot(wide, 'laptop', 'start');
        await play(wide, 'laptop');
        await down(wide, 'laptop', 'score', 2);
        for (const page of [start, guest, scored, wide]) await page.context().close();
        // The page to make an account, with today's score waiting, and what it says when something is wrong.
        for (const [kind, size] of account ? [['phone', PHONE], ['laptop', LAPTOP]] : []) {
            const page = await open('/signup?returnTo=/extreme-diff', size, GUEST, kept);
            await shoot(page, kind, 'sign up');
            await page.locator('[name="username"]').fill('ab');
            await page.locator('[data-submit]').click();
            await down(page, kind, 'sign up, wrong name', 2);
            if (kind === 'phone') {
                await page.goto(`${SITE}/login`);
                await page.waitForTimeout(1200);
                await shoot(page, kind, 'log in');
            }
            await page.context().close();
        }

        for (const [kind, columns, width] of [['laptop', 3, 700], ['phone', 6, 390]]) {
            const cells = await Promise.all(shots[kind].map((shot) => sharp(shot).resize({ width }).toBuffer({ resolveWithObject: true })));
            const height = cells[0].info.height;
            await sharp({ create: { width: columns * (width + 10) - 10, height: Math.ceil(cells.length / columns) * (height + 10) - 10, channels: 3, background: '#777' } })
                .composite(cells.map(({ data }, index) => ({ input: data, left: (index % columns) * (width + 10), top: Math.floor(index / columns) * (height + 10) })))
                .jpeg({ quality: 84 }).toFile(path.join(out, `daily-${code}-${kind}.jpg`));
        }
        fs.writeFileSync(path.join(out, `daily-${code}.txt`), [...notes].join('\n'));
        console.log(`${code}: ${shots.phone.length} + ${shots.laptop.length} pictures, ${notes.size} notes\n${[...notes].map((note) => `   ${note}`).join('\n')}`);
    }

    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    let failed = 0;
    const attempt = (code) => run(browser, code).catch((error) => { failed += 1; console.log(`${code}: ${error.stack}`); });
    await attempt('en'); // first, to know what the English page says
    const queue = codes.filter((code) => code !== 'en');
    await Promise.all([1, 2, 3].map(async () => { while (queue.length) await attempt(queue.shift()); }));
    await browser.close();
    process.exitCode = failed ? 1 : 0;
})();
