// What !fight has to know (lib/chat-fight.mjs), worked out once when the site is built: the numbers of every animal
// that a fight needs, and every way to write its name that You vs. your chat understands too.
import { makeFinder } from './extreme-chat.mjs';
import { NICKNAMES, ALONE, plain, joined } from './animal-names.mjs';

const NEEDS = ['n', 's', 'atk', 'def', 'agi', 'sta', 'int', 'spl', 'w', 'gr', 'tm', 'cw', 'cm', 'kd', 'ed'];

export function fightData(roster) {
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
    return { animals: roster.map((animal) => Object.fromEntries(NEEDS.filter((key) => animal[key] !== undefined).map((key) => [key, animal[key]]))), names };
}
