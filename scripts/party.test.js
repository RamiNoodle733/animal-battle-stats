'use strict';

// A party of Don't Wake the Lion from the outside: pretend phones on a real room (edge/party-room.mjs), without a page. docs/party.md says
// how to start it here. The page itself: scripts/lion.test.js.
//   node --test scripts/party.test.js        SITE=http://127.0.0.1:8798 for a Worker of its own
const assert = require('node:assert/strict');
const { after, describe, test } = require('node:test');
const known = require('../data/lion.json');
const { payFor } = require('../lib/lion-pay.mjs');
const { readGame } = require('../lib/lion.js');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const SECRET = process.env.ABS_EDGE_SECRET || 'only-for-tests';
const open = async () => (await (await fetch(`${SITE}/api/party`, { method: 'POST' })).json()).code;
const letters = () => Math.random().toString(36).slice(2).padEnd(12, 'x') + Math.random().toString(36).slice(2).padEnd(12, 'y');

const lines = [];
after(() => { for (const line of lines) line.close(); }); // an open line would keep this running

async function phone(code, me = letters(), more = {}) {
    const line = new WebSocket(`${SITE.replace('http', 'ws')}/api/party/${code}`);
    lines.push(line);
    const one = { me, line, heard: [], s: null, id: null, ended: null, say: (message) => line.send(typeof message === 'string' ? message : JSON.stringify(message)) };
    const waits = new Set();
    const look = () => { for (const wait of waits) if (wait.is()) { waits.delete(wait); clearTimeout(wait.timer); wait.done(wait.is()); } };
    one.until = (is, what = 'something', ms = 30000) => new Promise((done, fail) => {
        const wait = { is, done, timer: setTimeout(() => { waits.delete(wait); fail(new Error(`${what} never came. ${JSON.stringify(one.s)} ${one.ended}`)); }, ms) };
        waits.add(wait);
        look();
    });
    one.phase = (...phases) => one.until(() => phases.includes(one.s?.phase) && one.s, phases.join(' or '), 40000);
    line.onmessage = ({ data }) => {
        const said = JSON.parse(data);
        one.heard.push(said);
        if (said.t === 'you') one.id = said.id;
        if (said.t === 'now') one.s = said.s;
        look();
    };
    line.onclose = ({ code: number }) => { one.ended = number; look(); };
    one.gone = () => one.until(() => one.ended, 'the end');
    one.right = () => known[one.s.ask].find(([name]) => !one.s.said.some(([taken]) => taken === name))[0];
    one.answer = (text = one.right()) => one.say({ t: 'say', n: one.s.n, text });
    one.mine = () => one.s.people.find(({ id }) => id === one.id);
    line.onopen = () => one.say({ t: 'in', me, ...more });
    await one.until(() => (one.id && one.s) || one.ended, 'the door');
    return one;
}
async function playing(people, more = {}) {
    const code = await open();
    assert.match(code, /^[1-9]\d{4}$/);
    const phones = [];
    for (let at = 0; at < people; at += 1) phones.push(await phone(code, letters(), { fresh: at > 0, ...more }));
    for (const one of phones) one.say({ t: 'ready', on: true });
    await phones[0].until(() => phones[0].s.people.every((one) => one.ready), 'everybody in');
    phones[0].say({ t: 'start' });
    await Promise.all(phones.map((one) => one.phase('turn')));
    return { code, phones, whose: () => phones.find((one) => one.id === one.s.turn), others: () => phones.filter((one) => one.id !== one.s.turn) };
}

describe('Don’t Wake the Lion', { concurrency: true, timeout: 200000 }, () => {
    test('two friends play to the end, and the room signs what each of them did', async () => {
        const before = (await (await fetch(`${SITE}/api/tally`)).json()).days;
        const { phones } = await playing(2);
        const [ann, ben] = phones;
        assert.notEqual(ann.mine().name, ben.mine().name);
        assert.equal(ann.mine().lives, 3);
        // Ben never says anything, so the lion wakes up three times.
        while (ann.s.phase !== 'over') {
            const { phase, n } = ann.s;
            if (phase === 'turn' && ann.s.turn === ann.id) ann.answer();
            if (phase === 'woke') { assert.equal(ann.s.woke.id, ben.id); assert.equal(ann.s.woke.hints.length, 3); }
            await ann.until(() => ann.s.phase !== phase || ann.s.n !== n, 'the next step');
        }
        assert.equal(ann.s.winner, ann.id);
        assert.ok(ann.mine().named >= 2);
        for (const one of phones) {
            const { token } = await one.until(() => one.heard.find(({ t }) => t === 'pay'), 'the pay');
            const game = readGame(token, SECRET);
            assert.deepEqual([game.named, game.points, game.place, game.of], [one.mine().named, one.mine().points, one === ann ? 1 : 2, 2]);
            assert.equal(payFor(game).coins, 100 + game.points);
            assert.equal(readGame(token, 'another secret'), null);
            assert.equal(readGame(token.replace(/^./, 'f'), SECRET), null);
            assert.equal(readGame(token, SECRET, Date.now() + 8 * 86400000), null);
        }
        const sum = (days, what) => Object.values(days).reduce((all, day) => all + (day[what] || 0), 0);
        const after = (await (await fetch(`${SITE}/api/tally`)).json()).days;
        assert.ok(sum(after, 'party_start') > sum(before, 'party_start'));
        assert.ok(sum(after, 'party_people') >= sum(before, 'party_people') + 2);
        assert.ok(sum(after, 'party_new') > sum(before, 'party_new'));
        assert.ok(sum(after, 'party_finish') > sum(before, 'party_finish'));
    });

    test('a wrong word can be tried again, an animal counts once, and nobody reads what others typed', async () => {
        const { whose, others } = await playing(3);
        const one = whose();
        const [other] = others();
        const { n } = one.s;
        const last = () => one.heard.filter(({ t }) => t === 'no').at(-1);
        one.say({ t: 'type' });
        await other.until(() => other.heard.some(({ t, id }) => t === 'dots' && id === one.id), 'the dots');
        for (const [text, is] of [['very secret words', 'unknown'], ['pig', 'pig'], ['me', 'human']]) {
            const had = one.heard.length;
            one.answer(text);
            await one.until(() => one.heard.slice(had).some(({ t }) => t === 'no'), text);
            assert.equal(last().is, is, text);
        }
        await other.until(() => other.heard.filter(({ t }) => t === 'miss').length === 3, 'three misses');
        assert.ok(!JSON.stringify(other.heard).includes('secret'));
        // Two in the same second: only the one whose turn it is.
        const animal = one.right();
        other.answer(animal);
        one.answer(animal);
        one.answer(animal);
        await other.until(() => other.s.n === n + 1, 'the next turn');
        assert.equal(other.s.said.length, 1);
        assert.equal(other.s.said[0][0], animal);
        assert.equal(other.heard.find(({ t }) => t === 'no').is, 'late');
        await one.until(() => last().is === 'late', 'the second tap');
        const next = whose();
        next.answer(animal);
        const no = await next.until(() => next.heard.find(({ t, is }) => t === 'no' && is === 'taken'), 'taken');
        assert.equal(no.by, one.id);
        assert.equal(next.s.said.length, 1);
    });

    test('a line that drops comes back on its own seat, and the others don’t wait long', async () => {
        const { code, whose, others } = await playing(2);
        const one = whose();
        const [other] = others();
        const { name } = one.mine();
        const { n } = one.s;
        one.line.close();
        await other.until(() => other.s.people.some(({ on }) => !on), 'somebody is gone');
        assert.ok(other.s.left <= 6000 && other.s.turn === one.id);
        const back = await phone(code, one.me);
        assert.equal(back.id, one.id);
        assert.equal(back.mine().name, name);
        assert.equal(back.s.n, n, 'still their turn');
        back.answer();
        await other.until(() => other.s.turn === other.id, 'the turn');
        // Everybody's line drops, as in a tunnel. The first one back finds the game.
        back.line.close();
        other.line.close();
        await Promise.all([back.gone(), other.gone()]);
        const again = await phone(code, other.me);
        assert.equal(again.s.phase, 'ready');
        assert.equal(again.mine().lives, 3);
    });

    test('somebody comes late, somebody comes too late, and a party is full with eight', async () => {
        const { code, phones } = await playing(2);
        const late = await phone(code);
        assert.equal(late.mine().in, false);
        late.say({ t: 'ready', on: true });
        await late.phase('woke');
        await late.phase('ready');
        assert.deepEqual([late.mine().in, late.mine().lives], [true, 2]);
        const more = [];
        for (let at = 0; at < 5; at += 1) more.push(await phone(code));
        assert.equal(new Set(more[4].s.people.map(({ name }) => name)).size, 8);
        const ninth = await phone(code);
        assert.equal(ninth.ended, 4429);
        more[0].line.close();
        await more[0].gone();
        assert.equal((await phone(code)).ended, null);
        // The same browser in a second tab takes the seat along.
        const tab = await phone(code, phones[0].me);
        assert.equal(tab.id, phones[0].id);
        assert.equal(await phones[0].gone(), 4409);
    });

    test('nothing but our own page’s words, and no party that isn’t there', async () => {
        assert.equal((await fetch(`${SITE}/api/party/10101`)).status, 404);
        assert.equal((await fetch(`${SITE}/api/party/abc`)).status, 404);
        assert.equal((await phone('10101')).ended, 4404);
        const code = await open();
        assert.deepEqual(await (await fetch(`${SITE}/api/party/${code}`)).json(), { there: true });
        assert.equal((await fetch(`${SITE}/api/party`, { method: 'POST', headers: { Origin: 'https://example.com' } })).status, 403);
        for (const odd of ['hello', '{"t":"what"}', JSON.stringify({ t: 'say', n: 1, text: 'x'.repeat(100) }), JSON.stringify({ t: 'say', n: 'x', text: 'lion' })]) {
            const one = await phone(code);
            one.say(odd);
            assert.equal(await one.gone(), 4400, odd);
        }
        const chatty = await phone(code);
        for (let at = 0; at < 70; at += 1) chatty.say({ t: 'type' });
        assert.equal(await chatty.gone(), 4400);
        // Alone nobody can start.
        const alone = await phone(code);
        alone.say({ t: 'ready', on: true });
        alone.say({ t: 'start' });
        await alone.until(() => alone.mine().ready, 'in');
        assert.equal(alone.s.phase, 'lobby');
    });
});

// The number that decides what becomes of this game may not hold our own tests on the live site.
test('a party with a test’s browser in it is not counted', async () => {
    const counted = async () => { const { days } = await (await fetch(`${SITE}/api/tally`)).json(); return Object.values(days).map((day) => [day.party_start, day.party_people, day.party_new]); };
    const before = await counted();
    await playing(2, { robot: true });
    await new Promise((done) => setTimeout(done, 1500));
    assert.deepEqual(await counted(), before);
});
