// The lists for "Animals that start with N" (astro/src/pages/animals-that-start-with-[letter].astro): for every letter the best-known names with a photo,
// rarer ones, the rarest, and all of them by kind (data/letters.json). Run it by hand when the names of Rare Spawn change (data/rare/names):
//   node scripts/build-letters.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASKS, bookOf, filesFor, flat, judge, pointsOf } from '../astro/src/lib/rare.mjs';
import { FAMILY, PIG } from './families.mjs';

const data = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const PHOTOS = 12; // in each of the three rows of photos
const MOST = 36; // names of one kind
const LEAST = 120; // look-ups a month, or nobody would miss the name
// everyday words for an animal that stands under another letter in our data: "nightingale" is the common nightingale
const PLAIN = 'anole blackbird buzzard blackcap corgi copperhead capercaillie canary chaffinch degu goshawk grackle goldfinch gurnard kiskadee lanternfly lorikeet merganser murre munia nightingale oriole panda panther phoebe pickerel pipistrelle pochard roller redshank sunfish sparrow slider seadragon skylark shelduck skimmer stonechat teal troupial urchin weaver wigeon whimbrel yabby'.split(' ');
// Whole families, people before people, and names we'd rather not print
const GROUP = /\/|^(new|old) world |^neotropical |^true |\b(hybrids?|dogs|breeds?|cattle breeds?|family|clade|landrace)$|pithecus|anthropus|neanderthal|homini|\bhomo\b/i;
// A word that only says what kind of thing it is: "azhdarchid", "pteropod", "marine fish"
const KIND = /^(?!aphid$|katydid$|squid$|cichlid$|isopod$)[a-z]+(id|oid|opod|ungulate|brate|onate|gote|osis|zoan|morph)$|^pan-|^(marine|freshwater|saltwater|aquatic|deep[- ]sea|demersal|pelagic|oily|forage|tropical|diving|wading|water|game|upland game|winged|toxic|venomous|wild|domestic|farm|flightless|social|eusocial|stinging|biting|parasitic|predatory|bottom|coarse|rough|bait|cleaner|white|whitefish|coral reef) ?(animal|mammal|fish|life|bird|insect|reptile|macroinvertebrate|invertebrate|organism)s?$|\b(mollusc|carnivoran|predator|species (sub)?group|sp nov.*)$|^[a-z] /i;
const LEAVE = new Set((`Bristleworm sting,British finches,Escargot de Quimper,Kting voar,Labyrinth organ,New England neptune,Nine-primaried oscine,Rose bedeguar gall,Venus comb murex,Leaf plate montipora,Apollo,Argus,Funny,Dickcissel,Dracula ant,Anti-tank dog,Pork tapeworm,De Loys's ape,De Loys’s ape,Amphisbaenian,Annelid,American Eskimo Dog,`
    + `Canadian Eskimo Dog,Teddy Roosevelt Terrier,Australaves,Acrochordus,Actinodiscus,Akrav,Bovine,Brontoscorpio,Branchiobdellae,Caniform,Cestode,Chondrophore,`
    + `Carybdea,Chahuis,Chimo,Disymphia,Deinagkistrodon,Dacnonypha,Dogo,Djondjon,Equine,Elasmobranch,Ephebomyrmex,Eucestoda,Eleutherengona,Echinidea,Exaiptasia,`
    + `Entelodont,Freemartin,Gigarcanum,Hybodont,Huaxiapterus,Hydradephaga,Haplogyne,Hofmannophila,Hylotrupes,Haplopelma,Heteroconchia,Hydrachnidia,Haldea,Incirrata,`
    + `Killikaike,Konosirus,Koolakamba,Litoptern,Lampriform,Lophelia,Lutra,Logrunners,Merlangius,Monochamus,Myriapod,Minibeast,Malabathrum,Mare,Nanfengmiju,Najash,`
    + `Oncifelis,Oxyaenodonta,Onychonycteris,Oncomouse,Otophysi,Onchopristis,Ophidiiform,Orthosphynctes,Orsotriaena,Ochrogaster,Octocoral,Oligochaete,Orthocone,`
    + `Opisthobranch,Onchidiacea,Proboscidean,Poultry,Phaethoquornithes,Paracanthurus,Perciform,Polycryptodira,Paranecturus,Phylloxera,Polychaete,Polypodiozoa,`
    + `Pteriida,Pinworm,Queen,Ratite,Rudist,Re'em,Re’em,Rhombifera,Ringipleura,Radiole,Simian,Stygofauna,Symphylan,Shellfish,Siren,Thenus,Tyta,Telescope,Threadworm,`
    + `Vicugna,Vampyromorphida,Velifer,Varanus,Vieraella,Vegavis,Xenarthra,Xenungulates,Zona`).split(','));
const SHY = /\b(god|goddess|buddha|demon|satan|satanic|witch|ghost|magic|gay|booby|tits?|cock|ass|shag|dick|nun|virgin|jesus|evil|hell|idol|sorcerer|wizard|voodoo|zombie|mummy|slave|nazi|crappies?|negro|gypsy)\b/i;
// Latin names are what everybody calls a dinosaur, but not its family.
const CLAN = /(idae|inae|ini|oidea|oidei|ischia|poda|formes|morpha|theria|sauria|raptora|dromia|cephalia|phora|saurs?|ales|ptera|tetanurae|avialae|averostra|avetheropoda|coelurosauria)$/;

const animals = new Map(); // every animal under its own name
const words = new Map(); // and what a plain word stands for
for (const file of fs.readdirSync(path.join(data, 'rare', 'names'))) {
    const { animals: some, names } = JSON.parse(fs.readFileSync(path.join(data, 'rare', 'names', file), 'utf8'));
    for (const animal of some) if (!animals.has(animal[0])) animals.set(animal[0], animal);
    for (const line of names) {
        const cut = line.lastIndexOf('|');
        const word = line.slice(0, cut);
        const animal = some[line.slice(cut + 1)];
        if (PLAIN.includes(word.toLowerCase()) && (!words.has(word.toLowerCase()) || words.get(word.toLowerCase())[1] < animal[1])) words.set(word.toLowerCase(), animal);
    }
}
const kinds = {
    mammals: (g) => g.includes('M') && !/[dCH]/.test(g.replace(/dW|Wd/, '')),
    breeds: (g) => /[CH]/.test(g) || (g.includes('d') && !g.includes('W')),
    birds: (g) => g.includes('v'),
    water: (g) => /[fswSkq]/.test(g),
    reptiles: (g) => /[xAgnzt]/.test(g) && !g.includes('D'),
    insects: (g) => /[ilya]/.test(g),
    dinosaurs: (g) => g.includes('D'),
    others: (g) => g === ''
};
// The game's own word on a name: two animals can share one, and the page says what the game would say.
const books = new Map();
const read = (start) => { const file = path.join(data, 'rare', 'names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] }; };
function judged(letter, name) {
    const files = filesFor(name);
    if (!books.has(files.join())) books.set(files.join(), bookOf(...files.map(read)));
    return judge(ASKS[letter] ? letter : 'hasx', name, books.get(files.join()));
}
// "Murex trunculus" is Latin although nobody marked it: its last word ends no other name, and its first one starts no everyday name.
const ends = new Map();
const starts = new Map();
const wordsOf = (name) => flat(name).split(' ');
const everyday = [...animals.values()].filter(([name, , , , latin]) => !latin && name.includes(' ')).map(([name]) => wordsOf(name));
for (const some of everyday) ends.set(some.at(-1), (ends.get(some.at(-1)) || 0) + 1);
for (const some of everyday) if (ends.get(some.at(-1)) > 4) starts.set(some[0], (starts.get(some[0]) || 0) + 1);
const latinPair = (name) => { const [first, last, more] = wordsOf(name); return !!last && !more && !/[-'\u2019]/.test(name) && ends.get(last) < 5 && (starts.get(first) || 0) < 3 && /(us|is|ae|um|a|i|ens|ans|or|ax|as|os|es|on|ix|ex)$/.test(last); };
const nice = (text) => text.replace(/^./, (first) => first.toUpperCase());
const row = ([name, looks, photo]) => [name, looks, photo || 0];
const letters = {};
for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
    const all = [...animals.values()].filter(([name]) => flat(name)[0] === letter);
    // only X has too few everyday names, so its Latin ones count as well
    const good = all.map((one) => [...one]).filter(([name, looks, , groups, latin]) => looks >= LEAST && !FAMILY.has(name) && !LEAVE.has(name) && !KIND.test(flat(name)) && !latinPair(name) && !/^Pan-/.test(name) && !GROUP.test(name) && !SHY.test(name) && !PIG.test(name) && !CLAN.test(name)
        && (!latin || groups.includes('D') && !name.includes(' ') || letter === 'x' && !name.includes(' ')));
    for (const [word, animal] of words) if (word[0] === letter && !good.some(([name]) => flat(name) === word)) good.push([nice(word), ...animal.slice(1)]);
    // ("North American jaguar" counts like the jaguar there: a second name for a famous animal, so it isn't one of its own here)
    for (const one of good) {
        const { is, looks, photo } = judged(letter, one[0]);
        [one[1], one[2]] = is === 'yes' && pointsOf(one[1]) - pointsOf(looks) < 25 ? [looks, photo] : [0, 0];
    }
    good.sort((a, b) => b[1] - a[1]);
    while (good.length && !good.at(-1)[1]) good.pop();
    // the same animal under a second name shows the same photo, and "nurse sharks" are nurse sharks
    const once = good.filter(([name, , photo], i) => !good.slice(0, i).some(([other, , its]) => (photo && its === photo) || name === `${other}s`));
    const seen = once.filter(([, , photo]) => photo);
    const tier = (from, to) => seen.filter(([, looks]) => pointsOf(looks) >= from && pointsOf(looks) < to);
    letters[letter] = {
        count: all.length,
        known: tier(0, 30).slice(0, PHOTOS).map(row),
        uncommon: tier(30, 70).slice(0, PHOTOS).map(row),
        rare: tier(70, 101).slice(-PHOTOS).map(row),
        kinds: Object.fromEntries(Object.entries(kinds).map(([kind, is]) => [kind, once.filter(([, , , groups]) => is(groups)).slice(0, MOST).map(([name, looks]) => [name, looks])]).filter(([, list]) => list.length))
    };
}
fs.writeFileSync(path.join(data, 'letters.json'), `${JSON.stringify(letters).replace(/("[a-z]":\{"count")/g, '\n$1')}\n`);
console.log(Object.entries(letters).map(([letter, one]) => `${letter} ${one.known.length}+${one.uncommon.length}+${one.rare.length} photos, ${new Set(Object.values(one.kinds).flat().map(([name]) => name)).size} names`).join('\n'));
