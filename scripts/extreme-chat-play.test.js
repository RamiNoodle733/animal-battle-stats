'use strict';

// After npm run build: node --test scripts/extreme-chat-play.test.js
// You vs. your chat (/vs-chat), played for real in a headless browser against dist/, with a pretend Twitch.
// test/extreme-chat.test.js checks the rules; this checks what a streamer sees, and what leaves their browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');

const dist = path.join(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const ready = { timeout: 90000 };
let server;
let browser;
let site;
let client = ''; // the Twitch client id the served page carries: a redirect can't be rewritten in the browser

before(async () => {
    server = http.createServer((request, response) => {
        const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
        const file = [name, `${name}.html`].map((end) => path.join(dist, end)).find((at) => at.startsWith(dist) && fs.existsSync(at) && fs.statSync(at).isFile());
        response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
        if (file?.endsWith('vs-chat.html')) response.end(fs.readFileSync(file, 'utf8').replace(/ data-twitch(="[^"]*")?(?=[ >])/, ` data-twitch="${client}"`));
        else if (file) fs.createReadStream(file).pipe(response);
        else response.end('{}');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => {
    await browser?.close();
    server?.close();
});

/* ---------------------------------------------------------------- a streamer's browser */

// `id`: the page's Twitch client id. Empty means the page can't connect and everything is typed in by hand.
async function visit({ id = '', says = 'yes', size = { width: 1366, height: 768 }, link = '/vs-chat', locale } = {}) {
    client = id;
    const page = await (await browser.newContext({ viewport: size, locale })).newPage();
    page.setDefaultTimeout(12000);
    page.broken = [];
    page.sent = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) page.broken.push(String(error)); });
    page.on('request', (request) => page.sent.push(`${request.method()} ${request.url()} ${request.postData() || ''}`));
    await page.clock.install();
    const open = { 'Access-Control-Allow-Origin': '*' };
    await page.route('https://id.twitch.tv/**', async (route) => {
        const url = new URL(route.request().url());
        const step = url.pathname.split('/').pop();
        if (step === 'authorize') {
            const back = new URL(url.searchParams.get('redirect_uri'));
            for (const [key, value] of [says === 'yes' ? ['code', 'once'] : ['error', 'access_denied'], ['state', url.searchParams.get('state')]]) back.searchParams.set(key, value);
            return route.fulfill({ status: 302, headers: { Location: back.href } });
        }
        if (step === 'token') return route.fulfill({ headers: open, json: { access_token: 'pretend', scope: ['user:read:chat'], token_type: 'bearer' } });
        if (step === 'validate') return route.fulfill({ headers: open, json: { client_id: id, login: 'mossgames', user_id: '1' } });
        return route.fulfill({ headers: open, json: {} });
    });
    await page.route('https://api.twitch.tv/**', (route) => route.fulfill({ status: 202, headers: open, json: { data: [] } }));
    await page.routeWebSocket(/eventsub\.wss\.twitch\.tv/, (socket) => {
        page.line = socket;
        socket.onClose(() => { socket.over = true; socket.close(); });
        socket.send(JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session', status: 'connected' } } }));
    });
    page.say = (name, text) => page.line.send(JSON.stringify({ metadata: { message_type: 'notification', subscription_type: 'channel.chat.message' }, payload: { event: { broadcaster_user_name: 'MossGames', chatter_user_id: name === 'MossGames' ? '1' : `id-${name}`, chatter_user_login: name.toLowerCase(), chatter_user_name: name, message: { text, fragments: [{ type: 'text', text }] } } } }));
    page.shown = (selector) => page.locator(selector).innerText();
    page.phase = (want) => page.waitForFunction((wanted) => { const { phase, turn } = document.querySelector('[data-extreme-chat]').dataset; return wanted === phase || wanted === `${turn} picks` && phase === 'pick'; }, want);
    await page.goto(site + link);
    await page.waitForSelector('[data-play]:not([disabled])');
    return page;
}
// The gold button never stops pulsing, so nobody could wait until it holds still. The link it is at first does.
const start = async (page) => page.locator('[data-play]').click({ force: await page.locator('[data-play].btn').count() > 0 });
// Right after a turn starts the button waits a moment, so a double press can't spend the next turn too.
async function panic(page) {
    await page.waitForTimeout(450);
    await page.locator('[data-panic]').click();
}
async function connect(page) {
    await page.locator('[data-connect]').click();
    await page.waitForSelector('[data-ready]:not([hidden])');
}
async function fights(page) {
    while (await page.evaluate(() => document.querySelector('[data-extreme-chat]').dataset.phase !== 'verdict')) {
        await page.locator('[data-pit]').click({ force: true, timeout: 1000 }).catch(() => { /* the verdict came first */ });
        await page.waitForTimeout(60);
    }
}

/* ---------------------------------------------------------------- what happens */

test('without Twitch, both sides are typed in and the match ends', ready, async () => {
    const page = await visit();
    assert.equal(await page.locator('[data-connect]').isVisible(), false, 'no button that can’t work');
    await start(page);
    for (let round = 1; round <= 7; round += 1) {
        await page.phase('chat picks');
        if (round === 1) {
            await page.fill('[data-input]', 'wolf');
            await page.keyboard.press('Enter');
            await page.phase('you picks');
            assert.match(await page.shown('[data-locked]'), /Chat is sending the Gray Wolf/);
            await page.fill('[data-input]', 'gray wolf');
            await page.keyboard.press('Enter');
            assert.match(await page.shown('[data-list] li'), /Chat already used it|has to beat/, 'the same animal can’t enter twice');
        } else {
            await panic(page);
            await page.phase('you picks');
        }
        await panic(page);
        await fights(page);
        const last = /see who won/i.test(await page.shown('[data-next]'));
        await page.locator('[data-next]').click();
        if (last) break;
    }
    await page.phase('over');
    const [you, chat] = (await page.shown('[data-final]')).match(/\d/g).map(Number);
    assert.match(await page.shown('[data-title]'), new RegExp(you > chat ? 'you win' : chat > you ? 'chat wins' : 'wins?', 'i'));
    assert.match(await page.shown('[data-why]') || '', you === chat ? /^(Tied on rounds, so points decide it|Same rounds, same points)/ : /^$/);
    assert.ok(await page.locator('[data-rows] li').count() >= 4);
    assert.equal(await page.locator('.vc-daily').getAttribute('href'), '/extreme-diff');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

// The lines on the screen that are still English while the page speaks another language.
const stillEnglish = (page, code) => page.evaluate((lines) => [...document.querySelectorAll('.xd *')]
    .filter((box) => box.checkVisibility() && !box.closest('noscript'))
    .map((box) => [...box.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data.trim()).join(''))
    .filter((words) => lines.includes(words)), Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'tongues', `${code}.json`), 'utf8')).lines).filter(([line, said]) => line !== said).map(([line]) => line));

test('a stream in German: the page, what chat writes, and the animals', ready, async () => {
    const page = await visit({ id: 'pretend', link: '/vs-chat?lang=de' });
    await page.waitForFunction(() => document.querySelector('.xd').lang === 'de');
    assert.deepEqual(await stillEnglish(page, 'de'), []);
    await connect(page);
    assert.equal(page.url(), `${site}/vs-chat?lang=de`, 'Twitch’s answer is gone from the address, and what was there before is back');
    assert.match(await page.shown('[data-ready]'), /mossgames ist verbunden/i);
    await start(page);
    await page.phase('chat picks');
    for (const [name, text] of [['Anna', 'ich nehme den Löwen'], ['Ben', 'loewe!!'], ['Cem', 'wolf'], ['Dana', 'boah'], ['Emil', 'Quelle?']]) page.say(name, text);
    await page.waitForFunction(() => /Löwe\s*2/.test(document.querySelector('[data-tally] li.first')?.innerText));
    assert.deepEqual(await stillEnglish(page, 'de'), []);
    await page.locator('[data-lock]').click();
    await page.phase('you picks');
    assert.match(await page.shown('[data-locked]'), /Der Chat schickt: Löwe, Stimmen: 2/);
    await page.fill('[data-input]', 'nilpf');
    assert.match(await page.shown('[data-list] li:first-child'), /Nilpferd/);
    await panic(page);
    await fights(page);
    assert.deepEqual(await stillEnglish(page, 'de'), []);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('alone against the computer: it answers first and by itself, and the match ends', ready, async () => {
    const page = await visit({ link: '/vs-chat?solo&lang=es', size: { width: 390, height: 780 } });
    await page.waitForFunction(() => document.querySelector('.xd').lang === 'es');
    assert.match(await page.shown('.vc-title'), /tú vs\. la máquina/i);
    assert.deepEqual(await stillEnglish(page, 'es'), []);
    for (const gone of ['[data-connect]', '[data-open]', '[data-auto]', '[data-alone]', '.vc-time']) assert.equal(await page.locator(gone).first().isVisible(), false, gone);
    await start(page);
    for (let round = 1; round <= 7; round += 1) {
        await page.phase('chat picks');
        assert.equal(await page.locator('[data-pick]').evaluate((box) => box.inert), true, 'nobody types for the computer');
        await page.phase('you picks');
        assert.equal(await page.locator('[data-pick]').evaluate((box) => box.inert), false);
        assert.match(await page.shown('[data-locked]'), /^La máquina: \S/);
        assert.deepEqual(await stillEnglish(page, 'es'), []);
        await panic(page);
        await fights(page);
        assert.deepEqual(await stillEnglish(page, 'es'), []);
        await page.locator('[data-next]').click();
        if (await page.evaluate(() => document.querySelector('[data-extreme-chat]').dataset.phase === 'over')) break;
    }
    await page.phase('over');
    assert.match(await page.shown('[data-final]'), /^Tú \d : \d La máquina$/i);
    assert.equal(await page.locator('.vc-over [data-friends]').getAttribute('href'), '/vs-chat?lang=es');
    assert.ok(await page.locator('.vc-over [data-friends]').isVisible());
    assert.deepEqual(await stillEnglish(page, 'es'), []);
    // From the page Google shows, it starts by itself, and a reload doesn't start another one.
    await page.goto(`${site}/games-like-krillion/es`);
    await page.locator('.lk-game .btn').click();
    await page.waitForURL(/\/vs-chat/);
    await page.phase('chat picks');
    assert.equal(new URL(page.url()).search, '?solo&lang=es');
    await page.phase('you picks');
    const [against, sent] = [await page.shown('[data-ask]'), await page.shown('[data-locked]')];
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-play-text]').textContent === 'Seguir con la partida');
    assert.match(await page.shown('[data-note]'), /^Tú 0 : 0 La máquina$/i);
    assert.deepEqual(await stillEnglish(page, 'es'), []);
    await start(page);
    await page.phase('you picks');
    assert.deepEqual([await page.shown('[data-ask]'), await page.shown('[data-locked]')], [against, sent], 'the same round goes on');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the page starts in the browser’s language, the list changes it, and English loads no other', ready, async () => {
    const page = await visit({ locale: 'de-AT' });
    await page.waitForFunction(() => document.querySelector('.xd').lang === 'de');
    await page.locator('[data-tongue] summary').click();
    await page.locator('[data-tongues] [lang="en"]').click();
    await page.waitForFunction(() => /type in what chat says/i.test(document.querySelector('[data-play]:not([disabled])')?.innerText));
    page.sent.length = 0;
    await page.reload();
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.equal(await page.locator('[data-tongue] summary').innerText(), 'English');
    assert.deepEqual(page.sent.filter((one) => /tongue-finder|tongue-(pl|ru)|latin-ext|cyrillic|\/(de|es|fr|it|ja|pl|pt|ru)\./.test(one)), []);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a phone shows both names whole, and the animal chat sent has room', ready, async () => {
    const page = await visit({ size: { width: 360, height: 740 } });
    await start(page);
    await page.phase('chat picks');
    await panic(page);
    await page.phase('you picks');
    assert.ok(await page.locator('[data-locked]').evaluate((box) => parseFloat(getComputedStyle(box).paddingRight) >= 8), 'the text doesn’t touch the edge');
    await panic(page);
    await fights(page);
    for (const part of ['.vc-team:not(.chat)', '.vc-team.chat', '.vc-count', '.vc-site']) {
        const { left, right, width } = await page.locator(part).evaluate((box) => box.getBoundingClientRect().toJSON());
        assert.ok(width > 0 && left >= 0 && right <= 360, `${part} is on the screen (${left} to ${right})`);
    }
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('with Twitch, the most typed animal fights and no viewer’s name leaves the browser', ready, async () => {
    const page = await visit({ id: 'pretend' });
    assert.equal(await page.shown('[data-note]'), 'We only read your chat. We never post.', 'said before the streamer goes to Twitch');
    await connect(page);
    assert.equal(await page.locator('[data-note]').textContent(), '');
    assert.equal(new URL(page.url()).search, '', 'the one-time code is gone from the address');
    page.say('MossGames', 'hippo');
    await page.waitForSelector('[data-heard] li');
    await start(page);
    await page.phase('chat picks');
    for (const [name, words] of [['viewer_one', 'emu'], ['viewer_two', 'an EMU!!'], ['viewer_three', 'goose'], ['viewer_two', 'emu'], ['nightbot', 'goose'], ['MossGames', 'goose'], ['viewer_four', 'lol what']]) page.say(name, words);
    await page.waitForFunction(() => /^3 viewers/.test(document.querySelector('[data-people]').textContent));
    assert.match(await page.shown('[data-tally] li.first'), /Emu\s*2/);
    await page.locator('[data-lock]').click();
    await page.phase('you picks');
    assert.match(await page.shown('[data-locked]'), /Emu, 2 votes/);
    page.say('viewer_five', 'moose'); // too late
    await panic(page);
    await fights(page);
    assert.match(await page.shown('[data-card="chat"]'), /Emu/);
    assert.match(await page.shown('[data-name]'), /mossgames/i);
    const elsewhere = page.sent.filter((line) => !line.includes('twitch.tv/'));
    assert.ok(elsewhere.length > 5);
    for (const line of elsewhere) assert.doesNotMatch(line, /viewer_|mossgames|pretend|session/i);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a streamer alone in their own chat can try a whole round, until somebody else writes', ready, async () => {
    const page = await visit({ id: 'pretend' });
    await connect(page);
    await start(page);
    await page.phase('chat picks');
    page.say('MossGames', 'emu');
    await page.waitForFunction(() => /Emu\s*1/.test(document.querySelector('[data-tally] li.first')?.innerText));
    page.say('viewer_one', 'hello there');
    page.say('viewer_two', 'goose');
    await page.waitForFunction(() => /^2 viewers/.test(document.querySelector('[data-people]').textContent));
    page.say('MossGames', 'goose'); // now it's their chat's turn, not theirs
    page.say('viewer_one', 'goose');
    await page.waitForFunction(() => /Goose\s*2/.test(document.querySelector('[data-tally] li.first')?.innerText));
    assert.match(await page.shown('[data-tally]'), /Emu\s*1/);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a dropped line comes back, and a match goes on by hand when Twitch signs out', ready, async () => {
    const page = await visit({ id: 'pretend' });
    await connect(page);
    await start(page);
    await page.phase('chat picks');
    page.line.close();
    await page.waitForFunction(() => /Lost Twitch/.test(document.querySelector('[data-people]').textContent));
    await page.clock.fastForward(2500);
    await page.waitForFunction(() => document.querySelector('[data-people]').textContent === '');
    page.say('viewer_one', 'emu');
    await page.waitForFunction(() => /^1 viewer /.test(document.querySelector('[data-people]').textContent));
    page.line.send(JSON.stringify({ metadata: { message_type: 'revocation' }, payload: {} }));
    await page.waitForFunction(() => /signed you out/.test(document.querySelector('[data-people]').textContent));
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:twitch')), null);
    await page.locator('[data-typed]').click();
    await panic(page);
    await page.phase('you picks');
    await panic(page);
    await fights(page);
    await page.locator('[data-next]').click();
    await page.phase('chat picks');
    assert.equal(await page.locator('[data-pick]').isVisible(), true);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('saying no on Twitch leaves everything working', ready, async () => {
    const page = await visit({ id: 'pretend', says: 'no', size: { width: 390, height: 844 } });
    await page.locator('[data-connect]').click();
    await page.waitForFunction(() => /You said no on Twitch/.test(document.querySelector('[data-note]')?.textContent));
    await page.waitForSelector('[data-play]:not([disabled])');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'fits a phone');
    await start(page);
    await page.phase('chat picks');
    assert.equal(await page.locator('[data-pick]').isVisible(), true);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

/* ---------------------------------------------------------------- when rooms run out, or nobody comes */

const spent = (route) => route.fulfill({ status: 503, json: { error: 'We’re out of rooms for now.', spent: true } });
const BACK = /out of rooms for now\. They’re back (today|tomorrow) at \d{1,2}:\d\d [AP]M/;

test('out of rooms: the streamer and the phones hear when they are back', ready, async () => {
    const page = await visit({ id: 'pretend' });
    await page.route('**/api/room', spent);
    await page.locator('[data-open]').click();
    await page.waitForFunction(() => /out of rooms/.test(document.querySelector('[data-note]').textContent));
    assert.match(await page.shown('[data-note]'), BACK);
    assert.equal(await page.locator('[data-open]').isEnabled(), true);
    // A phone that comes with a code can't get a line, and never hears why. So it asks.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    phone.setDefaultTimeout(20000);
    await phone.routeWebSocket(/\/api\/room\//, (line) => line.close());
    await phone.route('**/api/room/*', spent);
    await phone.goto(`${site}/join?c=40721`);
    await phone.waitForFunction(() => /out of rooms/.test(document.querySelector('[data-note]')?.textContent));
    assert.match(await phone.locator('[data-note]').innerText(), BACK);
    assert.equal(await phone.locator('[data-code]').isVisible(), true);
    assert.deepEqual(page.broken, []);
});

test('without a room the computer plays on and says why, and the next match has one again', ready, async () => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.setDefaultTimeout(20000);
    const broken = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) broken.push(String(error)); });
    client = 'pretend';
    let [asked, back] = [0, false];
    await page.clock.install();
    await page.routeWebSocket(/\/api\/room\//, (line) => line.onMessage((text) => { if (/"host"/.test(text)) line.send(JSON.stringify({ t: 'room', people: 0, now: null })); }));
    await page.route('**/api/room', (route) => {
        asked += 1;
        // Not our own words: what Cloudflare puts up when the whole site is out of its free share.
        return route.fulfill(back ? { json: { code: '40721', key: 'letters-of-nobody-at-all' } } : { status: 429, contentType: 'text/html', body: '<title>Worker exceeded free tier daily request limit</title><h1>Error 1027</h1>' });
    });
    await page.goto(`${site}/vs-chat?auto`);
    const text = async (selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
    const until = async (phase, turn = '') => {
        for (const end = Date.now() + 60000; Date.now() < end; await page.clock.runFor(500)) {
            if (await page.evaluate(([want, whose]) => { const { phase: is, turn: who } = document.querySelector('.xd').dataset; return is === want && (!whose || whose === who); }, [phase, turn])) return;
        }
        assert.fail(`it never came to ${phase} ${turn}`);
    };
    await page.waitForFunction(() => /^Starts in \d+$/.test(document.querySelector('[data-note]').textContent));
    assert.match(await text('.vc-rule'), BACK);
    await until('pick', 'chat');
    assert.match(await text('[data-tally]'), /^Right now the computer picks for chat too$/i);
    assert.match(await text('[data-people]'), BACK);
    await until('pick', 'you');
    assert.match(await text('[data-locked]'), /^Chat is sending the \w/);
    await until('verdict');
    assert.equal(asked, 1, 'it doesn’t ask all the time');
    back = true;
    await until('over');
    await until('intro');
    assert.equal(asked, 2);
    assert.equal(await text('.vc-room .vc-code'), '40721');
    assert.match(await text('[data-note]'), /^Next match in \d+$/);
    assert.doesNotMatch(await page.locator('.vc-rule').textContent(), /out of rooms/);
    assert.deepEqual(broken, []);
    await page.context().close();
});

test('with nobody at the keyboard and no phone for hours, the page gives its room back', ready, async () => {
    const heard = [];
    client = 'pretend'; // Twitch is on, as on the real page: it must not wipe the line this ends with
    const open = async () => {
        const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
        page.setDefaultTimeout(20000);
        await page.clock.install();
        await page.route('**/api/room', (route) => route.fulfill({ json: { code: '40721', key: 'letters-of-nobody-at-all' } }));
        await page.routeWebSocket(/\/api\/room\//, (line) => line.onMessage((text) => {
            if (text === 'ping') { line.send('pong'); return; }
            heard.push(JSON.parse(text).t);
            if (heard.at(-1) === 'host') line.send(JSON.stringify({ t: 'room', people: 0, now: null }));
        }));
        await page.goto(`${site}/vs-chat?auto#thaqil`);
        await page.waitForFunction(() => /^Starts in/.test(document.querySelector('[data-note]').textContent));
        return page;
    };
    // A stream of a whole evening goes on without anybody.
    const evening = await open();
    await evening.clock.fastForward('05:20:00');
    await evening.clock.runFor(2000);
    assert.equal(heard.includes('close'), false);
    assert.match(evening.url(), /\/vs-chat\?auto#thaqil$/);
    await evening.context().close();
    // A page that somebody forgot doesn't.
    const page = await open();
    assert.equal(heard.includes('close'), false);
    assert.match(await page.locator('.vc-title').innerText(), /^chat vs\. the computer$/i);
    assert.match(await page.locator('[data-set]').innerText(), /Siege operator/);
    await page.clock.fastForward('05:46:00');
    await page.waitForURL(/\/vs-chat#thaqil$/);
    assert.equal(heard.at(-1), 'close');
    await page.waitForSelector('[data-connect]:not([hidden])');
    await page.clock.runFor(1000);
    assert.match(await page.locator('[data-note]').innerText(), /Nobody joined for hours/);
    assert.equal(await page.locator('[data-open]').isVisible(), true);
    assert.match(await page.locator('.vc-title').innerText(), /^thaqil vs\. chat$/i);
    await page.locator('[data-auto]').click();
    await page.waitForURL(/\/vs-chat\?auto#thaqil$/);
    await page.context().close();
});

test('while the streamer is away their Twitch chat plays the computer, without a room', ready, async () => {
    const page = await visit({ id: 'pretend' });
    await connect(page);
    await page.locator('[data-auto]').click();
    await page.waitForURL(/\/vs-chat\?auto$/);
    await page.waitForFunction(() => /^Starts in/.test(document.querySelector('[data-note]').textContent));
    assert.match(await page.shown('.vc-title'), /^chat vs\. the computer$/i);
    assert.match(await page.shown('.vc-rule'), /Type an animal in chat/);
    await page.clock.runFor(16000);
    await page.phase('chat picks');
    page.say('Mika', 'gray wolf');
    page.say('Sam', 'bear!!');
    page.say('Jo', 'grey wolf lol');
    page.say('MossGames', 'gray wolf'); // the computer has their seat, so they are one of the chat
    await page.waitForFunction(() => document.querySelectorAll('[data-tally] li').length === 2 && /3/.test(document.querySelector('[data-tally] li.first').innerText));
    await page.clock.runFor(36000);
    await page.phase('you picks');
    assert.match(await page.shown('[data-locked]'), /Gray Wolf/);
    // Nobody writes for the rest of the night: the show goes on, and it never asks for a room.
    await page.clock.fastForward('03:10:00');
    await page.clock.runFor(60000);
    assert.equal(new URL(page.url()).search, '?auto');
    assert.ok(!page.sent.some((line) => /\/api\/room/.test(line)), 'no room is opened');
    assert.equal(await page.locator('[data-title]').count(), 1, 'the winner’s name has one place to go, also after the list of the night');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

/* ---------------------------------------------------------------- a streamer's own link (lib/extreme-sets.mjs) */

// What the question may call the opponents of a theme.
async function called(key) {
    const { setFrom, whom } = await import('../astro/src/lib/extreme-sets.mjs');
    const names = new Map(JSON.parse(fs.readFileSync(path.join(dist, 'data', 'animals-lite.json'), 'utf8')).map((animal) => [animal.s, animal]));
    return setFrom(key).foes.map((foe) => whom(foe, names.get(foe.slug)));
}
const asked = async (page) => (await page.locator('[data-ask]').textContent()).match(/barely beats (.+?)( underwater)?\?$/)[1];

test('a streamer’s own link says their name and brings their opponents, also after Twitch’s sign-in', ready, async () => {
    const page = await visit({ id: 'pretend', link: '/vs-chat#thaqil' });
    assert.match(await page.shown('.vc-title'), /^thaqil vs\. chat$/i);
    assert.match(await page.shown('[data-set]'), /Siege operator/);
    await connect(page);
    assert.equal(page.url(), `${site}/vs-chat#thaqil`, 'back from Twitch at the same address');
    assert.match(await page.shown('[data-set]'), /Siege operator/);
    await start(page);
    const theirs = await called('siege');
    for (let round = 1; round <= 2; round += 1) {
        await page.phase('chat picks');
        assert.ok(theirs.includes(await asked(page)), await asked(page));
        await page.locator('[data-typed]').click();
        await panic(page);
        await page.phase('you picks');
        await panic(page);
        await fights(page);
        await page.locator('[data-next]').click();
    }
    assert.ok(!page.sent.some((request) => /thaqil/i.test(request)), 'the name stays in the browser');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a streamer’s own link in their language stays that way after Twitch’s sign-in, and when the computer takes over', ready, async () => {
    const page = await visit({ id: 'pretend', link: '/vs-chat?lang=pt#danilskinem' });
    const theirs = async (title, lang = 'pt') => {
        await page.waitForFunction(([code, words]) => document.querySelector('.xd')?.lang === code && document.querySelector('.vc-title').textContent.toLowerCase() === words, [lang, title]);
        assert.match(await page.shown('[data-set]'), lang === 'pt' ? /Todo adversário vive no Brasil/i : /Every opponent lives in Brazil/i);
    };
    await theirs('danilskinem x chat');
    await connect(page);
    assert.equal(page.url(), `${site}/vs-chat?lang=pt#danilskinem`);
    await theirs('danilskinem x chat');
    page.say('MossGames', 'onça');
    await page.waitForFunction(() => /Onça-pintada/i.test(document.querySelector('[data-heard] li')?.innerText));
    await page.locator('[data-auto]').click();
    await page.waitForURL(`${site}/vs-chat?auto&lang=pt#danilskinem`);
    await theirs('chat x bot');
    await page.waitForFunction(() => /\d/.test(document.querySelector('[data-note]').textContent));
    await page.clock.runFor(16000);
    await page.phase('chat picks');
    // Any animal of the list can be the one they are up against, and nobody can send that one.
    const [vote, first] = /tamanduá/i.test(await page.shown('[data-ask]')) ? ['capivara', 'Capivara'] : ['tamanduá', 'Tamanduá-bandeira'];
    for (const [name, text] of [['Mika', `${vote} kkkk`], ['Sam', `O ${vote.toUpperCase()}`], ['Jo', 'onça']]) page.say(name, text);
    await page.waitForFunction((animal) => new RegExp(`${animal}\\s*2`, 'i').test(document.querySelector('[data-tally] li.first')?.innerText), first);
    assert.deepEqual(await stillEnglish(page, 'pt'), []);
    // Hours later nobody came: the note goes from the address, the streamer's own part stays.
    await page.goto(`${site}/vs-chat?rested&lang=pt#danilskinem`);
    await theirs('danilskinem x chat');
    assert.equal(page.url(), `${site}/vs-chat?lang=pt#danilskinem`);
    // Another language from the list, on a link that has one of its own.
    await page.locator('[data-tongue] summary').click();
    await page.locator('[data-tongues] [lang="de"]').click();
    await theirs('danilskinem gegen den chat', 'de');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a page the streamer has left lets go of Twitch, and coming back to it brings the chat back', ready, async () => {
    const page = await visit({ id: 'pretend' });
    await connect(page);
    const { line } = page;
    const turn = (event) => page.evaluate((name) => { dispatchEvent(new PageTransitionEvent(name, { persisted: true })); }, event);
    await turn('pagehide');
    for (let wait = 0; !line.over && wait < 50; wait += 1) await page.waitForTimeout(100);
    assert.equal(line.over, true, 'Twitch allows three lines at a time, so a page nobody sees may not hold one');
    await page.clock.runFor(60000);
    assert.equal(page.line, line, 'and it does not dial again by itself');
    await turn('pageshow');
    for (let wait = 0; page.line === line && wait < 50; wait += 1) await page.waitForTimeout(100);
    await page.waitForSelector('[data-ready]:not([hidden])');
    page.say('MossGames', 'hippo');
    await page.waitForSelector('[data-heard] li');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('the same link on the daily game plays the seven alone, and leaves the day as it was', ready, async () => {
    const page = await visit({ link: '/extreme-diff#brawl' });
    const phase = (want) => page.waitForFunction((wanted) => document.querySelector('[data-extreme]').dataset.phase === wanted, want);
    assert.match(await page.shown('[data-day]'), /Brawl Stars/);
    await page.locator('[data-play]').click({ force: true });
    const theirs = await called('brawl');
    const met = new Set();
    for (let fight = 1; fight <= 7; fight += 1) {
        await phase('pick');
        met.add(await asked(page));
        await panic(page);
        await phase('fight');
        while (await page.evaluate(() => document.querySelector('[data-extreme]').dataset.phase === 'fight')) {
            await page.locator('[data-pit]').click({ force: true, timeout: 1000 }).catch(() => { /* the fight was over first */ });
            await page.waitForTimeout(60);
        }
        await page.locator('[data-next]').click();
    }
    await phase('over');
    assert.equal(met.size, 7);
    for (const name of met) assert.ok(theirs.includes(name), name);
    assert.match(await page.shown('[data-kind]'), /Brawl Stars\. Not counted/);
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('abs-extreme-diff-'))), [], 'nothing is saved for the day');
    await page.locator('[data-again]').click();
    await phase('intro');
    assert.doesNotMatch(await page.shown('[data-day]'), /Brawl Stars/);
    await page.locator('[data-play]').click({ force: true });
    await phase('pick');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('abs-extreme-diff-')).length), 1, 'now the day’s own seven');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});
