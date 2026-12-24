// /random-animal-generator, its narrower pages (/random-animal-generator/sea and so on) and /random-animal-facts: which animals each one
// draws from, what it says, and the list the page picks from (/data/random-animals.json). People look for these tools by
// name ("random sea animal generator with pictures"), and they come for something to press, not for an answer.
// The one fact per animal is a plain-words version of one of its researched facts (data/animal-profiles.json).
import { animals } from './catalog.js';
import { vitals } from './body.js';
import facts from '../../../data/random-facts.json';
import words from '../../../data/animal-words.json';
import daily from '../../../data/extreme-diff-fighters.json';
import facing from '../../../data/art-facing.json';

const LEFT_OUT = new Set([
    'warthog', 'wild-boar', 'giant-forest-hog', 'megalodon', // no pigs, and nothing that is only a drawing
    // Their photos show another animal (an eagle-owl, an Australian water dragon, a brown snake without spots). They come
    // back with the right photo. Python is the reticulated python again; both big snakes are here under their full names.
    'great-horned-owl', 'iguana', 'anaconda', 'python'
]);
// Our "Sea creatures" group holds every fish, and the whales and squid sit in other groups.
const FRESHWATER = new Set(['arapaima', 'betta-fish', 'electric-eel', 'goldfish', 'goliath-tigerfish', 'piranha', 'wels-catfish']);
const SEA_TOO = new Set([
    'bowhead-whale', 'false-killer-whale', 'fin-whale', 'humpback-whale', 'sperm-whale', 'elephant-seal', 'leopard-seal',
    'leatherback-sea-turtle', 'colossal-squid', 'giant-squid', 'cuttlefish', 'nautilus', 'lobster', 'king-crab'
]);
const PREDATORS = new Set(`
    african-lion african-wild-dog arctic-fox arctic-wolf bengal-tiger black-footed-cat black-panther bobcat caracal cheetah
    clouded-leopard cougar coyote dhole dingo ethiopian-wolf fisher fossa giant-otter gray-wolf honey-badger hyena jackal jaguar
    jaguarundi leopard leopard-seal lynx mongoose ocelot orca otter pallas-s-cat polar-bear quoll red-fox sand-cat sea-lion seal
    serval siberian-tiger snow-leopard sperm-whale false-killer-whale bottlenose-dolphin stoat tasmanian-devil wolverine elephant-seal
    bald-eagle barn-owl crowned-eagle eurasian-eagle-owl golden-eagle great-horned-owl gyrfalcon harpy-eagle kookaburra martial-eagle
    northern-goshawk osprey peregrine-falcon philippine-eagle red-tailed-hawk secretary-bird shoebill snowy-owl steller-s-sea-eagle
    wedge-tailed-eagle southern-ground-hornbill
    alligator alligator-snapping-turtle anaconda ball-python black-caiman black-mamba black-necked-spitting-cobra boa-constrictor
    boomslang bushmaster common-death-adder corn-snake eastern-brown-snake gaboon-viper gharial gila-monster green-anaconda
    indian-cobra inland-taipan king-cobra komodo-dragon monitor-lizard nile-crocodile python rattlesnake reticulated-python
    russell-s-viper saltwater-crocodile saw-scaled-viper bullfrog
    anglerfish barracuda blue-ringed-octopus box-jellyfish bull-shark colossal-squid cuttlefish electric-eel giant-squid goblin-shark
    goliath-grouper goliath-tigerfish great-white-shark greenland-shark hammerhead-shark humboldt-squid lionfish mako-shark
    mantis-shrimp marlin moray-eel octopus oceanic-whitetip-shark sailfish stonefish swordfish thresher-shark tiger-shark
    tuna wels-catfish
    army-ant black-widow brazilian-wandering-spider camel-spider deathstalker-scorpion dragonfly emperor-scorpion giant-centipede
    goliath-birdeater hornet huntsman-spider ladybug mexican-red-knee-tarantula praying-mantis sydney-funnel-web-spider
`.trim().split(/\s+/));

const SNAKES = new Set(`
    anaconda ball-python black-mamba black-necked-spitting-cobra boa-constrictor boomslang bushmaster common-death-adder corn-snake
    eastern-brown-snake gaboon-viper green-anaconda indian-cobra inland-taipan king-cobra python rattlesnake reticulated-python
    russell-s-viper saw-scaled-viper
`.trim().split(/\s+/));

const inSea = (animal) => (animal.group === 'sea' && !FRESHWATER.has(animal.slug)) || SEA_TOO.has(animal.slug);
// The order of the buttons. `first` is the animal the page opens with.
export const KINDS = [
    {
        key: '', label: 'All', first: 'snow-leopard', holds: () => true,
        heading: 'Random animal generator', title: 'Random Animal Generator with Pictures and Facts',
        lead: '{count} real animals with a picture, a weight and a fact.',
        description: 'Press the button and get a random animal: a picture, its weight and a true fact. {count} real animals, up to six at once, or hide the name and guess. Free.',
        all: 'All {count} animals in it'
    },
    {
        key: 'land', label: 'Land', first: 'african-elephant', holds: (animal) => ['mammals', 'reptiles'].includes(animal.group) && !inSea(animal),
        heading: 'Random land animal generator', title: 'Random Land Animal Generator with Pictures and Facts',
        lead: '{count} animals that walk, climb or slither.',
        description: 'Get a random land animal with a picture, its weight and a true fact: {count} real ones, from lions and elephants to snakes and lizards. Free, no sign-up.',
        all: 'All {count} land animals in it'
    },
    {
        key: 'sea', label: 'Sea', first: 'orca', holds: inSea,
        heading: 'Random sea creature generator', title: 'Random Sea Creature Generator with Pictures and Facts',
        lead: '{count} sharks, whales, fish, squid and more.',
        description: 'Get a random sea creature with a picture, its weight and a true fact: {count} real sea animals, from sharks and whales to squid. Up to six at once. Free.',
        all: 'All {count} sea creatures in it'
    },
    {
        key: 'birds', label: 'Birds', first: 'bald-eagle', holds: (animal) => animal.group === 'birds',
        heading: 'Random bird generator', title: 'Random Bird Generator with Pictures and Facts',
        lead: '{count} birds, from hummingbirds to ostriches.',
        description: 'Get a random bird with a picture, its weight and a true fact: {count} real eagles, owls, parrots, penguins and more. Hide the name to guess it. Free.',
        all: 'All {count} birds in it'
    },
    {
        key: 'mammals', label: 'Mammals', first: 'red-panda', holds: (animal) => ['Mammal', 'Marsupial'].includes(animal.type),
        heading: 'Random mammal generator', title: 'Random Mammal Generator with Pictures and Facts',
        lead: '{count} mammals, from bats and hamsters to whales.',
        description: 'Get a random mammal with a picture, its weight and a true fact: {count} real ones, from cats, bears and monkeys to bats and whales. Up to six at once. Free.',
        all: 'All {count} mammals in it'
    },
    {
        key: 'reptiles', label: 'Reptiles', first: 'komodo-dragon', holds: (animal) => ['reptiles', 'amphibians'].includes(animal.group),
        heading: 'Random reptile generator', title: 'Random Reptile Generator with Pictures and Facts',
        lead: '{count} snakes, lizards, crocodiles and turtles, with a few frogs and salamanders.',
        description: 'Get a random reptile with a picture, its weight and a true fact: {count} real snakes, lizards, crocodiles and turtles, plus frogs and salamanders. Free.',
        all: 'All {count} reptiles and amphibians in it'
    },
    {
        key: 'snakes', label: 'Snakes', first: 'corn-snake', holds: (animal) => SNAKES.has(animal.slug),
        heading: 'Random snake generator', title: 'Random Snake Generator with Pictures and Facts',
        lead: '{count} snakes: cobras, vipers, pythons and more.',
        description: 'Get a random snake with a picture, its weight and a true fact: {count} real cobras, vipers, mambas, pythons and boas. Hide the name to guess it. Free.',
        all: 'All {count} snakes in it'
    },
    {
        key: 'fish', label: 'Fish', first: 'great-white-shark', holds: (animal) => animal.type === 'Fish',
        heading: 'Random fish generator', title: 'Random Fish Generator with Pictures and Facts',
        lead: '{count} fish from sea and river, sharks and rays too.',
        description: 'Get a random fish with a picture, its weight and a true fact: {count} real ones from sea and river, with sharks and rays. Up to six at once. Free.',
        all: 'All {count} fish in it'
    },
    {
        key: 'bugs', label: 'Bugs', first: 'praying-mantis', holds: (animal) => animal.group === 'bugs' && !inSea(animal) && animal.slug !== 'coconut-crab',
        heading: 'Random bug generator', title: 'Random Bug Generator: Insects, Spiders and Scorpions',
        lead: '{count} insects, spiders, scorpions and one giant centipede.',
        description: 'Get a random bug with a picture, its weight and a true fact: {count} real beetles, ants, spiders, scorpions and more. Up to six at once. Free, no sign-up.',
        all: 'All {count} bugs in it'
    },
    {
        key: 'predators', label: 'Predators', first: 'siberian-tiger', holds: (animal) => PREDATORS.has(animal.slug),
        heading: 'Random predator generator', title: 'Random Predator Generator with Pictures and Facts',
        lead: '{count} hunters from land, sea and air.',
        description: 'Get a random predator with a picture, its weight and a true fact: {count} real big cats, wolves, sharks, eagles, snakes and spiders. Free, no sign-up.',
        all: 'All {count} predators in it'
    }
];

// The same tool with the fact in front.
export const FACTS = {
    path: '/random-animal-facts', first: 'russian-tortoise', holds: () => true, facts: true,
    heading: 'Random animal facts', title: 'Random Animal Facts: {facts} True Ones with Pictures',
    lead: '{facts} true facts about {count} animals.',
    description: 'Tap for a random animal fact with a picture. {facts} true ones from real research, like the tortoises that flew around the Moon before any person did. Free.',
    all: 'All {count} animals in it'
};

// The picture a chat shows with a link to one of these pages, and the animal on it.
const ON_COVER = { animal: 'A red panda', land: 'An African elephant', sea: 'An orca', birds: 'A toucan', mammals: 'A tiger', reptiles: 'A chameleon', snakes: 'A rattlesnake', fish: 'A lionfish', bugs: 'A praying mantis', predators: 'A lion', facts: 'A capybara' };
export function coverOf(kind) {
    const name = kind.facts ? 'facts' : kind.key || 'animal';
    return { file: `/images/games/random/${name}.jpg`, alt: `${ON_COVER[name]} in the arena: ${kind.heading.toLowerCase()}` };
}

export const pathOf = (key) => `/random-animal-generator${key ? `/${key}` : ''}`;
export const pool = animals.filter((animal) => !LEFT_OUT.has(animal.slug) && facts[animal.slug]);
export const drawnFrom = (kind) => pool.filter(kind.holds);
// {count} animals and {facts} facts in a page's own words.
const howManyFacts = pool.reduce((sum, { slug }) => sum + 1 + words[slug].facts.length, 0).toLocaleString('en-US');
export const fill = (kind, text) => text.replace('{count}', drawnFrom(kind).length).replace('{facts}', howManyFacts);

// Real apostrophes, and a number stays on one line with its unit.
export const typeset = (text) => text.replaceAll("'", '’').replace(/(\d) (?=(?:k?g|[ckm]?m|t|km²|mg|mph|km\/h|m\/s|°C|metric tons|miles|feet|times|years|months|weeks|days|hours|minutes|seconds)(?![a-z]))/g, '$1\u00a0');

// One animal as the page needs it. in: which pages have it; at: how it arrives (it swims, flies or drops in).
export function entry(animal) {
    const weight = vitals(animal).find((tile) => tile.key === 'weight');
    const [, hash] = animal.img.variants[0].src.match(/-([0-9a-f]{10})-\d+\.webp$/);
    return {
        n: animal.name,
        s: animal.slug,
        h: hash,
        w: animal.img.variants.map((variant) => variant.width),
        kg: Number(animal.weight_kg) || 0,
        l: facing.left.includes(animal.slug) ? 1 : 0, // looks to the left in its picture
        t: weight ? [weight.value.metric, weight.value.imperial, weight.line.replace(/^1 of them weighs? as much as/, 'About as heavy as')] : [],
        f: typeset(facts[animal.slug]),
        d: daily.land.includes(animal.slug) || daily.water.includes(animal.slug) ? 1 : 0, // the daily game can ask who barely beats it
        at: inSea(animal) || FRESHWATER.has(animal.slug) ? 'water' : animal.group === 'birds' && !['ostrich', 'emu', 'kiwi', 'cassowary', 'emperor-penguin'].includes(animal.slug) ? 'air' : 'land',
        in: KINDS.filter((kind) => kind.key && kind.holds(animal)).map((kind) => kind.key)
    };
}
