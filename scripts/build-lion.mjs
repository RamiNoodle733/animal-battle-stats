// The best-known answers to every question of Don't Wake the Lion with their photos, for "nobody said" after a round (data/lion.json). Run it by hand when the
// names of Rare Spawn change (data/rare/names): node scripts/build-lion.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fits } from '../astro/src/lib/rare.mjs';
import { QUESTIONS } from '../astro/src/lib/lion-questions.mjs';

const data = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const MOST = 24;
// A word for a whole family is right in the game and useless as a hint.
const FAMILY = new Set(('Mammal,Bird,Fish,Insect,Reptile,Rodent,Marsupial,Pinniped,Cetacean,Primate,Passerine,Pterosaur,Dinosaur,Artiodactyl,Teleost,Cephalopod,Mustelid,Monotreme,Viverrid,Bird of prey,'
    + 'Ray-finned fish,Squamate,Crustacean,Earless seal,Songbird,Beetle,Arachnid,Even-toed ungulate,Ungulate,Siphonophore,Echinoderm,Nematode,Lagomorph,Megabat,Feathered dinosaur,Old World monkey,New World monkey,'
    + 'Horned owl,Isopod,Venomous snake,Vertebrate,Invertebrate,Bony fish,Cartilaginous fish,Flatfish,Rorqual,Baleen whale,Toothed whale,Sparrowhawk,Terrier,Retriever,Hound,Spaniel,Draft horse,Lepidopteran,Tadpole,'
    + 'Caterpillar,Calf,Foal,Kitten,Puppy,Cattle,Fowl,Junglefowl,Great ape,Ape,Slippery dick,Nigersaurus,Bed bug,Pariah dog,Indian pariah dog,Great tit,Tit,Crocodylia,True bug,Placental mammal,Theropoda,Sauropoda,Dromaeosauridae,Feliform,Cnidarian,'
    + 'Ruminant,Megafauna,Equines,Decapod,Amphipod,Copepod,Cervine,Dasyurid,Paralarva,Nautiloid,Odd-toed ungulate,Auk,Kauaʻi ʻōʻō,Oceanic dolphin,Sponge,Cockchafer,Stallion,Grizzly–polar bear hybrid,Fancy rat,Amoeba,Moggy,Big cat,Aquatic mammal').split(','));
const animals = new Map();
for (const file of fs.readdirSync(path.join(data, 'rare', 'names'))) {
    for (const [name, looks, photo, groups, latin] of JSON.parse(fs.readFileSync(path.join(data, 'rare', 'names', file), 'utf8')).animals) {
        if (!animals.has(name)) animals.set(name, { name, looks, photo, groups, latin });
    }
}
// Pigs are none of our answers (judge() in rare.mjs).
const PIG = /\b(peccary|boar|warthog|hog|swine|babirusa|razorback|javelina|bushpig)\b|(?<!guinea )\bpig\b/i;
const known = [...animals.values()].sort((a, b) => b.looks - a.looks);
// With a photo, as long as there are enough of them.
const shown = (list) => { const seen = list.filter(({ photo }) => photo); return seen.length < 12 ? list : seen; };
const answers = Object.fromEntries(QUESTIONS.map((id) => [id, shown(known
    .filter(({ name, groups, latin }) => (!latin || id === 'dino') && !FAMILY.has(name) && !PIG.test(name) && fits(id, name, groups)))
    .slice(0, MOST).map(({ name, photo }) => [name, photo || 0])]));
fs.writeFileSync(path.join(data, 'lion.json'), `{\n${Object.entries(answers).map(([id, names]) => `    ${JSON.stringify(id)}: ${JSON.stringify(names)}`).join(',\n')}\n}\n`);
