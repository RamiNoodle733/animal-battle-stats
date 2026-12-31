'use strict';

// /animal-of-the-day in a real browser, on other days and in other time zones: after npm run build,
// CHROME_CHANNEL=chrome node scripts/animal-day.test.js      SHOTS=<folder> keeps photos of it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const plan = require('../data/animal-of-the-day.json');
const facts = require('../data/random-facts.json');

let server, browser, origin;
before(async () => {
    server = http.createServer(pagesOnly);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

const slugOn = (key) => plan.order[((Date.parse(key) - Date.parse(plan.first)) / 86_400_000) % plan.order.length];
async function open(t, now, { zone = 'America/New_York', width = 390, height = 664, day = '', motion = 'reduce', ticking = false, prepare } = {}) {
    const touch = width < 760;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: motion, timezoneId: zone, serviceWorkers: 'block' });
    t.after(() => context.close());
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.wrong = [];
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    page.setDefaultTimeout(15000);
    if (ticking) await page.clock.install({ time: new Date(now) }); else await page.clock.setFixedTime(new Date(now));
    await prepare?.(page);
    await page.goto(`${origin}/animal-of-the-day${day && `/${day}`}`);
    return page;
}
const shows = (page, key) => page.waitForFunction((slug) => document.querySelector('[data-stage]').dataset.slug === slug && !document.querySelector('.ad-wait'), slugOn(key));
const text = (page, selector) => page.locator(selector).first().textContent();
const photo = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `day-${name}.png`) }); };

test('everybody gets the animal of the date on their own calendar', async (t) => {
    // The same moment: still Sunday evening in New York, already Monday in Tokyo.
    for (const [zone, key, date] of [['America/New_York', '2027-01-10', 'Sunday, January 10'], ['Asia/Tokyo', '2027-01-11', 'Monday, January 11']]) {
        const page = await open(t, '2027-01-10T23:30:00-05:00', { zone });
        await shows(page, key);
        assert.equal(await text(page, '[data-date]'), date);
        assert.ok(await page.locator('[data-animal] img').evaluate((img) => img.complete && img.naturalWidth > 0));
        const next = slugOn(key === '2027-01-10' ? '2027-01-11' : '2027-01-12');
        await page.waitForFunction((slug) => document.querySelector('[data-shape]').getAttribute('src').includes(`/${slug}-`), next);
        assert.ok(!(await page.locator('main').innerText()).includes(await page.evaluate((slug) => fetch('/data/animal-of-the-day.json').then((r) => r.json()).then(({ list }) => list.find((one) => one.s === slug).n), next)), 'tomorrow’s name stays secret');
        const main = await page.locator('[data-main]').getAttribute('href');
        assert.ok(main === `/extreme-diff#${slugOn(key)}` || main === `/compare?a=${slugOn(key)}`, main);
        assert.deepEqual(page.wrong, []);
    }
});

test('a page that stays open has the next animal after midnight', async (t) => {
    const page = await open(t, '2027-01-10T23:59:20-05:00', { ticking: true, width: 1366, height: 768 });
    await page.clock.runFor(3000);
    await shows(page, '2027-01-10');
    assert.equal(await text(page, '[data-until]'), ', in 1 minute');
    await page.clock.runFor(70_000);
    await shows(page, '2027-01-11');
    assert.equal(await text(page, '[data-date]'), 'Monday, January 11');
    await page.waitForFunction(() => /^Yesterday$/.test(document.querySelector('[data-days] small')?.textContent) && document.querySelectorAll('[data-days] li').length === 18);
    assert.deepEqual(page.wrong, []);
});

test('it goes on for months without a release, and without a connection it keeps what it has', async (t) => {
    const page = await open(t, '2027-06-20T10:00:00-04:00');
    await shows(page, '2027-06-20');
    await page.waitForFunction(() => document.querySelectorAll('[data-days] li').length === 30);
    assert.equal(await page.locator('[data-days] button').first().getAttribute('data-on'), String(Date.parse('2027-06-19') / 86_400_000));
    await page.locator('[data-before]').scrollIntoViewIfNeeded();
    await photo(page, 'before');
    const alone = await open(t, '2027-06-20T10:00:00-04:00', { prepare: (one) => one.route('**/data/animal-of-the-day.json', (route) => route.abort()) });
    await alone.waitForFunction(() => !document.querySelector('.ad-wait'));
    const built = Number(await alone.locator('[data-stage]').getAttribute('data-day'));
    assert.equal(await alone.locator('[data-stage]').getAttribute('data-slug'), slugOn(new Date(built * 86_400_000).toISOString().slice(0, 10)));
    assert.ok(await alone.locator('[data-name]').isVisible());
    assert.deepEqual([...page.wrong, ...alone.wrong], []);
});

test('a link opens its own day, and a day to come stays a secret', async (t) => {
    const page = await open(t, '2027-01-10T12:00:00-05:00', { day: '2026-12-30' });
    await shows(page, '2026-12-30');
    assert.equal(await text(page, '[data-date]'), 'Wednesday, Dec 30');
    await page.locator('[data-back]').click();
    await shows(page, '2027-01-10');
    assert.ok(await page.locator('[data-back]').isHidden());
    await page.locator('[data-days] button').nth(2).click();
    await shows(page, '2027-01-07');
    assert.ok(page.url().endsWith('/animal-of-the-day/2027-01-07'));
    // Its own page says the same without any script: that's what a preview in a chat reads.
    const html = await (await fetch(`${origin}/animal-of-the-day/2026-12-30`)).text();
    assert.ok(html.includes(`/images/og/${slugOn('2026-12-30')}.jpg`) && html.includes(`data-slug="${slugOn('2026-12-30')}"`));
    const early = await open(t, '2027-01-10T12:00:00-05:00', { day: '2027-01-12' });
    await shows(early, '2027-01-10');
    // Sent by somebody whose calendar is a day ahead: the animal they meant.
    const ahead = await open(t, '2027-01-10T20:00:00-05:00', { day: '2027-01-11' });
    await shows(ahead, '2027-01-11');
    assert.deepEqual([...page.wrong, ...early.wrong, ...ahead.wrong], []);
});

test('sending it copies the animal, its fact and the link of the day', async (t) => {
    const page = await open(t, '2027-01-10T12:00:00-05:00', { prepare: (one) => one.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied = words; } } });
    }) });
    await shows(page, '2027-01-10');
    await page.locator('[data-send]').click();
    await page.waitForFunction(() => window.copied);
    const copied = await page.evaluate(() => window.copied);
    assert.ok(copied.startsWith(`Animal of the day: ${await text(page, '[data-name]')}. ${await text(page, '[data-fact]')}`), copied);
    assert.ok(copied.endsWith('/animal-of-the-day/2027-01-10'), copied);
    assert.match(await text(page, '[data-said]'), /Copied/);
});

test('on every phone the animal, its fact and the gold button are there without scrolling', async (t) => {
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [320, 568]]) {
        // By now every animal has had its day. The ones with the longest names and facts, and two short ones.
        const page = await open(t, '2027-11-26T12:00:00-05:00', { width, height });
        const words = (slug) => slug.length + facts[slug].length;
        const longest = [...plan.order].sort((a, b) => words(b) - words(a));
        for (const slug of [...longest.slice(0, 12), 'brazilian-wandering-spider', 'southern-ground-hornbill', ...longest.slice(-2)]) {
            const key = new Date(Date.parse(plan.first) + plan.order.indexOf(slug) * 86_400_000).toISOString().slice(0, 10);
            await page.evaluate((day) => { location.hash = day; }, key);
            await shows(page, key);
            // The stand-in letters are wider, and with motion switched off a changed size still takes one more frame.
            await page.waitForFunction(() => document.fonts.status === 'loaded' && !document.getAnimations().length);
            const { gold, bar, wide, tall } = await page.evaluate(() => ({
                gold: document.querySelector('[data-main]').getBoundingClientRect(), bar: document.elementsFromPoint(innerWidth / 2, innerHeight - 4).map((one) => one.closest('nav')).find(Boolean)?.getBoundingClientRect().top ?? innerHeight,
                wide: document.documentElement.scrollWidth - innerWidth, tall: document.querySelector('[data-animal] img').getBoundingClientRect().height
            }));
            const where = `${width}x${height} ${slug}`;
            assert.ok(gold.bottom <= bar + 1, `${where}: the gold button ends at ${Math.round(gold.bottom)}, the bar begins at ${Math.round(bar)}`);
            assert.ok(gold.right <= width && wide <= 0, `${where}: too wide`);
            assert.ok(tall >= 78, `${where}: the animal is only ${Math.round(tall)} tall`);
        }
        await photo(page, `phone-${width}x${height}`);
        assert.deepEqual(page.wrong, []);
    }
});

test('a tap lets the animal arrive again, and the board shows only the day', async (t) => {
    const page = await open(t, '2027-01-14T09:00:00-05:00', { width: 1366, height: 768, motion: 'no-preference' });
    await shows(page, '2027-01-14');
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('[data-animal] img').evaluate((img) => img.getAnimations().length), 0);
    await page.locator('[data-animal]').click();
    assert.ok(await page.locator('[data-animal] img').evaluate((img) => img.getAnimations().length) > 0);
    await photo(page, 'laptop');
    await page.locator('[data-full]').click();
    await page.waitForFunction(() => document.fullscreenElement?.matches('[data-stage]'));
    assert.ok(await page.locator('.ad-when').isVisible() && await page.locator('[data-main]').isHidden());
    await photo(page, 'board');
    await page.locator('[data-close]').click();
    await page.waitForFunction(() => !document.fullscreenElement);
    assert.deepEqual(page.wrong, []);
});
