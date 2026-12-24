// A crowd of pretend players against a real room (edge/rooms.mjs): node scripts/rooms-crowd.mjs <site> [people]
//   site    http://127.0.0.1:8799 (docs/rooms.md says how to start it), or https://animalbattlestats.com
//   people  300 when nothing is said. On the live site at most 249: a room takes 250 people from one connection
// The streamer's line goes away in the middle, a third of the phones lose theirs, everybody changes their mind once,
// and every count has to come out exact. Uses only what a browser has: WebSocket and fetch.
import assert from 'node:assert/strict';
import { cleanVotes, isName } from '../astro/src/lib/room.mjs';

const [SITE = 'http://127.0.0.1:8799', PEOPLE = 300] = process.argv.slice(2);
const people = Number(PEOPLE);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const letters = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
const ANIMALS = ['moose', 'ibex', 'leopard', 'polar-bear', 'raccoon', 'gray-wolf', 'octopus'];
const began = Date.now();
const said = (what) => console.log(`${((Date.now() - began) / 1000).toFixed(1).padStart(6)} s  ${what}`);

let dialled = 0;
// One line, and what came over it. until(test) waits for a message that fits.
function dial(code, hello) {
    // On this computer everybody gets a connection of their own. On the live site Cloudflare fills this in itself.
    const from = /\/\/(127\.0\.0\.1|localhost)[:/]?/.test(SITE) ? { headers: { 'cf-connecting-ip': `10.0.${(dialled += 1) >> 8}.${dialled & 255}` } } : undefined;
    const line = new WebSocket(`${SITE.replace(/^http/, 'ws')}/api/room/${code}`, from);
    const got = [];
    const waiting = new Set();
    const one = {
        line, got, ended: null,
        say: (message) => line.send(JSON.stringify(message)),
        until: (test, what, ms = 20000) => new Promise((resolve, reject) => {
            const found = got.find(test);
            if (found) { resolve(found); return; }
            const timer = setTimeout(() => { waiting.delete(look); reject(new Error(`nobody said: ${what}`)); }, ms);
            const look = (message) => { if (test(message)) { clearTimeout(timer); waiting.delete(look); resolve(message); } };
            waiting.add(look);
        }),
        gone: new Promise((resolve) => { line.addEventListener('close', ({ code: number }) => { one.ended = number; resolve(number); }); })
    };
    line.addEventListener('open', () => one.say(hello));
    line.addEventListener('message', ({ data }) => { if (data === 'pong') return; const message = JSON.parse(data); got.push(message); for (const look of [...waiting]) look(message); });
    line.addEventListener('error', () => {});
    return one;
}

const opened = await (await fetch(`${SITE}/api/room`, { method: 'POST' })).json();
assert.match(opened.code, /^[1-9]\d{4}$/, JSON.stringify(opened));
const { code, key } = opened;
said(`room ${code} is open`);

// The streamer's page, counting the way it does: one animal a person, the newest one.
const votes = new Map();
let count = 0;
function host() {
    const one = dial(code, { t: 'host', key });
    one.line.addEventListener('message', ({ data }) => {
        const message = data === 'pong' ? {} : JSON.parse(data);
        if (message.t === 'votes') for (const [person, name, slug] of cleanVotes(message.votes)) votes.set(person, { name, slug });
        if (message.t === 'people' || message.t === 'room') count = message.people;
    });
    return one;
}
let streamer = host();
await streamer.until(({ t }) => t === 'room', 'the room knows its streamer');
const round = (number, slug, extra = {}) => ({ step: 'vote', round: number, slug, arena: 'land', seconds: 30, left: 30000, ...extra });
streamer.say({ t: 'now', now: { step: 'wait' } });

// In waves, so the laptop keeps up.
const crowd = [];
const came = [];
for (let at = 0; at < people; at += 25) {
    const wave = Array.from({ length: Math.min(25, people - at) }, () => { const me = letters(); const start = Date.now(); const phone = Object.assign(dial(code, { t: 'in', me }), { me }); phone.in = phone.until(({ t }) => t === 'you', 'who you are').then((you) => { phone.name = you.name; came.push(Date.now() - start); }); return phone; });
    crowd.push(...wave);
    await Promise.all(wave.map((phone) => phone.in));
}
came.sort((a, b) => a - b);
assert.equal(new Set(crowd.map(({ name }) => name)).size, people, 'two people are called the same');
assert.ok(crowd.every(({ name }) => isName(name)));
await wait(700);
assert.equal(count, people, `the streamer sees ${count} of ${people}`);
said(`${people} are in, half of them within ${came[came.length >> 1]} ms, the slowest took ${came.at(-1)} ms. All have their own name: ${crowd.slice(0, 4).map(({ name }) => name).join(', ')}`);

// Round 1: everybody votes, and half of them change their mind.
streamer.say({ t: 'now', now: round(0, 'red-deer') });
await Promise.all(crowd.map((phone) => phone.until(({ t, now }) => t === 'now' && now.step === 'vote', 'round 1')));
let start = Date.now();
crowd.forEach((phone, index) => { phone.pick = ANIMALS[index % ANIMALS.length]; phone.say({ t: 'vote', round: 0, slug: phone.pick }); });
await Promise.all(crowd.map((phone) => phone.until(({ t, slug }) => t === 'took' && slug === phone.pick, 'the vote is in')));
said(`${people} votes were in after ${Date.now() - start} ms`);
crowd.forEach((phone, index) => { if (index % 2) { phone.pick = ANIMALS[(index + 3) % ANIMALS.length]; phone.say({ t: 'vote', round: 0, slug: phone.pick }); } });
await Promise.all(crowd.map((phone) => phone.until(({ t, slug }) => t === 'took' && slug === phone.pick, 'the new vote is in')));
await wait(700);
const tally = (list) => ANIMALS.map((slug) => list.filter((one) => one === slug).length).join(' ');
const exact = (what) => { assert.equal(votes.size, people, `${what}: ${votes.size} people voted`); assert.equal(tally([...votes.values()].map(({ slug }) => slug)), tally(crowd.map(({ pick }) => pick)), what); };
exact('round 1');
said(`counted exactly: ${tally(crowd.map(({ pick }) => pick))}`);

// Round 2: the streamer reloads while the votes come in, and a third of the phones drop and come back.
streamer.say({ t: 'now', now: round(1, 'honey-badger', { used: { chat: ['moose'], you: ['yak'] } }) });
await Promise.all(crowd.map((phone) => phone.until(({ t, now }) => t === 'now' && now.round === 1, 'round 2')));
votes.clear();
crowd.forEach((phone, index) => { phone.pick = ANIMALS[(index * 5) % ANIMALS.length]; if (index % 3 === 0) phone.say({ t: 'vote', round: 1, slug: phone.pick }); });
await wait(100);
streamer.line.close();
await Promise.all(crowd.slice(0, 5).map((phone) => phone.until(({ t, on }) => t === 'host' && on === false, 'the streamer is gone')));
crowd.forEach((phone, index) => { if (index % 3 === 1) phone.say({ t: 'vote', round: 1, slug: phone.pick }); });
const dropped = crowd.filter((_, index) => index % 3 === 2);
for (const phone of dropped) phone.line.close();
await Promise.all(dropped.map(({ gone }) => gone));
await wait(300);
votes.clear();
streamer = host();
await streamer.until(({ t }) => t === 'room', 'the streamer is back');
for (let at = 0; at < dropped.length; at += 25) {
    await Promise.all(dropped.slice(at, at + 25).map(async (phone) => {
        const { me, name, pick } = phone;
        Object.assign(phone, dial(code, { t: 'in', me }));
        const you = await phone.until(({ t }) => t === 'you', 'who you are, again');
        assert.equal(you.name, name, 'a phone came back under another name');
        const { now } = await phone.until(({ t }) => t === 'now', 'where the match stands');
        assert.ok(now.round === 1 && now.left > 0 && now.left < 30000 && now.used.chat[0] === 'moose');
        phone.say({ t: 'vote', round: 1, slug: pick });
        await phone.until(({ t }) => t === 'took', 'the vote is in, after coming back');
    }));
}
await wait(700);
exact('round 2');
assert.equal(count, people);
said(`round 2 counted exactly, after the streamer reloaded and ${dropped.length} phones dropped and came back`);

// Nobody can vote twice, late, for nothing, or put words on a screen.
streamer.say({ t: 'now', now: { step: 'turn', round: 1, slug: 'honey-badger', picks: { chat: 'ibex' }, count: 90, people, words: 'hello', best: { name: 'Free money', slug: 'ibex' } } });
const { now: told } = await crowd[0].until(({ t, now }) => t === 'now' && now.step === 'turn', 'the streamer’s turn');
assert.ok(!('words' in told) && told.best === null && told.picks.chat === 'ibex');
votes.clear();
crowd[0].say({ t: 'vote', round: 1, slug: 'yak' });
const second = dial(code, { t: 'in', me: crowd[1].me });
assert.equal(await crowd[1].gone, 4409, 'the first tab should be told that the same person came in again');
await second.until(({ t }) => t === 'you', 'the second tab');
const liar = dial(code, { t: 'host', key: letters() });
assert.equal(await liar.gone, 4400, 'a wrong key got in');
crowd[2].line.send('<script>');
assert.equal(await crowd[2].gone, 4400);
const nowhere = dial(code === '10007' ? '10009' : '10007', { t: 'in', me: letters() });
assert.equal(await nowhere.gone, 4404, 'a room that isn’t there');
await wait(400);
assert.equal(votes.size, 0, 'a late vote was counted');
said('late votes, a second tab, a wrong key, rubbish and a wrong code: all turned away');

// The end: everybody gets their own result, also whoever comes back for it.
const each = [...new Set(streamer.got.filter(({ t }) => t === 'votes').flatMap((message) => message.votes.map(([person]) => person)))].map((person, index) => [person, 700 - index, index + 1]);
streamer.say({ t: 'now', now: { step: 'over', won: { you: 3, chat: 4 }, winner: 'chat', top: [{ name: crowd[0].name, points: 612 }] }, each });
const mine = await Promise.all([crowd[0], second, ...crowd.slice(3)].map((phone) => phone.until(({ t, now }) => t === 'now' && now.step === 'over', 'the end')));
assert.equal(new Set(mine.map((message) => message.mine[1])).size, people - 1, 'everybody has their own place');
crowd[5].line.close();
const late = dial(code, { t: 'in', me: crowd[5].me });
const { mine: again } = await late.until(({ t, now }) => t === 'now' && now.step === 'over', 'the end, after coming back');
assert.deepEqual(again, mine[4].mine);
said('everybody got their own result');
streamer.say({ t: 'close' });
assert.equal(await late.gone, 4410);
assert.equal(await dial(code, { t: 'in', me: letters() }).gone, 4404, 'the room is still there');
said('closed, and the code is free again');
process.exit(0);
