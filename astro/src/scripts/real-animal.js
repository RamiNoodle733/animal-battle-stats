// "Toad isn't in this game": an animal that one of our games doesn't have is still an animal. The names are Rare Spawn's (data/rare/names), and
// neither they nor the code to read them load before somebody types one. In English only, like the names.
import { say, tongue } from '../lib/tongue.mjs';

// What to say to a word that none of the game's animals has.
export async function notHere(typed, roster) {
    const nobody = say('No animal by that name. Try another.');
    if (tongue() === 'en') {
        const reader = await import('../lib/animal-misses.mjs').catch(() => null);
        if (reader) return reader.checkName(typed, roster, nobody);
    }
    return { hint: nobody };
}
