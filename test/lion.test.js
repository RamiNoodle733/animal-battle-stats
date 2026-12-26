'use strict';

// Don't Wake the Lion: the rules of a party (astro/src/lib/lion.mjs) and its questions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const rules = import('../astro/src/lib/lion.mjs');
const known = require('../data/lion.json');
const animal = (name, points = 10) => ({ is: 'yes', name, points, photo: 0 });
// Numbers that look random and are the same every time.
const dice = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

async function party(people, { lives } = {}) {
    const game = await rules;
    const random = dice();
    const p = game.newParty();
    for (const id of people) { game.enter(p, id, 0, random); game.ready(p, id, true, 0); }
    game.tick(p, game.SOON, known, random);
    if (lives) for (const one of p.people) one.lives = lives;
    let now = game.SOON;
    return { ...game, p, random, get now() { return now; }, wait(ms) { now += ms; return game.tick(p, now, known, random); }, answer: (name, points) => game.say(p, p.turn, p.n, animal(name, points), now) };
}

test('a party has eight seats, each with an animal and a color of its own', async () => {
    const { newParty, enter, leave, rename, MOST } = await rules;
    const p = newParty();
    for (let at = 0; at < MOST; at += 1) assert.ok(enter(p, `p${at}`, 0));
    assert.equal(new Set(p.people.map((one) => one.name)).size, MOST);
    assert.equal(new Set(p.people.map((one) => one.color)).size, MOST);
    assert.equal(enter(p, 'ninth', 0), null);
    // Whoever left makes room, and whoever comes back has their own seat.
    leave(p, 'p3', 1000);
    const { name } = p.people[0];
    leave(p, 'p0', 2000);
    assert.equal(enter(p, 'p0', 3000).name, name);
    assert.ok(enter(p, 'ninth', 3000));
    assert.ok(!p.people.some((one) => one.id === 'p3'));
    rename(p, 'ninth');
    assert.equal(new Set(p.people.map((one) => one.name)).size, MOST);
});

test('a game starts by itself once everybody is in, and waits for whoever just came', async () => {
    const { newParty, enter, leave, ready, tick, start, SOON } = await rules;
    const p = newParty();
    enter(p, 'a', 0);
    ready(p, 'a', true, 0);
    assert.equal(p.until, 0, 'nobody plays with themselves here');
    assert.equal(start(p, 0), false);
    enter(p, 'b', 0);
    ready(p, 'b', true, 100);
    assert.equal(p.until, 100 + SOON);
    enter(p, 'c', 200);
    assert.equal(p.until, 0);
    // Somebody who is sending the link in another app is still one of them.
    leave(p, 'c', 300);
    assert.equal(p.until, 0);
    enter(p, 'c', 400);
    ready(p, 'c', true, 500);
    assert.equal(tick(p, 400 + SOON), false);
    assert.equal(tick(p, 500 + SOON), true);
    assert.equal(p.phase, 'ready');
    assert.deepEqual(p.people.map((one) => one.lives), [2, 2, 2]);
    assert.equal(p.round, 0);
});

test('a right answer passes the turn on, and an animal counts once', async () => {
    const { p, wait, answer, say, READY, timeFor, now } = await party(['a', 'b']);
    assert.equal(p.phase, 'ready');
    assert.equal(answer('Koala'), 'late', 'nobody’s turn yet');
    wait(READY);
    assert.equal(p.phase, 'turn');
    assert.equal(p.time, 15000);
    const [first, n] = [p.turn, p.n];
    assert.equal(say(p, first, n, { is: 'no' }, now), 'no');
    assert.equal(p.turn, first, 'and they can try again');
    assert.equal(answer('Koala'), 'yes');
    assert.notEqual(p.turn, first);
    assert.equal(p.time, 14500);
    assert.equal(answer('Koala'), 'taken');
    assert.equal(say(p, first, n, animal('Wombat'), now), 'late', 'their turn is over');
    // A legendary one takes four seconds off the next one's clock.
    assert.equal(answer('Numbat', 95), 'yes');
    assert.equal(p.time, 10000);
    assert.equal(answer('Wombat'), 'yes');
    assert.equal(p.time, 13500);
    const mine = p.people.find((one) => one.id === first);
    assert.deepEqual([mine.points, mine.named, mine.best], [20, 2, ['Koala', 10]]);
    assert.equal(timeFor({ round: 9, said: Array(40).fill(['x', 95]) }), 4000, 'it never gets shorter than this');
});

test('whoever runs out of time wakes the lion, and the last one left wins', async () => {
    const { p, wait, answer, READY, WOKE, GRACE } = await party(['a', 'b', 'c']);
    const order = [];
    for (let rounds = 0; p.phase !== 'over'; rounds += 1) {
        assert.ok(rounds < 9);
        wait(READY);
        answer('Koala');
        assert.equal(wait(p.time), false, 'an answer can still be on its way');
        const loser = p.turn;
        const before = p.people.find((one) => one.id === loser).lives;
        assert.equal(wait(GRACE), true);
        assert.equal(p.phase, 'woke');
        assert.equal(p.woke.id, loser);
        assert.equal(p.people.find((one) => one.id === loser).lives, before - 1);
        assert.equal(p.woke.hints.length, 3);
        for (const [name] of p.woke.hints) assert.ok(known[p.ask].some(([one]) => one === name) && name !== 'Koala');
        order.push(loser);
        wait(WOKE);
    }
    assert.ok(order.length === 4 || order.length === 5, 'two people lost both of their lives, and the winner one at most');
    assert.deepEqual(p.people.map((one) => one.place).sort(), [1, 2, 3]);
    assert.equal(p.people.find((one) => one.id === p.winner).place, 1);
    assert.equal(new Set(p.used).size, p.used.length, 'no question comes twice');
});

test('somebody whose line drops has six seconds, and comes back on their own seat', async () => {
    const { p, wait, answer, enter, leave, READY, GONE, GRACE, now } = await party(['a', 'b']);
    wait(READY);
    const gone = p.turn;
    leave(p, gone, now + READY);
    assert.equal(p.until, now + READY + GONE);
    enter(p, gone, now + READY + 2000);
    assert.equal(answer('Koala'), 'yes', 'back in time');
    leave(p, p.turn, now + READY + 2000);
    leave(p, gone, now + READY + 2000);
    assert.equal(wait(2000 + GONE + GRACE), true);
    assert.equal(p.phase, 'woke');
    // Twenty seconds later they are out, but never the last one of all.
    wait(30000);
    assert.equal(p.phase, 'ready');
    wait(READY);
    wait(30000);
    assert.equal(p.people.filter((one) => one.lives > 0).length, 1);
});

test('somebody who comes late is in from the next question, early in a game', async () => {
    const { p, wait, enter, ready, READY, GRACE, WOKE, now } = await party(['a', 'b'], { lives: 4 });
    const lose = () => { wait(READY); wait(p.time + GRACE); wait(WOKE); };
    enter(p, 'late', now);
    lose();
    assert.equal(p.people[2].in, false, 'not before they said so');
    ready(p, 'late', true, now);
    lose();
    assert.deepEqual([p.people[2].in, p.people[2].lives], [true, 3]);
    enter(p, 'later', now);
    ready(p, 'later', true, now);
    lose();
    assert.equal(p.people[3].in, false, 'the next game');
    assert.equal(p.people[3].ready, true);
});

test('alone it goes on for three questions, faster and faster', async () => {
    const { newParty, enter, ready, start, say, tick, timeFor, READY, WOKE, GRACE } = await rules;
    const p = newParty(true);
    enter(p, 'me', 0);
    ready(p, 'me', true, 0);
    assert.equal(p.until, 0);
    assert.equal(start(p, 0, dice()), true);
    let now = 0;
    for (let question = 0; question < 3; question += 1) {
        now += READY;
        tick(p, now, known);
        assert.equal(p.time, 12000);
        for (const name of ['Koala', 'Wombat']) assert.equal(say(p, 'me', p.n, animal(name, 95), now), 'yes');
        assert.equal(p.time, 11200, 'nobody is there to take time from');
        now += p.time + GRACE;
        tick(p, now, known);
        now += WOKE;
        tick(p, now, known);
    }
    assert.equal(p.phase, 'over');
    assert.equal(p.people[0].named, 6);
    assert.equal(timeFor({ alone: true, said: Array(60).fill(['x', 10]) }), 2500);
});

test('a thousand parties end, whatever people do', async () => {
    const { newParty, enter, leave, ready, tick, say, due, resume, view, who, left } = await rules;
    for (let seed = 1; seed <= 1000; seed += 1) {
        const random = dice(seed);
        const p = newParty();
        const people = 2 + (seed % 7);
        for (let at = 0; at < people; at += 1) { enter(p, `p${at}`, 0, random); ready(p, `p${at}`, true, 0); }
        let now = 0;
        let steps = 0;
        do {
            assert.ok((steps += 1) < 5000, `party ${seed} never ends`);
            const chance = random();
            if (p.phase === 'turn' && chance < 0.9) { now += 1000 * random(); say(p, p.turn, p.n, animal(`Animal ${Math.floor(random() * 200)}`, 10 + Math.floor(random() * 90)), now); }
            else if (chance < 0.92) leave(p, `p${Math.floor(random() * people)}`, now);
            else if (chance < 0.94) { const id = `p${Math.floor(random() * people)}`; enter(p, id, now, random); ready(p, id, true, now); }
            else if (chance < 0.945 && p.phase !== 'lobby') resume(p, now, random);
            else { now = Math.max(now, due(p)); tick(p, now, known, random); }
            if (p.phase === 'lobby') for (const { id } of p.people) { enter(p, id, now, random); ready(p, id, true, now); }
            for (const one of p.people) assert.ok(one.lives >= 0 && one.lives <= 3);
            if (p.phase === 'turn') assert.ok(who(p, p.turn).lives > 0 && p.time >= 4000 && left(p).length > 1);
            assert.ok(JSON.stringify(view(p, now)).length < 6000);
        } while (p.phase !== 'over');
        assert.equal(left(p).length, 1);
        assert.equal(p.winner, left(p)[0].id);
    }
});

test('the server pays for what a room signed, and for nothing else', async () => {
    const { sign } = await import('../edge/party-room.mjs');
    const { readGame } = require('../lib/lion.js');
    const { payFor, paying, GAMES } = await import('../lib/lion-pay.mjs');
    const now = Date.UTC(2026, 11, 27, 12);
    const game = { party: 'k7m2x', game: 2, id: 'abc', named: 8, points: 204, place: 1, of: 3, at: now / 1000 - 60 };
    const token = await sign('a secret', game);
    assert.deepEqual(readGame(token, 'a secret', now), game);
    const [body, signature] = token.split('.');
    const more = Buffer.from(JSON.stringify({ ...game, points: 700 })).toString('base64url');
    for (const odd of [`${more}.${signature}`, `${body}.`, body, `${token}.x`, `${body}.${signature.slice(1)}`, '', null, 7, 'x'.repeat(5000)]) assert.equal(readGame(odd, 'a secret', now), null);
    assert.equal(readGame(token, 'another secret', now), null);
    assert.equal(readGame(token, '', now), null, 'without the secret nothing is paid');
    assert.equal(readGame(token, 'a secret', now + 8 * 86400000), null, 'too old');
    assert.equal(readGame(await sign('a secret', { ...game, of: 1 }), 'a secret', now), null, 'nobody is paid for playing alone');
    assert.deepEqual([payFor(game).coins, payFor(game).xp], [304, 80]);
    assert.deepEqual([payFor({ points: 5000 }).coins, payFor({ points: 5000 }).xp], [800, 130]);
    // Three a day, by the day they were played.
    const week = [0, 0, 0, 0, 1, 1].map((back, index) => ({ ...game, game: index, at: game.at - back * 86400 }));
    assert.equal(paying(week).length, GAMES + 2);
    assert.equal(paying(week, { [Math.floor(game.at / 86400)]: 2 }).length, 3);
});

test('every question is one of Rare Spawn’s, with animals everybody knows', async () => {
    const { QUESTIONS } = await import('../astro/src/lib/lion-questions.mjs');
    const { ASKS, bookOf, filesFor, judge } = await import('../astro/src/lib/rare.mjs');
    const names = (start) => { const file = path.join(__dirname, '..', 'data', 'rare', 'names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] }; };
    assert.equal(new Set(QUESTIONS).size, QUESTIONS.length);
    for (const id of QUESTIONS) {
        assert.ok(ASKS[id], id);
        assert.ok(known[id]?.length >= 8, `${id} has ${known[id]?.length} hints`);
        for (const [name] of known[id]) assert.equal(judge(id, name, bookOf(...filesFor(name).map(names))).is, 'yes', `${id}: ${name}`);
    }
});
