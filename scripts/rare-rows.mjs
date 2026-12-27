// What one list of animals shows, for "Animals that start with N" (build-letters.mjs) and "Animals with stripes" (build-rare-lists.mjs): photos of
// the rarest ones, of less common and of well-known ones, and names by kind. Everything comes from the names of Rare Spawn (data/rare/names).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bookOf, filesFor, flat, judgeBy, pointsOf } from '../astro/src/lib/rare.mjs';
import { FAMILY, PIG } from './families.mjs';

export const data = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const RARE = 24; // photos of rare ones
const PHOTOS = 12; // and in each of the other two rows
const KNOWN = 16; // names of one kind: the best-known ones
const MOST = 40; // and with rarer ones from all the others
const ALONE = 100; // when there are only one or two kinds: "Rare sharks"
const LEAST = 120; // look-ups a month, or nobody would miss the name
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
    + `Semicossyphus,Benthoctopus,Sepia,Trionychia,Raninoida,Lobodontine seals,Denebola,Cetothere,Megalenhydris,Abyssinian,Hipparionine,Hippocamelus,Arenahippus,Cavallo Romano della Maremma Laziale,Vlaamperd,Arenberg-Nordkirchen,Zygophyseter,Brygmophyseter,Miomastodon,Coandumirim,Blunt-snouted dolphin,Minyobates,Haplophryne,Icadyptes,`
    + `Vicugna,Vampyromorphida,Velifer,Varanus,Vieraella,Vegavis,Xenarthra,Xenungulates,Zona`).split(','));
const SHY = /\b(god|goddess|buddha|demon|devil['’]s|christmas|easter|halloween|satan|satanic|witch|ghost|magic|gay|booby|tits?|cock|ass|shag|dick|nun|virgin|jesus|evil|hell|idol|sorcerer|wizard|voodoo|zombie|mummy|slave|nazi|crappies?|negro|gypsy)\b/i;
// Latin names are what everybody calls a dinosaur, but not its family.
const CLAN = /(idae|inae|ini|oidea|oidei|ischia|poda|formes|morpha|theria|sauria|raptora|dromia|cephalia|phora|saurs?|ales|ptera|tetanurae|avialae|averostra|avetheropoda|coelurosauria)$/;


export const animals = new Map(); // every animal under its own name
export const words = []; // [what people call it, the animal]
for (const file of fs.readdirSync(path.join(data, 'rare', 'names'))) {
    const { animals: some, names } = JSON.parse(fs.readFileSync(path.join(data, 'rare', 'names', file), 'utf8'));
    // Farm breeds have a dedicated list. Keep the letter and board pools stable.
    for (const animal of some) if (!animal[6]?.farm && !animals.has(animal[0])) animals.set(animal[0], animal);
    for (const line of names) {
        const cut = line.lastIndexOf('|'), animal = some[line.slice(cut + 1)];
        if (!animal[6]?.farm) words.push([line.slice(0, cut), animal]);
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
export function judged(rule, name) {
    const files = filesFor(name);
    if (!books.has(files.join())) books.set(files.join(), bookOf(...files.map(read)));
    return judgeBy(rule, name, books.get(files.join()));
}
// "Murex trunculus" is Latin although nobody marked it: its last word ends no other name, and its first one starts no everyday name.
const ends = new Map();
const starts = new Map();
const wordsOf = (name) => flat(name).split(' ');
const everyday = [...animals.values()].filter(([name, , , , latin]) => !latin && name.includes(' ')).map(([name]) => wordsOf(name));
for (const some of everyday) ends.set(some.at(-1), (ends.get(some.at(-1)) || 0) + 1);
for (const some of everyday) if (ends.get(some.at(-1)) > 4) starts.set(some[0], (starts.get(some[0]) || 0) + 1);
const latinPair = (name) => { const [first, last, more] = wordsOf(name); return !!last && !more && !/[-'\u2019]/.test(name) && ends.get(last) < 5 && (starts.get(first) || 0) < 3 && /(us|is|ae|um|a|i|ens|ans|or|ax|as|os|es|on|ix|ex)$/.test(last); };
const row = ([name, looks, photo]) => [name, looks, photo || 0];
// some of them, evenly from the first to the last
const spread = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor(i * (list.length - 1) / (most - 1))]));

// The same exclusions for list pages and Common Spawn, before choosing any photos.
export const printable = ([name, , , groups, latin], scientific = false) => !FAMILY.has(name) && !LEAVE.has(name) && !KIND.test(flat(name)) && !latinPair(name) && !/^Pan-/.test(name) && !GROUP.test(name) && !SHY.test(name) && !PIG.test(name) && !CLAN.test(name)
    && (!latin || groups.includes('D') && !name.includes(' ') || scientific && !name.includes(' '));

// all: the animals of the list. rule: what the game asks for. more: everyday words that count too. scientific: Latin names are fine as well.
// cover: the well-known one that has to be there, for the top of the page.
export function rowsOf(all, rule, { more = [], scientific = false, cover } = {}) {
    const good = all.map((one) => [...one]).filter((one) => one[1] >= LEAST && printable(one, scientific));
    for (const one of more) if (!good.some(([name]) => flat(name) === flat(one[0]))) good.push([...one]);
    // ("North American jaguar" counts like the jaguar there: a second name for a famous animal, so it isn't one of its own here)
    for (const one of good) {
        const { is, looks, photo, points } = judged(rule, one[0]);
        // List examples derive points from views alone. Keep corrected guesses with a
        // different historical score in the answer box, where the game can show it.
        [one[1], one[2]] = is === 'yes' && points === pointsOf(looks) && pointsOf(one[1]) - points < 25 ? [looks, photo] : [0, 0];
    }
    good.sort((a, b) => b[1] - a[1]);
    while (good.length && !good.at(-1)[1]) good.pop();
    // the same animal under a second name shows the same photo, and "nurse sharks" are nurse sharks
    const once = good.filter(([name, , photo], i) => !good.slice(0, i).some(([other, , its]) => (photo && its === photo) || name === `${other}s`));
    const seen = once.filter(([, , photo]) => photo);
    const tier = (from, to) => seen.filter(([, looks]) => pointsOf(looks) >= from && pointsOf(looks) < to);
    const known = tier(0, 30).slice(0, PHOTOS);
    if (cover && !known.some(([name]) => name === cover)) {
        const one = seen.find(([name]) => name === cover);
        if (!one) throw new Error(`no photo of ${cover}. The best-known ones: ${seen.slice(0, 20).map(([name]) => name).join(', ')}`);
        known.splice(PHOTOS - 1, 1, one);
    }
    const byKind = Object.entries(kinds).map(([kind, is]) => [kind, once.filter(([, , , groups]) => is(groups))]).filter(([, list]) => list.length);
    const most = byKind.length < 3 ? ALONE : MOST;
    return {
        count: all.length,
        known: known.map(row),
        uncommon: tier(30, 70).filter((one) => !known.includes(one)).slice(0, PHOTOS).map(row),
        rare: tier(70, 101).slice(-RARE).map(row),
        kinds: Object.fromEntries(byKind.map(([kind, list]) => [kind, [...list.slice(0, KNOWN), ...spread(list.slice(KNOWN), most - KNOWN)].map(([name, looks]) => [name, looks])]))
    };
}
