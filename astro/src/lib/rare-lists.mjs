// The pages for what people ask before they answer a game: "obscure animals with stripes", "rare animals native to Australia", "rare sharks".
// Each one is a list like those of the letters (letters.js, data/rare-lists.json, scripts/build-rare-lists.mjs).
//   only: the animals stand in data/rare/traits/<id>.json      ask: a question of Rare Spawn decides (ASKS in rare.mjs)
//   what, words: "animals" "with stripes"      try: what the box asks for      cover: the well-known one on top      note: one thing worth knowing
//   hide: right in the box, but not worth a line on the page: no fish has legs
const HAVE = [
    { id: 'horns', path: '/animals-with-horns-or-antlers', words: 'with horns or antlers', cover: 'Reindeer', note: 'Antlers are bone: deer drop them every year and grow new ones. Horns stay, only the pronghorn sheds the outside of its own every year.' },
    { id: 'stripes', path: '/animals-with-stripes', words: 'with stripes', cover: 'Tiger', note: 'No two tigers have the same stripes.' },
    { id: 'spots', path: '/animals-with-spots', words: 'with spots', cover: 'Jaguar', note: 'Every whale shark has its own pattern of spots, no two are the same.' },
    { id: 'shell', path: '/animals-with-shells', words: 'with a shell', cover: 'Turtle', note: 'A turtle can’t leave its shell, it’s made mainly from its own ribs.' },
    { id: 'flippers', path: '/animals-with-flippers', words: 'with flippers', cover: 'Penguin' },
    { id: 'webbed', path: '/animals-with-webbed-feet', words: 'with webbed feet', cover: 'Otter', note: 'On land a platypus walks on its knuckles, and that protects the webbing.' },
    { id: 'nolegs', path: '/animals-with-no-legs', words: 'with no legs', hide: 'f', cover: 'Snake', note: 'Long and without legs isn’t always a snake: the slowworm is a lizard, and a caecilian is an amphibian.' },
    { id: 'legs8', path: '/animals-with-8-legs', words: 'with 8 legs', cover: 'Tarantula', note: 'Spiders, scorpions, ticks, mites and harvestmen all have eight legs. An octopus has eight arms.' },
    { id: 'tusks', path: '/animals-with-tusks', words: 'with tusks', cover: 'Walrus', note: 'A narwhal’s tusk is a tooth from the left side of its upper jaw.' },
    { id: 'hooves', path: '/animals-with-hooves', words: 'with hooves', cover: 'Plains zebra', note: 'A hoof is the tip of a toe under a thick cover of keratin, the stuff your nails are made of.' },
    { id: 'tail', path: '/animals-with-prehensile-tails', words: 'with a prehensile tail', cover: 'Chameleon', note: 'Prehensile means it can hold on to things, the way a seahorse does with its tail.' }
];
const DO = [
    { id: 'hibernate', path: '/animals-that-hibernate', words: 'that hibernate', cover: 'Hedgehog', note: 'The common poorwill is the only bird known to sleep like that for weeks on end.' },
    { id: 'fisheaters', path: '/animals-that-eat-fish', words: 'that eat fish', cover: 'Pelican', note: 'An osprey can turn its outer toe around, so two toes hold the fish in front and two behind.' },
    { id: 'bugeaters', path: '/animals-that-eat-insects', words: 'that eat insects', cover: 'Aardvark' },
    { id: 'sting', path: '/animals-that-sting', words: 'that sting', cover: 'Scorpion', note: 'Only female bees and wasps can sting.' },
    { id: 'blood', path: '/animals-that-feed-on-blood', words: 'that feed on blood', cover: 'Mosquito', note: 'Only female mosquitoes bite.' },
    { id: 'glow', path: '/animals-that-glow-in-the-dark', words: 'that glow in the dark', cover: 'Anglerfish', note: 'A deep-sea anglerfish doesn’t make its own light: bacteria in its lure do.' },
    { id: 'noflight', path: '/birds-that-cant-fly', what: 'birds', words: 'that can’t fly', cover: 'Ostrich' },
    { id: 'extinct', path: '/extinct-animals', words: 'that are extinct', cover: 'Tyrannosaurus', note: 'The last sighting of a dodo that most researchers accept was in 1662.' }
];
const LIVE = [
    { id: 'ocean', path: '/animals-that-live-in-the-ocean', words: 'that live in the ocean', cover: 'Orca' },
    { id: 'desert', path: '/animals-that-live-in-the-desert', words: 'that live in the desert', cover: 'Fennec fox' },
    { id: 'arctic', path: '/animals-that-live-in-the-arctic', words: 'that live in the Arctic', cover: 'Polar bear' },
    { id: 'australia', path: '/animals-native-to-australia', words: 'native to Australia', cover: 'Koala', note: 'The platypus and the echidnas live here, the only mammals that lay eggs.' },
    { id: 'africa', path: '/animals-native-to-africa', words: 'native to Africa', cover: 'Lion', note: 'The okapi lives in the wild in one country only, the Democratic Republic of the Congo.' },
    { id: 'southamerica', path: '/animals-native-to-south-america', words: 'native to South America', cover: 'Capybara', note: 'The capybara is the largest rodent there is.' },
    { id: 'northamerica', path: '/animals-native-to-north-america', words: 'native to North America', cover: 'American bison', note: 'The pronghorn is the fastest land mammal of the Americas.' },
    { id: 'asia', path: '/animals-native-to-asia', words: 'native to Asia', cover: 'Giant panda', note: 'The giant panda lives in the wild in China only.' },
    { id: 'europe', path: '/animals-native-to-europe', words: 'native to Europe', cover: 'European badger' }
];
const KIND = [
    ['shark', 'sharks', 'a shark'], ['dog', 'dog breeds', 'a dog breed'], ['anybird', 'birds', 'a bird'], ['raptor', 'birds of prey', 'a bird of prey'], ['owl', 'owls', 'an owl'], ['anyfish', 'fish', 'a fish'],
    ['insect', 'insects', 'an insect'], ['spider', 'spiders', 'a spider'], ['snake', 'snakes', 'a snake'], ['frog', 'frogs and toads', 'a frog or a toad'], ['reptile', 'reptiles', 'a reptile'], ['mammal', 'mammals', 'a mammal'],
    ['whale', 'whales and dolphins', 'a whale or a dolphin'], ['dino', 'dinosaurs', 'a dinosaur']
].map(([ask, what, single]) => ({ id: ask, ask, what, single, path: `/rare-${what.replace(/ /g, '-')}` }));
const SPELL = [['four', 4], ['five', 5]].map(([ask, n]) => ({ id: ask, ask, words: `with ${n} letters`, path: `/${n}-letter-animals` }));

export const GROUPS = [['By what they have', HAVE], ['By what they do', DO], ['By where they live', LIVE], ['By kind', KIND], ['By their name', SPELL]];
export const LISTS = GROUPS.flatMap(([, lists]) => lists).map((list) => ({ what: 'animals', words: '', ...list, only: !list.ask }));
// "Rare animals with stripes", "Rare sharks"
export const called = ({ what, words }, how = '') => `${how ? `${how} ${what}` : what.replace(/^./, (first) => first.toUpperCase())} ${words}`.trim();
