// Only after ordinary names and typing mistakes have both missed.
import { bookOf, clean, filesFor, keyOf, realName } from './rare.mjs';
import { plain } from './animal-names.mjs';

const files = new Map();
function read(file) {
    if (!files.has(file)) {
        files.set(file, globalThis.fetch(`/data/rare/${file}.json`).then(response => {
            if (!response.ok) throw new Error(response.status);
            return response.json();
        }).catch(() => { files.delete(file); return null; }));
    }
    return files.get(file);
}

// The last word of these names describes a resemblance, not the kind of animal.
const misleading = /(?:^| )(?:prairie dog|ant lion|sea lion|bear ?cat|sea cow|flying lemur|sea horse|sea cucumber|sea elephant|cat fish|guinea pig|red panda)s?$/;
export function closeNames(typed, roster) {
    const words = plain(typed);
    if (misleading.test(words)) return [];
    const parts = words.split(' ');
    for (let i = 1; i < parts.length; i++) {
        const tail = parts.slice(i).join(' ');
        if (tail.length < 3) break;
        // "White tiger" means a tiger, not a Tiger Shark.
        const kind = roster.filter(animal => (' ' + plain(animal.n)).endsWith(' ' + tail));
        if (kind.length) return kind;
        const found = roster.filter(animal => (' ' + plain(animal.n) + ' ').includes(' ' + tail + ' '));
        if (found.length) return found;
    }
    return [];
}

export async function checkName(typed, roster, nobody) {
    const shards = await Promise.all(filesFor(typed).map(start => read('names/' + start)));
    const book = bookOf(...shards.filter(Boolean));
    const records = book.get(keyOf(clean(typed)));
    const table = records && await read('roster');
    if (table) {
        const found = roster.filter(({ s }) => records.some(({ animal }) => table[animal[0]] === s));
        if (found.length) return { found, hint: '', missed: '' };
    }
    // If a download failed, we cannot say the animal is absent.
    const name = (!records || table) && shards.every(Boolean) && realName(typed, book);
    const found = closeNames(typed, roster);
    const hint = found.length ? 'These are close.' : 'Try another.';
    const missed = table && shards.every(Boolean) && !records.some(({ animal }) => table[animal[0]])
        ? keyOf(records[0].animal[0]) : '';
    return { found, missed, hint: name ? `${name} isn’t in this game. ${hint}` : found.length ? hint : nobody };
}
