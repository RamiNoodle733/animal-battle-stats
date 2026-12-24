// What !fight has to know (lib/chat-fight.mjs), worked out once when the site is built: the numbers of every animal
// that a fight needs, and every way to write its name that You vs. your chat understands too.
import { makeFinder } from './extreme-chat.mjs';
import { NICKNAMES, ALONE, plain, joined } from './animal-names.mjs';
import { makeTongue, folded } from './tongue-finder.mjs';

const NEEDS = ['n', 's', 'atk', 'def', 'agi', 'sta', 'int', 'spl', 'w', 'gr', 'tm', 'cw', 'cm', 'kd', 'ed'];

// Written in one word, and with the animal's place in the list: half the size, and that is what a Worker has to read.
const pack = (roster, names) => {
    const places = new Map(roster.map(({ s }, at) => [s, at]));
    return { animals: fighters(roster), names: Object.fromEntries(Object.entries(names).map(([way, slug]) => [joined(way), places.get(slug)])) };
};
const upper = (name, code) => name[0].toLocaleUpperCase(code) + name.slice(1);

// `code` and `file`: another language and its data/tongues/<language>.json. Its names count first, the English ones after.
export function fightData(roster, code = 'en', file = null) {
    if (file) {
        const local = roster.map((animal) => ({ ...animal, en: animal.n, n: upper(file.names[animal.s]?.name || animal.n, code) }));
        const insults = new Set((file.never || []).map(folded));
        const names = {};
        for (const [way, { slug }] of makeTongue(local, file, code).words) if (!insults.has(way)) names[way] = slug;
        for (const [way, slug] of Object.entries(englishNames(roster))) if (!insults.has(way)) names[way] ??= slug;
        return pack(local, names);
    }
    return pack(roster, englishNames(roster));
}
function englishNames(roster) {
    const find = makeFinder(roster);
    const ways = new Set([...Object.keys(NICKNAMES), ...Object.keys(ALONE)]);
    for (const { n } of roster) {
        const words = plain(n).split(' ');
        for (let at = 0; at < words.length; at += 1) {
            ways.add(words.slice(at).join(' '));
            ways.add(words.slice(0, at + 1).join(' '));
        }
    }
    const names = {};
    for (const way of ways) {
        for (const written of new Set([way, joined(way)])) {
            const said = find(written);
            if (said?.sure) names[written] = said.slug;
        }
    }
    return names;
}
const fighters = (roster) => roster.map((animal) => Object.fromEntries(NEEDS.filter((key) => animal[key] !== undefined).map((key) => [key, animal[key]])));
