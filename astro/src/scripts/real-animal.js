// "Toad isn't in this game": an animal that one of our games doesn't have is still an animal. The names are Rare Spawn's (data/rare/names), and
// neither they nor the code to read them load before somebody types one. In English only, like the names.
import { say, tongue } from '../lib/tongue.mjs';

const files = new Map();
function names(start) {
    if (!files.has(start)) {
        files.set(start, fetch(`/data/rare/names/${start}.json`).then((response) => {
            if (!response.ok) throw new Error(response.status);
            return response.json();
        }).catch(() => { files.delete(start); return { animals: [], names: [] }; }));
    }
    return files.get(start);
}

// What to say to a word that none of the game's animals has.
export async function notHere(typed) {
    const nobody = say('No animal by that name. Try another.');
    if (tongue() !== 'en') return nobody;
    const { bookOf, filesFor, realName } = await import('../lib/rare.mjs').catch(() => ({}));
    const name = realName?.(typed, bookOf(...await Promise.all(filesFor(typed).map(names))));
    return name ? `${name} isn’t in this game. Try another.` : nobody;
}
