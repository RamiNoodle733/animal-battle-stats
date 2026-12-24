// What !fight has to know (lib/chat-fight.mjs), worked out once when the site is built: the numbers of every animal
// that a fight needs, and every way to write its name that You vs. your chat understands too.
import { makeFinder } from './extreme-chat.mjs';
import { NICKNAMES, ALONE, plain, joined } from './animal-names.mjs';
import { makeTongue, folded } from './tongue-finder.mjs';

const NEEDS = ['n', 's', 'atk', 'def', 'agi', 'sta', 'int', 'spl', 'w', 'gr', 'tm', 'cw', 'cm', 'kd', 'ed'];
const fighters = (roster) => roster.map((animal) => Object.fromEntries(NEEDS.filter((key) => animal[key] !== undefined).map((key) => [key, animal[key]])));
// { lion: 'african-lion' } -> { 'african-lion': 'lion|kingofthejungle' }, each written in one word. There are thousands of
// them, and a free Worker has 10 ms for everything.
const byAnimal = (names) => {
    const ways = {};
    for (const [way, slug] of Object.entries(names)) (ways[slug] ??= new Set()).add(joined(way));
    return Object.fromEntries(Object.entries(ways).map(([slug, all]) => [slug, [...all].join('|')]));
};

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
export const fightData = (roster) => ({ animals: fighters(roster), ways: byAnimal(englishNames(roster)) });

// The same for another language: the animals are called what data/tongues/<code>.json calls them, and their names there
// come on top of the English ones. `file` is that file.
const LINES = /^(?:\{left\} vs|It’s a tie|The \{animal\}|\{me\} has|Who in chat|Try: |I don’t know one|You$|Double KO$|Cooked$)/;
export function fightDataIn(roster, file, code) {
    const local = (slug) => file.names[slug].name.replace(/^./u, (letter) => letter.toLocaleUpperCase(code));
    const { find, words } = makeTongue(roster.map((animal) => ({ ...animal, en: animal.n, n: local(animal.s) })), file, code);
    const names = englishNames(roster);
    for (const way of words.keys()) {
        const said = find(way);
        if (said?.sure) names[way] = said.slug;
    }
    for (const word of file.never) { delete names[folded(word)]; delete names[joined(folded(word))]; }
    return {
        code,
        animals: fighters(roster).map((animal) => ({ ...animal, n: local(animal.s) })),
        ways: byAnimal(names),
        lines: Object.fromEntries(Object.entries(file.lines).filter(([line]) => LINES.test(line)))
    };
}
