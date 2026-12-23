// Two players on 360-pixel phones, in a real browser: from the message in the channel to today's board, then
// a slow network, leaving halfway, and the same game inside a Discord Activity frame.
//
//   CHROMIUM=<path> node test/phone.mjs [folder for pictures and video frames]
//
// Playwright comes from the site's own packages (npm ci in the folder above).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';
import { dayNumber } from '../../astro/src/lib/extreme-diff-day.mjs';
import { closest, deal } from '../../astro/src/lib/extreme-diff.mjs';
import { APP, CHANNEL, SERVER, standIn, startWorker } from './stand-in.mjs';

const require = createRequire(import.meta.url);
const pools = require('../../data/extreme-diff-fighters.json');
const animals = require('../.build/fighters.json');
const nameOf = (slug) => animals.find((animal) => animal.s === slug).n;
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });

const discord = await standIn();
const worker = await startWorker(discord);
// Without site isolation: a frame in a process of its own ignores the phone's pixel density and gets half its width.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--disable-features=IsolateOrigins,site-per-process', '--disable-site-isolation-trials', '--host-resolver-rules=MAP *.discordsays.com:80 127.0.0.1:8787'] });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (text) => console.log(`ok  ${text}`);

async function phone(user, name, options = {}) {
    discord.member(user, name);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...options });
    const page = await context.newPage();
    const errors = [];
    const hosts = new Set();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => hosts.add(new URL(request.url()).hostname));
    return { user, name, context, page, errors, hosts, game: page };
}
// Nothing sticks out sideways, and nothing on screen is cut off by its own box.
async function fits({ game, name }, where) {
    const wide = await game.evaluate(() => [...document.querySelectorAll('body *')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width && !node.closest('.xd-pit, .xd-back, .visually-hidden') && (box.right > innerWidth + 1 || box.left < -1);
    }).map((node) => node.className || node.tagName));
    assert.deepEqual(wide, [], `${name}, ${where}: wider than the phone`);
    assert.equal(await game.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name}, ${where}: scrolls sideways`);
}
const picture = async ({ page, name }, what) => { if (out) await page.screenshot({ path: path.join(out, `${name}-${what}.png`.toLowerCase()) }); };
// Every frame the browser paints, with its time, for the video.
async function film(player) {
    const session = await player.context.newCDPSession(player.page);
    const folder = path.join(out, `frames-${player.name}`.toLowerCase());
    mkdirSync(folder, { recursive: true });
    const times = [];
    session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        writeFileSync(path.join(folder, `${String(times.length).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64'));
        times.push(metadata.timestamp);
        session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 88 });
    return async () => { await session.send('Page.stopScreencast').catch(() => {}); writeFileSync(path.join(folder, 'times.json'), JSON.stringify(times)); };
}
const phase = (player, name) => player.game.waitForFunction((want) => document.querySelector('.xd').dataset.phase === want, name, { timeout: 60000 });

async function round(player, pick, { slow = 40, watch = true } = {}) {
    await phase(player, 'pick');
    if (pick) {
        await player.game.locator('[data-input]').pressSequentially(nameOf(pick), { delay: slow });
        await fits(player, 'picking');
        await player.game.locator(`[data-list] li[data-slug="${pick}"]`).tap();
    } else await player.game.locator('[data-panic]').tap();
    if (!watch) { await phase(player, 'fight'); await player.game.locator('[data-pit]').tap(); }
    await phase(player, 'verdict');
    await fits(player, 'the verdict');
}
const next = (player) => player.game.locator('[data-next]').tap();

async function openGame(player) {
    await player.page.locator('.board button', { hasText: /^Play$/ }).last().tap();
    await pause(900);
    await player.page.locator('.whisper button', { hasText: /game|playing/ }).last().tap();
    await phase(player, 'intro');
    await player.game.waitForFunction(() => !document.querySelector('[data-play]').disabled);
}

try {
    const day = dayNumber(Date.now());
    const fights = deal(day, pools);
    // Sensible, different picks for each player, found with the site's own rules.
    const fighters = require('../../lib/extreme.js').fightersOf(animals);
    const engine = require('../../js/battle-engine.js');
    const picks = (skips) => {
        const used = [];
        fights.forEach(({ slug, arena }, index) => used.push(closest(engine, fighters[arena], slug, arena, used, skips[index] + 1).at(-1).slug));
        return used;
    };

    /* ---------------------------------------- two players, a full day */

    const alex = await phone('400000000000000001', 'Alex');
    const sam = await phone('400000000000000002', 'Sam');
    await Promise.all([alex, sam].map(({ page, user }) => page.goto(`http://localhost:3333/?user=${user}`)));
    const films = out ? await Promise.all([alex, sam].map(film)) : [];
    await pause(700);
    await alex.page.locator('#command').tap();
    await sam.page.locator('.board').waitFor();
    await picture(alex, 'channel');
    await pause(1800);
    const playDay = async (player, mine, pace) => {
        await openGame(player);
        await fits(player, 'the start');
        await picture(player, 'start');
        await pause(1200);
        await player.game.locator('[data-play]').tap({ force: true });
        for (const [index, pick] of mine.entries()) {
            const full = index === 0;
            await round(player, pick, { slow: full ? 70 : 25, watch: full });
            if (index === 0) await picture(player, 'verdict');
            await pause(full ? 1600 : pace);
            await next(player);
        }
        await phase(player, 'over');
        await fits(player, 'the score');
        await pause(1500);
    };
    const finishDay = async (player) => {
        await player.game.locator('[data-send]').tap();
        await player.game.locator('[data-status]', { hasText: 'Sent.' }).waitFor();
        await fits(player, 'the board');
        await picture(player, 'sent');
        await pause(1500);
    };
    await Promise.all([
        playDay(alex, picks([0, 2, 0, 1, 3, 0, 1]), 500).then(() => finishDay(alex)).then(async () => { await alex.page.goto(`http://localhost:3333/?user=${alex.user}`); }),
        playDay(sam, picks([4, 0, 6, 3, 0, 5, 2]), 1500)
    ]);
    assert.ok(!(await sam.game.locator('[data-board]').textContent()).includes('Sam'), 'a result is only on the board once it is sent');
    await finishDay(sam);
    assert.deepEqual(await sam.game.locator('.dc-who').evaluateAll((nodes) => nodes.map((node) => node.textContent.trim()).sort()), ['Alex', 'Sam (you)']);
    await sam.game.locator('.dc-board').scrollIntoViewIfNeeded();
    await sam.game.evaluate(() => document.querySelector('.dc-board').scrollIntoView({ behavior: 'smooth' }));
    await pause(1800);
    await picture(sam, 'board');
    if (out) await sam.page.screenshot({ path: path.join(out, 'sam-whole-page.png'), fullPage: true });
    await sam.page.goto(`http://localhost:3333/?user=${sam.user}`);
    for (const player of [alex, sam]) await player.page.locator('.board', { hasText: 'Alex' }).filter({ hasText: 'Sam' }).waitFor();
    await sam.page.locator('.board').scrollIntoViewIfNeeded();
    await pause(2600);
    await picture(sam, 'channel-after');
    for (const stop of films) await stop();
    assert.equal(discord.board().length, 1);
    say('two players went from the channel message to one shared board, on 360-pixel phones');

    /* ---------------------------------------- a slow and broken network */

    const kim = await phone('400000000000000003', 'Kim');
    await kim.page.goto(`http://localhost:3333/?user=${kim.user}`);
    let lost = 0;
    await kim.context.route('**/api/**', async (route) => {
        await pause(2200);
        // Every third request never arrives, and every third answer is lost on the way back.
        lost += 1;
        if (lost % 3 === 1) return route.abort();
        if (lost % 3 === 2) { await route.fetch(); return route.abort(); }
        return route.continue();
    });
    await openGame(kim);
    await kim.game.locator('[data-play]').tap({ force: true });
    await kim.game.locator('[data-slow]').waitFor();
    const slowPicks = picks([1, 1, 1, 1, 1, 1, 1]);
    for (const [index, pick] of slowPicks.entries()) {
        await round(kim, pick, { slow: 5, watch: false });
        assert.ok(!(await kim.game.locator('[data-line]').textContent()).includes('after the time'), 'a slow network cost a pick');
        if (index === 2) break;
        await next(kim);
    }
    assert.ok(lost > 9);
    say(`a slow network that loses two requests in three: ${lost} requests for 3 fights, no pick lost or counted twice`);

    /* ---------------------------------------- leaving halfway */

    await kim.context.unrouteAll();
    await next(kim);
    await phase(kim, 'pick');
    await kim.page.goto('about:blank');
    await kim.page.goto(`http://localhost:3333/?user=${kim.user}`);
    await kim.page.locator('.board button', { hasText: /^Play$/ }).last().tap();
    await kim.page.locator('.whisper button', { hasText: 'Keep playing' }).last().tap();
    await phase(kim, 'pick'); // straight back into the running fight
    await pause(1100);
    assert.ok(Number(await kim.game.locator('[data-clock] b').textContent()) < 30);
    await kim.page.goto('about:blank');
    await worker.travel(60000);
    await kim.page.goto(`http://localhost:3333/?user=${kim.user}`);
    await openGame(kim);
    assert.equal(await kim.game.locator('[data-play]').textContent(), 'Keep going: fight 5');
    assert.match(await kim.game.locator('[data-intro-note]').textContent(), /Fight 4 ran out of time/);
    await picture(kim, 'back-again');
    await kim.game.locator('[data-play]').tap({ force: true });
    for (const pick of slowPicks.slice(4)) { await round(kim, pick, { slow: 5, watch: false }); await next(kim); }
    await phase(kim, 'over');
    say('leaving halfway: back into the same fight, and one missed fight after a minute away');

    /* ---------------------------------------- the same game as an Activity */

    const lee = await phone('400000000000000004', 'Lee');
    const instance = `i-1-gc-${SERVER}-${CHANNEL}`;
    discord.instances.set(instance, { application_id: APP, instance_id: instance, location: { kind: 'gc', guild_id: SERVER, channel_id: CHANNEL }, users: [lee.user] });
    await lee.page.goto(`http://localhost:3333/?user=${lee.user}&app=${APP}&activity=${instance}`);
    lee.game = lee.page.frames().find((frame) => frame !== lee.page.mainFrame());
    await phase(lee, 'intro');
    await lee.game.waitForFunction(() => !document.querySelector('[data-play]').disabled);
    await picture(lee, 'activity');
    await lee.game.locator('[data-play]').tap({ force: true });
    for (const pick of picks([2, 2, 2, 2, 2, 2, 2])) { await round(lee, pick, { slow: 5, watch: false }); await next(lee); }
    await phase(lee, 'over');
    await lee.game.locator('[data-send]').tap();
    await lee.game.locator('[data-status]', { hasText: 'Sent.' }).waitFor();
    await picture(lee, 'activity-board');
    assert.ok(discord.board()[0].content.includes('**Lee**'));
    assert.equal(discord.board().length, 1);
    assert.deepEqual([...lee.hosts].sort(), [`${APP}.discordsays.com`, 'localhost'], 'the Activity asks nothing of any other host');
    say('the same game inside an Activity frame, signed in through Discord’s own SDK');

    for (const { name, errors } of [alex, sam, kim, lee]) assert.deepEqual(errors, [], `${name}: errors on the page`);
    say('no errors on any page');
} finally {
    await browser.close();
    worker.stop();
    await discord.close();
}
