// Rare Spawn for a stream (/rare-spawn/chat): one question for a whole chat. An animal belongs to whoever says it first, and the rarest one
// takes the round. The questions, the names and the points are the daily game's (rare.mjs). scripts/rare-chat.js runs the screen,
// scripts/join-rare.js a viewer's phone (/join).
import { judge as dailyJudge } from './rare-daily.mjs';
import { newCode } from './again.mjs';
import { roundOf } from './rare-day.mjs';
import { ASKS, bookOf, clean, filesFor, flat, james, judge, keyOf } from './rare.mjs';
import { isRare } from './rare-room.mjs';
import { milesOf } from './rare-scale.mjs';

export { LOBBY, isRare, slugOf } from './rare-room.mjs';

// The seven questions of a match: out of a few deals, the one with the fewest that this page just had.
export function dealAsks(plan, lately = [], next = Math.random) {
    const old = new Set(lately);
    let best = null;
    for (let go = 0; go < 30 && best?.repeats !== 0; go += 1) {
        const asks = roundOf(newCode(next), plan);
        const repeats = asks.filter((id) => old.has(id)).length;
        if (!best || repeats < best.repeats) best = { asks, repeats };
    }
    return best.asks;
}

/* ---------------------------------------------------------------- what somebody wrote */

// A line in a chat is an animal, or a sentence with one in it: "goblin shark", "what about a goblin shark lol". Longer names go first.
export function wordsIn(text) {
    const line = String(text).replace(/https?:\S+|@\S+/gi, ' ').replace(/^\s*!/, '').replace(/\s+/g, ' ').trim();
    const words = line.split(' ').filter((word) => /[a-z0-9]/i.test(word));
    const inside = [];
    if (words.length > 1 && words.length <= 9) {
        for (let size = Math.min(4, words.length - 1); size; size -= 1) {
            for (let at = 0; at + size <= words.length; at += 1) inside.push(words.slice(at, at + size).join(' '));
        }
    }
    return { whole: words.length <= 5 && line.length <= 48 ? line : '', inside };
}
// "asain black bear" is an Asian black bear with a slip in it, though a black bear stands there too. But "lol asian black bear" is no Louisiana
// black bear, and "parrot lol" no parrotlet: there the word beside the name is only talk. line, name: the letters of both.
const isSlip = (line, name, { of, far }) => {
    const rest = line.length - name.length;
    return rest > 2 && far <= Math.ceil(rest / 3) && (of.startsWith(name) || of.endsWith(name));
};
// Reads what a chat writes. load(start): the names that start like this (data/rare/names). Gives back what judge() says.
export function chatJudge(id, typed, book) {
    const got = dailyJudge(id, typed, book, true);
    return got.is === 'yes' ? { ...got, points: milesOf(got.looks) } : got;
}
// talk: everyday words that are no answer (chat-talk.mjs), for a page that hears a whole chat.
export function makeReader(load, decide = judge, normalize = (_id, words) => words, talk = new Set()) {
    const books = new Map();
    const open = (...starts) => {
        const key = starts.join();
        if (!books.has(key)) books.set(key, Promise.all(starts.map(load)).then((files) => bookOf(...files)).catch((error) => { books.delete(key); throw error; }));
        return books.get(key);
    };
    const said = (words) => talk.has(flat(words));
    const only = (words) => flat(words).split(' ').every((word) => talk.has(word));
    // Made of nothing else, a name has to be spelled out: "the car" is no caracal and "hi to" no hito.
    const long = (words) => flat(clean(words)).split(' ').length;
    const spelled = (words, found = []) => !only(words) || found.some(({ text }) => long(text) === long(words));
    return async function read(id, text) {
        const parts = wordsIn(text);
        const whole = normalize(id, parts.whole);
        const starts = said(whole) ? [] : filesFor(whole);
        let got = { is: 'unknown' };
        if (starts.length) {
            const book = await open(...starts);
            if (spelled(whole, book.get(keyOf(clean(whole))))) got = decide(id, whole, book);
        }
        // A custom judge can name a refused animal. Keep the whole name (e.g. sea lion).
        if ((got.is === 'yes' && !got.slip) || (got.is === 'no' && got.name)) return got;
        // Inside a sentence a name has to be spelled right, or every second line of a chat would be some animal.
        for (const part of parts.inside) {
            const words = normalize(id, part);
            if (said(words)) continue;
            const key = keyOf(clean(words));
            if (key.length < 3) continue;
            if (got.slip && !only(flat(whole).replace(flat(words), '').trim()) && isSlip(keyOf(clean(whole)), key, got.slip)) continue;
            const found = (await Promise.all(filesFor(words).map((start) => open(start)))).flatMap((book) => book.get(key) || []);
            const one = found.length && spelled(words, found) ? decide(id, words, new Map([[key, found]])) : null;
            if (one?.is === 'yes' || (one?.is === 'no' && one.name)) return one;
        }
        return got;
    };
}

// What somebody reads whose answer doesn't count. got: what read() said, or { is: 'offline' }.
const NOT = { pig: 'No pigs in this one. Try another.', human: 'nice try.', unknown: 'We don’t know that one. Try another.', offline: 'No connection. Try again.' };
export const wrong = (id, text, got) => james(id, text, new Map()) || NOT[got.is] || ASKS[id][1];

/* ---------------------------------------------------------------- one question */

const rarer = (a, b) => b.got.points - a.got.points || a.got.looks - b.got.looks || a.at - b.at;
// Who said what first. got: { name, looks, photo, points }, from judge().
export function makeHunt() {
    const owned = new Map(); // animal -> { person, name, got, at, said: everybody who said it }
    const best = new Map(); // person -> the rarest one that is theirs
    const people = new Set();
    let at = 0;
    return {
        // The claim, when it's a new one, or whose it already is.
        say(person, name, got) {
            people.add(person);
            const had = owned.get(got.name);
            if (had) { had.said.add(person); return { claim: null, by: had }; }
            const claim = { person, name, got, at: at += 1, said: new Set([person]) };
            owned.set(got.name, claim);
            if (!best.has(person) || rarer(claim, best.get(person)) < 0) best.set(person, claim);
            return { claim, by: claim };
        },
        // The rarest one first. Of two that are as rare, the one that was there first.
        ranking: () => [...owned.values()].sort(rarer),
        get people() { return people.size; },
        // What everybody gets for this question: the points of their rarest one.
        voters: () => [...best.values()].map(({ person, name, got }) => ({ person, name, slug: got.points })),
        // What most of them thought of, once it's at least three.
        crowd: () => [...owned.values()].filter(({ said }) => said.size > 2).sort((a, b) => b.said.size - a.said.size)[0] || null
    };
}

/* ---------------------------------------------------------------- the phones (lib/room.mjs) */

export const askOf = slug => {
    const id = isRare(slug) && slug.replace(/^rare-(?:m-)?/, '');
    return id && Object.hasOwn(ASKS, id) ? id : null;
};
export function sendable(...names) {
    for (const name of names) {
        const slug = flat(clean(name)).replace(/ /g, '-');
        if (slug && slug.length <= 40 && slug.split('-').length <= 8) return slug;
    }
    return null;
}
export const wordsOf = (slug) => slug.replace(/-/g, ' ');

export const shareText = (top, rarest, name = 'Rare Spawn') => [
    name + ' with my chat',
    ...top.slice(0, 3).map(({ name, points }, index) => `${index + 1}. ${name}: ${points}`),
    rarest && `Rarest animal: ${rarest.got.name}, +${rarest.got.points}, from ${rarest.name}`
].filter(Boolean).join('\n');
