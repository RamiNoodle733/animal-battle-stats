// Run once, then append only. Five-character links depend on the order in this file.
// Use the same catalogue and exclusions as sizes.js's pool, without needing built WebP variants.
import fs from 'node:fs';
import metrics from '../lib/animal-metrics.js';
import records from '../animal_stats.json' with { type: 'json' };
import photos from '../data/photo-scale.json' with { type: 'json' };

const omit = new Set(`warthog wild-boar giant-forest-hog anaconda python
megalodon mosquito ladybug africanized-honey-bee army-ant bullet-ant black-widow
sydney-funnel-web-spider camel-spider bombardier-beetle box-jellyfish fighting-bull`.split(/\s+/));
// Looked at in full size: legs, ears, wings or arms are missing or blurred in these cutouts, and here every photo fills the screen.
const damaged = new Set(`house-cat moose guinea-pig indian-rhinoceros colossal-squid giant-squid humboldt-squid red-deer elk
bighorn-sheep ibex dingo bonobo harpy-eagle martial-eagle african-grey-parrot eclectus-parrot
golden-eagle vulture blue-ringed-octopus flying-squirrel flying-fox gibbon stonefish vampire-squid
dumbo-octopus sloth chimpanzee sea-otter`.split(/\s+/));
const pool = metrics.rankAnimals(records).map(({ slug }) => slug).filter((s) => photos.animals[s] && !photos.animals[s].line && !omit.has(s) && !damaged.has(s));
const familiar = `raccoon giraffe hedgehog capybara blue-whale
african-elephant african-lion great-white-shark gorilla
zebra polar-bear rabbit cheetah hippopotamus
gray-wolf grizzly-bear red-fox kangaroo emperor-penguin
leopard rhinoceros jaguar wild-horse goldfish
bengal-tiger camel sloth chimpanzee
syrian-hamster ostrich flamingo bald-eagle bottlenose-dolphin
nile-crocodile humpback-whale german-shepherd hummingbird lobster
walrus donkey chameleon bison red-panda
goose reindeer llama arctic-fox peacock
piranha black-bear giant-squid seal flying-squirrel
snow-leopard honey-badger bullfrog komodo-dragon whale-shark
anteater armadillo albatross badger barn-owl barracuda bearded-dragon beluga-whale
black-panther bobcat bull-shark canary coyote crow emu elk ferret gecko
giant-otter guinea-pig hammerhead-shark hornet hyena iguana
kiwi lynx magpie manatee manta-ray mongoose narwhal orangutan
platypus porcupine praying-mantis puffin raven red-deer rottweiler skunk
sperm-whale stingray swan swordfish tiger-shark toucan tuna vulture wolverine yak
aardvark alpaca anglerfish asian-elephant baboon basking-shark blue-ringed-octopus
budgerigar caracal cassowary chinchilla cockatoo coconut-crab condor
cougar cuttlefish dingo dragonfly electric-eel elephant-seal fennec-fox gazelle
galapagos-tortoise golden-eagle great-horned-owl greyhound harpy-eagle
jackal king-crab kodiak-bear leopard-seal lionfish maine-coon
mandrill mountain-goat musk-ox ocean-sunfish pangolin poison-dart-frog pufferfish quokka
ring-tailed-lemur sailfish salamander sea-otter snapping-turtle snowy-owl spider-monkey
tasmanian-devil vampire-bat wallaby water-buffalo wild-turkey wildebeest
african-grey-parrot alligator-snapping-turtle american-pit-bull-terrier arctic-wolf
bighorn-sheep black-rhinoceros capuchin-monkey clouded-leopard colossal-squid
dumbo-octopus fancy-rat fin-whale flying-fox goblin-shark goliath-birdeater
greenland-shark howler-monkey kangal kookaburra leatherback-sea-turtle leopard-gecko
mako-shark mantis-shrimp marlin monitor-lizard moray-eel naked-mole-rat nautilus
okapi osprey red-eyed-tree-frog red-tailed-hawk sand-cat shoebill siberian-tiger
tapir tibetan-mastiff vampire-squid`.split(/\s+/);
const file = new URL('../data/wrong-size.json', import.meta.url);
const kept = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
if (kept.some((s) => !pool.includes(s))) throw Error('A released animal is missing. Check its photo before changing any links.');
const list = [...new Set([...kept, ...familiar.filter((s) => pool.includes(s)), ...pool])];
fs.writeFileSync(file, JSON.stringify(list, null, 2) + '\n');
