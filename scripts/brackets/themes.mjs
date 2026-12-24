// Who can be in which bracket. No pigs (HALAL.md), no dog breeds (dogs fighting is a real and cruel thing), and none of the three animals
// whose photo shows another one. Every list needs at least 16 that can fight in its arena. `first`: these are in the theme's first bracket.
// `face`: whose picture the page's list shows.
const list = (words) => words.trim().split(/\s+/);

export const THEMES = [
    { key: 'famous', face: 'african-lion', name: 'Famous animals', arena: 'land', first: list('african-lion bengal-tiger grizzly-bear gorilla gray-wolf hyena'), animals: list(`polar-bear bison saltwater-crocodile bengal-tiger grizzly-bear african-lion moose jaguar gorilla alligator zebra
        black-bear cougar orangutan snow-leopard hyena leopard ostrich komodo-dragon giant-panda cassowary gray-wolf kangaroo chimpanzee cheetah honey-badger wolverine king-cobra`) },
    { key: 'sea', face: 'great-white-shark', name: 'Sea animals', arena: 'water', first: list('orca great-white-shark octopus bottlenose-dolphin'), animals: list(`orca great-white-shark tiger-shark hammerhead-shark bull-shark leopard-seal narwhal walrus elephant-seal bottlenose-dolphin sea-lion swordfish
        giant-squid colossal-squid manta-ray leatherback-sea-turtle moray-eel octopus barracuda stingray seal sea-otter whale-shark beluga-whale mako-shark tuna goblin-shark ocean-sunfish manatee
        japanese-spider-crab humboldt-squid saltwater-crocodile emperor-penguin`) },
    { key: 'africa', face: 'cheetah', name: 'African animals', arena: 'land', first: list('african-lion hyena leopard cheetah'), animals: list(`hippopotamus rhinoceros giraffe cape-buffalo nile-crocodile camel african-lion gorilla zebra wildebeest okapi hyena leopard ostrich chimpanzee
        mandrill cheetah impala african-wild-dog aardvark honey-badger baboon porcupine pangolin caracal serval black-mamba secretary-bird vulture kudu sable-antelope pygmy-hippopotamus`) },
    { key: 'cats', face: 'snow-leopard', name: 'Cats', arena: 'land', first: list('african-lion bengal-tiger cheetah house-cat'), animals: list(`bengal-tiger siberian-tiger african-lion jaguar cougar snow-leopard leopard black-panther cheetah lynx clouded-leopard caracal ocelot serval bobcat
        jaguarundi house-cat sand-cat pallas-s-cat maine-coon black-footed-cat`) },
    { key: 'birds', face: 'bald-eagle', name: 'Birds', arena: 'land', first: list('bald-eagle peregrine-falcon barn-owl emperor-penguin'), animals: list(`ostrich cassowary emu steller-s-sea-eagle harpy-eagle emperor-penguin philippine-eagle secretary-bird golden-eagle condor bald-eagle wild-turkey
        vulture swan eurasian-eagle-owl pelican snowy-owl shoebill peacock peregrine-falcon goose red-tailed-hawk stork albatross kiwi macaw raven flamingo cockatoo toucan crow kookaburra barn-owl puffin osprey`) },
    { key: 'north-america', face: 'moose', name: 'North American animals', arena: 'land', animals: list(`polar-bear bison grizzly-bear moose musk-ox alligator reindeer black-bear cougar elk mountain-goat bighorn-sheep gray-wolf pronghorn
        lynx wolverine porcupine beaver coyote bobcat snapping-turtle badger rattlesnake golden-eagle bald-eagle raccoon wild-turkey condor kodiak-bear jaguar walrus alligator-snapping-turtle`) },
    { key: 'reptiles', face: 'komodo-dragon', name: 'Reptiles', arena: 'land', first: list('king-cobra komodo-dragon alligator'), animals: list(`saltwater-crocodile nile-crocodile alligator gharial komodo-dragon galapagos-tortoise reticulated-python green-anaconda monitor-lizard king-cobra
        snapping-turtle boa-constrictor gaboon-viper rattlesnake bushmaster black-mamba inland-taipan indian-cobra gila-monster ball-python bearded-dragon chameleon black-caiman alligator-snapping-turtle`) },
    { key: 'bugs', face: 'praying-mantis', name: 'Bugs and spiders', arena: 'land', animals: list(`goliath-birdeater giant-centipede camel-spider emperor-scorpion titan-beetle hercules-beetle brazilian-wandering-spider huntsman-spider praying-mantis
        mexican-red-knee-tarantula sydney-funnel-web-spider deathstalker-scorpion dragonfly tarantula-hawk black-widow hornet stag-beetle monarch-butterfly bullet-ant africanized-honey-bee ladybug bombardier-beetle army-ant mosquito`) },
    { key: 'asia', face: 'giant-panda', name: 'Asian animals', arena: 'land', animals: list(`bengal-tiger siberian-tiger water-buffalo yak saltwater-crocodile gaur takin sloth-bear orangutan snow-leopard leopard komodo-dragon giant-panda
        reticulated-python king-cobra sun-bear dhole clouded-leopard gharial japanese-macaque pangolin binturong bactrian-camel markhor golden-eagle gibbon proboscis-monkey peacock red-panda`) },
    { key: 'rainforest', face: 'toucan', name: 'Rainforest animals', arena: 'land', animals: list(`jaguar gorilla orangutan tapir giant-otter green-anaconda cassowary chimpanzee okapi ocelot harpy-eagle boa-constrictor howler-monkey sloth macaw
        toucan leopard king-cobra sun-bear anteater capybara mandrill black-caiman poison-dart-frog goliath-birdeater pangolin bushmaster capuchin-monkey bongo clouded-leopard`) },
    { key: 'australia', face: 'kangaroo', name: 'Australian animals', arena: 'land', animals: list(`saltwater-crocodile cassowary kangaroo emu wombat dingo inland-taipan tasmanian-devil wedge-tailed-eagle wallaby koala quoll platypus quokka
        cockatoo bearded-dragon sugar-glider kookaburra eastern-brown-snake common-death-adder huntsman-spider flying-fox`) },
    { key: 'ice', face: 'polar-bear', name: 'Snow and ice animals', arena: 'land', animals: list(`polar-bear walrus musk-ox moose reindeer arctic-wolf snow-leopard siberian-tiger lynx wolverine mountain-goat yak takin emperor-penguin snowy-owl arctic-fox
        elephant-seal sea-lion stoat gyrfalcon ibex steller-s-sea-eagle`) },
    { key: 'south-america', face: 'llama', name: 'South American animals', arena: 'land', animals: list(`jaguar black-caiman spectacled-bear cougar tapir green-anaconda llama giant-otter anteater capybara maned-wolf ocelot harpy-eagle
        boa-constrictor alpaca howler-monkey armadillo capuchin-monkey sloth condor galapagos-tortoise guanaco bushmaster macaw toucan jaguarundi south-american-coati goliath-birdeater`) },
    { key: 'sharks-whales', face: 'orca', name: 'Sharks and whales', arena: 'water', animals: list(`great-white-shark whale-shark tiger-shark mako-shark basking-shark hammerhead-shark oceanic-whitetip-shark bull-shark thresher-shark
        greenland-shark goblin-shark sperm-whale blue-whale humpback-whale bowhead-whale orca fin-whale false-killer-whale beluga-whale narwhal bottlenose-dolphin megalodon`) },
    { key: 'small', face: 'honey-badger', name: 'Small but tough', arena: 'land', animals: list(`wolverine honey-badger king-cobra porcupine dhole caracal otter ocelot serval coyote bobcat snapping-turtle badger harpy-eagle rattlesnake tasmanian-devil
        golden-eagle raccoon red-fox gibbon swan house-cat skunk mongoose koala armadillo coconut-crab pangolin black-mamba fisher secretary-bird`) },
    { key: 'plant-eaters', face: 'giraffe', name: 'Plant eaters', arena: 'land', animals: list(`giraffe bison cape-buffalo water-buffalo camel yak musk-ox moose gorilla zebra wildebeest reindeer okapi red-deer mountain-goat giant-panda tapir
        bighorn-sheep donkey galapagos-tortoise kangaroo llama impala porcupine beaver wombat capybara elk pronghorn ibex pygmy-hippopotamus`) },
    { key: 'wild-dogs', face: 'gray-wolf', name: 'Wolves, foxes and hyenas', arena: 'land', only: 2, animals: list(`gray-wolf arctic-wolf african-wild-dog dhole dingo maned-wolf coyote ethiopian-wolf jackal red-fox arctic-fox fennec-fox hyena brown-hyena striped-hyena aardwolf`) },
    { key: 'venom', face: 'king-cobra', name: 'Venomous animals', arena: 'land', animals: list(`king-cobra gaboon-viper rattlesnake bushmaster black-mamba inland-taipan black-necked-spitting-cobra indian-cobra russell-s-viper eastern-brown-snake
        common-death-adder gila-monster boomslang saw-scaled-viper komodo-dragon platypus emperor-scorpion giant-centipede goliath-birdeater brazilian-wandering-spider`) },
    { key: 'forest', face: 'red-fox', name: 'Forest animals', arena: 'land', animals: list(`grizzly-bear black-bear moose red-deer gray-wolf lynx cougar wolverine badger red-fox raccoon porcupine beaver eurasian-eagle-owl golden-eagle bobcat opossum
        skunk stoat hedgehog wild-turkey raven elk`) },
    { key: 'desert', face: 'camel', name: 'Desert animals', arena: 'land', animals: list(`camel oryx kangaroo ostrich coyote dingo sand-cat fennec-fox meerkat rattlesnake gila-monster saw-scaled-viper camel-spider deathstalker-scorpion vulture caracal
        jackal bearded-dragon inland-taipan russian-tortoise donkey bobcat striped-hyena`) }
];
