'use strict';

// /rare-spawn/chat in a real browser: a streamer alone, a chat on a pretend Twitch, and the page that plays by itself in an upright picture.
// Phones in a real room are in scripts/rooms-play.test.js. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/rare-chat.test.js      BROWSER=webkit is Safari's engine, SHOTS=<folder> keeps photos,
//   ORIGIN=<address> plays on a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright');
const ladders = require('../data/rare/ladders.json');
const { ASKS, SIZE } = require('../astro/src/lib/rare.mjs');
const { TWITCH_CLIENT_ID } = require('../astro/src/lib/extreme-chat.mjs');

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

const LAPTOP = { width: 1366, height: 768 };
const at = (page, name) => page.locator(`[data-rare-chat] [data-${name}]`).first();
const text = async (page, name) => (await at(page, name).textContent()).replace(/\s+/g, ' ').trim();
const press = (page, name) => at(page, name).evaluate((button) => button.click());
const phase = (page, name) => page.waitForFunction((want) => document.querySelector('[data-rare-chat]').dataset.phase === want, name);
const says = (page, name, words) => page.waitForFunction(([box, want]) => document.querySelector(`[data-rare-chat] [data-${box}]`)?.textContent.includes(want), [name, words]);
const photo = async (page, called) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `rare-chat-${called}${safari ? '-safari' : ''}.png`) }); };
// Three animals for the question on the screen, the best known one first, with their points.
const answers = async (page) => { const words = await text(page, 'ask'); const id = Object.keys(ASKS).find((key) => ASKS[key][0] === words); assert.ok(id, words); return ladders[id].map(([name]) => name); };

async function open(t, { address = '/rare-spawn/chat', size = LAPTOP, ticking = false } = {}) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    page.wrong = [];
    page.sent = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ResizeObserver loop completed|ViewTransition|Transition was|due to access control checks|reading 'querySelector'|root2\.querySelector/.test(error.message)) page.wrong.push(error.message); });
    page.on('request', (request) => page.sent.push(`${request.url()} ${request.postData() || ''}`));
    const free = { 'Access-Control-Allow-Origin': '*' };
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.host === 'id.twitch.tv') {
            const step = url.pathname.split('/').pop();
            if (step === 'authorize') {
                page.back = url.searchParams.get('redirect_uri');
                const back = new URL(page.back);
                for (const [key, value] of [['code', 'once'], ['state', url.searchParams.get('state')]]) back.searchParams.set(key, value);
                return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
            }
            const said = { token: { access_token: 'pretend', scope: ['user:read:chat'], token_type: 'bearer' }, validate: { client_id: TWITCH_CLIENT_ID, login: 'mossgames', user_id: '1' } };
            return route.fulfill({ headers: free, json: said[step] || {} });
        }
        if (url.host === 'api.twitch.tv') return route.fulfill({ status: 202, headers: free, json: { data: [] } });
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: {} });
        return route.continue();
    });
    await page.routeWebSocket(/eventsub\.wss\.twitch\.tv/, (socket) => {
        page.line = socket;
        socket.send(JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session', status: 'connected' } } }));
    });
    page.chat = (name, words) => page.line.send(JSON.stringify({ metadata: { message_type: 'notification', subscription_type: 'channel.chat.message' }, payload: { event: { broadcaster_user_name: 'MossGames', broadcaster_user_id: '1', chatter_user_id: `id-${name}`, chatter_user_login: name.toLowerCase(), chatter_user_name: name, message: { text: words, fragments: [{ type: 'text', text: words }] } } } }));
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied.push(words); } }, configurable: true });
    });
    if (ticking) await page.clock.install();
    await page.goto(`${origin}${address}`);
    return page;
}
// Lets a pretend clock run until the page has come that far.
async function until(page, name) {
    for (let second = 0; second < 90; second += 1) {
        if (await page.evaluate(() => document.querySelector('[data-rare-chat]').dataset.phase) === name) return;
        await page.clock.runFor(1000);
    }
    assert.fail(`it never came to "${name}"`);
}
async function type(page, words) {
    await at(page, 'text').fill(words);
    await page.keyboard.press('Enter');
}

test('a streamer alone: seven questions, the rarest animal on the card, the result to copy', async (t) => {
    const page = await open(t);
    assert.equal(await at(page, 'play').isVisible(), false);
    await press(page, 'alone');
    let total = 0;
    for (let turn = 1; turn <= SIZE; turn += 1) {
        await phase(page, 'ask');
        assert.equal(await text(page, 'turn'), `${turn} of ${SIZE}`);
        const [common, , rare] = await answers(page);
        if (turn === 1) {
            assert.match(await text(page, 'none'), /Nobody named one yet/);
            await type(page, 'james');
            await says(page, 'says', 'james won’t save you here');
            await type(page, 'zzqx');
            await says(page, 'says', 'We don’t know that one');
        }
        await type(page, common);
        await says(page, 'name', common);
        if (rare) {
            await type(page, rare);
            await says(page, 'name', rare);
            await says(page, 'list', common); // the one before moves into the list
            await type(page, common);
            await says(page, 'says', 'You had that one already.');
        }
        await press(page, 'lock');
        await phase(page, 'won');
        assert.equal(await text(page, 'how'), 'You take it');
        await page.waitForTimeout(650); // for a moment the button takes nothing
        total += Number.parseInt((await text(page, 'points')).slice(1), 10);
        if (turn === 1) await photo(page, 'won');
        assert.equal(await text(page, 'next'), turn === SIZE ? 'See who won' : 'Next question');
        await press(page, 'next');
    }
    await phase(page, 'over');
    assert.equal(await text(page, 'title'), 'You win');
    assert.equal(await page.locator('[data-best] b').first().textContent(), String(total));
    await photo(page, 'over');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.ok(await at(page, 'more').evaluate((button) => button.getBoundingClientRect().bottom <= innerHeight), 'the next round is in reach');
    await press(page, 'share');
    await says(page, 'status', 'Copied');
    const title = (await page.locator('[data-rare-chat]').getAttribute('aria-label')).replace(/ for your chat$/, '');
    assert.match(await page.evaluate(() => window.copied[0]), new RegExp(`^${title} with my chat\\n1\\. You: ${total}\\nRarest animal: .+, \\+\\d+, from You\\nhttp.*/rare-spawn/chat$`));
    await press(page, 'more');
    await phase(page, 'ask');
    assert.equal(await text(page, 'turn'), `1 of ${SIZE}`);
    assert.deepEqual(page.wrong, []);
});

test('a chat on Twitch: signing in comes back here, whoever says an animal first owns it, and no name leaves the browser', async (t) => {
    const page = await open(t);
    await press(page, 'connect');
    await says(page, 'linked', 'mossgames’s chat is connected');
    assert.equal(page.back, `${origin}/vs-chat`, 'the only address Twitch knows');
    page.chat('goose_enjoyer', 'hi');
    await says(page, 'linked', 'goose_enjoyer just wrote something');
    await press(page, 'play');
    await phase(page, 'ask');
    assert.equal(await text(page, 'how'), 'Type an animal in the chat');
    const [common, middle, rare] = await answers(page);
    page.chat('nightbot', rare || middle);
    page.chat('KEVIN', common.toUpperCase());
    await says(page, 'name', common);
    assert.equal(await text(page, 'by'), 'by KEVIN');
    page.chat('mo', common);
    await says(page, 'people', '2 people are playing');
    page.chat('goose_enjoyer', `lol ${middle}`);
    await says(page, 'name', middle);
    assert.equal(await text(page, 'by'), 'by goose_enjoyer', 'a rarer one takes the card');
    await says(page, 'list', 'KEVIN, and 1 more');
    await type(page, common);
    await says(page, 'says', 'KEVIN was first with that one.');
    await photo(page, 'twitch');
    await press(page, 'lock');
    page.chat('late_larry', middle); // still on its way when the time ran out
    await phase(page, 'won');
    assert.equal(await text(page, 'how'), 'goose_enjoyer takes it');
    for (const sent of page.sent) assert.doesNotMatch(sent, /goose_enjoyer|kevin|late_larry/i);
    await page.reload();
    await says(page, 'linked', 'mossgames’s chat is connected');
    assert.deepEqual(page.wrong, []);
});

test('it plays by itself: somebody else hands in the chat, and in an upright picture everything stays clear of the phone’s own buttons', async (t) => {
    const page = await open(t, { address: '/rare-spawn/chat?auto&seconds=20', size: { width: 1080, height: 1920 }, ticking: true });
    await phase(page, 'ask');
    const clear = async (what) => {
        const out = await page.evaluate(() => [...document.querySelectorAll('[data-rare-chat] [data-view]:not([hidden]) *')].filter((node) => node.offsetWidth && getComputedStyle(node).visibility !== 'hidden' && !node.closest('.visually-hidden, .rc-list')).map((node) => { const box = node.getBoundingClientRect(); return [node.className || node.tagName, box.left / innerWidth, box.right / innerWidth, box.top / innerHeight, box.bottom / innerHeight]; }).filter(([, left, right, top, bottom]) => left < .129 || right > .871 || top < .139 || bottom > .612));
        assert.deepEqual(out, [], what);
    };
    const [common, middle, rare] = await answers(page);
    await clear('a question');
    await page.evaluate(([one, two]) => { window.rareChat('Kevin', one); window.rareChat('Mo', two); window.rareChat('Kevin', 'nice stream'); }, [common, rare || middle]);
    await says(page, 'name', rare || middle);
    await says(page, 'people', '2 people are playing');
    await clear('an answer');
    await photo(page, 'auto');
    await until(page, 'won');
    assert.equal(await text(page, 'how'), 'Mo takes it');
    await clear('a winner');
    await until(page, 'ask');
    assert.equal(await text(page, 'turn'), `2 of ${SIZE}`, 'it goes on by itself');
    // From here on nobody answers. Each question gives up sooner and shows what nobody said.
    for (let turn = 2; turn <= SIZE; turn += 1) {
        await until(page, 'ask');
        assert.equal(await text(page, 'turn'), `${turn} of ${SIZE}`);
        await until(page, 'won');
        if (turn === 3) { assert.equal(await text(page, 'how'), 'Nobody named one'); assert.match(await text(page, 'list'), /nobody said it/); await clear('nobody'); }
    }
    await until(page, 'over');
    assert.equal(await text(page, 'title'), 'Mo wins');
    await clear('the end');
    await photo(page, 'auto-over');
    await until(page, 'ask');
    assert.equal(await text(page, 'turn'), `1 of ${SIZE}`, 'and starts another round');
    assert.deepEqual(page.wrong, []);
});

test('on a phone nothing is wider than the screen, from the first screen to the winner', async (t) => {
    const page = await open(t, { size: { width: 360, height: 640 } });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(await wide(), 0);
    await press(page, 'alone');
    await phase(page, 'ask');
    const [common] = await answers(page);
    await type(page, common);
    await says(page, 'name', common);
    assert.equal(await wide(), 0);
    await page.waitForFunction(() => document.querySelector('[data-rare-chat] [data-mine]').getBoundingClientRect().bottom <= innerHeight); // the box is on the screen
    await photo(page, 'phone');
    await press(page, 'lock');
    await phase(page, 'won');
    assert.equal(await wide(), 0);
    assert.deepEqual(page.wrong, []);
});
