'use strict';

// Rooms, played for real: the streamer's page and viewers' phones in a headless browser against a real room, and a
// crowd of pretend phones voting on the streamer's own page. docs/rooms.md says how to start the site here. Then:
//   node --test scripts/rooms-play.test.js
// SITE=https://animalbattlestats.com plays it on the live site. A room takes 250 people from one connection, so
// there the crowd is smaller.
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const LOCAL = /\/\/(localhost|127\.)/.test(SITE);
const CROWD = Number(process.env.PEOPLE || (LOCAL ? 300 : 200));
const slow = { timeout: 150000 };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
let browser;
before(async () => { browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) }); });
after(() => browser?.close());

/* ---------------------------------------------------------------- who is there */

async function open(path, options = {}, prepare = () => {}) {
    const page = await (await browser.newContext(options)).newPage();
    page.setDefaultTimeout(20000);
    if (process.env.SLOW) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) }); // as slow as an old phone, to find what depends on the order of things
    page.broken = [];
    page.on('pageerror', error => { if (!LEFT.test(error.message)) page.broken.push(String(error.stack || error)); });
    page.shown = async (selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
    page.on_ = (phase, turn) => page.waitForFunction(([want, whose]) => { const { phase: is, turn: who } = document.querySelector('.xd').dataset; return is === want && (!whose || who === whose); }, [phase, turn]);
    page.says = (selector, pattern) => page.waitForFunction(([at, source]) => new RegExp(source, 'i').test(document.querySelector(at)?.innerText.replace(/\s+/g, ' ')), [selector, pattern.source]).catch(async (error) => {
        const now = await page.evaluate((at) => [document.querySelector(at)?.innerText, { ...document.querySelector('.xd')?.dataset }, document.querySelector('main')?.innerText.replace(/\s+/g, ' ').slice(0, 500)], selector).catch(String);
        throw new Error(`${selector} never said ${pattern}. ${JSON.stringify(now)} ${page.broken.join(' ')} ${error.message.split('\n')[0]}`);
    });
    await page.route(/googletagmanager|google-analytics/, (route) => route.abort()); // a check is not a visit
    await prepare(page);
    await page.goto(`${SITE}${path}`);
    return page;
}
async function streamer(prepare) {
    const page = await open('/vs-chat', { viewport: { width: 1366, height: 768 } }, prepare);
    await page.waitForSelector('[data-play]:not([disabled])');
    await page.locator('[data-open]').click();
    // A streamer reads why no room opened and taps again, so this says it too instead of only running out of time.
    const opened = await page.waitForFunction(() => {
        if (document.querySelector('.vc-room:not([hidden])')) return 'open';
        const button = document.querySelector('[data-open]');
        return !button.disabled && !button.hidden && `no room: ${document.querySelector('[data-note]')?.textContent.trim()}`;
    }).then((answer) => answer.jsonValue());
    assert.equal(opened, 'open');
    page.code = await page.shown('.vc-code');
    assert.match(page.code, /^[1-9]\d{4}$/);
    return page;
}
async function phone(code, prepare) {
    const page = await open(`/join?c=${code}`, PHONE, prepare);
    await page.on_('lobby');
    page.name = await page.shown('[data-me]');
    return page;
}
const start = (page) => page.locator('[data-play]:not([disabled])').click({ force: true }); // the button never stops pulsing
// Starts a match whose first opponent isn't one of the animals sent in here: nobody can send the one they have to beat.
const SENT = /\b(goose|moose|ibex|polar bear)\b/i;
async function fair(page, onLand = false) {
    const seconds = await page.locator('[name="seconds"]:checked').getAttribute('value');
    await start(page);
    for (;;) {
        await page.on_('pick', 'chat');
        if (!SENT.test(await page.shown('[data-ask]')) && (!onLand || await page.evaluate(() => document.querySelector('.xd').dataset.arena === 'land'))) return;
        await page.reload();
        await page.evaluate((value) => { document.querySelector(`[name="seconds"][value="${value}"]`).checked = true; }, seconds); // a new page starts with its own
        await page.locator('[data-fresh]').click();
    }
}
// The same on land, where every animal sent in here can go.
const onLand = (page) => fair(page, true);
async function send(page, words) {
    await page.on_('pick');
    await page.locator('[data-input]').fill(words);
    await page.locator('[data-list] li:not([aria-disabled])').first().tap();
    await page.says('[data-card]', /You said .* It’s in/);
}
async function panic(page) {
    await page.waitForTimeout(450); // right after a turn starts the button waits a moment
    await page.locator('[data-panic]').click();
}
async function skip(page, until) {
    while (await page.evaluate((phase) => document.querySelector('.xd').dataset.phase !== phase, until)) {
        await page.locator('[data-pit]').click({ force: true, timeout: 900 }).catch(() => { /* it was over first */ });
        await page.waitForTimeout(60);
    }
}
async function close(...pages) {
    for (const page of pages) {
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
}

// Phones without a browser. Each on a connection of its own, which only a room on this computer believes.
const letters = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
let dialled = 0;
function pretend(code, pick) {
    const from = LOCAL ? { headers: { 'cf-connecting-ip': `10.1.${(dialled += 1) >> 8}.${dialled & 255}` } } : {}; // Cloudflare refuses this header on the live site
    const line = new WebSocket(`${SITE.replace(/^http/, 'ws')}/api/room/${code}`, from);
    const one = { line, name: '', took: null, mine: null, now: null };
    one.in = new Promise((resolve, reject) => {
        line.addEventListener('open', () => line.send(JSON.stringify({ t: 'in', me: letters() })));
        line.addEventListener('close', ({ code: why }) => reject(new Error(`the line closed: ${why}`)));
        line.addEventListener('message', ({ data }) => {
            const said = JSON.parse(data);
            if (said.t === 'you') { one.name = said.name; resolve(); }
            if (said.t === 'took') one.took = said.slug;
            if (said.t !== 'now') return;
            const fresh = said.now.step === 'vote' && !(one.now?.step === 'vote' && one.now.round === said.now.round && one.now.match === said.now.match);
            [one.now, one.mine] = [said.now, said.mine];
            const slug = fresh && pick(said.now, one);
            if (slug) setTimeout(() => line.send(JSON.stringify({ t: 'vote', round: said.now.round, slug })), Math.random() * 1500);
        });
    });
    return one;
}

/* ---------------------------------------------------------------- what happens */

test('a phone is in within ten seconds of seeing the code, by typing it or by the QR code', slow, async () => {
    const laptop = await streamer();
    const began = Date.now();
    const typed = await open('/join', PHONE);
    await typed.locator('[data-code]').pressSequentially(laptop.code, { delay: 120 });
    await typed.on_('lobby'); // nothing else to press
    const took = Date.now() - began;
    assert.ok(took < 10000, `${took} ms`);
    assert.match(await typed.shown('[data-card]'), /^You’re [A-Z][a-z]+ \d+/);
    assert.ok(await typed.locator('[data-side="you"] [data-art]').evaluate((img) => img.src), 'the animal they are called after is on the screen');
    // The QR code on the laptop, read back from its squares, is the address that a phone's camera opens.
    const { qrSvg } = await import('../astro/src/lib/qr.mjs');
    const path = await laptop.locator('.vc-room [data-qr] path').first().getAttribute('d');
    assert.ok(qrSvg(`${new URL(SITE).origin}/join?c=${laptop.code}`, 'x').includes(path), 'the QR code is this room’s address');
    const scanned = await phone(laptop.code);
    await laptop.says('[data-inside]', /2 people are in/);
    assert.equal(await scanned.evaluate(() => getComputedStyle(document.querySelector('.dock')).display), 'none', 'the whole phone is the game');
    assert.equal(await scanned.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'fits a phone');
    await close(laptop, typed, scanned);
});

test('a wrong code, and a room that closes, say so on the phone', slow, async () => {
    const laptop = await streamer();
    const lost = await open('/join', PHONE);
    await lost.locator('[data-code]').fill(laptop.code === '10007' ? '10009' : '10007');
    await lost.says('[data-note]', /no room with that code/);
    await lost.locator('[data-code]').fill(laptop.code);
    await lost.on_('lobby');
    await laptop.locator('[data-close]').click();
    await lost.says('[data-note]', /closed now/);
    assert.equal(await laptop.locator('.vc-room').isVisible(), false);
    assert.match(await laptop.shown('[data-play]'), /type in what chat says/i);
    await close(laptop, lost);
});

test('a phone in German plays along with a stream in English', slow, async () => {
    const laptop = await streamer();
    const phone = await open(`/join?c=${laptop.code}`, { ...PHONE, locale: 'de-DE' });
    await phone.on_('lobby');
    await phone.says('[data-card]', /^Du bist .+ \d+/);
    await fair(laptop);
    await phone.on_('pick');
    await phone.locator('[data-input]').fill('eisbaer');
    await phone.locator('[data-list] li:not([aria-disabled])').first().tap();
    await phone.says('[data-card]', /Deine Antwort: Eisbär/);
    await laptop.says('[data-tally] li.first', /Polar Bear/);
    await laptop.locator('[data-lock]').click();
    await phone.says('[data-card]', /Der Chat schickt: Eisbär/);
    await close(laptop, phone);
});

test('a whole match with a laptop and two phones', slow, async () => {
    const laptop = await streamer();
    const [one, two] = [await phone(laptop.code), await phone(laptop.code)];
    assert.notEqual(one.name, two.name);
    await fair(laptop);
    assert.match(await laptop.shown('[data-tally]'), new RegExp(`/join and type ${laptop.code}`));
    await send(one, 'ibex');
    await one.locator('[data-change]').click();
    await send(one, 'moose');
    await send(two, 'moose');
    await laptop.says('[data-people]', /^2 of 2 answered/);
    assert.match(await laptop.shown('[data-tally] li.first'), /Moose 2/, 'a changed mind counts once');
    await laptop.says('[data-lock]', /Everyone’s in/);
    await laptop.locator('[data-lock]').click();
    await laptop.on_('pick', 'you');
    assert.match(await laptop.shown('[data-locked]'), /Moose, 2 votes/);
    await one.says('[data-card]', /Chat sends in a Moose 2 of 2 said it\. That’s yours\./);
    await panic(laptop);
    await skip(laptop, 'verdict');
    await one.says('[data-card]', /How did your Moose do\?/);
    for (const page of [one, two]) assert.doesNotMatch(await page.locator('.xd-game').innerText(), /takes the round|HP left|cooked/i, 'the phone tells before the stream does');
    await one.locator('[data-see]').tap();
    await one.on_('fight');
    await skip(one, 'verdict');
    await one.says('[data-card]', /takes the round\. Chat \d, streamer \d\./);
    let rounds = 1;
    while (!/see who won/i.test(await laptop.shown('[data-next]'))) {
        await laptop.locator('[data-next]').click();
        rounds += 1;
        for (const page of [one, two]) {
            await page.on_('pick');
            await page.says('[data-round]', new RegExp(`^Round ${rounds}$`)); // not still the fight before
            await panic(page);
        }
        await laptop.says('[data-people]', /^2 of 2 answered/);
        await laptop.locator('[data-lock]').click();
        await laptop.on_('pick', 'you');
        await panic(laptop);
        await skip(laptop, 'verdict');
    }
    await laptop.locator('[data-next]').click();
    await laptop.on_('over');
    const board = await laptop.locator('[data-top] li').allInnerTexts();
    for (const page of [one, two]) {
        await page.locator('[data-end]').tap();
        await page.on_('over');
        const [, place, people, points] = (await page.shown('[data-place]')).match(/You finished (\d)\w\w of (\d), with (\d+) points?/).map(Number);
        assert.equal(people, 2);
        const line = board.map((text) => text.replace(/\s+/g, ' ')).find((text) => text.includes(page.name));
        if (points) assert.match(line, new RegExp(`${points}$`), 'the phone and the stream say the same');
        assert.ok(place === 1 || place === 2);
    }
    // The next match starts from nothing.
    await laptop.locator('[data-again]').click();
    await one.on_('pick');
    assert.equal(await one.shown('[data-points]'), '0');
    assert.equal(await one.shown('[data-round]'), 'Round 1');
    assert.equal(await one.locator('[data-pick]').isVisible(), true);
    await close(laptop, one, two);
});

test('a phone that drops or reloads comes back by itself, and so does the streamer', slow, async () => {
    const lines = [];
    const laptop = await streamer();
    const one = await phone(laptop.code, (page) => page.routeWebSocket(/\/api\/room\//, (socket) => { lines.push([socket, socket.connectToServer()]); }));
    await onLand(laptop);
    await send(one, 'ibex');
    for (const end of lines.at(-1)) await end.close();
    await one.says('[data-line]', /Reconnecting/);
    await one.waitForSelector('[data-line]', { state: 'hidden' });
    assert.ok(lines.length > 1);
    assert.equal(await one.shown('[data-me]'), one.name);
    assert.match(await one.shown('[data-card]'), /You said Ibex/);
    await one.reload();
    await one.says('[data-card]', /You said Ibex It’s in/);
    assert.equal(await one.shown('[data-me]'), one.name, 'the same animal after a reload');
    await laptop.says('[data-people]', /^1 of 1 answered/);
    // The streamer's page goes on where it was, whenever it is reloaded.
    const question = await laptop.shown('[data-ask]');
    const goOn = async (standing) => {
        await laptop.reload();
        await laptop.says('[data-inside]', /1 person is in/);
        assert.equal(await laptop.shown('.vc-code'), laptop.code, 'the same room after a reload');
        await laptop.says('[data-play-text]', /^Continue the match$/);
        assert.equal(await laptop.shown('[data-note]'), standing);
        await start(laptop);
    };
    await goOn('You 0 : 0 Chat'); // while chat is answering: the same question, and the answer is still in
    await laptop.on_('pick', 'chat');
    assert.equal(await laptop.shown('[data-ask]'), question);
    await laptop.says('[data-people]', /^1 of 1 answered/);
    await one.says('[data-card]', /You said Ibex It’s in/);
    await laptop.locator('[data-lock]').click();
    await laptop.on_('pick', 'you');
    await goOn('You 0 : 0 Chat'); // in the streamer's own turn: chat has sent its animal
    await laptop.on_('pick', 'you');
    assert.match(await laptop.shown('[data-locked]'), /Ibex, 1 vote/);
    await panic(laptop);
    await laptop.on_('fight');
    await goOn('You 0 : 0 Chat'); // in the middle of the fights
    await laptop.on_('fight');
    await skip(laptop, 'verdict');
    const won = await laptop.shown('.vc-count');
    await one.says('[data-card]', /How did your Ibex do\?/);
    await one.locator('[data-see]').tap();
    await one.on_('fight');
    await skip(one, 'verdict');
    const points = await one.shown('[data-points]');
    await goOn(`You ${won.replace(/ to /, ' ')} Chat`.replace(/\s+/g, ' ')); // after a round: it still counts
    await laptop.on_('pick', 'chat');
    assert.equal(await laptop.shown('.vc-count'), won);
    await one.says('[data-round]', /^Round 2$/);
    assert.equal(await one.shown('[data-points]'), points);
    await laptop.reload();
    await laptop.locator('[data-fresh]').click();
    await one.says('[data-round]', /^Round 1$/);
    assert.equal(await one.shown('[data-points]'), '0');
    assert.equal(await one.locator('[data-pick]').isVisible(), true, 'a new match, so a new answer');
    await close(laptop, one);
});

test('answers count that came in while the streamer’s page was cut off', slow, async () => {
    const lines = [];
    let cut = false;
    const laptop = await streamer((page) => page.routeWebSocket(/\/api\/room\//, (socket) => { if (cut) socket.close(); else lines.push([socket, socket.connectToServer()]); }));
    const one = await phone(laptop.code);
    await laptop.evaluate(() => { document.querySelector('[name="seconds"][value="30"]').checked = true; });
    await laptop.says('[data-inside]', /1 person is in/); // it only waits for people it knows about
    await onLand(laptop);
    cut = true;
    for (const end of lines.at(-1)) await end.close();
    await laptop.says('[data-people]', /Lost the room for a moment/);
    await send(one, 'ibex');
    await laptop.waitForFunction(() => /^Last ones in/.test(document.querySelector('[data-lock]').textContent), null, { timeout: 40000 });
    await laptop.waitForTimeout(2500);
    assert.equal(await laptop.evaluate(() => document.querySelector('.xd').dataset.turn), 'chat', 'it waits for the room');
    cut = false;
    await laptop.on_('pick', 'you');
    assert.match(await laptop.shown('[data-locked]'), /Ibex, 1 vote/);
    await close(laptop, one);
});

// What comes from Cloudflare itself once the site's free share of the day is gone: no line, and a page of its own.
const REFUSED = { status: 429, contentType: 'text/html', body: '<title>Worker exceeded free tier daily request limit</title><h1>Error 1027</h1>' };
for (const [how, silent] of [['every line drops', false], ['the lines stay open but nobody answers', true]]) {
    test(`the free share is gone in the middle of a match, and ${how}: the phone says so, and the match goes on`, slow, async () => {
        const lines = [];
        let gone = false;
        const cut = async (page) => {
            await page.route(/\/api\/room/, (route) => (gone ? route.fulfill(REFUSED) : route.continue()));
            await page.routeWebSocket(/\/api\/room\//, (socket) => {
                if (gone) { socket.close(); return; }
                const room = socket.connectToServer();
                lines.push(socket, room);
                socket.onMessage((text) => { if (!gone) room.send(text); else if (text === 'ping') socket.send('pong'); });
                room.onMessage((text) => { if (!gone) socket.send(text); });
            });
        };
        const laptop = await streamer(cut);
        const one = await phone(laptop.code, cut);
        await laptop.evaluate(() => { document.querySelector('[name="seconds"][value="30"]').checked = true; });
        await laptop.says('[data-inside]', /1 person is in/);
        await onLand(laptop);
        await one.on_('pick');
        gone = true;
        if (!silent) for (const line of lines) await line.close().catch(() => { /* from before a reload */ });
        else {
            await one.locator('[data-input]').fill('ibex');
            await one.locator('[data-list] li:not([aria-disabled])').first().tap();
            await one.says('[data-card]', /You said Ibex Sending…/);
        }
        await one.says('[data-note]', /^We’re out of rooms for now\. They’re back (today|tomorrow) at /);
        assert.equal(await one.locator('[data-code]').isVisible(), true);

        // The streamer hears it too, and types in what chat says: right away, or in the next round.
        if (!silent) {
            await laptop.says('[data-people]', /^We’re out of rooms for now\. Press “Type it in myself”\.$/);
            await laptop.locator('[data-typed]').click();
            await laptop.locator('[data-input]').fill('ibex');
            await laptop.locator('[data-input]').press('Enter');
        }
        await laptop.waitForFunction(() => { const { phase, turn } = document.querySelector('.xd').dataset; return phase === 'pick' && turn === 'you'; }, null, { timeout: 45000 });
        await laptop.waitForFunction(() => document.querySelector('.vc-room').hidden);
        await laptop.locator('[data-input]').fill('moose');
        await laptop.locator('[data-input]').press('Enter');
        await skip(laptop, 'verdict');
        assert.match(await laptop.shown('[data-duel]'), silent ? /Moose/i : /Ibex.*Moose/i);
        await laptop.locator('[data-next]').click();
        await laptop.on_('pick', 'chat');
        assert.equal(await laptop.locator('[data-input]').isVisible(), true, 'and the next round is typed in');
        await close(laptop, one);
    });
}

test('a stranger at the door: no code, half a code, a wrong one, and one whose room has closed', slow, async () => {
    const one = await open('/join', PHONE);
    await one.on_('intro');
    await one.locator('[data-door] button').first().tap({ force: true });
    await one.says('[data-door]', /The code has five numbers/);
    await one.locator('[data-code]').fill('123');
    await one.locator('[data-door] button').first().tap({ force: true });
    await one.says('[data-door]', /The code has five numbers/);
    await one.locator('[data-code]').fill('10001'); // five of them are enough, without the button
    await one.says('[data-door]', /There’s no room with that code/);
    const laptop = await streamer();
    await one.locator('[data-code]').fill(laptop.code);
    await one.on_('lobby');
    await laptop.locator('[data-close]').click();
    await one.on_('intro');
    await one.says('[data-door]', /That room is closed now/);
    await one.locator('[data-code]').fill('');
    await one.locator('[data-code]').fill(laptop.code);
    await one.says('[data-door]', /There’s no room with that code|That room is closed now/);
    await close(laptop, one);
});

test('what is typed when the time runs out goes in by itself', slow, async () => {
    const laptop = await streamer();
    const [one, two] = [await phone(laptop.code), await phone(laptop.code)];
    await laptop.locator('label:has([value="30"])').click();
    await fair(laptop);
    await send(two, 'goose');
    await one.on_('pick');
    await one.locator('[data-input]').fill('moose');
    await laptop.locator('[data-lock]').click(); // the streamer has seen enough
    await one.says('[data-card]', /Chat sends in/);
    await laptop.says('[data-locked]', /Chat is sending the (Moose|Goose)/);
    assert.match(await one.shown('[data-card]'), /of 2 said it/, 'the half-typed answer counted');
    await close(laptop, one, two);
});

test('Twitch chat and phones answer the same question', slow, async () => {
    let line;
    const laptop = await streamer(async (page) => {
        const open_ = { 'Access-Control-Allow-Origin': '*' };
        let id = '';
        await page.route('https://id.twitch.tv/**', async (route) => {
            const url = new URL(route.request().url());
            const step = url.pathname.split('/').pop();
            if (step === 'authorize') {
                id = url.searchParams.get('client_id');
                const back = new URL(url.searchParams.get('redirect_uri'));
                back.searchParams.set('code', 'once');
                back.searchParams.set('state', url.searchParams.get('state'));
                return route.fulfill({ status: 302, headers: { Location: back.href } });
            }
            if (step === 'token') return route.fulfill({ headers: open_, json: { access_token: 'pretend', scope: ['user:read:chat'], token_type: 'bearer' } });
            return route.fulfill({ headers: open_, json: { client_id: id, login: 'mossgames', user_id: '1' } });
        });
        await page.route('https://api.twitch.tv/**', (route) => route.fulfill({ status: 202, headers: open_, json: { data: [] } }));
        await page.routeWebSocket(/eventsub\.wss\.twitch\.tv/, (socket) => {
            line = socket;
            socket.send(JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session', status: 'connected' } } }));
        });
    });
    const one = await phone(laptop.code);
    await laptop.locator('[data-connect]').click();
    await laptop.waitForSelector('[data-ready]:not([hidden])');
    assert.equal(await laptop.shown('.vc-code'), laptop.code, 'the room is still there after going to Twitch');
    await start(laptop);
    await laptop.on_('pick', 'chat');
    assert.match(await laptop.shown('[data-tally]'), /Type an animal in chat, or answer on your phone/);
    // Not the one they have to beat: nobody can send that.
    const asked = await laptop.shown('[data-ask]');
    const [first, second] = ['moose', 'goose', 'walrus'].filter((name) => !new RegExp(name, 'i').test(asked));
    await send(one, first);
    const say = (person, text) => line.send(JSON.stringify({ metadata: { message_type: 'notification', subscription_type: 'channel.chat.message' }, payload: { event: { broadcaster_user_name: 'MossGames', chatter_user_id: person, chatter_user_login: person, chatter_user_name: person, message: { text, fragments: [{ type: 'text', text }] } } } }));
    say('viewer_one', first);
    say('viewer_two', `${second}!!`);
    await laptop.says('[data-people]', /^3 viewers answered/);
    assert.match(await laptop.shown('[data-tally] li.first'), new RegExp(`${first} 2`, 'i'));
    await close(laptop, one);
});

test('Rare Spawn in the same room: the phones come along, whoever is first owns an animal, and the round ends on every phone', slow, async () => {
    const { ASKS } = require('../astro/src/lib/rare.mjs');
    const ladders = require('../data/rare/ladders.json');
    const laptop = await streamer();
    const [one, two] = [await phone(laptop.code), await phone(laptop.code)];
    const box = (page, name) => page.locator(`[data-rare-${name}]`).first();
    const say = async (page, words) => { await box(page, 'text').fill(words); await box(page, 'form').locator('button').tap(); };
    // From You vs. your chat to Rare Spawn, in the same tab
    await laptop.goto(`${SITE}/rare-spawn/chat`);
    await laptop.says('[data-inside]', /^2 people are in$/);
    assert.equal(await laptop.shown('.rc-code'), laptop.code);
    for (const page of [one, two]) await page.says('[data-rare-card]', new RegExp(`You’re ${page.name}`));
    await laptop.locator('[data-play]').click({ force: true });
    for (let turn = 1; turn <= 7; turn += 1) {
        await laptop.says('[data-turn]', new RegExp(`^${turn} of 7`));
        const words = await laptop.shown('[data-ask]');
        const [[common], [middle]] = ladders[Object.keys(ASKS).find((id) => ASKS[id][0] === words)];
        for (const page of [one, two]) await page.waitForFunction((want) => document.querySelector('[data-rare-ask]').textContent === want && !document.querySelector('[data-rare-form]').hidden, words);
        if (turn === 1) {
            await say(one, 'zzqx');
            await one.says('[data-rare-says]', /We don’t know that one/);
            await one.reload(); // in the middle of a question
            await one.waitForSelector('[data-rare-form]:not([hidden])');
        }
        await say(one, common);
        await laptop.says('[data-name]', new RegExp(`^${common.replace(/[^\w ]/g, '.')}$`));
        await say(two, common);
        if (turn === 1) await laptop.says('[data-people]', /^2 people are playing$/);
        await say(two, middle);
        await laptop.says('[data-name]', new RegExp(`^${middle.replace(/[^\w ]/g, '.')}$`));
        assert.equal(await laptop.shown('[data-by]'), `by ${two.name}`);
        await laptop.locator('[data-lock]').click();
        await laptop.says('[data-how]', new RegExp(`^${two.name} takes it$`));
        for (const page of [one, two]) await page.says('[data-rare-card]', /Time’s up/);
        await laptop.waitForTimeout(700);
        await laptop.locator('[data-next]').click({ force: true });
    }
    await laptop.says('[data-title]', new RegExp(`^${two.name} wins$`));
    const unit = await laptop.locator('[data-rare-chat]').getAttribute('aria-label') === 'Rare Spawn for your chat' ? 'points' : 'miles';
    for (const [page, place] of [[one, '2nd'], [two, '1st']]) {
        await box(page, 'end').tap();
        await page.says('[data-rare-card]', new RegExp(`You finished ${place} of 2, with \\d+ ${unit}`));
    }
    // And back again
    await laptop.goto(`${SITE}/vs-chat`);
    for (const page of [one, two]) await page.on_('lobby');
    await close(laptop, one, two);
});

test('Rare Spawn with friends: a room, its link to send, and they are in', slow, async () => {
    const host = await open('/rare-spawn/chat#friends', PHONE, (page) => page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (what) => { window.shared = what; } });
    }));
    await host.says('h1', /with your friends/);
    for (const name of ['connect', 'alone', 'auto', 'invite']) assert.equal(await host.locator(`[data-rare-chat] [data-${name}]`).isVisible(), false, name);
    await host.locator('[data-open]').tap();
    await host.waitForSelector('[data-invite]:not([hidden])');
    await host.locator('[data-send]').tap({ force: true });
    const { url, text } = await host.evaluate(() => window.shared);
    assert.match(url, /\/join\?c=[1-9]\d{4}$/);
    const name = (await host.locator('[data-rare-chat]').getAttribute('aria-label')).replace(/ for your chat$/, '');
    assert.ok(text.includes('Play ' + name + ' with me'));
    const friend = await open(new URL(url).pathname + new URL(url).search, PHONE);
    await friend.says('[data-rare-card]', /You’re \w+/);
    await host.says('[data-inside]', /^1 person is in$/);
    await close(host, friend);
});

test('the page plays by itself, with nobody in the room and with somebody', slow, async () => {
    const laptop = await open('/vs-chat?auto', { viewport: { width: 1280, height: 720 } });
    await laptop.says('.vc-room .vc-code', /^[1-9]\d{4}$/);
    const code = await laptop.shown('.vc-room .vc-code');
    await laptop.says('[data-note]', /^Starts in \d+$/);
    assert.equal(await laptop.locator('.hud').isVisible(), false, 'no menu in the picture');

    // Nobody comes: a random animal goes in, the computer types its own, and there is a fight to watch.
    await laptop.on_('pick', 'chat');
    await laptop.on_('pick', 'you');
    await laptop.says('[data-locked]', /^Chat is sending the \w/);
    await laptop.on_('verdict');
    const cards = await laptop.shown('[data-duel]');
    assert.match(cards, /Chat .* The computer /i);
    assert.doesNotMatch(cards, /Nobody showed up/);
    const chatsAnimal = await laptop.shown('[data-card="chat"] b');

    // Somebody comes in. Once everybody has answered, it doesn't wait for the clock.
    const one = await open(`/join?c=${code}`, PHONE);
    await laptop.on_('pick', 'chat');
    await send(one, chatsAnimal === 'Tiger' ? 'lion' : 'tiger');
    const answered = Date.now();
    await laptop.on_('pick', 'you');
    assert.ok(Date.now() - answered < 9000, 'the round goes on when everybody is done');
    await one.says('[data-card]', /Chat sends in .* 1 of 1 said it.* Now the computer has to win by less/);
    await close(laptop, one);
});

test(`${CROWD} people vote in one round, and the streamer’s page counts every one`, slow, async (t) => {
    const laptop = await streamer();
    const ANIMALS = ['moose', 'ibex', 'leopard', 'polar-bear', 'raccoon', 'gray-wolf'];
    const crowd = [];
    for (let at = 0; at < CROWD; at += 30) {
        const wave = Array.from({ length: Math.min(30, CROWD - at) }, (_, index) => pretend(laptop.code, (now, one) => {
            one.pick = now.round === 0 ? ANIMALS.filter((slug) => slug !== now.slug)[(at + index) % 5] : null;
            return one.pick;
        }));
        crowd.push(...wave);
        await Promise.all(wave.map((one) => one.in));
    }
    await laptop.says('[data-inside]', new RegExp(`^${CROWD} people are in`));
    t.diagnostic(`${CROWD} are in`);
    await onLand(laptop);
    const began = Date.now();
    await laptop.says('[data-people]', new RegExp(`^${CROWD} of ${CROWD} answered`));
    t.diagnostic(`all counted ${Date.now() - began} ms after the question, answers spread over 1500 ms`);
    assert.ok(crowd.every((one) => one.took === one.pick), 'every phone was told that its answer is in');
    const want = {};
    for (const { pick } of crowd) want[pick] = (want[pick] || 0) + 1;
    const seen = Object.fromEntries((await laptop.locator('[data-tally] li').allInnerTexts()).map((text) => { const [, name, count] = text.replace(/\s+/g, ' ').match(/^(.+) (\d+)$/); return [name.toLowerCase().replaceAll(' ', '-'), Number(count)]; }));
    assert.deepEqual(Object.entries(seen).sort(), Object.entries(want).sort());
    await laptop.locator('[data-lock]').click();
    await laptop.on_('pick', 'you');
    const most = Math.max(...Object.values(want));
    assert.match(await laptop.shown('[data-locked]'), new RegExp(`, ${most} votes`));
    for (const { line } of crowd) line.close();
    await close(laptop);
});
