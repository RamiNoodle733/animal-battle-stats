// Rare Spawn: a question asks for an animal, you type one, and the fewer people look it up, the more points.
// The page and the server use the same rules. Every name we know lies in data/rare/names/<first two letters>.json, and the ones many people
// look up once more in <first letter>.json, for the spelling: { animals: [[name, look-ups in a month, photo or 0, groups]], names: ["name|animal", …] }.
export const SECONDS = 25;
export const SIZE = 7;
export const KINDS = [
    { id: 'common', from: 0, name: 'Common' },
    { id: 'uncommon', from: 30, name: 'Uncommon' },
    { id: 'rare', from: 50, name: 'Rare' },
    { id: 'epic', from: 70, name: 'Epic' },
    { id: 'legendary', from: 90, name: 'Legendary' }
];
export const kindOf = (points) => KINDS.filter((kind) => points >= kind.from).pop();
// one scale for every question: 50,000 look-ups a month or more are 10 points, 1,000 or fewer are 100
export const pointsOf = (looks) => Math.round(Math.max(10, Math.min(100, 10 + 90 * Math.log(50000 / Math.max(1, looks)) / Math.log(50))));

export const flat = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/['\u2018\u2019\u02bb\u02bc`.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\bgray/g, 'grey').replace(/\bcolou?red\b/g, 'coloured').trim();
const single = (text) => (/(ss|us|is|as|os)$/.test(text) ? text : text.replace(/ies$/, 'y').replace(/(sh|ch|x)es$/, '$1').replace(/wolves$/, 'wolf').replace(/([^s])s$/, '$1'));
export const keyOf = (text) => single(flat(text)).replace(/ /g, '');
// what somebody typed, without "a", "the" or "my" in front
export const clean = (typed) => typed.replace(/^\s*(an?|the|my)\s+(?=\S)/i, '').trim()
    .replace(/ \((?:american |french |uk |beef )?(cattle|sheep|goat|chicken|duck|goose|turkey|rabbit|donkey|pigeon|buffalo)(?: breed)?\)$/i, ' $1');
// the files somebody's word needs: ["m", "ma"]
export const filesFor = (typed) => filesForKey(keyOf(clean(typed)));
export function filesForKey(key) {
    if (!key) return [];
    const one = /[a-z]/.test(key[0]) ? key[0] : '0';
    return one === '0' || key.length < 2 ? [one] : [one, key.slice(0, 2).replace(/[^a-z]/g, '0')];
}

// Words we look for inside a name. Hidden ones count too (there's a bat in a wombat): when in doubt, take it.
const list = (words) => words.trim().split(/\s+/);
const inside = (words) => { const any = new RegExp(`(${words.join('|')})`); return (text) => any.test(text.replace(/ /g, '')); };
const JOBS = list(`king queen emperor empress prince duke monarch viceroy regent sultan baron count earl knight lord secretary soldier sergeant captain admiral general colonel major corporal commander
    hermit nurse doctor surgeon carpenter mason potter miller weaver tailor butcher baker cook chef fisher fisherman hunter huntsman archer pilot sailor skipper diver monk cardinal friar bishop priest parson miner digger assassin harvester reaper
    clown jester juggler acrobat gladiator matador barber cleaner guide shoemaker fiddler drummer trumpeter piper singer dancer robber bandit pirate sexton undertaker police farmer gardener driver leafcutter cutter guard sentinel
    ranger scout warden keeper shepherd herder cowboy gaucho jockey boxer wrestler fighter fighting warrior musketeer grenadier bombardier fusilier lancer lawyer judge spinner painter sculptor engraver printer engineer builder smith sawyer
    cooper tanner brewer butler banker porter carrier messenger postman herald hawker merchant worker runner actor teacher tutor student professor president governor maid model coach`);
const FOOD = list(`honey butter coconut banana lemon lime strawberry cookie pepper sugar milk corn rice nut olive fig mango cinnamon chocolate salt almond apple bean berry cherry pumpkin potato tomato bread egg cheese peach plum grape orange
    acorn pea meat steak ham candy cake pie pudding toffee caramel vanilla mustard ginger onion garlic cabbage carrot lettuce cucumber mushroom noodle jelly oat wheat candy pizza barley melon papaya kiwi cauliflower broccoli spinach soup sauce cocoa coffee
    tea biscuit cream jam yam bun chip burger taco pasta macaroni spaghetti sausage seed syrup pear beet toast waffle muffin pickle radish turnip celery squash gourd avocado guava lychee apricot quince currant raisin curry stew custard fudge
    mint basil sage parsley saffron chili fruit`);
// also food, but animals first: they count, and never stand among the examples
const MEAT = list('fisheagle fishowl crab shrimp prawn salmon tuna trout sardine mackerel herring anchovy cod oyster clam mussel lobster squid chicken turkey duck lamb beef');
const COLOURS = list(`red blue black white green yellow gold silver grey brown pink purple orange scarlet crimson violet emerald turquoise ivory bronze copper indigo maroon rose rosy ruby amber beige cream blond auburn azure lilac lavender olive teal aqua
    rust rusty rufous ruddy carmine vermillion hazel mahogany jade charcoal magenta cyan khaki flame gilded golden blonde ginger cinnamon chestnut chocolate buff fulvous tawny sooty ashy ebony sable sapphire cobalt cerulean coral salmon peach apricot plum burgundy vermilion ochre sandy pearl brass fawn mauve lemon slate slaty dusky snowy`);
const BEASTS = list(`elephant leopard tiger lion spider kangaroo bull zebra wolf whale cat dog cow horse cattle bear crab ant sheep fox deer rat mouse monkey rabbit hare snake frog toad eagle hawk owl parrot crocodile alligator squirrel antelope camel giraffe
    hyena jackal turtle tortoise lizard bee duck goose swan raven crow falcon rhino shrimp oyster fish bat hen chicken goat donkey mole shark hedgehog badger otter weasel beaver raccoon panda koala fly moth wasp worm snail slug pigeon dove cuckoo
    peacock turkey buffalo bison ox ram calf puppy kitten newt viper cobra python scorpion mosquito flea louse beetle roach cricket hopper locust eel ray salmon trout perch pike cod carp squid octopus lobster mussel clam gull tern sparrow finch lark thrush
    wren swallow swift stork heron crane ibis pelican penguin ostrich emu vulture condor kite buzzard pecker toucan gecko iguana monitor caiman seal dolphin porpoise walrus sloth lemur ape gorilla baboon mule pony foal lamb cub mite tick midge gnat bug bird
    dragon mantis cicada hornet ferret mink stoat marten mongoose civet genet possum wombat quail partridge grouse pheasant rail coot swine boa asp adder tuna sole ling elk moose yak gnu doe stag hart buck roe cock drake gander`);
const BODY = list(`head stinger proboscis gizzard nose snout tail ear beak bill foot feet finger toe eye tooth teeth neck leg belly bellied back wing horn antler lip tongue throat breast chest cheek crown mane fin hand arm shoulder hip knee heart skin hair beard whisker claw paw hoof
    bone rib face chin brow skull thigh mouth gum heel jaw spine spiny elbow thumb shin nail lung liver rump crest feather tusk trunk fur shell scale scaly quill plume wattle flipper tentacle lash hump mustache moustache stomach muscle nostril knuckle`);
const PLACES = list(`african american antarctic arctic asian asiatic atlantic pacific australian european indian chinese japanese siberian bengal sumatra java borne malay burm tibet himalaya persian arabian egypt ethiopia abyssinian tasmania zealand guinea
    mexic california florida texas virginia carolina canad alaska hawaii cuba jamaica puerto rican brazil argentin chile peru andean amazon galapagos patagoni caribbean mediterranean iberian spanish portuguese french german italian greek turkish russia polish
    hungarian danish norwegian swedish finnish iceland greenland scottish irish english british welsh cornish yorkshire siamese thai vietnam philippine indonesia korea mongolia manchurian nepal kashmir ceylon lanka madagascar malagasy seychelles mauritius cape
    congo sahar namib kalahari nile zanzibar barbary caspian baltic komodo kodiak labrador newfoundland chihuahua dalmatian rottweiler peking havan maltese bern airedale angora bali timor louisiana mississippi ohio oregon kansas tennessee kentucky georgia
    alabama ganges yangtze amur ussuri formosan taiwan sulawesi queensland sydney`);
const SIZES = list('giant great big large lesser least little small dwarf pygmy pigmy tiny mini miniature toy goliath jumbo mega long short tall');
const NUMBERS = list('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen seventeen twenty hundred thousand double');
const CLOTHES = list('ring crown hood collar cap belt boot mask bonnet spectacle sock shoe coat scarf shawl veil apron helmet vest mitten glove ribbon button necklace jacket stocking trouser slipper mantle cloak turban robe hat tie');
const TOOLS = list('hammer saw sword nail needle spear axe shovel razor arrow knife scissor pin fork spoon lance dagger hatchet sickle file anchor chisel hook cutlass archer bow gun pistol drill whip trigger cannon net rope blade torpedo');
const SKY = list('sun moon star cloud snow rain thunder storm lightning frost ice wind sky hail fog');
const WATER = list('sea river lake ocean water marsh swamp pond bay reef creek stream brook lagoon');
const PLANTS = list(`tree oak pine rose lily grass leaf reed moss palm maple willow birch cactus clover thistle ivy bamboo flower bush wood corn wheat rice cabbage potato tomato apple cherry berry bean pea nut olive fig mango coconut banana lemon lime orange peach plum
    grape melon papaya pumpkin mushroom acorn cotton tobacco milkweed nettle heather juniper cedar spruce fir aspen poplar elm ash hazel lotus orchid sunflower tulip violet cane barley oat pepper ginger mint sage`);
// places that count and never stand among the examples
const PLACES_TOO = list(`boston shetland adelie maine pyrenean manx canary turkey savannah rhodesian bernese swiss dutch belgian belgium austrian moroccan balinese somali sahara catalina sicilian cretan bahama bermuda falkland norfolk suffolk staffordshire devon
    sussex dorset aberdeen lakeland holstein jersey guernsey friesian frisian brittany norman limousin hereford ayrshire galloway leicester lincoln rhode delaware maryland wyoming utah arizona nevada colorado montana dakota minnesota michigan
    baltimore quebec ontario vancouver chesapeake andalusian catalan basque bavarian saxon bohemian czech croatian serbian bulgarian romanian ukrainian tonkin cambodian bornean palawan papua fiji samoan tonga tahiti hokkaido okinawa ryukyu
    dane akita shikoku hainan sichuan yunnan gobi caucasian caucasus anatolian syrian lebanese palestine jordan afghan pakistan bhutan punjab cameroon nigeria ghana senegal gambia sudan kenya uganda tanzania zambia angola zimbabwe transvaal comoro
    socotra sinai nubian libyan tunisia algeria azores madeira gibraltar corsica corsican sardinian balearic britain britannic oriental`);
// "Named after a person" without the ’s: a Humboldt squid, a Jack Russell
const PEOPLE = /(^| )(humboldt|dall|russell|king charles|dobermann?|st bernard|saint bernard|adelie|gordon setter|boykin|plott|morgan|queen alexandra|charles|darwin|steller|przewalski|thomson|grevy|gouldian)s?( |$)/;
// for the examples (test/rare-spawn.test.js reads them too)
export const LISTS = { job: JOBS, food: FOOD, colour: COLOURS, beast: BEASTS, body: BODY, place: PLACES, size: SIZES, number: NUMBERS, clothes: CLOTHES, tool: TOOLS, sky: SKY, water: WATER, plant: PLANTS };
const beast = inside(BEASTS);
const colour = inside(COLOURS);
const letters = (text) => text.replace(/ /g, '');
// Groups are one letter each in the data.
export const GROUPS = {
    cat: 'c', dog: 'd', shark: 's', bear: 'b', whale: 'w', snake: 'n', owl: 'o', fish: 'f', bird: 'v', frog: 'g', spider: 'a', duck: 'u', deer: 'e', bat: 'h', crab: 'k', dino: 'D', squid: 'q', butterfly: 'l', bee: 'y', insect: 'i',
    marsupial: 'm', seal: 'S', parrot: 'p', rodent: 'r', penguin: 'P', lizard: 'z', turtle: 't', raptor: 'R', horse: 'H', catbreed: 'C', mammal: 'M', reptile: 'x', amphibian: 'A', wolf: 'W'
};
const group = (id, ...ends) => ({ group: GROUPS[id], ends });
const word = (words, more = []) => ({ word: inside(words), loose: inside([...words, ...more]) });
// what stands big on the screen, what it says to a real animal that doesn't fit, and who fits
export const ASKS = {
    // kinds of animals
    cat: ['A cat, wild or tame', 'That’s no cat.', group('cat', 'cat')],
    dog: ['A dog breed', 'That’s no dog breed.', group('dog', 'dog', 'terrier', 'hound', 'spaniel', 'shepherd', 'retriever')],
    shark: ['A shark', 'That’s no shark.', group('shark', 'shark')],
    bear: ['A bear', 'That’s no bear.', group('bear', 'bear')],
    whale: ['A whale or a dolphin', 'That’s no whale and no dolphin.', group('whale', 'whale', 'dolphin', 'porpoise')],
    snake: ['A snake', 'That’s no snake.', group('snake', 'snake', 'python', 'viper', 'cobra')],
    owl: ['An owl', 'That’s no owl.', group('owl', 'owl')],
    frog: ['A frog or a toad', 'That’s no frog and no toad.', group('frog', 'frog', 'toad')],
    spider: ['A spider', 'That’s no spider.', group('spider', 'spider')],
    duck: ['A duck, a goose or a swan', 'That’s no duck, goose or swan.', group('duck', 'duck', 'goose', 'swan')],
    deer: ['A deer', 'That’s no deer.', group('deer', 'deer')],
    bat: ['A bat', 'That’s no bat.', group('bat', 'bat')],
    crab: ['A crab, a shrimp or a lobster', 'That’s no crab, shrimp or lobster.', group('crab', 'crab', 'shrimp', 'lobster')],
    dino: ['A dinosaur', 'That’s no dinosaur.', group('dino', 'saurus')],
    squid: ['An octopus or a squid', 'That’s no octopus and no squid.', group('squid', 'octopus', 'squid')],
    butterfly: ['A butterfly or a moth', 'That’s no butterfly and no moth.', group('butterfly', 'butterfly', 'moth')],
    bee: ['An ant, a bee or a wasp', 'That’s no ant, bee or wasp.', group('bee', 'ant', 'bee', 'wasp')],
    insect: ['An insect', 'That’s no insect.', group('insect', 'beetle', 'fly', 'moth')],
    marsupial: ['A marsupial, like a kangaroo', 'That’s no marsupial.', group('marsupial', 'kangaroo', 'wallaby', 'possum')],
    seal: ['A seal, a sea lion or a walrus', 'That’s no seal, sea lion or walrus.', group('seal', 'seal', 'sealion')],
    parrot: ['A parrot', 'That’s no parrot.', group('parrot', 'parrot', 'macaw', 'cockatoo')],
    rodent: ['A rodent', 'That’s no rodent.', group('rodent', 'rat', 'mouse', 'squirrel')],
    penguin: ['A penguin', 'That’s no penguin.', group('penguin', 'penguin')],
    lizard: ['A lizard', 'That’s no lizard.', group('lizard', 'lizard', 'gecko')],
    turtle: ['A turtle or a tortoise', 'That’s no turtle and no tortoise.', group('turtle', 'turtle', 'tortoise')],
    raptor: ['An eagle, a hawk or a falcon', 'That’s no eagle, hawk or falcon.', group('raptor', 'eagle', 'hawk', 'falcon')],
    horse: ['A horse breed', 'That’s no horse breed.', group('horse', 'horse', 'pony')],
    catbreed: ['A cat breed', 'That’s no cat breed.', group('catbreed', 'cat')],
    wolf: ['A wolf, a fox or a wild dog', 'That’s no wolf, fox or wild dog.', group('wolf', 'wolf', 'fox')],
    anybird: ['A bird', 'That’s no bird.', group('bird', 'bird')],
    anyfish: ['A fish', 'That’s no fish.', group('fish', 'fish')],
    mammal: ['A mammal', 'That’s no mammal.', group('mammal')],
    reptile: ['A reptile', 'That’s no reptile.', group('reptile', 'snake', 'lizard', 'turtle')],
    amphibian: ['A frog, a newt or a salamander', 'That’s no frog, newt or salamander.', group('amphibian', 'frog', 'toad', 'salamander', 'newt')],
    // something in the name
    job: ['A job in its name', 'There’s no job in that name.', word(JOBS, ['fishing', 'hunting', 'mining', 'army', 'boatswain', 'forester', 'agent', 'racer', 'catcher', 'retriever', 'pointer', 'setter'])],
    food: ['A food in its name', 'There’s no food in that name.', word(FOOD, MEAT)],
    colour: ['A color in its name', 'There’s no color in that name.', { word: (text) => colour(text) || /(^| )tan |tan$/.test(text) }],
    body: ['A body part in its name', 'There’s no body part in that name.', word(BODY, ['sting', 'palm'])],
    // "tiger" alone is no answer, there has to be another animal in it
    beast: ['Another animal in its name', 'There’s no other animal in that name.', { word: (text) => !BEASTS.includes(text) && beast(text) || BEASTS.some((other) => other !== text && text.includes(other)) }],
    place: ['A place in its name', 'There’s no place in that name.', word(PLACES, PLACES_TOO)],
    size: ['A size in its name', 'There’s no size in that name.', word(SIZES, ['colossal', 'huge', 'titan', 'broad', 'narrow', 'wide', 'slender', 'thick', 'stout'])],
    direction: ['North, south, east or west in its name', 'No direction in that name.', word(['north', 'south', 'east', 'west'])],
    number: ['A number in its name', 'There’s no number in that name.', word(NUMBERS, ['centi', 'milli'])],
    clothes: ['Something you wear in its name', 'There’s nothing to wear in that name.', word(CLOTHES, ['chinstrap', 'shawl', 'garter', 'skirt', 'bridle', 'armor', 'armour', 'boa'])],
    tool: ['A tool or a weapon in its name', 'There’s no tool in that name.', word(TOOLS, ['dart', 'wedge', 'chain', 'wire', 'saber', 'sabre', 'bullet', 'paddle', 'pike', 'compass', 'screw', 'trapdoor', 'trapjaw', 'ax'])],
    sky: ['Weather or the sky in its name', 'There’s no weather in that name.', word(SKY, ['luna', 'lunar', 'solar', 'comet', 'aurora', 'blizzard', 'cyclone', 'hurricane'])],
    water: ['A sea, a river or a lake in its name', 'There’s no water in that name.', word(WATER, ['atlantic', 'pacific', 'mediterranean', 'caribbean', 'arctic', 'baltic', 'caspian', 'adriatic', 'aegean', 'baikal', 'nile', 'amazon', 'ganges', 'mekong', 'yangtze', 'mississippi', 'congo', 'orinoco', 'chesapeake', 'pool', 'tidal'])],
    plant: ['A plant in its name', 'There’s no plant in that name.', word(PLANTS, ['vine', 'oleander', 'bramble', 'thorn', 'thorny', 'weedy', 'seaweed', 'kelp', 'fern', 'cypress', 'eucalyptus', 'jasmine', 'daisy', 'poppy', 'lavender', 'saffron', 'marigold', 'primrose', 'buttercup', 'magnolia', 'larch', 'hemlock', 'chestnut', 'hickory', 'beech', 'walnut', 'almond', 'sedge', 'strawberry', 'garlic', 'onion', 'cucumber', 'carrot', 'lettuce'])],
    named: ['Named after a person', 'That one isn’t named after a person.', { word: (text, raw) => /['\u2018\u2019]s /.test(raw) || PEOPLE.test(text) }],
    // the letters of the name
    fish: ['Ends in “fish”', 'That doesn’t end in “fish”.', { word: (text) => /.fish$/.test(text), also: 'fish' }],
    bird: ['Ends in “bird”', 'That doesn’t end in “bird”.', { word: (text) => /.bird$/.test(text), also: 'bird' }],
    four: ['Exactly four letters', 'That’s not four letters.', { word: (text) => letters(text).length === 4 }],
    five: ['Exactly five letters', 'That’s not five letters.', { word: (text) => letters(text).length === 5 }],
    long: ['One word, ten letters or more', 'That’s not one word with ten letters.', { word: (text) => /^[a-z]{10,}$/.test(text) }],
    double: ['Two of the same letter in a row', 'No letter twice in a row there.', { word: (text) => /([a-z])\1/.test(text) }],
    same: ['Starts and ends with the same letter', 'That doesn’t start and end the same.', { word: (text) => text.length > 1 && text[0] === text.at(-1) }],
    hasz: ['A Z in its name', 'There’s no Z in that name.', { word: (text) => text.includes('z') }],
    hasx: ['An X in its name', 'There’s no X in that name.', { word: (text) => text.includes('x') }],
    hasq: ['A Q in its name', 'There’s no Q in that name.', { word: (text) => text.includes('q') }]
};
for (const letter of 'abcdefghijklmnopqrstuvwyz') ASKS[letter] = [`Starts with ${letter.toUpperCase()}`, `That doesn’t start with ${letter.toUpperCase()}.`, { word: (text) => text[0] === letter }];
const LINES = {
    common: ['bro really said {name}.', 'ok, that one was free.', '{name}. bold.'],
    uncommon: ['ok, not bad.', 'fine, that counts.', 'getting warmer.'],
    rare: ['wait, who knows that.', 'ok, that was a good one.', 'somebody paid attention.'],
    epic: ['zookeeper behavior.', 'who just knows that.', 'ok, calm down.'],
    legendary: ['how do you even know that.', 'nobody was ready for that.', 'ok, you win the zoo.']
};
export const lineFor = (kind, name, turn) => LINES[kind][turn % LINES[kind].length].replace('{name}', name.toLowerCase());
export const verdict = (total) => ['you looked at the zoo map once.', 'you’ve been to one zoo.', 'you watch animal videos at 3am.', 'ok, who let the zookeeper in.', 'you’re banned from every animal quiz.'][Math.min(4, Math.floor(total / 140))];

// how many slips there are between two words: a wrong, missing, extra or swapped letter
export function slips(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        let best = Infinity;
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            best = Math.min(best, d[i][j]);
        }
        if (best > most) return most + 1;
    }
    return d[a.length][b.length];
}
// the names of one or more files, ready to be looked up; a name can belong to several animals
export function bookOf(...files) {
    const book = new Map();
    book.requiresKind = new Set(files.flatMap(file => file.requiresKind || []));
    for (const { animals, names } of files) for (const line of names) {
        const cut = line.lastIndexOf('|');
        const text = line.slice(0, cut);
        const animal = animals[line.slice(cut + 1)];
        const key = keyOf(text);
        const had = book.get(key);
        if (!had) book.set(key, [{ text, animal }]);
        else if (!had.some((one) => one.animal[0] === animal[0])) had.push({ text, animal });
    }
    return book;
}
const nice = (text) => text.replace(/^./, (first) => first.toUpperCase());
// does an animal answer a question under this name?
// (only: a list of animals by their own names, for pages like "Animals with stripes")
// (a horse breed only says that it is one, and an Arabian horse is a mammal all the same)
export const belongs = (groups, group) => groups.includes(group) || (group === 'M' && groups.includes('H'));
const right = (rule, name, groups) => (rule.only ? rule.only.has(name) : rule.group ? belongs(groups, rule.group) : (rule.loose || rule.word)(flat(name), name));
// good enough to be one of our examples
export const fits = (id, name, groups) => { const rule = ASKS[id][2]; return rule.group ? belongs(groups, rule.group) : rule.word(flat(name), name); };
// The animal, under the name that fits: its own one, or the one that was typed. One that we only know by its Latin name goes by what somebody
// typed for it: "monkfish", not "Squatina squatina".
// as: a plain word counts like the best-known animal it stands for, "robin" like the European robin.
const reviewed = new Set(['place', 'colour', 'food', 'named', 'job', 'body']);
// These breeds already have published entries, including their original photos.
const farmWords = new Map([
    ['Spanish Fighting Bull', 'place job'], ['Dexter cattle', 'named'], ['Pygmy goat', ''],
    ['Emden goose', 'place'], ['Chinese goose', 'place'], ['Cayuga duck', 'place food'],
    ['Sebastopol goose', 'place'], ['Toulouse goose', 'place'], ['Rouen duck', 'place food'],
    ['Aylesbury duck', 'place food'], ['Roman goose', 'place'], ['Faroese goose', 'place'],
    ['Blekinge duck', 'place food'], ['Orpington duck', 'place food'], ['Saanen', 'place'],
    ['Pomeranian goose', 'place'], ['Pomeranian duck', 'place food'], ['Ancona duck', 'place food'],
    ['Duclair duck', 'place food'], ['Alabio duck', 'place food'], ['Tudanca cattle', 'place'],
    ['Twente goose', 'place'], ['Scania goose', 'place'], ['Domestic Muscovy duck', 'place food']
]);
function fit(rule, { text, animal: [name, looks, photo, groups, latin, as, extra] }) {
    // A substring of a breed or a typed alias isn't a fact about its shown name.
    // For example, the "ear" in "Pearl" isn't a body part.
    const id = questionOf.get(rule);
    if (reviewed.has(id)) {
        const words = extra?.questions ?? farmWords.get(name);
        if (words !== undefined) return words.split(' ').includes(id) && { name, looks, photo, points: pointsOf(looks) };
    }
    const own = right(rule, name, groups);
    const typed = rule.only ? own && latin : (own ? latin : !rule.group) && right(rule, text, groups);
    const shown = typed ? nice(text) : own ? name : null;
    return shown && { name: shown, looks, photo, points: pointsOf(looks), ...(as && { as }) };
}
// "crow" is the crow, also when an old name for the rooster is the same word
const best = (rule, found, key) => (found || []).map((one) => fit(rule, one)).filter(Boolean).sort((a, b) => (keyOf(b.name) === key) - (keyOf(a.name) === key) || b.looks - a.looks)[0];
// the group a word at the end of a name stands for
const WORD = Object.fromEntries(Object.entries({ cat: 'c', dog: 'd', shark: 's', bear: 'b', whale: 'w', dolphin: 'w', snake: 'n', owl: 'o', fish: 'f', bird: 'v', frog: 'g', toad: 'g', spider: 'a', duck: 'u', goose: 'u', deer: 'e', bat: 'h', crab: 'k', shrimp: 'k', dinosaur: 'D', squid: 'q', octopus: 'q', butterfly: 'l', moth: 'l', bee: 'y', ant: 'y', wasp: 'y', bug: 'i', insect: 'i', beetle: 'i', seal: 'S', parrot: 'p', rat: 'r', mouse: 'r', squirrel: 'r', penguin: 'P', lizard: 'z', turtle: 't', tortoise: 't', eagle: 'R', hawk: 'R', horse: 'H', pony: 'H', monkey: 'M', wolf: 'W', fox: 'W' }));
// words that start many names and are no animal alone
const PLAIN = new Set([...JOBS, ...FOOD, ...COLOURS, ...BODY, ...PLACES, ...SIZES, ...NUMBERS, ...CLOTHES, ...TOOLS, ...SKY, ...WATER, ...PLANTS, ...list('common wild domestic house garden forest desert mountain northern southern eastern western north south east west european american african asian indian australian royal noble spotted striped banded marbled painted flying jumping laughing screaming golden')]);
const TAILS = [...BEASTS].filter((word) => word.length > 2).sort((a, b) => b.length - a.length);
// two words that sound the same: "dolfin", "racoon", "elefant"
const soft = (key) => key.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
const PIG = /(^| )(pigs?|piglets?|boars?|hogs?|swine|sows?|warthogs?|peccar(y|ies)|babirusas?|razorbacks?|bushpigs?|javelinas?|sus|suidae|tayassuidae|porcula|pecari|tayassu|dicotyles|catagonus|platygonus|mylohyus|babyrousa|(phaco|hylo|(ecto)?potamo|kubano|metridio|kolpo|meso|omo|celebo|brasilio|noto|nyanza)choerus)( |$)/;
// some animals have a pig in the name and are none
const NO_PIG = /badger|nosed|guinea|deer|fish|frog|snake|turtle|bat( |$)|sucker|ground hog|hedge hog/;

// everyone knows these, and they are no animals
const THING = /^(hot ?dogs?|corn ?dogs?|(teddy|gummy|care|yogi|build a) ?bears?|(loan|card|pool|baby) ?sharks?|rubber duck(y|ie)?|computer mouse|hello kitty|unicorns?|dragons?|mermaids?|werewol(f|ves)|phoenix|bigfoot|yeti|loch ness monster|nessie|godzilla|king kong|pokemon|pikachu|spongebob|firefox|jaguar car|thunder ?birds? are go)$/;
const HUMAN = /^(humans?|people|persons?|man|men|me|myself|homo sapiens)$/;

// The verdict on what somebody typed: { is: 'yes', name, looks, photo, points, as }, 'no' (a real animal that doesn't fit), 'pig', 'human' or 'unknown'.
const questionOf = new Map(Object.entries(ASKS).map(([id, ask]) => [ask[2], id]));
export const judge = (id, typed, book) => judgeBy(ASKS[id][2], typed, book);
// The same for a rule of its own: judgeBy({ only: new Set(['Okapi', 'Numbat']) }, 'okapi', book).
export function judgeBy(rule, typed, book) {
    const said = flat(clean(typed));
    const key = keyOf(said);
    if (key.length < 2) return { is: 'unknown' };
    if (HUMAN.test(said)) return { is: 'human' };
    if (THING.test(said)) return { is: 'unknown' };
    if (PIG.test(said) && !NO_PIG.test(said)) return { is: 'pig' };
    const yes = (found) => found && { is: 'yes', ...found };
    // The bare words already have other meanings (two horses and a dog).
    // Keep those answers and their scores on the original questions.
    let known = book.get(key);
    if ((key === 'charolais' || key === 'limousin') && (rule.group === 'M' || rule.only?.has('Cattle'))) known = book.get(key + 'cattle') || known;
    if (said === 'silkies' && (rule.group === 'v' || rule.only?.has('Silkie'))) known = book.get('silkie') || known;
    if (!known && book.requiresKind?.has(key) && (!rule.group || ['M', 'v', 'u'].includes(rule.group))) return { is: 'unknown' };
    const one = single(said);
    const exact = known && [...known, ...known.flatMap(({ animal }) => [{ text: one, animal }, { text: said, animal }])];
    const first = best(rule, exact, key);
    if (first) {
        const id = questionOf.get(rule);
        // A corrected spelling guess keeps the published score for that question
        // and spelling alone. Looks and photo always describe the real animal.
        for (const { animal } of known) {
            const extra = animal[6];
            if (!extra || !id || animal[1] !== first.looks) continue;
            if (extra.shown && animal[0] === first.name) first.name = extra.shown;
            if (extra[id]?.[said]) first.points = extra[id][said];
        }
        return yes(first);
    }
    // "goblin" for a shark, "barn" for an owl. A real animal stays that animal, unless the longer name starts with it: "tiger" is a tiger shark.
    for (const end of rule.ends || []) {
        const found = best(rule, book.get(key + end));
        if (found && (!exact || keyOf(found.name).startsWith(key))) return yes(found);
    }
    // "koi fish", "myna bird", "yorkie dog": the word at the end only says what it is
    const [, front, kind] = /^(.+) (\w+)$/.exec(said) || [];
    if (front && WORD[kind]) {
        const own = (book.get(keyOf(front)) || []).filter(({ animal }) => animal[3].includes(WORD[kind]));
        const found = best(rule, own) || (own.length && best(rule, own.map(({ animal }) => ({ text: said, animal }))));
        if (found) return yes(found);
    }
    if (exact) return { is: 'no' };
    if (key.length < 5) return { is: 'unknown' };
    // "great white", "humpback": the start of a name, as long as it isn't just a color or a job
    if (!PLAIN.has(said)) {
        const longer = [];
        for (const found of book.values()) for (const one of found) if (!one.animal[6]?.farm && one.text.length > said.length && flat(one.text).startsWith(`${said} `)) longer.push(one);
        const found = best(rule, longer.filter(({ text }) => flat(text).split(' ').length === said.split(' ').length + 1));
        if (found) return yes(found);
    }
    // A slip of the finger: the nearest name counts. If that is a real animal that doesn't fit, it stays that animal, and a "white shark" never
    // becomes a white stork: the animal at the end of the name has to be there too.
    const end = TAILS.find((word) => key.endsWith(word) && key.length > word.length && (word.length > 3 || said.endsWith(` ${word}`)));
    const sound = soft(key);
    let near = null;
    let real = 9;
    for (const [name, found] of book) {
        // "loan shark" has four letters of its own, so one slip at most
        const long = end ? key.length - end.length + 2 : Math.max(key.length, name.length);
        const most = long >= 13 ? 3 : long >= 9 ? 2 : long >= 5 ? 1 : 0;
        if (Math.abs(name.length - key.length) > 9 || (end && !name.endsWith(end))) continue;
        const start = (rule.ends || []).find((word) => name.endsWith(word) && name.length > word.length + 4);
        // the same name without its ending: "pomeranain" for a dog
        const few = key.length >= 9 ? 2 : 1;
        const bare = start && key.length > 5 ? slips(key, name.slice(0, -start.length), few) : 9;
        const far = soft(name) === sound ? 1 : Math.min(slips(key, name, most), bare > few ? 9 : bare);
        if (far > most) continue;
        real = Math.min(real, far);
        if (near && far > near.far) continue;
        const right = best(rule, found);
        if (right && (!near || far < near.far || right.looks > near.right.looks)) near = { far, right, name };
    }
    return near && near.far <= real ? { ...yes(near.right), slip: { of: near.name, far: near.far } } : { is: 'unknown' };
}
// Whether a word is an animal at all, for the games that only have some of them: its name, or nothing.
export function realName(typed, book) {
    const said = flat(clean(typed));
    if (PIG.test(said) && !NO_PIG.test(said)) return nice(said);
    const [found] = book.get(keyOf(said)) || [];
    return found ? nice(found.text) : '';
}
// The one name that people type into every question of every game like this
export const james = (id, typed, book) => (/^\W*james\W*$/i.test(typed) ? `james won’t save you here.${judge(id, 'James’s flamingo', book).is === 'yes' ? ' there is a James’s flamingo, though.' : ''}` : '');
