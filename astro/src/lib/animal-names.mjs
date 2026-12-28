// What people type when they mean an animal on our list: other names for it, plurals and typing mistakes.
// Both games' search boxes use lookUp(), every other one meant(). A stream's chat is read by makeFinder() in lib/extreme-chat.mjs.
import { simple, searchAnimals } from './animal-search.mjs';

// Other names for our animals, in lower case and without hyphens.
export const NICKNAMES = Object.freeze({
    'killer whale': 'orca', 'mountain lion': 'cougar', puma: 'cougar', lioness: 'african-lion', tigress: 'siberian-tiger', kitty: 'house-cat', kitten: 'house-cat', 'domestic cat': 'house-cat', floppa: 'caracal',
    'brown bear': 'grizzly-bear', grizzly: 'grizzly-bear', kodiak: 'kodiak-bear', 'panda bear': 'giant-panda', 'koala bear': 'koala', 'grey wolf': 'gray-wolf', 'pit bull': 'american-pit-bull-terrier', pittie: 'american-pit-bull-terrier',
    pitty: 'american-pit-bull-terrier', rottie: 'rottweiler', malinois: 'belgian-malinois', 'painted dog': 'african-wild-dog', 'african painted dog': 'african-wild-dog', 'trash panda': 'raccoon',
    hippo: 'hippopotamus', hipo: 'hippopotamus', rhino: 'rhinoceros', rino: 'rhinoceros', elefant: 'african-elephant', girrafe: 'giraffe', girraffe: 'giraffe', jiraffe: 'giraffe', leapord: 'leopard', meese: 'moose',
    caribou: 'reindeer', gnu: 'wildebeest', oxen: 'musk-ox', mustang: 'wild-horse', stallion: 'wild-horse', 'wild pig': 'wild-boar', bunny: 'rabbit', capy: 'capybara',
    chimp: 'chimpanzee', gorrila: 'gorilla', silverback: 'gorilla', harambe: 'gorilla', orangutang: 'orangutan', orang: 'orangutan', 'tassie devil': 'tasmanian-devil',
    gator: 'alligator', croc: 'saltwater-crocodile', saltie: 'saltwater-crocodile', komodo: 'komodo-dragon', rattler: 'rattlesnake', geese: 'goose', budgie: 'budgerigar', parakeet: 'budgerigar', 'shoebill stork': 'shoebill', 'african gray': 'african-grey-parrot',
    'great white': 'great-white-shark', hammerhead: 'hammerhead-shark', mako: 'mako-shark', whitetip: 'oceanic-whitetip-shark', humpback: 'humpback-whale', beluga: 'beluga-whale', 'mola mola': 'ocean-sunfish', octopi: 'octopus',
    'man of war': 'portuguese-man-o-war', 'man o war': 'portuguese-man-o-war', 'portuguese man of war': 'portuguese-man-o-war', leatherback: 'leatherback-sea-turtle',
    'killer bee': 'africanized-honey-bee', wasp: 'hornet', ladybird: 'ladybug', cavy: 'guinea-pig', huntsman: 'huntsman-spider', 'funnel web': 'sydney-funnel-web-spider', deathstalker: 'deathstalker-scorpion', birdeater: 'goliath-birdeater', 'bird eater': 'goliath-birdeater'
});
// These mean an animal only when somebody types nothing else: "ram" is also a part of a computer.
export const ALONE = Object.freeze({ ape: 'gorilla', boa: 'boa-constrictor', gila: 'gila-monster', jag: 'jaguar', meg: 'megalodon', ox: 'musk-ox', pit: 'american-pit-bull-terrier', ram: 'bighorn-sheep', roo: 'kangaroo' });

// Real animals we don't have that are spelled like one we do: a mouse is no typing mistake for a moose.
const OTHERS = new Set(['mouse', 'salmon', 'oyster', 'starfish', 'tarpon', 'angelfish', 'triggerfish', 'cowfish', 'cobia', 'martin', 'lyrebird', 'loon', 'coot', 'merlin', 'caracara', 'grouse', 'skink', 'gnat', 'garter', 'crayfish', 'tarsier']);

export const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/https?:\/\/\S+|@\w+/g, ' ').replace(/['’]/g, '').replace(/[^a-z]+/g, ' ').trim();
export const joined = (text) => text.replaceAll(' ', '');
// "wolves", "grizzlies", "octopuses" and "hippos", as one animal.
export const singles = (word) => [...new Set([word, word.replace(/ves$/, 'f'), word.replace(/ies$/, 'y'), word.replace(/es$/, ''), word.replace(/s$/, '')])];

// How many letters are wrong, missing, extra or swapped, counted up to `most`.
export function slips(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let [before, row] = [[], Array.from({ length: b.length + 1 }, (_, index) => index)];
    for (let i = 1; i <= a.length; i += 1) {
        const next = [i];
        for (let j = 1; j <= b.length; j += 1) {
            const same = a[i - 1] === b[j - 1];
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
        }
        if (Math.min(...next) > most) return most + 1;
        [before, row] = [row, next];
    }
    return row[b.length];
}

// A second look when a search by name finds nothing: "wolves", "black footed cat" and a phone's curly apostrophe
// all mean an animal on the roster. Gives back the animals and the word that found them.
function lookAgain(roster, query) {
    const typed = simple(query);
    for (const word of [typed, typed.replace(/ves$/, 'f'), typed.replace(/ies$/, 'y'), typed.replace(/s$/, ''), typed.replace(/es$/, '')]) {
        const close = word.length > 1 ? roster.filter((animal) => simple(animal.n).includes(word)) : [];
        if (close.length) return [close, word];
    }
    return [[], typed];
}

// The animals someone may mean in a search box, and the word that found them. `sure` is the one they named by
// another name: "killer whale" is the orca before the false killer whale. `search` is the site's own search.
export function lookUp(roster, query, search) {
    const typed = plain(query);
    const slug = singles(typed).map((word) => NICKNAMES[word] || ALONE[word] || NICKNAMES[Object.keys(NICKNAMES).find((name) => name.includes(' ') && joined(name) === word)]).find(Boolean);
    let [found, word] = [search(roster, query, 40), query.toLowerCase()];
    const alias = simple(query);
    const forms = singles(alias);
    let sure = roster.find(({ s }) => s === slug) || roster.find((animal) => animal.o?.some((name) => forms.includes(simple(name)))) || null;
    if (sure) sure = found.find((animal) => simple(animal.n) === alias) || sure;
    if (!found.length) [found, word] = lookAgain(roster, typed || query); // "wolves!", and the wide letters of a Japanese keyboard
    // On the way to another name: "bunn" already finds the rabbit.
    const coming = typed.length > 3 ? Object.keys(NICKNAMES).filter((name) => name.startsWith(typed)).map((name) => NICKNAMES[name]) : [];
    // Some boxes supply their own search over the displayed names alone.
    if (alias && search !== searchAnimals) {
        for (const animal of roster) if (animal.o?.some((name) => simple(name).startsWith(alias))) coming.push(animal.s);
    }
    const more = [...new Set(coming)].map((each) => roster.find(({ s }) => s === each)).filter((animal) => animal && animal !== sure && !found.includes(animal));
    return { found: [...(sure ? [sure] : []), ...found.filter((animal) => animal !== sure), ...more], word, sure };
}

// When nothing has that name: up to three animals that are spelled almost like it. "gorila", "chetah".
export function spelledLike(roster, query, count = 3) {
    const typed = joined(plain(query));
    if (typed.length < 4 || singles(typed).some((word) => OTHERS.has(word))) return [];
    const most = typed.length < 6 ? 1 : 2;
    const close = [];
    for (const animal of roster) {
        const words = plain(animal.n).split(' ');
        const others = Object.keys(NICKNAMES).filter((name) => NICKNAMES[name] === animal.s).map(joined);
        const wrong = Math.min(...[words.join(''), words.at(-1), ...others].map((name) => (name.length < 4 ? 9 : slips(typed, name, most) + (typed[0] === name[0] ? 0 : 0.5))));
        if (wrong <= most) close.push({ animal, wrong });
    }
    const least = Math.min(...close.map(({ wrong }) => wrong));
    return close.filter(({ wrong }) => wrong === least).sort((a, b) => a.animal.r - b.animal.r).slice(0, count).map(({ animal }) => animal);
}

// For a box that only lists animals: everybody somebody may mean ("mountain lion" is the cougar), or else whoever is spelled
// almost like it. `search` is what the box finds by itself.
export function meant(roster, query, search) {
    const { found } = lookUp(roster, query, search);
    return found.length ? found : spelledLike(roster, query);
}
