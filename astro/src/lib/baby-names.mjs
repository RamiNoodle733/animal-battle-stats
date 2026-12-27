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

// By the last word of the name ("African bush elephant"), from the same list of animal names. What isn't sure stays out.
const BY_NAME = [
    [/\b(mammoth|mastodon|elephant|rhinoceros|hippopotamus|giraffe|okapi|tapir|camel|dromedary|manatee|dugong|sea cow|buffalo|bison|yak|cattle|cow|ox|bull|zebu|gaur|banteng|aurochs|muskox|takin|wildebeest|walrus|moose|elk|wapiti|reindeer|caribou)$/, 'calf'],
    [/\b(antelope|gazelle|impala|springbok|eland|kudu|oryx|gemsbok|nyala|bongo|sitatunga|waterbuck|hartebeest|topi|addax|nilgai|lechwe|reedbuck|blackbuck|gerenuk|duiker|dik dik|bushbuck|roan|sable antelope)$/, 'calf fawn'],
    [/\b(monkey|macaque|baboon|gibbon|siamang|orangutan|gorilla|chimpanzee|bonobo|lemur|marmoset|tamarin|langur|colobus|mandrill|tarsier|loris|galago|sifaka|indri)$/, 'infant'],
    [/\b(weasel|stoat|ermine|marten|polecat|mink|ferret|skunk|raccoon|fisher|wolverine|muskrat|beaver|squirrel|chipmunk)$/, 'kit'],
    [/\b(otter|mongoose|meerkat|mole|shrew|desman|armadillo|coyote|jackal|dhole|dingo|wild dog|wolf|anteater|tamandua|hyrax)$/, 'pup'],
    [/\b(fox)$/, 'kit cub'], [/\b(hyena|red panda|panda)$/, 'cub'], [/\b(hedgehog)$/, 'hoglet'], [/\b(porcupine)$/, 'porcupette'], [/\b(echidna|platypus)$/, 'puggle'],
    [/\b(llama|alpaca|vicuna|guanaco)$/, 'cria'], [/\b(hare|jackrabbit)$/, 'leveret'], [/\b(rabbit|cottontail)$/, 'kit kitten'], [/\b(sheep|mouflon|argali|urial)$/, 'lamb'],
    [/\b(goat|ibex|markhor|tahr)$/, 'kid'], [/\b(ass|donkey|onager|kiang|zebra|quagga|pony|mule)$/, 'foal'],
    [/\b(eagle)$/, 'eaglet'], [/\b(falcon|hawk|kestrel|goshawk|sparrowhawk)$/, 'eyas chick'], [/\b(pigeon|dove)$/, 'squab'], [/\b(turkey)$/, 'poult'], [/\b(peafowl|peacock)$/, 'peachick'], [/\b(guineafowl)$/, 'keet'],
    [/\b(eel)$/, 'elver', /electric|moray|wolf|spiny/], [/\b(ray|stingray|whipray|sawfish|guitarfish)$/, 'pup'], [/\b(salamander|newt|axolotl|hellbender|mudpuppy)$/, 'larva'], [/\b(toad)$/, 'tadpole toadlet'],
    [/\b(grasshopper|cricket|locust|cicada|cockroach|mantis|dragonfly|damselfly|mayfly|stonefly|katydid|termite|earwig|stick insect|leaf insect|aphid|bed bug|assassin bug|stink bug|shield bug|water strider|leafhopper|louse)$/, 'nymph'], [/\b(tick|mite)$/, 'larva nymph'], [/\b(clam|scallop|conch|abalone|limpet|cockle)$/, 'veliger'],
    [/\b(beetle|weevil|ladybug|ladybird|firefly|glowworm|flea|lacewing|mosquito|gnat|midge)$/, 'larva'], [/(fly)$/, 'maggot larva', /butter|caddis|saw|white|scorpion/],
    [/\b(lobster|shrimp|prawn|krill|barnacle)$/, 'larva', /mantis/], [/\b(starfish|sea star)$/, 'larva'], [/\b(sea urchin|sand dollar)$/, 'pluteus'], [/(jellyfish|coral)$/, 'planula'], [/\b(mussel)$/, 'glochidium', /zebra|blue|mediterranean|green/], [/\b(oyster)$/, 'spat'],
    [/\b(snail|slug)$/, 'hatchling', /sea|cone/], [/\b(scorpion)$/, 'scorpling', /water|whip|pseudo/]
];

// The more specific groups come first, e.g. a shark also belongs to fish.
function young(name, groups) {
    const has = (kind) => groups.includes(GROUPS[kind]);
    if (!['dog', 'catbreed', 'horse', 'bat', 'shark'].some(has)) for (const [fits, words, not] of BY_NAME) if (fits.test(name) && !not?.test(name)) return words.split(' ');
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
    if (has('rodent')) return ['pup'];
    if (has('bee')) return ['larva'];
    if (has('spider')) return ['spiderling'];
    if (has('crab') && /crab$/.test(name) && !name.endsWith('horseshoe crab')) return ['zoea'];
    if (has('squid') && /octopus|squid/.test(name)) return ['paralarva'];
    return [];
}

// "what is a baby swan called", "baby swan"
export const asked = (typed) => typed.replace(/^\W*(?:what\W*s?\s+(?:is\s+)?|(?:the\s+)?name\s+(?:of|for)\s+)?(?:an?\s+|the\s+)?(?:baby|young)\s+(?=\S)/i, '').replace(/\s+(?:is\s+)?called\W*$/i, '');

export function babyAnswer(question, book, lookup) {
    const typed = asked(question);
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
        // as somebody typed it, "white rhino", unless the spelling was off
        const called = /[a-z]/.test(typed) && book.has(keyOf(clean(typed))) ? clean(typed) : got.name;
        if (words.length) return { is: 'yes', text: `A baby ${called} is ${choices(words.map(withArticle))}.` };
        return { is: 'no' };
    }
    return { is: 'no' };
}
