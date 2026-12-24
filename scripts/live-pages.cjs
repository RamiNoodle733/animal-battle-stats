'use strict';

// After a release: the main pages of the real site, signed out, on a phone and on a laptop. Each has to be this version,
// fit the screen, show its pictures and run without an error. It only reads, and Google's counter is switched off.
//   node scripts/live-pages.cjs <chromium|webkit>       SITE=http://… for another address
const fs = require('node:fs');
const path = require('node:path');
const playwright = require('playwright');
const { version } = require('../package.json');

const SITE = process.env.SITE || 'https://animalbattlestats.com';
const PAGES = ['/', '/extreme-diff', '/vs-chat', '/join', '/fight', '/extreme-diff-meaning', '/powerscaling', '/games', '/compare', '/collection', '/roblox', '/stats/gorilla', '/stats/dhole',
    '/compare/bull-shark-vs-african-lion', '/community', '/rewards', '/login', '/signup', '/profile', '/privacy', '/vote', '/pass-the-phone', '/nine-wolves', '/tournament', '/most-mid', '/teachers',
    ...fs.readdirSync(path.join(__dirname, '..', 'data', 'tongues')).filter((name) => name.endsWith('.json')).flatMap((name) => ['/vs-chat', '/join', '/fight', '/extreme-diff'].map((page) => `${page}?lang=${name.slice(0, 2)}`))];
const SIZES = [{ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, { viewport: { width: 1440, height: 900 } }];
const look = () => ({
    lang: document.querySelector('.xd')?.lang,
    version: document.querySelector('meta[name="abs-version"]')?.content,
    wide: document.documentElement.scrollWidth - innerWidth,
    broken: [...document.images].filter((image) => image.complete && !image.naturalWidth && image.src && image.getBoundingClientRect().width).map(({ src }) => src).slice(0, 3)
});

(async () => {
    const name = process.argv[2] || 'chromium';
    const browser = await playwright[name].launch(name === 'chromium' ? { channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) } : {});
    let bad = 0;
    const open = async (size) => {
        const context = await browser.newContext(size);
        await context.route(({ hostname }) => /googletagmanager|google-analytics|doubleclick/.test(hostname), (route) => route.abort());
        return context;
    };
    for (const size of SIZES) {
        const context = await open(size);
        const queue = [...PAGES];
        await Promise.all([1, 2, 3, 4].map(async () => {
            while (queue.length) {
                const address = queue.shift();
                const lang = new URL(SITE + address).searchParams.get('lang');
                const page = await (lang ? await open(size) : context).newPage(); // a page remembers its language
                const errors = [];
                page.on('pageerror', ({ message }) => { if (!/ViewTransition|Transition was/.test(message)) errors.push(message.slice(0, 120)); });
                page.on('response', (response) => { const { origin, pathname } = new URL(response.url()); if (response.status() >= 400 && origin === SITE && !pathname.startsWith('/api/')) errors.push(`${response.status()} ${pathname}`); });
                const answer = await page.goto(SITE + address, { waitUntil: 'load', timeout: 45000 });
                await page.waitForTimeout(1500);
                // A signed-out /profile moves on to /login, sometimes while we look.
                const right = (seen) => seen?.version === version && (!lang || seen.lang === lang) && seen.wide <= 1 && !seen.broken.length;
                let seen = await page.evaluate(look).catch(() => null);
                for (let again = 0; again < 3 && !right(seen); again += 1) { await page.waitForTimeout(1500); seen = await page.evaluate(look).catch(() => seen); }
                const ok = answer.status() === 200 && right(seen) && !errors.length;
                if (!ok) bad += 1;
                console.log(`${ok ? 'ok ' : 'BAD'} ${name} ${size.viewport.width} ${address} ${answer.status()} ${seen?.version}${ok ? '' : ` ${JSON.stringify({ ...seen, errors })}`}`);
                await (lang ? page.context() : page).close();
            }
        }));
        await context.close();
    }
    await browser.close();
    console.log(bad ? `${bad} of ${PAGES.length * 2} are not right` : `all ${PAGES.length * 2} are right`);
    process.exitCode = bad ? 1 : 0;
})();
