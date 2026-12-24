'use strict';

// The rules of a room (edge/rooms.mjs), without Cloudflare: its storage, lines and alarm are stand-ins here, so a nap
// is a new Room on the same storage and lines. scripts/rooms-crowd.mjs tries the real thing.
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.WebSocketRequestResponsePair = class {};
const loaded = Promise.all([import('../edge/rooms.mjs'), import('../astro/src/lib/room.mjs')]);
const MINUTE = 60000;
let made = 0;
const letters = () => `letters-of-nobody-${made += 1}`;

function newLine() {
    return {
        readyState: 1, said: [], seat: null, ended: null,
        accept() {},
        send(text) { assert.equal(this.readyState, 1); this.said.push(JSON.parse(text)); },
        close(code) { if (this.readyState === 1) this.ended = code; this.readyState = 3; },
        serializeAttachment(seat) { this.seat = structuredClone(seat); },
        deserializeAttachment() { return structuredClone(this.seat); },
        last(kind) { return this.said.filter(({ t }) => t === kind).at(-1); }
    };
}

// A room at Cloudflare: what is stored, the lines that are open and the alarm outlive a nap.
async function place(t, { opened = true } = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1.8e12 });
    const [{ Room }] = await loaded;
    const store = new Map();
    const lines = [];
    const cloud = { alarm: null, writes: 0, spent: false };
    let starting;
    const ctx = {
        storage: {
            get: async (keys) => new Map(keys.filter((key) => store.has(key)).map((key) => [key, structuredClone(store.get(key))])),
            put: async (key, value) => { if (cloud.spent) throw new Error('Exceeded allowed rows written in Durable Objects free tier.'); cloud.writes += 1; store.set(key, structuredClone(value)); },
            setAlarm: async (at) => { cloud.alarm = at; },
            deleteAlarm: async () => { cloud.alarm = null; },
            deleteAll: async () => store.clear()
        },
        acceptWebSocket: (line) => lines.push(line),
        getWebSockets: () => lines.filter(({ readyState }) => readyState === 1),
        setWebSocketAutoResponse() {},
        blockConcurrencyWhile: (work) => { starting = work(); }
    };
    const at = {
        room: null, store, cloud, key: letters(),
        async nap() { at.room = new Room(ctx); await starting; },
        dial(address = 'home') { const line = newLine(); at.room.pickUp(line, address); return line; },
        say: (line, message) => at.room.webSocketMessage(line, typeof message === 'string' ? message : JSON.stringify(message)),
        async viewer({ me = letters(), address } = {}) { const line = at.dial(address); line.me = me; await at.say(line, { t: 'in', me }); return line; },
        async streamer() { const line = at.dial(); await at.say(line, { t: 'host', key: at.key }); return line; },
        async hangUp(line) { line.readyState = 3; await at.room.webSocketClose(line); },
        vote: (line, round, slug) => at.say(line, { t: 'vote', round, slug }),
        soon: () => t.mock.timers.tick(250),
        async later(ms) { t.mock.timers.tick(ms); if (cloud.alarm && Date.now() >= cloud.alarm) { cloud.alarm = null; await at.room.alarm(); } }
    };
    await at.nap();
    if (opened) assert.equal((await at.room.open(at.key)).status, 200);
    return at;
}
const round = (number, slug = 'red-deer') => ({ t: 'now', now: { step: 'vote', round: number, slug, arena: 'land', seconds: 30, left: 30000 } });
const slugs = (line) => line.said.filter(({ t }) => t === 'votes').flatMap(({ votes }) => votes.map(([, , slug]) => slug));

test('a code is one room, and only its key runs it', async (t) => {
    const at = await place(t);
    assert.equal((await at.room.open(letters())).status, 409, 'somebody else opened a room that was taken');
    const liar = at.dial();
    await at.say(liar, { t: 'host', key: letters() });
    assert.equal(liar.ended, 4400);
    const streamer = await at.streamer();
    assert.deepEqual(streamer.last('room'), { t: 'room', people: 0, now: null, hears: true });
    // The page was opened a second time: the new one runs the room.
    const again = await at.streamer();
    assert.equal(streamer.ended, 4409);
    await at.say(again, round(0));
    assert.equal(at.store.get('last').now.step, 'vote');
    assert.deepEqual([again.last('heard'), streamer.last('heard')], [{ t: 'heard' }, undefined], 'the page knows that the room is awake');

    const nobody = await place(t, { opened: false }).catch(() => null);
    if (nobody) assert.equal(nobody.dial().ended, 4404);
});

test('one answer a person, the newest one, and nothing late or made up', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const [one, two] = [await at.viewer(), await at.viewer()];
    await at.vote(one, 0, 'moose');
    await at.say(streamer, round(0));
    await at.vote(one, 0, 'moose');
    await at.vote(one, 0, 'moose');
    await at.vote(two, 0, 'ibex');
    await at.vote(two, 0, 'yak');
    await at.vote(two, 1, 'lynx');
    await at.vote(two, 0, '<b>hello</b>');
    at.soon();
    assert.deepEqual(slugs(streamer), ['moose', 'ibex', 'yak'], 'each change once, in order');
    assert.deepEqual(two.last('took'), { t: 'took', round: 0, slug: 'yak' });
    assert.equal(streamer.last('people').people, 2);
    // The streamer locks it in while a vote is on its way.
    await at.vote(one, 0, 'elk');
    await at.say(streamer, { t: 'now', now: { step: 'turn', round: 0, slug: 'red-deer', picks: { chat: 'yak' } } });
    await at.vote(one, 0, 'okapi');
    at.soon();
    assert.equal(slugs(streamer).length, 3);
    // Changing it all the time stops counting at some point, and nobody else is held up.
    await at.say(streamer, round(1, 'wombat'));
    for (let turn = 0; turn < 100; turn += 1) await at.vote(one, 1, turn % 2 ? 'moose' : 'elk');
    at.soon();
    assert.equal(slugs(streamer).length, 3 + 40);
    assert.deepEqual(one.last('took'), { t: 'took', round: 1, slug: 'moose' }, 'and the phone still hears back, with the one that counts');
    for (const rubbish of ['hello', '{"t":"vote"', '[]', '{"t":"now","now":{"step":"over"}}', JSON.stringify({ t: 'vote', round: 1, slug: 'x'.repeat(300) })]) {
        const line = await at.viewer();
        await at.say(line, rubbish);
        assert.equal(line.ended, 4400, rubbish);
    }
});

test('a nap changes nothing', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const [one, two] = [await at.viewer(), await at.viewer()];
    await at.say(streamer, round(2));
    await at.vote(one, 2, 'moose');
    at.soon();
    t.mock.timers.tick(9000);
    await at.nap();
    await at.vote(two, 2, 'ibex');
    await at.vote(one, 2, 'moose');
    at.soon();
    assert.deepEqual(slugs(streamer), ['moose', 'ibex'], 'the vote from before the nap is still known');
    const late = await at.viewer();
    assert.equal(late.last('now').now.left, 30000 - 250 - 9000 - 250, 'whoever comes in later gets what is left of the clock');
    assert.notEqual(late.last('you').name, one.last('you').name);
    // The line that wakes the room up is the one that just closed.
    await at.nap();
    streamer.readyState = 3;
    await at.nap();
    await at.room.webSocketClose(streamer);
    assert.deepEqual(one.last('host'), { t: 'host', on: false });
});

test('a phone that drops comes back on its seat', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const one = await at.viewer();
    await at.say(streamer, round(0));
    await at.vote(one, 0, 'moose');
    // The old line still looks open from here.
    const again = await at.viewer({ me: one.me });
    assert.equal(one.ended, 4409);
    assert.equal(again.last('you').name, one.last('you').name);
    assert.deepEqual(again.last('took'), { t: 'took', round: 0, slug: 'moose' });
    await at.room.webSocketClose(one);
    at.soon();
    assert.equal(at.room.seats.size, 1, 'the old line took the seat with it');
    await at.hangUp(again);
    at.soon();
    assert.equal(streamer.last('people').people, 0);
    assert.equal((await at.viewer({ me: one.me })).last('you').name, one.last('you').name, 'gone for a while, and still called the same');
});

test('a streamer who comes back gets every vote of the turn', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const viewers = await Promise.all([1, 2, 3].map(() => at.viewer()));
    await at.say(streamer, round(0));
    await at.vote(viewers[0], 0, 'moose');
    await at.hangUp(streamer);
    assert.ok(viewers.every((line) => line.last('host').on === false));
    await at.later(5);
    await at.vote(viewers[1], 0, 'ibex');
    await at.later(5);
    await at.vote(viewers[0], 0, 'leopard');
    at.soon();
    assert.equal((await at.viewer()).last('you').host, false);
    const back = await at.streamer();
    assert.deepEqual(slugs(back), ['ibex', 'leopard'], 'in the order they came in: the first one wins a tie');
    assert.equal(back.last('room').now.step, 'vote');
    assert.ok(viewers.every((line) => line.last('host').on === true));
});

test('the next match starts clean', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const one = await at.viewer();
    await at.say(streamer, round(0));
    await at.vote(one, 0, 'moose');
    at.soon();
    await at.say(streamer, { t: 'now', now: { step: 'over', winner: 'chat', won: { chat: 4, you: 0 } }, each: [[at.room.seats.keys().next().value, 312, 1]] });
    assert.deepEqual(one.last('now').mine, [312, 1]);
    const again = await at.viewer({ me: one.me });
    assert.deepEqual(again.last('now').mine, [312, 1], 'the result is still there after a dropped line');
    assert.equal(again.last('took'), undefined);
    // The same round against the same animal, and the same answer: it counts again.
    await at.say(streamer, round(0));
    assert.equal(again.last('now').mine, undefined);
    await at.vote(again, 0, 'moose');
    at.soon();
    assert.deepEqual(slugs(streamer), ['moose', 'moose']);
    // A streamer who starts another match in the middle of one gets nobody's old answer either.
    const other = { ...round(0), now: { ...round(0).now, match: 8 } };
    await at.say(streamer, other);
    assert.equal(again.last('now').now.match, 8);
    await at.hangUp(streamer);
    const back = await at.streamer();
    assert.deepEqual(slugs(back), []);
    // The same match said again, after a reload: the answer is still in.
    await at.say(back, other);
    await at.vote(again, 0, 'ibex');
    await at.say(back, other);
    await at.hangUp(back);
    assert.deepEqual(slugs(await at.streamer()), ['ibex']);
});

test('nobody can write words on a stream or on a phone', async (t) => {
    const at = await place(t);
    const [, { cleanNow, cleanVotes, isName, CALLED, nameFor }] = await loaded;
    const streamer = await at.streamer();
    const one = await at.viewer();
    await at.say(streamer, { t: 'now', words: 'hello', now: { step: 'result', round: 1, slug: 'hello there', words: 'hello', best: { name: 'Call me', slug: 'moose' }, winner: 'hello', used: { chat: ['moose', '<img>'] }, top: [{ name: 'hello', points: 3 }, { name: 'Moose 7', points: 1e9 }] } });
    const { now } = one.last('now');
    assert.ok(!/hello|Call|img/.test(JSON.stringify(now)), JSON.stringify(now));
    assert.deepEqual([now.used.chat, now.top], [['moose'], [{ name: 'Moose 7', points: 700 }]]);
    assert.equal(cleanNow({ step: 'hello' }), null);
    assert.deepEqual(cleanVotes([['a', 'Goose 41', 'moose'], ['a', 'Goose hello', 'moose'], ['a', 'Goose 41', 'Hello'], null, 7]), [['a', 'Goose 41', 'moose']]);
    const taken = new Set();
    for (let person = 0; person < 3000; person += 1) {
        const name = nameFor(`person ${person}`, taken);
        assert.ok(isName(name) && !taken.has(name), name);
        assert.ok(!/ (13|69|88|420|666)$/.test(name), name);
        taken.add(name);
    }
    assert.equal(new Set(CALLED).size, CALLED.length);
});

test('one connection can’t fill a room, and a school hall fits', async (t) => {
    const at = await place(t);
    for (let person = 0; person < 250; person += 1) assert.equal((await at.viewer({ address: 'school' })).ended, null);
    assert.equal((await at.viewer({ address: 'school' })).ended, 4429);
    assert.equal((await at.viewer({ address: 'somewhere else' })).ended, null);
    assert.ok(![...at.store.values()].some((value) => JSON.stringify(value).includes('school')), 'an address was stored');
    assert.ok([...at.room.seats.values()].every(({ seat }) => !JSON.stringify(seat).includes('school')), 'an address was kept on a line');
});

test('a room nobody runs closes and leaves nothing behind', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const one = await at.viewer();
    await at.say(streamer, round(0));
    await at.later(50 * MINUTE);
    assert.equal(one.ended, null);
    await at.say(streamer, round(1));
    await at.later(20 * MINUTE);
    assert.equal(one.ended, null, 'there was a new round 20 minutes ago');
    await at.hangUp(streamer);
    await at.later(14 * MINUTE);
    assert.equal(one.ended, null);
    await at.later(MINUTE);
    assert.equal(one.ended, 4410);
    assert.equal(at.store.size, 0);
    assert.equal(at.cloud.alarm, null);
    assert.equal(at.dial().ended, 4404);
    assert.equal((await at.room.open(letters())).status, 200, 'the code is free again');

    const other = await at.streamer().catch(() => null);
    assert.equal(other?.ended, 4400, 'the old key opens nothing');
});

test('an hour without anything closes a room that was forgotten', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    await at.later(15 * MINUTE);
    assert.equal(streamer.ended, null, 'the streamer is there, so 15 minutes are fine');
    for (let minute = 0; minute < 46; minute += 1) await at.later(MINUTE);
    assert.equal(streamer.ended, 4410);
    assert.equal(at.store.size, 0);
});

test('a match costs a handful of writes, however many people vote', async (t) => {
    const at = await place(t);
    const streamer = await at.streamer();
    const crowd = await Promise.all(Array.from({ length: 200 }, () => at.viewer()));
    at.cloud.writes = 0;
    for (let number = 0; number < 7; number += 1) {
        await at.say(streamer, round(number));
        for (const line of crowd) await at.vote(line, number, 'moose');
        for (const step of ['turn', 'fight', 'result']) await at.say(streamer, { t: 'now', now: { step, round: number, slug: 'red-deer' } });
    }
    at.soon();
    assert.equal(at.cloud.writes, 28);
});

test('when the free share of the day is used up, everybody hears why', async (t) => {
    const at = await place(t);
    const [streamer, viewer] = [await at.streamer(), await at.viewer()];
    await at.say(streamer, round(0));
    at.cloud.spent = true;
    await at.say(streamer, round(1));
    assert.deepEqual([streamer.ended, viewer.ended], [4503, 4503]);
    // Cloudflare still tells the room that they left, and nothing breaks when that can't be written down either.
    await at.hangUp(viewer);
    await at.hangUp(streamer);
});

test('rooms are back at midnight UTC, on the clock of whoever reads it', async () => {
    const [, { opensAgain }] = await loaded;
    const zone = process.env.TZ;
    try {
        for (const [place, now, words] of [
            ['America/Chicago', '2026-12-23T20:00:00Z', 'today at 6:00 PM'], ['America/Chicago', '2026-12-24T03:00:00Z', 'tomorrow at 6:00 PM'],
            ['UTC', '2026-12-23T20:00:00Z', 'tomorrow at 12:00 AM'], ['Europe/Berlin', '2026-12-23T23:30:00Z', 'today at 1:00 AM']
        ]) {
            process.env.TZ = place;
            assert.equal(opensAgain(new Date(now)), words, `${place} ${now}`);
        }
    } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

/* ---------------------------------------------------------------- the door */

test('the door: our own pages only, a free code, and a plain answer when Cloudflare says no', async () => {
    const [{ default: door }] = await loaded;
    const asked = [];
    const env = { ROOMS: { idFromName: (code) => code, get: (code) => ({ fetch: async (request) => { asked.push(code); return typeof request === 'string' ? new Response('', { status: asked.length < 3 ? 409 : 200 }) : new Response(`into ${code}`); } }) } };
    const visit = (path, init) => door.fetch(new Request(`https://animalbattlestats.com${path}`, init), env);
    const { code, key } = await (await visit('/api/room', { method: 'POST' })).json();
    assert.match(code, /^[1-9]\d{4}$/);
    assert.match(key, /^[\w-]{32}$/);
    assert.deepEqual([asked.length, asked[2]], [3, code], 'two codes were taken');
    const into = { headers: { Upgrade: 'websocket', Origin: 'https://animalbattlestats.com' } };
    assert.equal(await (await visit('/api/room/40721', into)).text(), 'into 40721');
    for (const [path, init, status] of [
        ['/api/room/40721', {}, 200], ['/api/room/4072', into, 404], ['/api/room/abcde', into, 404], ['/api/room/40721/x', into, 404],
        ['/api/room/40721', { headers: { Upgrade: 'websocket', Origin: 'https://example.com' } }, 403],
        ['/api/room', { method: 'POST', headers: { Origin: 'https://example.com' } }, 403],
        ['/api/room', {}, 200]
    ]) assert.equal((await visit(path, init)).status, status, `${path} ${JSON.stringify(init)}`);

    const [log, shown] = [console.error, []];
    console.error = (...words) => shown.push(words);
    try {
        env.ROOMS.get = () => ({ fetch: async () => { throw new Error('Exceeded allowed duration in Durable Objects free tier.'); } });
        const full = await visit('/api/room', { method: 'POST' });
        assert.equal(full.status, 503);
        assert.deepEqual(await full.json(), { error: 'We’re out of rooms for now.', spent: true });
        // The phone's line was refused, so it asks why.
        assert.equal((await (await visit('/api/room/40721')).json()).spent, true);
        env.ROOMS.get = () => ({ fetch: async () => { throw new Error('Network connection lost.'); } });
        const down = await visit('/api/room/40721');
        assert.equal(down.status, 503);
        assert.equal((await down.json()).spent, undefined);
    } finally { console.error = log; }
    assert.equal(shown.length, 3);
    env.ROOMS.get = () => ({ fetch: async () => new Response('', { status: 404 }) });
    assert.equal((await visit('/api/room/40721')).status, 404, 'a room that has closed');
    env.OPENS = { limit: async () => ({ success: false }) };
    assert.equal((await visit('/api/room', { method: 'POST' })).status, 429);
});
