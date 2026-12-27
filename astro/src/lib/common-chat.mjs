import { newCode } from './again.mjs';
import { BAD, judgeBoard, rankOf, roundOf, ruleOf } from './common-spawn.mjs';
import { makeReader } from './rare-chat.mjs';
import { ASKS, judgeBy, keyOf } from './rare.mjs';
import { traitWord } from './trait-word.mjs';

export function dealBoards(lately = [], next = Math.random) {
    const past = new Set(lately.slice(-24));
    let best, fewest = 4;
    for (let i = 0; i < 100 && fewest; i++) {
        const ids = roundOf(newCode(next));
        const repeats = ids.filter((id) => past.has(id)).length;
        if (repeats < fewest) { best = ids; fewest = repeats; }
    }
    return best;
}

// The boards have plural titles. Make each one a question addressed to the viewer.
const prompts = {
    farm: 'a farm animal', raptor: 'a bird of prey', marsupial: 'a marsupial', colour: 'an animal with a color in its name',
    bigger: 'an animal bigger than a person', faster: 'an animal faster than a person', hibernate: 'an animal that hibernates',
    sting: 'an animal that stings', blood: 'an animal that feeds on blood', noflight: 'a bird that can’t fly',
    extinct: 'an extinct animal', nocturnal: 'a nocturnal animal', ocean: 'an ocean animal', desert: 'a desert animal',
    arctic: 'an Arctic animal', aquatic: 'an aquatic mammal', primate: 'a primate'
};
export function question(id, board) {
    if (id.length === 1) return `Name an animal starting with ${id.toUpperCase()}`;
    const words = ASKS[id]?.[0];
    return 'Name ' + (prompts[id] || (words ? words[0].toLowerCase() + words.slice(1) : board.question.replace(/^Animals /, 'an animal ')));
}

const refusals = {
    stripes: 'No stripes on that one.', spots: 'No spots on that one.', farm: 'That’s not on our farm list.',
    horns: 'Not on our list of animals with horns or antlers.', shell: 'Not on our list of animals with shells.',
    flippers: 'Not on our list of animals with flippers.', webbed: 'Not on our list of animals with webbed feet.',
    hooves: 'Not on our list of animals with hooves.'
};
const unknown = { is: 'unknown' };
// A judge can accept a loose spelling or a word split differently. Only a dictionary
// spelling may go in a reaction. Winning lines already take their text from the board.
function listed(got, book) {
    if (!got.name || BAD.test(got.name)) return unknown;
    const entries = book.get(keyOf(got.name)) || [];
    if (!entries.length) {
        // An alias can be filed under different letters from the animal's own name.
        for (const list of book.values()) if (list.some(({ animal }) => animal[0] === got.name)) return got;
        return unknown;
    }
    const own = entries.find(({ animal }) => animal[0] === got.name);
    const name = own?.animal[0] || entries[0]?.text.replace(/^./, (c) => c.toUpperCase());
    return name && !BAD.test(name) ? { ...got, name } : unknown;
}
export function commonReader(names, boards, traits) {
    const rules = new Map();
    const read = makeReader(names, (id, word, book) => {
        const board = { id, ...boards[id] };
        const got = judgeBoard(rules.get(id), board, word, book);
        if (got.is === 'no') {
            const animal = judgeBy({ word: () => true }, word, book);
            return listed({ is: 'no', name: animal.name }, book);
        }
        if (got.is !== 'yes') return got;
        if (BAD.test(got.name)) return unknown;
        const rank = rankOf(board, got);
        return rank && rank <= 10 ? { ...got, rank } : listed({ ...got, rank }, book);
    }, traitWord);
    const pending = new Map();
    return async (id, text) => {
        if (BAD.test(text)) return unknown;
        if (!rules.has(id)) {
            if (!ASKS[id] && !pending.has(id)) pending.set(id, traits(id).catch((error) => { pending.delete(id); throw error; }));
            rules.set(id, ruleOf(id, await pending.get(id)));
        }
        return read(id, text);
    };
}

// On YouTube an answer can arrive when the next board is already open. If it was right on the one before, say so.
const isTop = (got) => got.is === 'yes' && got.rank && got.rank <= 10;
export const latecomer = (read, boards, id, before) => async (text) => {
    const got = await read(id, text);
    if (!before || isTop(got)) return got;
    const then = await read(before, text);
    return isTop(then) ? { ...got, before: boards[before].top[then.rank - 1][0] } : got;
};

export function reaction(id, got) {
    if (got.is === 'pig') return 'No pigs in this one. Try another.';
    if (got.is === 'no' && got.name) return `${got.name}. ${ASKS[id]?.[1] || refusals[id] || 'We don’t have that one on this list.'}`;
    if (got.is !== 'yes') return '';
    return got.rank ? `${got.name} fits, but it’s number ${got.rank}.` : `${got.name} fits, but it isn’t in the top ten.`;
}

// A single claim per line, even when different words open it. The reveal also uncovers lines.
// With `live` a line that turned over by itself can still get the name of somebody who was right in time to see it.
export function makeBoard(id, board, live = false) {
    const claims = [];
    const open = new Set();
    return {
        claims, open,
        say(person, name, got, late = false) {
            const { rank } = got;
            if (got.is !== 'yes' || !rank || rank > 10) return late ? '' : reaction(id, got);
            const row = board.top[rank - 1];
            const taken = live ? claims.some((claim) => claim.rank === rank) : open.has(rank);
            if (taken) return late ? '' : `${row[0]} is open already.`;
            open.add(rank);
            const claim = { person, name, rank, row, points: (11 - rank) * 10 };
            claims.push(claim);
            return claim;
        },
        reveal(rank) {
            if (open.has(rank)) return null;
            open.add(rank);
            return { index: rank - 1, row: board.top[rank - 1] };
        }
    };
}

// On equal scores the earlier first find wins.
export function standings(claims) {
    const all = new Map();
    for (const { person, name, points } of claims) {
        if (!all.has(person)) all.set(person, { person, name, points: 0, lines: 0 });
        const player = all.get(person);
        player.points += points;
        player.lines++;
    }
    return [...all.values()].sort((a, b) => b.points - a.points);
}

// Look up different messages concurrently but award lines in arrival order, even on a cold dictionary.
export function inbox(read, accept) {
    const seen = new Map();
    let tail = Promise.resolve();
    return (person, name, text) => {
        const key = text.trim().toLowerCase();
        if (!seen.has(key)) {
            // A dropped request must not hold every later answer behind it for the whole board.
            let timer;
            const timeout = new Promise((_, reject) => { timer = globalThis.setTimeout(reject, 4000); });
            seen.set(key, Promise.race([read(text), timeout]).catch(() => {
                seen.delete(key);
                return { is: 'offline' };
            }).finally(() => globalThis.clearTimeout(timer)));
        }
        const answer = seen.get(key);
        tail = tail.then(() => answer).then((got) => accept(person, name, got, key));
        return tail;
    };
}
