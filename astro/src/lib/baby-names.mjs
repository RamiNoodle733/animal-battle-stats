// The list and the lookup share the same spellings, notes and animal photos.
import { GROUPS, clean, flat, judgeBy, keyOf } from './rare.mjs';

const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
const withArticle = (word) => `${article(word)} ${word}`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const choices = (words) => words.length < 2 ? words[0] : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;

function sentence(animal, entries) {
    const plain = entries.filter(({ note }) => !note).map(({ word }) => withArticle(word));
    const notes = entries.filter(({ note }) => note);
    const lines = [];
    if (plain.length) lines.push(`A baby ${animal} is ${choices(plain)}.`);
    if (notes.some(({ word }) => word === 'colt')) lines.push('A young male is a colt, a young female a filly.');
    for (const { word, note } of notes) {
        if (word === 'colt' || word === 'filly') continue;
        if (/^an? /.test(note) || note.startsWith('another word')) lines.push(`${capital(withArticle(word))} is ${note}.`);
        else if (word === 'eft') lines.push('A baby newt is an eft during the stage when it lives on land.');
        else if (word === 'alevin') lines.push(`A newly hatched ${animal} is an alevin.`);
        else if (note.startsWith('the ')) lines.push(`${capital(withArticle(word))} is ${note} of ${withArticle(animal)}.`);
        else lines.push(`${capital(withArticle(word))} is ${withArticle(animal)} ${note}.`);
    }
    return lines.join(' ');
}

export function babyList({ words, photos }) {
    const animals = new Map();
    const answers = new Map();
    for (const entry of words) {
        const { word, animals: names, note } = entry;
        for (const name of names) {
            if (!animals.has(name)) animals.set(name, []);
            animals.get(name).push(entry);
        }
        const name = names[0];
        const meaning = name === 'bird' ? note : `a baby ${name}${note ? ` (${note})` : ''}`;
        answers.set(keyOf(word), { name, photo: photos[name], text: `${capital(withArticle(word))} is ${meaning}.` });
    }
    for (const [name, entries] of animals) {
        answers.set(keyOf(name), { name, photo: photos[name], text: sentence(name, entries) });
    }
    return {
        animals: [...animals].sort(([a], [b]) => a.localeCompare(b, 'en')),
        lookup: (typed) => answers.get(keyOf(clean(typed)))
    };
}

// Give words with only one possible picture first pick. A second word for the same animal still gets its definition.
export function babyCards({ words, photos }) {
    const seen = new Set();
    const cards = new Map();
    const featured = ['cub', 'kit', 'puggle'];
    const priority = (entry) => featured.includes(entry.word) ? 0 : entry.animals.length;
    for (const entry of [...words].sort((a, b) => priority(a) - priority(b))) {
        const name = entry.animals.find((animal) => photos[animal] && !seen.has(photos[animal]));
        if (name) seen.add(photos[name]);
        cards.set(entry.word, { ...entry, name: name || entry.animals[0], photo: name && photos[name] });
    }
    return {
        three: featured.map((word) => cards.get(word)),
        rest: words.filter(({ word }) => !featured.includes(word)).map(({ word }) => cards.get(word))
    };
}

// The more specific groups come first, e.g. a shark also belongs to fish.
function young(name, groups) {
    const has = (kind) => groups.includes(GROUPS[kind]);
    if (has('dog')) return ['puppy', 'pup'];
    if (has('catbreed')) return ['kitten'];
    if (has('cat')) return [/\b(lion|tiger|leopard|jaguar|cheetah|cougar|puma|panther)\b/.test(name) ? 'cub' : 'kitten'];
    if (has('horse')) return ['foal'];
    if (has('bear')) return ['cub'];
    if (has('shark') || has('bat') || has('seal')) return ['pup'];
    if (has('whale')) return ['calf'];
    if (has('deer')) return [/\b(moose|elk|reindeer|caribou)\b/.test(name) ? 'calf' : 'fawn'];
    if (has('marsupial')) return ['joey'];
    if (has('owl')) return ['owlet'];
    if (has('duck')) return [name.endsWith('goose') ? 'gosling' : name.endsWith('swan') ? 'cygnet' : 'duckling'];
    if (has('bird')) return ['chick'];
    if (has('fish')) return ['fry'];
    if (has('frog')) return ['tadpole'];
    if (has('dino') || has('snake') || has('turtle') || has('lizard') || (has('reptile') && /crocodile|alligator|caiman|gharial/.test(name))) return ['hatchling'];
    if (has('butterfly')) return ['caterpillar'];
    if (has('bee')) return ['larva'];
    if (has('spider')) return ['spiderling'];
    if (has('crab') && /crab$/.test(name) && !name.endsWith('horseshoe crab')) return ['zoea'];
    if (has('squid') && /octopus|squid/.test(name)) return ['paralarva'];
    return [];
}

export function babyAnswer(typed, book, lookup) {
    const own = lookup(typed);
    if (own) return { is: 'yes', ...own };
    const got = judgeBy({ word: () => true }, typed, book);
    if (got.is !== 'yes') return got;
    const listed = lookup(got.name);
    if (listed) return { is: 'yes', ...listed };
    // judgeBy returns the display name, not its groups. Match the winning record, including aliases and spelling fixes.
    for (const entries of book.values()) for (const { text, animal: [name, looks, photo, groups, latin] } of entries) {
        if (looks !== got.looks || photo !== got.photo || (name !== got.name && !(latin && keyOf(text) === keyOf(got.name)))) continue;
        const words = young(flat(got.name), groups);
        if (words.length) return { is: 'yes', text: `A baby ${got.name} is ${choices(words.map(withArticle))}.` };
        return { is: 'no' };
    }
    return { is: 'no' };
}
