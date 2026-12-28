// "Toad isn't in this game": an animal that one of our games doesn't have is still an animal. The names are Rare Spawn's (data/rare/names), and
// neither they nor the code to read them load before somebody types one. In English only, like the names.
import { say, tongue } from '../lib/tongue.mjs';

// What to say to a word that none of the game's animals has.
let latest = 0;
let timer;
export async function notHere(typed, roster, still) {
    clearTimeout(timer);
    const call = ++latest;
    const nobody = say('No animal by that name. Try another.');
    if (tongue() === 'en') {
        const reader = await import('../lib/animal-misses.mjs').catch(() => null);
        if (reader) {
            const result = await reader.checkName(typed, roster, nobody);
            if (result.missed && still && call === latest) {
                timer = setTimeout(async () => {
                    if (!still()) return;
                    const counter = await import('./missed-animal.js').catch(() => null);
                    if (counter && call === latest && still()) counter.countMiss(result.missed);
                }, 1500);
            }
            return result;
        }
    }
    return { hint: nobody };
}
