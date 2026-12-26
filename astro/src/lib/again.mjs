// Endless rounds two people can share: the same short code always deals the same round, on every device.

// No vowels, so a code never spells a word, and nothing that looks like something else.
const LETTERS = '23456789bcdfghjkmnpqrstvwxz';
export const LENGTH = 5;
export const newCode = () => Array.from({ length: LENGTH }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
export const CODE = `[${LETTERS}]{${LENGTH}}`; // for a pattern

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
