// /animal-size-comparison and its pages: animals next to a person and next to each other, all at one scale. The real size of
// what each photo shows is in data/photo-scale.json; lengths, heights and weights are the ones on the animal pages.
import { animals, getAnimal, fmtWeight, article } from './catalog.js';
import { measured } from './body.js';
import { PAIRS } from './matchups.js';
import { movesIn, typeset } from './random-animals.js';
import { fileVersion } from './card.js';
import { besideFor, bySize, feet, metres } from './line-up.mjs';
import photos from '../../../data/photo-scale.json';
import facing from '../../../data/art-facing.json';

const nf = (value, digits = 0) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits });

// No pigs, and nobody twice: both snakes are here under their full names, green anaconda and reticulated python.
const LEFT_OUT = new Set(['warthog', 'wild-boar', 'giant-forest-hog', 'anaconda', 'python']);
export const pool = animals.filter((animal) => !LEFT_OUT.has(animal.slug) && photos.animals[animal.slug]);

// What the published length measures, in words.
const WORDS = { body: '+ tail', wide: 'wide', 'leg span': 'leg span', shell: 'shell', wingspan: 'wingspan', tentacles: 'tentacles', legs: 'body' };
const NOTES = { body: 'without the tail', wide: 'across', 'leg span': 'across the legs', shell: 'shell', wingspan: 'across the wings', tentacles: 'tentacles', legs: 'without the legs' };

export function sizesOf(animal) {
    const photo = photos.animals[animal.slug];
    return { length: photo.cm || measured(animal, 'length_cm'), height: photo.tall ? measured(animal, 'height_cm') : 0, up: photo.tall === 'standing', weight: measured(animal, 'weight_kg'), as: photo.as || '' };
}

// The size under an animal: how tall it is if that's how people know it, or else how long.
function said(animal) {
    const { length, height, up, as } = sizesOf(animal);
    const [cm, word] = height ? [height, up ? 'standing' : 'tall'] : [length, WORDS[as] || 'long'];
    return cm ? [`${metres(cm)} ${word}`, `${feet(cm)} ${word}`] : ['', ''];
}

export const GROUNDS = {
    arena: 'savanna', savanna: 'savanna', forest: 'forest', jungle: 'jungle', desert: 'desert',
    mountains: 'mountains', arctic: 'ice', wetlands: 'swamp', ocean: 'beach'
};

// One animal as the page needs it (and /data/animal-sizes.json).
export function figure(animal) {
    const photo = photos.animals[animal.slug], { length, height, up, weight, as } = sizesOf(animal);
    const [, hash] = animal.img.variants[0].src.match(/-([0-9a-f]{10})-\d+\.webp$/);
    const kg = weight ? fmtWeight(weight) : null;
    const at = movesIn(animal);
    return {
        s: animal.slug, name: animal.name, sizes: said(animal).map(typeset),
        w: photo.w, h: photo.h, line: photo.line || 0,
        img: photo.img, turn: photo.turn || 0, left: facing.left.includes(animal.slug) ? 1 : 0,
        hash, widths: [...(animal.img.tiny ? [animal.img.tiny.width] : []), ...animal.img.variants.map((variant) => variant.width)],
        at, ground: at === 'water' ? undefined : GROUNDS[animal.biome], kg: weight,
        row: [length ? [metres(length), feet(length), NOTES[as] || ''] : null, height ? [metres(height), feet(height), up ? 'standing up' : ''] : null, kg ? [kg.metric, kg.imperial] : null]
    };
}

export const pathOf = (key) => `/animal-size-comparison${key ? `/${key}` : ''}`;

// The pages. first: who is in the picture. guests: the ones that are only there to compare with, so "Which seal is the biggest?"
// isn't the orca. one: what the others are. Everything with a number in it comes from the animals themselves.
export const SETS = [
    {
        key: '', label: 'All animals', heading: 'Animal size comparison', title: 'Animal Size Comparison: Any Animals Side by Side',
        lead: 'Real photos, all to scale. Add any of {count} animals.',
        description: 'Put any animals side by side to scale, next to a person: {count} real animals, from the ladybug to the blue whale, in feet or meters. Free, no sign-up.',
        first: ['blue-whale', 'african-elephant', 'giraffe', 'great-white-shark', 'polar-bear', 'african-lion']
    },
    {
        key: 'bears', label: 'Bears', one: 'bear', heading: 'Bear size comparison', title: 'Bear Size Comparison: 8 Bears Next to a Person',
        lead: 'Eight bears to scale, next to a person.',
        description: 'See eight bears to scale next to a person: polar bear, Kodiak, grizzly, black bear, panda and more, with heights and weights in feet and meters.',
        first: ['polar-bear', 'kodiak-bear', 'grizzly-bear', 'black-bear', 'giant-panda', 'sloth-bear', 'spectacled-bear', 'sun-bear']
    },
    {
        key: 'whales', label: 'Whales', one: 'whale', heading: 'Whale size comparison', title: 'Whale Size Comparison: Blue Whale to Dolphin, to Scale',
        lead: 'From the blue whale to a dolphin, to scale next to a person.',
        description: 'Blue whale, fin whale, sperm whale, humpback, orca, narwhal and more to scale next to a person, with lengths and weights in feet and meters.',
        first: ['blue-whale', 'fin-whale', 'bowhead-whale', 'sperm-whale', 'humpback-whale', 'orca', 'false-killer-whale', 'narwhal', 'beluga-whale', 'bottlenose-dolphin']
    },
    {
        key: 'sharks', label: 'Sharks', one: 'shark', heading: 'Shark size comparison', title: 'Shark Size Comparison: 11 Sharks Next to a Person',
        lead: 'Eleven sharks to scale, next to a person.',
        description: 'Whale shark, great white, tiger shark, hammerhead and more to scale next to a person: 11 sharks with lengths and weights in feet and meters.',
        first: ['whale-shark', 'basking-shark', 'great-white-shark', 'thresher-shark', 'tiger-shark', 'hammerhead-shark', 'greenland-shark', 'goblin-shark', 'bull-shark', 'mako-shark', 'oceanic-whitetip-shark']
    },
    {
        key: 'big-cats', label: 'Big cats', one: 'big cat', heading: 'Big cat size comparison', title: 'Big Cat Size Comparison: Tiger, Lion, Jaguar and More',
        lead: 'Tigers, a lion, a jaguar and the others to scale, next to a person and a house cat.',
        description: 'Siberian tiger, lion, jaguar, leopard, cougar, snow leopard and cheetah to scale next to a person and a house cat, in feet and meters.',
        first: ['siberian-tiger', 'bengal-tiger', 'african-lion', 'jaguar', 'cougar', 'leopard', 'snow-leopard', 'cheetah', 'house-cat'], guests: ['house-cat']
    },
    {
        key: 'wild-cats', label: 'Wild cats', one: 'wild cat', heading: 'Wild cat size comparison', title: 'Wild Cat Size Comparison: Lynx, Bobcat, Serval and More',
        lead: 'The smaller wild cats to scale, next to a house cat and a person.',
        description: 'Lynx, bobcat, serval, caracal, ocelot, sand cat and more to scale next to a house cat, a Maine Coon and a person, in feet and meters.',
        first: ['clouded-leopard', 'lynx', 'bobcat', 'caracal', 'serval', 'ocelot', 'jaguarundi', 'pallas-s-cat', 'sand-cat', 'black-footed-cat', 'maine-coon', 'house-cat'], guests: ['maine-coon', 'house-cat']
    },
    {
        key: 'wolves', label: 'Wolves', one: 'wild dog', heading: 'Wolf size comparison', title: 'Wolf Size Comparison: Wolf vs Dog, Coyote and Person',
        lead: 'Wolves to scale, next to dogs, a coyote, a fox and a person.',
        description: 'How big is a wolf? See a gray wolf to scale next to a person, a German shepherd, a Kangal, a coyote, a dingo and a fox, in feet and meters.',
        first: ['gray-wolf', 'arctic-wolf', 'maned-wolf', 'ethiopian-wolf', 'kangal', 'german-shepherd', 'african-wild-dog', 'dhole', 'dingo', 'coyote', 'red-fox'], guests: ['kangal', 'german-shepherd']
    },
    {
        key: 'moose', label: 'Moose and deer', one: 'deer', heading: 'Moose size comparison', title: 'Moose Size Comparison: Next to a Person, Elk and Elephant',
        lead: 'A moose to scale, next to elk and other deer, a horse, an elephant and a person.',
        description: 'How big is a moose? See one to scale next to a person, an elk, a reindeer, a red deer, a horse, a bison and an elephant, in feet and meters.',
        first: ['african-elephant', 'moose', 'bison', 'elk', 'reindeer', 'red-deer', 'wild-horse'], guests: ['african-elephant', 'bison', 'wild-horse']
    },
    {
        key: 'elephants', label: 'Elephants and rhinos', one: 'one', heading: 'Elephant size comparison', title: 'Elephant Size Comparison: Next to a Rhino, Hippo, Person',
        lead: 'Elephants to scale, next to rhinos, hippos, a giraffe and a person.',
        description: 'African and Asian elephants to scale next to a rhino, a hippo, a giraffe and a person, with heights and weights in feet and meters.',
        first: ['african-elephant', 'asian-elephant', 'giraffe', 'rhinoceros', 'indian-rhinoceros', 'black-rhinoceros', 'hippopotamus', 'pygmy-hippopotamus']
    },
    {
        key: 'hyenas', label: 'Hyenas', one: 'hyena', heading: 'Hyena size comparison', title: 'Hyena Size Comparison: Next to a Lion, Wolf, Dog, Person',
        lead: 'Hyenas to scale, next to a lion, a wolf, a dog and a person.',
        description: 'How big is a hyena? See the spotted, brown and striped hyena to scale next to a person, a lion, a leopard, a wolf and a German shepherd.',
        first: ['african-lion', 'hyena', 'brown-hyena', 'striped-hyena', 'aardwolf', 'leopard', 'gray-wolf', 'german-shepherd'], guests: ['african-lion', 'leopard', 'gray-wolf', 'german-shepherd']
    },
    {
        key: 'crocodiles', label: 'Crocodiles', one: 'crocodile or alligator', heading: 'Crocodile size comparison', title: 'Crocodile Size Comparison: Alligator, Caiman and More',
        lead: 'Crocodiles, an alligator, a caiman and a gharial to scale, next to a person.',
        description: 'Saltwater crocodile, Nile crocodile, gharial, black caiman, alligator and Komodo dragon to scale next to a person, in feet and meters.',
        first: ['saltwater-crocodile', 'nile-crocodile', 'gharial', 'black-caiman', 'alligator', 'komodo-dragon'], guests: ['komodo-dragon']
    },
    {
        key: 'snakes', label: 'Snakes', one: 'snake', heading: 'Snake size comparison', title: 'Snake Size Comparison: Anaconda, Python, Cobra to Scale',
        lead: 'Big and small snakes next to a person. The gold line is each snake stretched out.',
        description: 'Green anaconda, reticulated python, king cobra, boa constrictor and more next to a person, each with its full length drawn to scale, in feet and meters.',
        first: ['reticulated-python', 'green-anaconda', 'king-cobra', 'boa-constrictor', 'bushmaster', 'gaboon-viper', 'rattlesnake', 'ball-python']
    },
    {
        key: 'eagles', label: 'Eagles', one: 'eagle', heading: 'Eagle size comparison', title: 'Eagle Size Comparison: Next to a Hawk, Falcon and Person',
        lead: 'Eagles to scale, next to a hawk, a falcon, a crow and a person.',
        description: 'Harpy eagle, Steller’s sea eagle, bald eagle, golden eagle and more to scale next to a hawk, a falcon and a person, in feet and meters.',
        first: ['harpy-eagle', 'philippine-eagle', 'steller-s-sea-eagle', 'golden-eagle', 'wedge-tailed-eagle', 'bald-eagle', 'martial-eagle', 'crowned-eagle', 'red-tailed-hawk', 'peregrine-falcon', 'crow'], guests: ['red-tailed-hawk', 'peregrine-falcon', 'crow']
    },
    {
        key: 'apes', label: 'Apes', one: 'ape or monkey', heading: 'Gorilla size comparison', title: 'Gorilla Size Comparison: Next to a Person and Other Apes',
        lead: 'A gorilla to scale, next to a person, a chimpanzee, an orangutan and monkeys.',
        description: 'How big is a gorilla? See one to scale next to a person, an orangutan, a chimpanzee, a bonobo, a gibbon, a mandrill and a baboon.',
        first: ['gorilla', 'orangutan', 'chimpanzee', 'bonobo', 'mandrill', 'baboon', 'gibbon', 'japanese-macaque']
    },
    {
        key: 'seals', label: 'Seals', one: 'seal', heading: 'Seal size comparison', title: 'Seal Size Comparison: Elephant Seal, Walrus, Sea Lion',
        lead: 'An elephant seal, a walrus, a sea lion and other seals to scale, next to a person.',
        description: 'Elephant seal, walrus, leopard seal, sea lion and harbor seal to scale next to a person and an orca, with lengths and weights.',
        first: ['orca', 'elephant-seal', 'walrus', 'leopard-seal', 'sea-lion', 'seal', 'sea-otter'], guests: ['orca', 'sea-otter']
    },
    {
        key: 'squid', label: 'Squid and octopus', one: 'squid or octopus', heading: 'Giant squid size comparison', title: 'Giant Squid Size Comparison: Next to a Person and Octopus',
        lead: 'The giant and the colossal squid to scale, next to an octopus, a sperm whale and a person.',
        description: 'How big is a giant squid? See the giant and the colossal squid to scale next to a person, an octopus, a Humboldt squid and a sperm whale.',
        first: ['sperm-whale', 'giant-squid', 'colossal-squid', 'octopus', 'humboldt-squid', 'cuttlefish'], guests: ['sperm-whale', 'cuttlefish']
    },
    {
        key: 'spiders', label: 'Spiders', one: 'spider', heading: 'Spider size comparison', title: 'Spider Size Comparison: Goliath Birdeater to Black Widow',
        lead: 'Spiders to scale, next to a tennis ball.',
        description: 'Goliath birdeater, huntsman spider, tarantula, wandering spider, funnel-web and black widow to scale next to a tennis ball, in inches and cm.',
        first: ['goliath-birdeater', 'huntsman-spider', 'mexican-red-knee-tarantula', 'brazilian-wandering-spider', 'camel-spider', 'sydney-funnel-web-spider', 'black-widow'], guests: ['camel-spider']
    }
];
export const setOf = (key) => SETS.find((set) => set.key === key);
export const fill = (text) => text.replace('{count}', `over ${Math.floor(pool.length / 10) * 10}`);
// Everybody a page is about.
export const kinOf = (set) => set.first.filter((slug) => !set.guests?.includes(slug)).map(getAnimal);

export const lineFor = (set) => { const list = set.first.map((slug) => figure(getAnimal(slug))); return bySize([besideFor(list), ...list]); };

// Fights between animals of a page that have a page of their own.
export const fightsIn = (set, many = 6) => PAIRS.filter((pair) => set.first.includes(pair.a.slug) && set.first.includes(pair.b.slug)).slice(0, many);

// 1,714 is "1,700", 7.1 is "7": nobody counts closer than that.
const about = (many) => (many >= 100 ? nf(Number(many.toPrecision(2))) : many >= 3 ? nf(Math.round(many)) : nf(many, 1));
const HUMAN_KG = 70;
const timesPerson = (kg) => { const many = kg / HUMAN_KG; return many >= 3 ? `as much as about ${about(many)} people` : `${about(many)} times as much as a person`; };
// Two of them have a short name on the site that says little in a sentence about their own kind.
const FULL = { hyena: 'Spotted Hyena', seal: 'Harbor Seal' };
const nameOf = (animal) => FULL[animal.slug] || animal.name;
const both = (cm) => `${metres(cm)} (${feet(cm)})`;
const heavy = (kg) => { const { metric, imperial } = fmtWeight(kg); return `${metric} (${imperial})`; };
const LONG = { body: 'long without the tail', wide: 'wide', 'leg span': 'across the legs', shell: 'long at the shell', wingspan: 'from wing tip to wing tip', tentacles: 'long with its tentacles', legs: 'long without its legs' };

// "How big is a polar bear compared to a person?" with its numbers.
export function compared(animal) {
    const { length, height, up, weight, as } = sizesOf(animal);
    const an = `${article(nameOf(animal))} ${nameOf(animal)}`;
    const size = [height && `${both(height)} tall${up ? ' when it stands up' : ''}`, length && `${both(length)} ${LONG[as] || 'long'}`].filter(Boolean).join(' and ');
    const heavier = weight >= 105 ? ` It weighs ${heavy(weight)}, ${timesPerson(weight)}.` : weight ? ` It weighs ${heavy(weight)}.` : '';
    return typeset(`${an[0].toUpperCase()}${an.slice(1)} is ${size}.${heavier}`);
}
// The heaviest and the lightest of a page, in a sentence each. The lightest only where everybody has been weighed.
export function extremes(set) {
    const kin = kinOf(set), list = kin.filter((animal) => sizesOf(animal).weight).sort((a, b) => sizesOf(b).weight - sizesOf(a).weight);
    const [most, least] = [list[0], list.at(-1)], [much, little] = [sizesOf(most).weight, sizesOf(least).weight], ratio = much / little;
    const twin = list.slice(1).find((animal) => sizesOf(animal).weight === much);
    const heaviest = twin ? `The heaviest here are the ${nameOf(most)} and the ${nameOf(twin)}, both at ${heavy(much)}.` : `The heaviest ${set.one} here is the ${nameOf(most)} at ${heavy(much)}.`;
    if (list.length < kin.length) return typeset(heaviest);
    return typeset(`${heaviest} The lightest is the ${nameOf(least)} at ${heavy(little)}, so ${ratio >= 3 ? `it takes about ${about(ratio)} of them to weigh as much as one ${nameOf(most)}` : `the ${nameOf(most)} weighs ${about(ratio)} times as much`}.`);
}

// The pictures as files (scripts/images/build-sizes.mjs draws them from sizeJobs): one for each page and, for the animal pages,
// each animal next to a person. An address changes with everything its picture is drawn from.
export const PICTURE = Object.freeze({ width: 1200, height: 675 });
// "1.4 m tall" and "4 ft 7 in tall": in one line, "4 ft 7 in (1.4 m) tall", or in two short ones where many stand side by side.
const inOne = ([metric, imperial]) => { const [, value, word] = /^(\S+\s\S+)\s(.+)$/.exec(metric); return [`${imperial.slice(0, -word.length - 1)} (${value}) ${word}`]; };
const inTwo = ([metric, imperial]) => [imperial, `(${/^\S+\s\S+/.exec(metric)[0]})`];
const drawnFrom = (short, { s, name, sizes, w, h, line, img, turn, left, hash, widths, at, person, thing }) => ({ name, sizes: (short ? inTwo : inOne)(sizes), w, h, ...(line ? { line } : {}), ...(person ? { person, ...(thing ? { thing } : {}) } : { s, img, hash, width: widths.at(-1), left, ...(turn ? { turn } : {}) }), ...((at || 'land') === 'land' ? { ground: 1 } : {}) });
const jobOf = (file, title, line) => ({ file, ...(title ? { title } : {}), ...(line.every((one) => one.person || one.at === 'water') ? { sea: 1 } : {}), figures: line.map((one) => drawnFrom(Boolean(title), one)) });
const setJob = (set, line = lineFor(set)) => jobOf(`${set.key || 'animal'}-size-comparison`, set.heading, line);
const animalJob = (animal, line = lineOf(animal)) => jobOf(`${animal.slug}-size`, '', line);
const lineOf = (animal) => { const one = figure(animal); return [besideFor([one]), one]; };
const addressOf = (job) => ({ src: `/images/size/${job.file}.jpg?v=${fileVersion(job)}`, ...PICTURE });

export function sizePicture(set) {
    const line = lineFor(set), names = line.filter((one) => !one.person).map((one) => one.name);
    return { ...addressOf(setJob(set, line)), alt: `${set.heading}: ${names.slice(0, -1).join(', ')} and ${names.at(-1)} next to ${beside(line[0])}, to scale` };
}
const beside = (one) => (one.thing ? `${article(one.name)} ${one.name.toLowerCase()}` : 'a person');
// An animal page's picture of it. No pigs, no megalodon (nobody has a photo of one), and the python's photo ends in the middle of it.
const NO_PICTURE = new Set(['megalodon', 'python', 'warthog', 'wild-boar', 'giant-forest-hog']);
const pictured = animals.filter((animal) => photos.animals[animal.slug] && !NO_PICTURE.has(animal.slug));
export function animalSizePicture(animal) {
    if (!pictured.includes(animal)) return null;
    const line = lineOf(animal);
    return { ...addressOf(animalJob(animal, line)), alt: `${animal.name} compared to ${line[0].thing ? beside(line[0]) : 'a human'}, to scale: ${line[1].sizes[0]}`, beside: beside(line[0]) };
}
export const sizeJobs = () => [...SETS.map((set) => setJob(set)), ...pictured.map((animal) => animalJob(animal))];
