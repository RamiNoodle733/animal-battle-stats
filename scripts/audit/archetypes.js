'use strict';
// Body-plan groups for the stat sanity check. Attack and Defense are absolute
// ratings, so they must track body mass: within one group (big cats, bears,
// sharks...) animals of the same weight get about the same rating, and a heavier
// relative gets a higher one. Each group has an offset from the roster-wide mass
// line (see baseline() below): `atk` and `def` say how far above or below the
// average animal of that weight the group sits, pound for pound.
//
// The audit (scripts/audit/battle-audit.js) and test/battle-accuracy.test.js flag
// any animal whose Attack or Defense is more than TOLERANCE points from
// baseline + offset. An animal that really is unusual for its group carries an
// `own` offset here with the reason, so exceptions are written down, not silent.

const TOLERANCE = 8;

// Roster-wide mass line (least squares over the roster above 100 g, December 2026),
// with a soft floor so ratings do not go negative for insects.
function softFloor(value) {
    return 6 * Math.log(1 + Math.exp(value / 6));
}
function baseline(weightKg, atkOffset = 0, defOffset = 0) {
    const decade = Math.log10(weightKg);
    return {
        attack: softFloor(24.9 + 14.1 * decade + atkOffset),
        defense: softFloor(16.2 + 15.2 * decade + defOffset)
    };
}

const GROUPS = {
    bigcat: { label: 'Big cats', atk: 14, def: 2, members: ['African Lion', 'Bengal Tiger', 'Siberian Tiger', 'Jaguar', 'Leopard', 'Black Panther', 'Cougar', 'Snow Leopard', 'Clouded Leopard'] },
    cheetah: { label: 'Cheetah', atk: -3, def: -14, members: ['Cheetah'] },
    smallcat: { label: 'Small cats', atk: 0, def: -7, members: ['Lynx', 'Bobcat', 'Caracal', 'Serval', 'Ocelot', 'Jaguarundi', 'House Cat', 'Maine Coon', 'Sand Cat', 'Black-footed Cat', "Pallas's Cat", 'Fossa'] },
    bear: { label: 'Bears', atk: 9, def: 8, members: ['Polar Bear', 'Kodiak Bear', 'Grizzly Bear', 'Black Bear', 'Sloth Bear', 'Sun Bear', 'Spectacled Bear', 'Giant Panda'] },
    canid: { label: 'Wild dogs and foxes', atk: -1, def: -4, members: ['Gray Wolf', 'Arctic Wolf', 'Coyote', 'Dhole', 'African Wild Dog', 'Dingo', 'Jackal', 'Ethiopian Wolf', 'Maned Wolf', 'Red Fox', 'Arctic Fox', 'Fennec Fox'] },
    dog: { label: 'Dog breeds', atk: 0, def: -1, members: ['German Shepherd', 'Belgian Malinois', 'Rottweiler', 'Kangal', 'Caucasian Shepherd Dog', 'Tibetan Mastiff', 'American Pit Bull Terrier', 'Greyhound'] },
    hyena: { label: 'Hyenas', atk: 5, def: 4, members: ['Hyena', 'Brown Hyena', 'Striped Hyena'] },
    mustelid: { label: 'Weasel-like fighters', atk: 2, def: 1, members: ['Wolverine', 'Honey Badger', 'Badger', 'Fisher', 'Stoat', 'Ferret', 'Otter', 'Giant Otter', 'Sea Otter', 'Tasmanian Devil', 'Quoll', 'Mongoose'] },
    smallomni: { label: 'Small omnivores', atk: -6, def: 0, members: ['Raccoon', 'Skunk', 'Binturong', 'South American Coati', 'Red Panda', 'Meerkat', 'Opossum', 'Aardwolf', 'Platypus'] },
    ape: { label: 'Great apes', atk: 2, def: -3, members: ['Gorilla', 'Orangutan', 'Chimpanzee', 'Bonobo'] },
    monkey: { label: 'Monkeys and lemurs', atk: -6, def: -5, members: ['Baboon', 'Mandrill', 'Japanese Macaque', 'Proboscis Monkey', 'Howler Monkey', 'Spider Monkey', 'Capuchin Monkey', 'Gibbon', 'Ring-tailed Lemur'] },
    megaherb: { label: 'Elephants, rhinos, hippos', atk: 14, def: 16, members: ['African Elephant', 'Asian Elephant', 'Rhinoceros', 'Indian Rhinoceros', 'Black Rhinoceros', 'Hippopotamus'] },
    bovine: { label: 'Wild cattle', atk: 4, def: 5, members: ['Cape Buffalo', 'Bison', 'Water Buffalo', 'Gaur', 'Yak', 'Musk Ox', 'Fighting Bull', 'Takin', 'Common Eland'] },
    horned: { label: 'Deer and large antelope', atk: -3, def: -6, members: ['Moose', 'Elk', 'Red Deer', 'Reindeer', 'Wildebeest', 'Oryx', 'Sable Antelope', 'Kudu', 'Bongo'] },
    smallhorn: { label: 'Wild sheep, goats and small antelope', atk: -9, def: -7, members: ['Bighorn Sheep', 'Mountain Goat', 'Ibex', 'Markhor', 'Pronghorn', 'Impala', 'Gazelle'] },
    plainherb: { label: 'Horses, camels and other unarmed grazers', atk: -9, def: -8, members: ['Zebra', 'Wild Horse', 'Donkey', 'Giraffe', 'Camel', 'Bactrian Camel', 'Llama', 'Guanaco', 'Alpaca', 'Tapir', 'Okapi', 'Capybara', 'Kangaroo', 'Wallaby', 'Wombat', 'Koala', 'Quokka', 'Sloth', 'Anteater', 'Aardvark', 'Manatee', 'Beaver'] },
    pig: { label: 'Wild pigs', atk: -1, def: 1, members: ['Wild Boar', 'Warthog', 'Giant Forest Hog', 'Pygmy Hippopotamus'] },
    pinniped: { label: 'Seals and walrus', atk: -4, def: 3, members: ['Walrus', 'Elephant Seal', 'Leopard Seal', 'Sea Lion', 'Seal'] },
    toothedwhale: { label: 'Toothed whales and dolphins', atk: 0, def: 0, members: ['Orca', 'False Killer Whale', 'Sperm Whale', 'Bottlenose Dolphin', 'Beluga Whale', 'Narwhal'] },
    baleen: { label: 'Baleen whales', atk: -20, def: -1, members: ['Blue Whale', 'Fin Whale', 'Humpback Whale', 'Bowhead Whale'] },
    shark: { label: 'Predatory sharks', atk: 16, def: 4, members: ['Megalodon', 'Great White Shark', 'Tiger Shark', 'Bull Shark', 'Mako Shark', 'Hammerhead Shark', 'Oceanic Whitetip Shark', 'Thresher Shark', 'Goblin Shark', 'Greenland Shark'] },
    gentlegiant: { label: 'Harmless ocean giants', atk: -32, def: -3, members: ['Whale Shark', 'Basking Shark', 'Manta Ray', 'Ocean Sunfish'] },
    predfish: { label: 'Predatory fish', atk: 3, def: -6, members: ['Barracuda', 'Goliath Tigerfish', 'Piranha', 'Moray Eel', 'Marlin', 'Swordfish', 'Sailfish', 'Tuna', 'Sawfish', 'Goliath Grouper', 'Arapaima', 'Wels Catfish', 'Electric Eel', 'Anglerfish'] },
    smallfish: { label: 'Small and spiny fish', atk: -3, def: 2, members: ['Pufferfish', 'Lionfish', 'Stonefish', 'Stingray', 'Betta Fish', 'Goldfish'] },
    croc: { label: 'Crocodilians', atk: 16, def: 12, members: ['Saltwater Crocodile', 'Nile Crocodile', 'Alligator', 'Black Caiman', 'Gharial'] },
    constrictor: { label: 'Constrictors', atk: 6, def: 3, members: ['Python', 'Reticulated Python', 'Anaconda', 'Green Anaconda', 'Boa Constrictor', 'Ball Python', 'Corn Snake'] },
    venomsnake: { label: 'Venomous snakes', atk: 28, def: 2, members: ['King Cobra', 'Black Mamba', 'Inland Taipan', 'Eastern Brown Snake', 'Indian Cobra', 'Black-necked Spitting Cobra', "Russell's Viper", 'Gaboon Viper', 'Bushmaster', 'Rattlesnake', 'Saw-scaled Viper', 'Common Death Adder', 'Boomslang'] },
    lizard: { label: 'Lizards', atk: 2, def: 1, members: ['Komodo Dragon', 'Monitor Lizard', 'Gila Monster', 'Iguana', 'Bearded Dragon', 'Chameleon', 'Gecko', 'Leopard Gecko'] },
    turtle: { label: 'Turtles and tortoises', atk: -18, def: 20, members: ['Galapagos Tortoise', 'Leatherback Sea Turtle', 'Alligator Snapping Turtle', 'Snapping Turtle', 'Red-eared Slider', 'Russian Tortoise'] },
    raptor: { label: 'Birds of prey', atk: 5, def: -4, members: ['Harpy Eagle', 'Golden Eagle', 'Bald Eagle', "Steller's Sea Eagle", 'Philippine Eagle', 'Martial Eagle', 'Crowned Eagle', 'Wedge-tailed Eagle', 'Red-tailed Hawk', 'Northern Goshawk', 'Peregrine Falcon', 'Gyrfalcon', 'Osprey', 'Secretary Bird', 'Great Horned Owl', 'Eurasian Eagle-Owl', 'Snowy Owl', 'Barn Owl'] },
    bigbird: { label: 'Large birds', atk: -7, def: -7, members: ['Condor', 'Vulture', 'Bearded Vulture', 'Albatross', 'Pelican', 'Swan', 'Goose', 'Stork', 'Shoebill', 'Flamingo', 'Wild Turkey', 'Peacock', 'Southern Ground Hornbill', 'Emperor Penguin', 'Puffin', 'Kiwi'] },
    ratite: { label: 'Ostrich, cassowary, emu', atk: -2, def: -9, members: ['Ostrich', 'Cassowary', 'Emu'] },
    smallbird: { label: 'Parrots, crows and small birds', atk: -3, def: 0, members: ['Raven', 'Crow', 'Magpie', 'Kea', 'Macaw', 'Hyacinth Macaw', 'Cockatoo', 'African Grey Parrot', 'Yellow-naped Amazon', 'Eclectus Parrot', 'Sun Conure', 'Cockatiel', 'Budgerigar', 'Rosy-faced Lovebird', 'Canary', 'Kookaburra', 'Toucan', 'Hummingbird'] },
    smallprey: { label: 'Rodents, rabbits, bats and gliders', atk: -8, def: -3, members: ['Rabbit', 'Guinea Pig', 'Chinchilla', 'Syrian Hamster', 'Fancy Rat', 'Naked Mole Rat', 'Flying Squirrel', 'Sugar Glider', 'Flying Fox', 'Vampire Bat'] },
    armored: { label: 'Small armoured mammals', atk: -10, def: 25, members: ['Porcupine', 'Pangolin', 'Armadillo', 'Hedgehog'] },
    cephalopod: { label: 'Octopus and squid', atk: 2, def: -6, members: ['Octopus', 'Colossal Squid', 'Giant Squid', 'Humboldt Squid', 'Cuttlefish', 'Blue-Ringed Octopus', 'Dumbo Octopus', 'Vampire Squid', 'Nautilus'] },
    crustacean: { label: 'Crabs, lobsters, mantis shrimp', atk: 2, def: 18, members: ['Coconut Crab', 'King Crab', 'Lobster', 'Japanese Spider Crab', 'Mantis Shrimp'] },
    jelly: { label: 'Jellyfish', atk: 26, def: -8, members: ['Box Jellyfish', "Portuguese Man o' War"] },
    amphibian: { label: 'Amphibians', atk: -6, def: 0, members: ['Bullfrog', 'Poison Dart Frog', 'Red-Eyed Tree Frog', 'Hellbender', 'Salamander', 'Axolotl'] },
    venombug: { label: 'Venomous insects and spiders', atk: 30, def: 4, members: ['Black Widow', 'Brazilian Wandering Spider', 'Sydney Funnel-web Spider', 'Deathstalker Scorpion', 'Bullet Ant', 'Tarantula Hawk', 'Hornet', 'Africanized Honey Bee'] },
    bigbug: { label: 'Big spiders, scorpions and centipedes', atk: 4, def: 6, members: ['Goliath Birdeater', 'Mexican Red-knee Tarantula', 'Huntsman Spider', 'Camel Spider', 'Emperor Scorpion', 'Giant Centipede'] },
    bug: { label: 'Other insects', atk: 4, def: 8, members: ['Army Ant', 'Mosquito', 'Dragonfly', 'Monarch Butterfly', 'Praying Mantis', 'Hercules Beetle', 'Titan Beetle', 'Stag Beetle', 'Bombardier Beetle', 'Ladybug'] }
};

// Individual exceptions: how far this animal sits from its group, and why.
const OWN = {
    // big cats
    'African Lion': { def: 3, why: 'the mane protects the neck' },
    'Bengal Tiger': { atk: 2, why: 'the largest cat, a solitary killer of gaur and buffalo' },
    'Siberian Tiger': { atk: 2, why: 'as the Bengal tiger' },
    Jaguar: { atk: 2, why: 'the strongest bite of any cat for its size' },
    Cougar: { atk: -2, def: -4, why: 'lighter skull and build than the roaring cats' },
    'Clouded Leopard': { atk: -5, def: -4, why: 'a small tree cat, slightly built' },
    'House Cat': { atk: -3, why: 'a domestic cat' },
    'Maine Coon': { atk: -3, why: 'a domestic cat' },
    'Sand Cat': { atk: -3, why: 'hunts gerbils and lizards' },
    'Black-footed Cat': { atk: -3, why: 'hunts mice and small birds' },
    "Pallas's Cat": { atk: -4, why: 'a stocky ambusher of pikas, not an athlete' },
    // bears
    'Polar Bear': { atk: 2, def: 2, why: 'the most carnivorous bear; thick fat and hide' },
    'Black Bear': { atk: -4, def: -3, why: 'shorter claws and less shoulder muscle than the brown bears' },
    'Sun Bear': { atk: -4, why: 'the smallest bear' },
    'Giant Panda': { atk: -6, def: -4, why: 'a bamboo eater with little practice at fighting' },
    // dogs and hyenas
    'Gray Wolf': { atk: 4, def: 2, why: 'the biggest wild dog, with the strongest jaws' },
    'Arctic Wolf': { atk: 3, def: 1, why: 'a wolf' },
    'Maned Wolf': { atk: -6, def: -3, why: 'a lanky fruit and rodent eater' },
    'Red Fox': { atk: -3, why: 'slight; hunts mice and rabbits' },
    'Arctic Fox': { atk: -4, why: 'slight; hunts lemmings' },
    'Fennec Fox': { atk: -5, def: -3, why: 'the smallest fox' },
    Kangal: { atk: 2, def: 2, why: 'bred to face wolves' },
    'Caucasian Shepherd Dog': { atk: 2, def: 4, why: 'bred to face wolves; heavy coat' },
    'Tibetan Mastiff': { def: 3, why: 'heavy coat and build' },
    'American Pit Bull Terrier': { atk: 3, why: 'bred for gripping and holding' },
    Greyhound: { atk: -7, def: -12, why: 'a thin-skinned sprinter' },
    // weasel family and small omnivores
    Wolverine: { def: 4, why: 'thick hide and fur, famously hard to kill' },
    'Honey Badger': { def: 8, why: 'loose skin about 6 mm thick that resists bites and stings' },
    Badger: { def: 4, why: 'thick loose skin' },
    'Sea Otter': { atk: -6, why: 'a shellfish eater' },
    Stoat: { atk: 9, why: 'kills rabbits several times its weight with a bite to the skull' },
    Mongoose: { atk: 6, why: 'kills cobras with a bite to the skull' },
    Ferret: { atk: -6, def: -5, why: 'a small domestic polecat' },
    Aardwolf: { atk: -8, def: -4, why: 'a termite eater with peg teeth' },
    Skunk: { def: 6, why: 'the spray keeps attackers off' },
    Platypus: { atk: 8, why: 'the male has venom spurs' },
    // apes and monkeys
    Gorilla: { atk: 3, def: 5, why: 'by far the strongest ape, heavily built' },
    Bonobo: { atk: -3, def: -4, why: 'more lightly built than the chimpanzee' },
    Baboon: { atk: 5, why: 'canines longer than a leopard\'s' },
    Mandrill: { atk: 5, why: 'canines up to 6 cm' },
    // giants and hoofed animals
    'African Elephant': { def: 3, why: 'the largest land animal; skin up to 3 cm' },
    Hippopotamus: { atk: 4, why: 'a 1.2 m gape with tusks up to 50 cm' },
    'Fighting Bull': { atk: 3, why: 'bred to charge' },
    'Common Eland': { atk: -5, def: -3, why: 'lightly built for its size next to the wild cattle' },
    Yak: { atk: -4, why: 'less practiced at fighting than buffalo or gaur' },
    Moose: { atk: 6, why: 'huge antlers and front kicks that kill wolves' },
    Giraffe: { atk: 10, def: 6, why: 'a kick that can kill a lion; thick hide' },
    Kangaroo: { atk: 4, why: 'clawed kicks that disembowel dogs' },
    Anteater: { atk: 10, why: 'the giant anteater\'s 10 cm claws have killed jaguars' },
    Wombat: { def: 14, why: 'a rump of bone and cartilage it uses as a shield' },
    Beaver: { atk: 5, why: 'incisors that fell trees' },
    Manatee: { atk: -18, why: 'no weapons at all' },
    Alpaca: { atk: -8, def: -4, why: 'a small domestic wool animal' },
    Capybara: { atk: -4, why: 'no weapon beyond its incisors' },
    Wallaby: { atk: -3, why: 'a small kangaroo' },
    'Pygmy Hippopotamus': { atk: -4, why: 'small tusks' },
    // sea mammals
    Walrus: { atk: 3, def: 6, why: 'tusks up to a metre; hide up to 4 cm over thick blubber' },
    'Leopard Seal': { atk: 9, why: 'the apex seal, with a huge gape and long canines' },
    Orca: { atk: 14, def: 4, why: 'the apex predator of the sea: kills great whites and whales' },
    'Beluga Whale': { atk: -6, why: 'small peg teeth, eats fish' },
    Narwhal: { atk: -5, why: 'a suction feeder; the tusk is rarely a weapon' },
    'Humpback Whale': { atk: 10, why: 'drives off orcas with 5 m flippers and tail' },
    // sharks and fish
    'Great White Shark': { atk: 3, why: 'the largest predatory shark alive' },
    Megalodon: { def: 4, why: 'the scale ceiling' },
    'Greenland Shark': { atk: -20, why: 'a sluggish scavenger' },
    'Thresher Shark': { atk: -16, def: -4, why: 'a small mouth; stuns small fish with its tail' },
    'Goblin Shark': { atk: -26, def: -18, why: 'a flabby deep-sea shark' },
    Tuna: { atk: -22, why: 'no weapons' },
    Sawfish: { atk: 8, why: 'the toothed saw' },
    Arapaima: { atk: -10, def: 12, why: 'armoured scales that stop piranha bites' },
    'Goliath Grouper': { atk: -5, why: 'a suction feeder' },
    Piranha: { atk: 5, why: 'razor teeth and a strong bite for its size' },
    Stingray: { atk: -6, why: 'the barb is for defence' },
    Pufferfish: { def: 18, why: 'inflates into a spiny ball; deadly to eat' },
    Stonefish: { def: 18, why: 'venomous spines' },
    Lionfish: { def: 14, why: 'venomous spines' },
    // reptiles
    Gharial: { atk: -20, why: 'a thin snout for catching fish' },
    'Corn Snake': { atk: -4, why: 'a small mouse eater' },
    'Inland Taipan': { atk: 4, why: 'the most toxic snake venom' },
    'Black Mamba': { atk: 4, why: 'fast, repeated strikes with fast-acting venom' },
    Boomslang: { atk: -10, why: 'rear fangs and slow-acting venom' },
    'Komodo Dragon': { atk: 8, why: 'serrated teeth and a venomous bite' },
    Iguana: { atk: -6, why: 'a plant eater' },
    'Bearded Dragon': { atk: -4, why: 'a small pet lizard' },
    'Alligator Snapping Turtle': { atk: 25, why: 'a bite that takes fingers off' },
    'Snapping Turtle': { atk: 25, why: 'a fast, strong bite' },
    'Galapagos Tortoise': { def: 4, why: 'the heaviest shell on land' },
    'Leatherback Sea Turtle': { atk: -6, def: -14, why: 'a leathery skin, not a hard shell' },
    // birds
    Gazelle: { atk: -5, why: 'short horns, built to flee' },
    Impala: { atk: -7, why: 'built to flee' },
    Pronghorn: { atk: -5, why: 'built to flee' },
    'Bighorn Sheep': { atk: 2, why: 'rams hit with about 3,000 N' },
    'Mountain Goat': { atk: 4, why: 'dagger horns that have killed bears' },
    Rabbit: { def: -4, why: 'fragile for its weight' },
    'Barn Owl': { atk: -6, why: 'a mouse hunter' },
    'Emperor Penguin': { atk: -8, why: 'no weapons beyond a beak' },
    Albatross: { atk: -10, def: -6, why: 'a glider that eats squid' },
    Emu: { atk: -6, why: 'weaker kicks than an ostrich or cassowary' },
    Cassowary: { atk: 5, why: 'a 12 cm dagger claw; the most dangerous bird to people' },
    Raven: { atk: -5, why: 'a scavenger' },
    // small mammals with armour
    Pangolin: { def: 5, why: 'overlapping keratin scales that stop a lion\'s bite' },
    Armadillo: { atk: -5, def: -8, why: 'a thin shell; the nine-banded cannot roll up' },
    // invertebrates
    'Blue-Ringed Octopus': { atk: 20, why: 'a bite with tetrodotoxin' },
    Nautilus: { atk: -8, def: 22, why: 'a scavenger inside a shell' },
    'Vampire Squid': { atk: -8, why: 'eats drifting scraps' },
    'Bullet Ant': { atk: 8, why: 'the most painful sting of any insect' },
    'Japanese Spider Crab': { atk: -16, def: -8, why: 'slow, with weak claws for its size' },
    Anglerfish: { atk: -8, def: -4, why: 'a soft-bodied deep-sea ambusher that swallows small prey whole; weak swimming muscles' },
    'Coconut Crab': { atk: 6, def: -8, why: 'the strongest claws of any crab; soft abdomen' },
    'Mantis Shrimp': { atk: 18, why: 'a club strike that breaks shells and glass' },
    'Poison Dart Frog': { def: 25, why: 'skin toxin that kills what eats it' },
    Salamander: { def: 6, why: 'skin toxins' },
    'Praying Mantis': { atk: 10, why: 'spiked forelegs that catch hummingbirds and small lizards' },
    'Stag Beetle': { def: 12, why: 'a hard shell' },
    'Black Widow': { atk: 3, why: 'a strong neurotoxin' },
    'Giant Centipede': { atk: 8, why: 'venom claws that kill mice and bats' },
    'Huntsman Spider': { atk: -5, why: 'mild venom' },
    'Titan Beetle': { def: 6, why: 'one of the largest beetles; hard shell' }
};

const byName = new Map();
for (const [id, group] of Object.entries(GROUPS)) {
    for (const name of group.members) {
        if (byName.has(name)) throw new Error(`${name} is in two groups`);
        byName.set(name, id);
    }
}

function groupOf(name) {
    return byName.get(name) || null;
}

// Expected Attack and Defense for an animal: mass line + group offset + its own exception.
function expected(animal) {
    const id = groupOf(animal.name);
    if (!id || !(animal.weight_kg > 0)) return null;
    const group = GROUPS[id];
    const own = OWN[animal.name] || {};
    const base = baseline(animal.weight_kg, group.atk + (own.atk || 0), group.def + (own.def || 0));
    return { group: id, attack: Math.min(100, base.attack), defense: Math.min(100, base.defense) };
}

module.exports = { TOLERANCE, GROUPS, OWN, baseline, groupOf, expected };
