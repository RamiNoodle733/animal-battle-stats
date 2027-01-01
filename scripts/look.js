'use strict';

// Photographs pages of the built site on a phone, in Chrome and in Safari's engine, so a change can be looked at before it goes live.
// .github/workflows/look.yml runs it on GitHub's machines for a push to look/<anything>. What it photographs stands in the commit's
// message, one page per line:
//     /extreme-diff x2
//     /rare-spawn | [data-play] | 900 | type:okapi | 1500
//     /embed desktop
// "x2" is two screens down and "desktop" a wide screen. The steps after it: a selector is tapped, a number waits that many milliseconds,
// "short" is a phone whose browser takes its share of the screen, "big" a phone with large text.
// "type:" fills the first box and presses Enter, "at:" scrolls there, and "shot" takes a picture in between.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const out = process.env.SHOTS || path.join(__dirname, '..', '.tmp', 'look');
const pages = (process.env.LOOK || process.argv.slice(2).join('\n')).split('\n').map(line => line.trim()).filter(line => line.startsWith('/'));

const LIVE = 'https://animalbattlestats.com';
const answers = new Map();

// What the server says (the offers, comments, numbers) is read from the live site, every address once. Nothing is sent there, and the
// counter of visits is never called.
async function answer(route) {
    const { pathname, search } = new URL(route.request().url());
    if (route.request().method() !== 'GET' || pathname.startsWith('/api/tally')) return route.fulfill({ status: 204 });
    const at = pathname + search;
    if (!answers.has(at)) {
        answers.set(at, fetch(LIVE + at, { signal: AbortSignal.timeout(9000) }).then(async said => ({
            status: said.status, contentType: said.headers.get('content-type') || 'application/json', body: Buffer.from(await said.arrayBuffer())
        })).catch(() => null));
    }
    const said = await answers.get(at);
    return said ? route.fulfill(said) : route.abort();
}

async function photograph(browser, engine, site, line, number) {
    const [first, ...steps] = line.split('|').map(part => part.trim());
    const [address, ...words] = first.split(/\s+/);
    const desktop = words.includes('desktop');
    const big = words.includes('big');
    const screens = Number(words.find(word => /^x\d+$/.test(word))?.slice(1)) || 1;
    const size = desktop ? { width: 1280, height: 800 } : { width: 390, height: words.includes('short') ? 664 : 844 };
    const context = await browser.newContext(desktop ? { viewport: size } : { viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await context.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort());
    await context.route(site + '/api/**', answer);
    const page = await context.newPage();
    let count = 0;
    const shot = () => page.screenshot({ path: path.join(out, `${String(number).padStart(2, '0')}-${engine}-${++count}.jpg`), type: 'jpeg', quality: 82 });
    page.on('pageerror', error => console.log(`${line}: ${engine} says ${error.message}`));
    try {
        await page.goto(site + address, { waitUntil: 'load', timeout: 30000 });
        // The large text setting of a phone, as an app's own browser applies it: the words grow, the boxes don't.
        if (big) await page.evaluate(() => document.documentElement.style.setProperty('-webkit-text-size-adjust', '130%'));
        await page.waitForTimeout(900);
        for (const step of steps) {
            if (step === 'shot') await shot();
            else if (/^\d+$/.test(step)) await page.waitForTimeout(Number(step));
            else if (step.startsWith('at:')) await page.locator(step.slice(3)).first().scrollIntoViewIfNeeded({ timeout: 5000 });
            else if (step.startsWith('type:')) {
                const box = page.locator('input:visible').first();
                await box.fill(step.slice(5), { timeout: 5000 });
                await box.press('Enter');
            } else {
                // A button that pulses never holds still, so the place is tapped, like a finger does it.
                const button = page.locator(step).locator('visible=true').first();
                await button.waitFor({ timeout: 5000 });
                for (let wait = 0; wait < 25 && !(await button.isEnabled()); wait++) await page.waitForTimeout(200);
                await button.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
                const at = await button.boundingBox();
                await (desktop ? page.mouse.click(at.x + at.width / 2, at.y + at.height / 2) : page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2));
            }
        }
        for (let screen = 0; screen < screens; screen++) {
            if (screen) {
                await page.evaluate(by => scrollBy(0, by), size.height - 60);
                await page.waitForTimeout(700);
            }
            await shot();
        }
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) console.log(`${line}: ${engine} is ${wide} px too wide`);
    } catch (error) {
        console.log(`${line}: ${engine} stopped, ${error.message.split('\n')[0]}`);
        await shot().catch(() => {});
    }
    await context.close();
}

(async () => {
    if (!pages.length) throw new Error('Name at least one page, like "/extreme-diff x2".');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'pages.txt'), pages.map((line, i) => `${String(i + 1).padStart(2, '0')}  ${line}`).join('\n'));
    const server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const site = 'http://127.0.0.1:' + server.address().port;
    const { chromium, webkit } = require('playwright');
    const engines = { chrome: () => chromium.launch({ channel: process.env.CHROME_CHANNEL }), safari: () => webkit.launch() };
    await Promise.all(Object.entries(engines).map(async ([engine, launch]) => {
        const browser = await launch();
        const line = pages.map((page, i) => [page, i + 1]);
        await Promise.all([1, 2].map(async () => {
            for (let next; (next = line.shift());) await photograph(browser, engine, site, ...next);
        }));
        await browser.close();
    }));
    server.close();
    console.log(`${fs.readdirSync(out).length - 1} pictures of ${pages.length} pages`);
    process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
