// What !fight has to know (lib/chat-fight.mjs), worked out once when the site is built: the numbers of every animal
// that a fight needs, and every way to write its name that You vs. your chat understands too.
import { makeFinder } from './extreme-chat.mjs';
import { NICKNAMES, ALONE, plain, joined } from './animal-names.mjs';
import { makeTongue, folded } from './tongue-finder.mjs';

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

// The same for another language: the animals are called what data/tongues/<code>.json calls them, and their names there
// come on top of the English ones. `file` is that file.
const LINES = /^(?:\{left\} vs|It’s a tie|The \{animal\}|\{me\} has|Who in chat|Try: |I don’t know one|You$|Double KO$|Cooked$)/;
export function fightDataIn(roster, file, code) {
    const { animals, names } = fightData(roster);
    const local = (slug) => file.names[slug].name.replace(/^./u, (letter) => letter.toLocaleUpperCase(code));
    const { find, words } = makeTongue(roster.map((animal) => ({ ...animal, en: animal.n, n: local(animal.s) })), file, code);
    const theirs = {};
    for (const way of words.keys()) {
        const said = find(way);
        if (said?.sure) theirs[way] = said.slug;
    }
    const all = { ...names, ...theirs };
    for (const word of file.never) delete all[folded(word)];
    // Five thousand ways to type a name, so they stand together by animal: the Worker reads that in half the time.
    const ways = {};
    for (const [way, slug] of Object.entries(all)) ways[slug] = ways[slug] ? `${ways[slug]}|${way}` : way;
    return {
        code,
        animals: animals.map((animal) => ({ ...animal, n: local(animal.s) })),
        ways,
        lines: Object.fromEntries(Object.entries(file.lines).filter(([line]) => LINES.test(line)))
    };
}
