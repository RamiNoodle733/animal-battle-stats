// Endless rounds two people can share: the same short code always deals the same round, on every device.

// No vowels, so a code never spells a word, and nothing that looks like something else.
const LETTERS = '23456789bcdfghjkmnpqrstvwxz';
export const LENGTH = 5;
export const newCode = (next = Math.random) => Array.from({ length: LENGTH }, () => LETTERS[Math.floor(next() * LETTERS.length)]).join('');
export const CODE = `[${LETTERS}]{${LENGTH}}`; // for a pattern

// One Ton shares a daily number or a five-character deal. X needs the same parser without the battle engine.
export const TON_LIMIT = 30;
export const isTonCode = value => typeof value === 'string' && new RegExp('^' + CODE + '$').test(value);
export function tonChallenge(hash, today) {
    const match = /^#beat-(\d{1,2})-([a-z0-9]+)$/.exec(hash);
    if (!match || Number(match[1]) > TON_LIMIT) return null;
    const key = /^\d{1,4}$/.test(match[2]) ? Number(match[2]) : match[2];
    if (!isTonCode(key) && !(Number.isInteger(key) && key <= today)) return null;
    return { key, goal: Number(match[1]) };
}

// A row of numbers from 0 to 1 that only depends on the code
export function dealer(code) {
    let state = 2166136261;
    for (const letter of code) state = Math.imul(state ^ letter.charCodeAt(0), 16777619) >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mix = Math.imul(state ^ (state >>> 15), state | 1);
        mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
        return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    };
}
export function shuffled(list, code) {
    const next = dealer(code);
    const all = [...list];
    for (let at = all.length - 1; at > 0; at -= 1) {
        const other = Math.floor(next() * (at + 1));
        [all[at], all[other]] = [all[other], all[at]];
    }
    return all;
}

/* ------------------------------------------------------------------ a hidden animal */

// The animal's name goes into the link mixed up, so nobody reads it off the address. It isn't a secret, only a surprise.
const NAMES = 'abcdefghijklmnopqrstuvwxyz-';
const turn = (word, way) => [...word].map((letter, index) => {
    const at = NAMES.indexOf(letter);
    return at < 0 ? '' : NAMES[(at + way * (7 + index * 5) + NAMES.length * 20) % NAMES.length];
}).join('');
export const hide = (slug) => turn([...slug].reverse().join(''), 1);
export const unhide = (code) => [...turn(String(code || '').toLowerCase().replace(/[^a-z-]/g, '').slice(0, 40), -1)].reverse().join('');
