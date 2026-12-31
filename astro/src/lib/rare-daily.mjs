// Only the daily game loads the trait lists. The list pages, chat and old
// challenge links keep their own rules and never download these for a round.
import * as base from './rare.mjs';
import { traitWord } from './trait-word.mjs';
export * from './rare.mjs';

export const TRAITS = {
    stripes: 'An animal with stripes',
    spots: 'An animal with spots',
    horns: 'An animal with horns or antlers',
    shell: 'An animal with a shell',
    flippers: 'An animal with flippers',
    webbed: 'An animal with webbed feet',
    nolegs: 'An animal with no legs',
    legs8: 'An animal with eight legs',
    hooves: 'An animal with hooves',
    farm: 'An animal people keep on farms',
    ocean: 'An animal that lives in the ocean',
    desert: 'An animal that lives in the desert',
    africa: 'An animal from Africa',
    australia: 'An animal from Australia',
    asia: 'An animal from Asia',
    europe: 'An animal from Europe',
    northamerica: 'An animal from North America',
    southamerica: 'An animal from South America',
    arctic: 'An animal that lives in the Arctic',
    nocturnal: 'An animal that comes out at night',
    noflight: 'A bird that can’t fly'
};
export const ASKS = { ...base.ASKS };
// Offer a second familiar kind when either one on its own has too few answers.
const choices = {
    'bee+butterfly': 'An ant, bee, wasp, butterfly or moth',
    'frog+lizard': 'A frog, toad or lizard',
    'bear+deer': 'A bear or a deer',
    'parrot+penguin': 'A parrot or a penguin',
    'turtle+lizard': 'A turtle, tortoise or lizard',
    'owl+parrot': 'An owl or a parrot',
    'seal+penguin': 'A seal, sea lion, walrus or penguin',
    'shark+whale': 'A shark, whale or dolphin',
    'bat+spider': 'A bat or a spider',
    'turtle+duck': 'A turtle, tortoise, duck, goose or swan',
    'shark+squid': 'A shark, octopus or squid',
    'insect+spider': 'An insect or a spider',
    'bear+penguin': 'A bear or a penguin',
    'snake+spider': 'A snake or a spider',
    'squid+crab': 'An octopus, squid, crab, shrimp or lobster',
    'parrot+butterfly': 'A parrot, butterfly or moth',
    'snake+lizard': 'A snake or a lizard',
    'bear+wolf': 'A bear, wolf, fox or wild dog',
    'cat+dog': 'A cat or a dog breed',
    'shark+seal': 'A shark, seal, sea lion or walrus'
};
for (const [id, prompt] of Object.entries(choices)) ASKS[id] = [prompt, 'Try one of these kinds.', { either: id.split('+') }];
for (const [id, prompt] of Object.entries(TRAITS)) ASKS[id] = [prompt, 'We don’t have that one on this list. Try another.', { trait: id }];
for (const letter of 'abcdefghiklmnoprstuw') {
    const cap = letter.toUpperCase();
    ASKS['has' + letter] = [`A name with the letter ${cap}`, `There’s no ${cap} in that name.`, { word: text => text.includes(letter) }];
}

// A trait needs the same names as usual plus one existing data/rare/traits file.
// Mark it separately so both loaders can cache it across different spellings.
const short = {
    stripes: { stripedcat: 'Tabby cat', stripeycat: 'Tabby cat', babytapir: 'Tapir' },
    desert: { sandviper: 'Sahara sand viper' },
    farm: { babycow: 'Calf' },
    noflight: { flightlessparrot: 'Kākāpō' },
    shell: { giantsnail: 'Giant african snail', giantspidercrab: 'Japanese spider crab' }
};
// The lists know wild cats, wild dogs and a mountain goat, but the plain word means the one at home. South America has no wolves,
// alligators, crows or cranes: the maned wolf isn't a wolf, and a caiman isn't an alligator.
const never = {
    africa: ['Dog'],
    northamerica: ['Cat', 'Goat'],
    southamerica: ['Cat', 'Dog', 'Wolf', 'Alligator', 'Crow', 'Corvus', 'Crane']
};
function word(id, typed) {
    if (!Object.hasOwn(TRAITS, id)) return typed;
    const key = base.keyOf(base.clean(typed));
    return Object.hasOwn(short[id] || {}, key) ? short[id][key] : traitWord(id, typed);
}
export function filesFor(typed, id) {
    const files = base.filesFor(word(id, typed));
    if (files.length && Object.hasOwn(TRAITS, id)) files.push('@' + id);
    return files;
}
const lists = new WeakMap();
export function bookOf(...files) {
    const trait = files.at(-1)?.also && files.pop();
    const book = base.bookOf(...files);
    if (trait) {
        if (!lists.has(trait)) lists.set(trait, new Set([...trait.names, ...trait.also]));
        book.only = lists.get(trait);
    }
    return book;
}
// A clue can itself be a typo or nickname in the old list. A player needs to name the animal.
// Keep the old contract for existing games, saved results and challenge codes.
const clueWords = new Set(['letter', 'animal', 'wild', 'breed', 'stripe', 'shell', 'australia', 'reptile', 'night', 'an']);
// "tiger" for a shark means the tiger shark, and people really say it like that. But "horse" for a crab only hits the horse crab by luck,
// and that would be worth the most of all. Whoever knows it can type the whole name.
const SAID = 4000;
const lucky = (typed, got, book) => {
    const own = book.get(base.keyOf(base.clean(typed)));
    return got.looks < SAID && !got.slip && own?.length > 0 && !own.some(({ animal }) => animal[0] === got.name || animal[1] === got.looks);
};
const old = (id, typed, book, newDay) => {
    const got = base.judge(id, typed, book);
    return newDay && got.is === 'yes' && ((id === 'wolf' && got.name === 'Dog') || lucky(typed, got, book)) ? { is: 'no' } : got;
};
export function judge(id, typed, book, newDay = false) {
    const key = newDay && base.keyOf(base.clean(typed));
    if (newDay && clueWords.has(key)) return { is: 'clue' };
    if (base.ASKS[id]) return old(id, typed, book, newDay);
    const { either } = ASKS[id][2];
    if (either) {
        const answers = either.map(part => old(part, typed, book, newDay));
        // For 'an insect or a spider', spider means Spider, even when Spider beetle matches first.
        if (newDay) {
            const exact = answers.find(got => got.is === 'yes' && base.keyOf(got.name) === key);
            if (exact) return exact;
        }
        return answers.find(got => got.is === 'yes' && !got.slip) || answers.find(got => got.is === 'yes') || answers[0];
    }
    if (!Object.hasOwn(TRAITS, id)) return base.judgeBy(ASKS[id][2], typed, book);
    if (!book.only) throw new Error('Missing list for ' + id);
    const only = never[id] ? { has: name => book.only.has(name) && !never[id].includes(name) } : book.only;
    return base.judgeBy({ only }, word(id, typed), book);
}
export const james = (id, typed, book) => base.ASKS[id] ? base.james(id, typed, book) : '';
