// Don't Wake the Lion: two to eight friends name animals in turn, and whoever runs out of time wakes the lion. These are the rules, the same
// for the room that runs a party (edge/party-room.mjs) and for somebody who plays alone in their own browser (scripts/lion.js). They keep
// no clock of their own: every step is told what time it is, in milliseconds.
//
// A party is plain data, so a room can put it away and take it out again:
//   phase   'lobby' and 'over'   until: when the next game starts by itself, or 0
//           'ready'              the question stands there, nobody's turn yet
//           'turn'               it's `turn`'s, the `n`th of this party, with `time` on the clock
//           'woke'               somebody ran out of time: woke { id, hints: [[animal, photo]] }
//   said    [[animal, points, photo, who]], the ones that are taken for this question
//   people  { id, name, color, on, away, ready, in, lives, points, named, best: [animal, points], place }
import { EASY, QUESTIONS } from './lion-questions.mjs';
import { KINDS, bookOf, filesFor, judge, kindOf } from './rare.mjs';
import { CALLED } from './room.mjs';

export const MOST = 8; // people in a party
export const LONG = 48; // letters in an answer
export const SOON = 5000; // everybody is in: a game starts after this long, if nobody else comes
export const READY = 3600;
export const WOKE = 5600;
export const GRACE = 1500; // an answer can still be on its way when the time is up
export const GONE = 6000; // what somebody has left whose line dropped
const LOST = 20000; // and after this long they are out of the game
const BACK = 90000; // somebody who sends the link in another app is still part of the party for this long
const LATE = 3; // until this question somebody new can come in
const HINTS = 3;

export const livesFor = (players) => (players < 3 ? 3 : 2);
// A rarer animal takes more off the clock of whoever is next: 1 second for an uncommon one, 4 for a legendary one.
export const biteOf = (points) => KINDS.indexOf(kindOf(points));
// How long a turn is. Every animal makes the next one a little shorter, and so does every question.
export const timeFor = ({ alone, round, said }) => (alone ? Math.max(2500, 12000 - 400 * said.length)
    : Math.max(4000, Math.max(5000, Math.max(9000, 15000 - 1000 * round) - 500 * said.length) - 1000 * (said.length ? biteOf(said.at(-1)[1]) : 0)));

export const newParty = (alone = false) => ({ phase: 'lobby', alone, game: 0, round: 0, ask: null, used: [], n: 0, turn: null, time: 0, until: 0, said: [], woke: null, winner: null, people: [] });

const resting = ({ phase }) => phase === 'lobby' || phase === 'over';
export const who = (party, id) => party.people.find((one) => one.id === id);
export const left = (party) => party.people.filter((one) => one.in && one.lives > 0);
const pick = (list, random) => list[Math.floor(random() * list.length)];
// Whose turn it is after somebody, whether they are still in or not.
function after(party, id) {
    const at = party.people.findIndex((one) => one.id === id);
    const order = [...party.people.slice(at + 1), ...party.people.slice(0, at + 1)];
    return order.find((one) => one.in && one.lives > 0)?.id || null;
}

// Real names of real animals, and nothing for somebody else's screen.
const RUDE = /\b(dick|penis|bitch)\b/i;
// Reads what somebody typed, one word at a time: read(question, text) is what judge() says. load(start): the names that start like this
// (data/rare/names). keep: how many of them stay in memory, a few hundred KB each at most.
export function makeJudge(load, keep = 24) {
    const books = new Map();
    return async function read(ask, text) {
        const starts = filesFor(text);
        if (!starts.length) return { is: 'unknown' };
        const key = starts.join();
        const book = books.get(key) || bookOf(...await Promise.all(starts.map(load)));
        books.delete(key);
        books.set(key, book);
        if (books.size > keep) books.delete(books.keys().next().value);
        const got = judge(ask, text, book);
        return got.is === 'yes' && RUDE.test(got.name) ? { is: 'unknown' } : got;
    };
}

/* ---------------------------------------------------------------- who is here */

// Somebody comes in, or is back. Null when the party is full: whoever left makes room, unless they are still in the game.
export function enter(party, id, now, random = Math.random) {
    let person = who(party, id);
    if (!person) {
        if (party.people.length >= MOST) {
            const gone = party.people.filter((one) => !one.on && (resting(party) || !one.in || !one.lives)).sort((a, b) => a.away - b.away)[0];
            if (!gone) return null;
            party.people.splice(party.people.indexOf(gone), 1);
        }
        const colors = Array.from({ length: MOST }, (_, color) => color).filter((color) => !party.people.some((one) => one.color === color));
        person = { id, name: null, color: pick(colors, random), on: true, away: 0, ready: false, in: false, lives: 0, points: 0, named: 0, best: null, place: 0 };
        party.people.push(person);
        rename(party, id, random);
    }
    Object.assign(person, { on: true, away: 0 });
    arrange(party, now);
    return person;
}
// Another animal. In the middle of a game everybody already knows who is who.
export function rename(party, id, random = Math.random) {
    const person = who(party, id);
    if (!person || (person.name && !resting(party) && person.in)) return;
    // Nobody is the lion, and eight names have to fit side by side on a phone.
    person.name = pick(CALLED.filter((name) => name !== 'Lion' && name.length < 10 && !party.people.some((one) => one.name === name)), random);
}
export function leave(party, id, now) {
    const person = who(party, id);
    if (!person) return;
    Object.assign(person, { on: false, away: now });
    if (party.phase === 'turn' && party.turn === id) party.until = Math.min(party.until, now + GONE);
    arrange(party, now);
}
// "I'm in". In the middle of a game it counts for the next question, or for the next game.
export function ready(party, id, on, now) {
    const person = who(party, id);
    if (!person) return;
    person.ready = Boolean(on);
    arrange(party, now);
}
// Once everybody is in, the game starts by itself. Whoever comes in meanwhile stops the clock until they are in too.
function arrange(party, now) {
    if (!resting(party) || party.alone) return;
    const here = party.people.filter((one) => one.on || now - one.away < BACK);
    const all = here.length > 1 && here.every((one) => one.on && one.ready);
    party.until = all ? party.until || now + SOON : 0;
}

/* ---------------------------------------------------------------- a game */

export const canStart = (party) => resting(party) && party.people.filter((one) => one.on && one.ready).length >= (party.alone ? 1 : 2);
export function start(party, now, random = Math.random) {
    if (!canStart(party)) return false;
    const players = party.people.filter((one) => one.on && one.ready);
    for (const one of party.people) {
        const plays = players.includes(one);
        Object.assign(one, { in: plays, ready: false, lives: plays ? livesFor(players.length) : 0, points: 0, named: 0, best: null, place: 0 });
    }
    Object.assign(party, { game: party.game + 1, round: -1, winner: null, turn: pick(players, random).id });
    ask(party, now, random);
    return true;
}
function ask(party, now, random) {
    party.round += 1;
    if (party.round && party.round < LATE) {
        const lives = Math.min(...left(party).map((one) => one.lives));
        for (const one of party.people) if (!one.in && one.on && one.ready) Object.assign(one, { in: true, ready: false, lives });
    }
    const pool = party.round < 2 ? EASY : QUESTIONS;
    let open = pool.filter((id) => !party.used.includes(id));
    if (!open.length) [open, party.used] = [pool, []];
    party.ask = pick(open, random);
    party.used.push(party.ask);
    Object.assign(party, { phase: 'ready', until: now + READY, time: READY, said: [], woke: null });
}
function go(party, now) {
    party.n += 1;
    party.phase = 'turn';
    party.time = timeFor(party);
    party.until = now + (who(party, party.turn).on ? party.time : Math.min(party.time, GONE));
}
// What somebody typed, once it's judged (judge() in rare.mjs). n: the turn they typed it for. 'yes', or why it doesn't count: 'late', 'no', 'taken'.
export function say(party, id, n, got, now) {
    if (party.phase !== 'turn' || party.turn !== id || party.n !== n) return 'late';
    if (got.is !== 'yes') return 'no';
    if (party.said.some(([name]) => name === got.name)) return 'taken';
    const person = who(party, id);
    party.said.push([got.name, got.points, got.photo || 0, id]);
    person.points += got.points;
    person.named += 1;
    if (!person.best || got.points > person.best[1]) person.best = [got.name, got.points];
    party.turn = after(party, id);
    go(party, now);
    return 'yes';
}
function wake(party, now, known, random) {
    const id = party.turn;
    const out = (one) => { one.lives = 0; one.place = left(party).length + 1; };
    const person = who(party, id);
    person.lives -= 1;
    if (!person.lives) out(person);
    // Somebody who left doesn't keep the others waiting, turn after turn. The last one of all stays.
    for (const one of left(party)) if (!one.on && now - one.away > LOST && left(party).length > 1) out(one);
    // "Of course! Koala!"
    const free = (known[party.ask] || []).filter(([name]) => !party.said.some(([taken]) => taken === name)).slice(0, 12);
    const hints = [];
    while (free.length && hints.length < HINTS) hints.push(free.splice(Math.floor(random() * free.length), 1)[0]);
    Object.assign(party, { phase: 'woke', until: now + WOKE, time: WOKE, woke: { id, hints }, turn: after(party, id) });
}
export const finished = (party) => left(party).length <= (party.alone ? 0 : 1);
function end(party) {
    const [last] = left(party);
    if (last) last.place = 1;
    Object.assign(party, { phase: 'over', until: 0, time: 0, turn: null, winner: last?.id || null });
    for (const one of party.people) one.ready = false;
}

// When something happens by itself next, or 0.
export const due = (party) => party.until && party.until + (party.phase === 'turn' ? GRACE : 0);
// The time is up. known: { question: [[an animal everybody knows, its photo]] }, for the hints (data/lion.json). True when something changed.
export function tick(party, now, known = {}, random = Math.random) {
    if (!party.until || now < due(party)) return false;
    if (resting(party)) { if (!start(party, now, random)) party.until = 0; }
    else if (party.phase === 'ready') go(party, now);
    else if (party.phase === 'turn') wake(party, now, known, random);
    else if (finished(party)) end(party);
    else ask(party, now, random);
    return true;
}
// A room that was restarted in the middle of a question asks another one, and nobody loses anything.
export function resume(party, now, random = Math.random) {
    if (resting(party)) { party.until = 0; arrange(party, now); } else if (finished(party)) end(party); else { party.round -= 1; ask(party, now, random); }
}

// What every phone sees. `left`: milliseconds on the clock from now, because no two phones agree what time it is.
export const view = (party, now) => ({
    phase: party.phase, game: party.game, round: party.round, ask: party.ask, n: party.n, turn: party.turn, time: party.time,
    left: party.until ? Math.max(0, party.until - now) : 0, said: party.said.slice(-40), count: party.said.length, woke: party.woke, winner: party.winner,
    people: party.people.map(({ id, name, color, on, ready: isReady, in: plays, lives, points, named, best, place }) => ({ id, name, color, on, ready: isReady, in: plays, lives, points, named, best, place }))
});
