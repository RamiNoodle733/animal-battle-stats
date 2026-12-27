// The pages for what people ask before they answer a game: "animals with stripes niche", "rare animals native to Australia", "rare sharks".
// Each one is a list like those of the letters (letters.js, data/rare-lists.json, scripts/build-rare-lists.mjs).
//   only: the animals stand in data/rare/traits/<id>.json      ask: a question of Rare Spawn decides (ASKS in rare.mjs)
//   what, words: "animals" "with stripes"      single: what the box asks for      cover: the well-known one on top      note: one thing worth knowing
//   hide: right in the box, but not worth a line on the page: no fish has legs
import { LISTS as terms, flat } from './rare.mjs';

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
    { id: 'tail', path: '/animals-with-prehensile-tails', words: 'with a prehensile tail', cover: 'Chameleon', note: 'Prehensile means it can hold on to things, the way a seahorse does with its tail.' },
    { id: 'arms8', path: '/animals-with-8-arms', words: 'with 8 arms or more', cover: 'Octopus', note: 'A squid has eight arms and two longer tentacles.' },
    { id: 'spiny', path: '/spiny-animals', what: 'spiny animals', single: 'a spiny animal', cover: 'Hedgehog' },
    { id: 'green', path: '/green-animals', what: 'green animals', single: 'a green animal', cover: 'Green iguana' },
    { id: 'bigger', path: '/animals-bigger-than-humans', words: 'that are bigger than a human', single: 'an animal bigger than a human', cover: 'Giraffe', note: 'We went by weight. Adults on this list usually weigh more than 220 pounds (100 kg).' }
];
const DO = [
    { id: 'hibernate', path: '/animals-that-hibernate', words: 'that hibernate', single: 'an animal that hibernates', cover: 'Hedgehog', note: 'The common poorwill is the only bird known to sleep like that for weeks on end.' },
    { id: 'fisheaters', path: '/animals-that-eat-fish', words: 'that eat fish', single: 'an animal that eats fish', cover: 'Pelican', note: 'An osprey can turn its outer toe around, so two toes hold the fish in front and two behind.' },
    { id: 'bugeaters', path: '/animals-that-eat-insects', words: 'that eat insects', single: 'an animal that eats insects', cover: 'Aardvark' },
    { id: 'sting', path: '/animals-that-sting', words: 'that sting', single: 'an animal that stings', cover: 'Scorpion', note: 'Only female bees and wasps can sting.' },
    { id: 'blood', path: '/animals-that-feed-on-blood', words: 'that feed on blood', single: 'an animal that feeds on blood', cover: 'Mosquito', note: 'Only female mosquitoes bite.' },
    { id: 'glow', path: '/animals-that-glow-in-the-dark', words: 'that glow in the dark', single: 'an animal that glows in the dark', cover: 'Anglerfish', note: 'A deep-sea anglerfish doesn’t make its own light: bacteria in its lure do.' },
    { id: 'noflight', path: '/birds-that-cant-fly', what: 'birds', words: 'that can’t fly', cover: 'Ostrich' },
    { id: 'extinct', path: '/extinct-animals', words: 'that are extinct', single: 'an extinct animal', cover: 'Tyrannosaurus', note: 'The last sighting of a dodo that most researchers accept was in 1662.' },
    { id: 'camouflage', path: '/animals-that-camouflage', words: 'that camouflage', single: 'an animal known for camouflage', cover: 'Chameleon' },
    { id: 'venomous', path: '/venomous-animals', what: 'venomous animals', single: 'a venomous animal', cover: 'King cobra', note: 'A male platypus can inject venom through a spur on each hind leg.' },
    { id: 'nocturnal', path: '/nocturnal-animals', what: 'nocturnal animals', single: 'a nocturnal animal', cover: 'Owl' },
    { id: 'faster', path: '/animals-that-run-faster-than-humans', words: 'that can run faster than a human', single: 'an animal that can run faster than a human', cover: 'Cheetah', note: 'These animals can run faster than 28 mph (45 km/h). Usain Bolt reached 44.7 km/h in Berlin in 2009.' },
    { id: 'meateaters', path: '/carnivorous-mammals', what: 'carnivorous mammals', single: 'a carnivorous mammal', cover: 'Tiger' }
];
const LIVE = [
    { id: 'ocean', path: '/animals-that-live-in-the-ocean', words: 'that live in the ocean', single: 'an animal that lives in the ocean', cover: 'Orca' },
    { id: 'desert', path: '/animals-that-live-in-the-desert', words: 'that live in the desert', single: 'an animal that lives in the desert', cover: 'Fennec fox' },
    { id: 'arctic', path: '/animals-that-live-in-the-arctic', words: 'that live in the Arctic', single: 'an animal that lives in the Arctic', cover: 'Polar bear' },
    { id: 'australia', path: '/animals-native-to-australia', words: 'native to Australia', cover: 'Koala', note: 'The platypus and the echidnas live here, the only mammals that lay eggs.' },
    { id: 'africa', path: '/animals-native-to-africa', words: 'native to Africa', cover: 'Lion', note: 'The okapi lives in the wild in one country only, the Democratic Republic of the Congo.' },
    { id: 'southamerica', path: '/animals-native-to-south-america', words: 'native to South America', cover: 'Capybara', note: 'The capybara is the largest rodent there is.' },
    { id: 'northamerica', path: '/animals-native-to-north-america', words: 'native to North America', cover: 'American bison', note: 'The pronghorn is the fastest land mammal of the Americas.' },
    { id: 'asia', path: '/animals-native-to-asia', words: 'native to Asia', cover: 'Giant panda', note: 'The giant panda lives in the wild in China only.' },
    { id: 'europe', path: '/animals-native-to-europe', words: 'native to Europe', cover: 'European badger' },
    { id: 'wetland', path: '/swamp-and-wetland-animals', what: 'swamp and wetland animals', single: 'a swamp or wetland animal', cover: 'American alligator' },
    { id: 'farm', path: '/farm-animals', what: 'farm animals', single: 'a farm animal', cover: 'Chicken' },
    { id: 'aquatic', path: '/aquatic-mammals', what: 'aquatic mammals', single: 'an aquatic mammal', cover: 'Orca' },
    { id: 'endangered', path: '/endangered-animals', what: 'endangered animals', single: 'an endangered animal', cover: 'Tiger', note: 'These animals were listed as Endangered or Critically Endangered on the IUCN Red List in the December 2026 data from Wikidata.' }
];
const KIND = [
    ['shark', 'sharks', 'a shark'], ['dog', 'dog breeds', 'a dog breed'], ['anybird', 'birds', 'a bird'], ['raptor', 'birds of prey', 'a bird of prey'], ['owl', 'owls', 'an owl'], ['anyfish', 'fish', 'a fish'],
    ['insect', 'insects', 'an insect'], ['spider', 'spiders', 'a spider'], ['snake', 'snakes', 'a snake'], ['frog', 'frogs and toads', 'a frog or a toad'], ['reptile', 'reptiles', 'a reptile'], ['mammal', 'mammals', 'a mammal'],
    ['whale', 'whales and dolphins', 'a whale or a dolphin'], ['dino', 'dinosaurs', 'a dinosaur'],
    ['marsupial', 'marsupials', 'a marsupial', 'Kangaroo'], ['rodent', 'rodents', 'a rodent', 'Mouse'], ['crab', 'crustaceans', 'a crustacean', 'Crab'],
    ['catbreed', 'cat breeds', 'a cat breed', 'Siamese cat'], ['horse', 'horse breeds', 'a horse breed', 'Thoroughbred'], ['bear', 'bears', 'a bear', 'Polar bear'],
    ['bat', 'bats', 'a bat', 'Bat'], ['deer', 'deer', 'a deer', 'Moose'], ['parrot', 'parrots', 'a parrot', 'Parrot'], ['duck', 'ducks and geese', 'a duck, a goose or a swan', 'Duck'],
    ['turtle', 'turtles and tortoises', 'a turtle or a tortoise', 'Turtle'], ['lizard', 'lizards', 'a lizard', 'Komodo dragon'],
    ['butterfly', 'butterflies and moths', 'a butterfly or a moth', 'Monarch butterfly'], ['bee', 'ants, bees and wasps', 'an ant, a bee or a wasp', 'Bee'],
    ['squid', 'octopuses and squids', 'an octopus or a squid', 'Octopus'], ['seal', 'seals and sea lions', 'a seal or a sea lion', 'Sea lion']
].map(([ask, what, single, cover]) => ({ id: ask, ask, what, single, ...(cover && { cover }), path: `/rare-${what.replace(/,? /g, '-')}` }));
KIND.push(
    { id: 'primate', path: '/rare-primates', what: 'primates', single: 'a primate', cover: 'Chimpanzee' },
    { id: 'monkey', path: '/rare-monkeys', what: 'monkeys', single: 'a monkey', cover: 'Baboon' },
    { id: 'wildcat', path: '/rare-wild-cats', what: 'wild cats', single: 'a wild cat', cover: 'Lion' },
    { id: 'venomsnake', path: '/venomous-snakes', what: 'venomous snakes', single: 'a venomous snake', cover: 'King cobra' }
);
const SPELL = [['four', 4], ['five', 5]].map(([ask, n]) => ({ id: ask, ask, words: `with ${n} letters`, path: `/${n}-letter-animals` }));
SPELL.push({ id: 'colour', ask: 'colour', path: '/animals-with-a-color-in-their-name', words: 'with a color in their name', single: 'an animal with a color in its name', cover: 'Blue whale' });

export const GROUPS = [['By what they have', HAVE], ['By what they do', DO], ['By where they live', LIVE], ['By kind', KIND], ['By their name', SPELL]];
export const LISTS = GROUPS.flatMap(([, lists]) => lists).map((list) => ({ what: 'animals', words: '', ...list, only: !list.ask }));
// "an animal with stripes", "a shark", and what the empty box says: "Native to South America" fits into it on a small phone
export const wantedOf = ({ what, words, single }) => single || `${what === 'birds' ? 'a bird' : 'an animal'} ${words}`;
export const boxOf = (list) => { const text = wantedOf(list); return (text.length > 25 ? text.replace(/^an animal (that )?/, '') : text).replace(/^./, (first) => first.toUpperCase()); };
// "Rare animals with stripes", "Rare sharks"
export const called = ({ what, words }, how = '') => `${how ? `${how} ${what}` : what.replace(/^./, (first) => first.toUpperCase())} ${words}`.trim();
export const shortName = (list) => (list.words && (list.what || 'animals') === 'animals' ? list.words : called({ what: 'animals', words: '', ...list })).replace(/^./, (first) => first.toUpperCase());

// Some game questions are broader than their page. Keep those answers in the game and out of the examples.
const omit = {
    ocean: /^stingray$/,
    crab: /horseshoe crab|halloween|christmas|yeti crab|heikegani/,
    catbreed: /domestic (short|long) haired|aphrodite|maltese cat|squitten|cyprus cat/,
    horse: /przewalski|^pony$|mustang|sable island|coffin bay|axios horse|lavradeiro/,
    bear: /subspecies|honey bear|spirit bear/,
    bat: /christmas/,
    deer: /chevrotain|mouse deer|musk deer|fanged deer/,
    parrot: /martinique macaw|lesser antillean macaw|dominican green and yellow macaw/,
    duck: /central park|sushkin|brewers duck/,
    lizard: /boa orophias/,
    butterfly: /witchetty grub|mormon|wood nymph|^io moth|argus|white maguey worm/,
    bee: /sea wasp|sawfly|gold digging ant|fairyfly|black bellied hornet/,
    squid: /nautilus|ammonite|cuttlefish|belemnite|baculite|goniatite|ascarosepion|spirula|argonaut|vampire squid|bobtail squid/,
    seal: /walrus|neotherium|long necked seal/,
    colour: /greenland|christmas|adonis|unicorn|argus|buffalo|rustic|plume|greys monitor/
};
const color = new RegExp(`\\b(${terms.colour.join('|')}|tan\\b)`);
export const example = (id, name) => !omit[id] || (!omit[id].test(flat(name)) && (id !== 'colour' || color.test(flat(name))));

export function examples(id, list) {
    if (!omit[id]) return list;
    const keep = (name) => example(id, name);
    const shown = ({ name }) => keep(name);
    list.names = list.names.filter(keep);
    list.some = list.some.filter(keep);
    list.lists = list.lists.map((group) => ({ ...group, names: group.names.filter(shown) })).filter((group) => group.names.length);
    list.rows = list.rows.map((row) => row.filter(shown));
    list.photos = list.rows.flat();
    const [, middle, rare] = list.rows;
    list.three = [list.cover, middle[Math.floor(middle.length / 2)], rare[0]].filter(Boolean);
    return list;
}
