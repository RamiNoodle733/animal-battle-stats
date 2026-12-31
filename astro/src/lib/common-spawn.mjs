// Common Spawn. Keep this order for shared rounds after release.
import { CODE, dealer } from './again.mjs';
import { ASKS, judgeBy } from './rare.mjs';

// Name of the opposite game linked from a finished board.
export { TITLE as oppositeTitle } from './heard.mjs';
export const SECONDS = 60;
export const FIRST = 'rw2r6'; // Farm animals, stripes, extinct animals
export const ORDER = `a b c d e f g h k l m o p r s t w
cat dog shark bear whale snake deer dino insect marsupial rodent lizard raptor catbreed wolf anybird anyfish mammal reptile
horns stripes spots shell flippers webbed hooves bigger hibernate sting blood noflight extinct nocturnal faster ocean desert arctic australia africa southamerica northamerica farm aquatic primate colour`.split(/\s+/);
const kinds = new Set(['primate', 'noflight', 'aquatic']);
export const family = (id) => (id.length === 1 ? 'letter' : ASKS[id]?.[2].group || kinds.has(id) ? 'group' : id);
export function roundOf(code) {
    const next = dealer(code);
    const picked = [];
    while (picked.length < 3) {
        const id = ORDER[Math.floor(next() * ORDER.length)];
        if (!picked.some((other) => family(other) === family(id))) picked.push(id);
    }
    return picked;
}
export function friend(hash) {
    const match = new RegExp(`^#beat-([0-9]|[12][0-9]|30)-(${CODE})$`).exec(hash);
    return match ? { found: Number(match[1]), code: match[2] } : null;
}

export const BAD = /\b(dick|penis|bitch|cock|ass|tits?|booby|shag|god|goddess|satanic|demon|witch|magic|buddha|jesus|christmas|halloween|aphrodite|apollo|argonaut|atlas|zeus|zuul|adonis|mormon|idol|evolution)\b/i;
export function ruleOf(id, traits) {
    if (ASKS[id]) return ASKS[id][2];
    const only = new Set([...traits.names, ...traits.also]);
    // The list page has a stricter 28 mph cutoff. This board accepts outrunning a person.
    if (id === 'faster') only.add('Elephant');
    return { only };
}
export const animalOf = ([name, , as]) => as || name;
const BREEDS = { d: 'Dog', C: 'Cat', H: 'Horse' };
export function judgeBoard(rule, board, typed, book) {
    const got = judgeBy(rule, typed, book);
    const entryOf = (name) => [...book.values()].flat().find(({ animal }) => animal[0] === name)?.animal;
    if (got.is === 'yes') {
        const entry = entryOf(got.name);
        const farm = got.name === 'Carabao' ? 'Water buffalo' : entry?.[6]?.farm;
        return { ...got, groups: entry?.[3] || '', ...(farm && { farm }) };
    }
    // The lists of what animals can do know the dog, not every breed: a German Shepherd counts where a dog does.
    if (got.is === 'no' && rule.only) {
        const free = judgeBy({ word: () => true }, typed, book), groups = free.is === 'yes' ? entryOf(free.name)?.[3] || '' : '';
        if (Object.keys(BREEDS).some((letter) => groups.includes(letter) && rule.only.has(BREEDS[letter]))) return { ...free, groups };
    }
    // The displayed word may fit where its full name doesn't, e.g. Orca on K.
    // On a letter board the judge can also return a short word for a longer ranked name.
    if (!board) return got;
    const shortName = rule.word && got.is === 'yes' && !rankOf(board, got);
    if (got.is !== 'no' && !shortName) return got;
    const only = new Set(board.top.map(animalOf));
    if (rule.word) for (const name of board.more) only.add(name);
    const other = judgeBy({ only }, typed, book);
    return other.is === 'yes' && !other.slip && rankOf(board, other) ? other : got;
}
// A line shows the word people say, and somebody may type one kind of it: an African elephant opens Elephant, a greyhound opens Dog.
const KINDS = [[/^(house|horse-)fly$/i, 'Fly'], [/bee$/i, 'Bee'], [/^dromedary$/i, 'Camel'], [/^orca$/i, 'Whale'], [/bat$/i, 'Bat'], [/^mallard$/i, 'Duck'], [/pigeon$/i, 'Dove'], [/^koi$/i, 'Carp'],
    [/(cattle|longhorn)$/i, 'Cow'], [/^(Holstein Friesian|Aberdeen Angus|Beefalo|Belted Galloway|Spanish Fighting Bull|Miniature Zebu)$/i, 'Cow'],
    [/^Merino$/i, 'Sheep'], [/^Bantam$/i, 'Chicken'], [/^Saanen$/i, 'Goat'],
    [/^yellowjacket$/i, 'Wasp'], [/hammerhead$/i, 'Hammerhead shark'], [/ monitor$/i, 'Monitor lizard'], [/^(t\.?|tyrannosaurus) ?rex$/i, 'Tyrannosaurus']];
// Here the last word is another animal: a sea lion is no lion.
const OTHER = /\b(sea lion|mountain lion|prairie dog|raccoon dog|wild dog|bush dog|flying fox|horseshoe crab|red panda|sea cow|kangaroo rat|mole-rat|sea spider|velvet ant|muskrat|wombat|numbat)$/i;
export function kindOf(line, { name, groups = '' }) {
    if (OTHER.exec(name)?.[0].length > line.length) return false;
    return new RegExp(`[ -]${line}$`, 'i').test(name) || KINDS.some(([word, plain]) => plain === line && word.test(name)) || Object.keys(BREEDS).some((letter) => BREEDS[letter] === line && groups.includes(letter));
}
export function rankOf({ top, more, id = '' }, got) {
    const animal = id === 'farm' && got.farm ? got.farm : got.as || got.name;
    let line = top.findIndex((row) => animalOf(row) === animal || row[0] === animal);
    // Where the first letter counts, a black bear is no answer for the bear.
    if (line < 0 && id.length !== 1) line = top.findIndex(([name]) => kindOf(name, got));
    if (line >= 0) return line + 1;
    const place = more.indexOf(animal);
    return place < 0 ? null : place + 11;
}
// said: everything typed in the round, with what it stood for. Whoever said "dog" on another board did think of the dog.
export function forgotten(missed, said = new Map()) {
    const thought = (row) => [...said].some(([text, got]) => text.replace(/s$/, '') === row[0].toLowerCase().replace(/s$/, '') || (got.name && rankOf({ top: [row], more: [] }, got)));
    // Stable sort keeps the earlier board first when the places match.
    const unique = new Map();
    for (const { row } of missed.filter(({ row }) => !thought(row)).sort((a, b) => a.index - b.index)) {
        if (!unique.has(animalOf(row))) unique.set(animalOf(row), row);
        if (unique.size === 4) break;
    }
    return [...unique.values()];
}
export function verdict(found) {
    return [
        [0, 'a clean sweep. by the board.'], [3, 'on the board.'], [9, 'the board kept most of them.'],
        [10, 'double digits.'], [14, 'closing in on half.'], [15, 'exactly half. very even.'],
        [21, 'more found than missed.'], [26, 'single digits left.'], [29, 'so close.'], [30, 'nothing left to flip.']
    ].find(([limit]) => found <= limit)[1];
}
