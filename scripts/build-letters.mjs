// The lists for "Animals that start with N" (astro/src/pages/animals-that-start-with-[letter].astro): for every letter the rarest names with a photo,
// less common and well-known ones, and names by kind (data/letters.json). Run it by hand when the names of Rare Spawn change (data/rare/names):
//   node scripts/build-letters.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ASKS, flat } from '../astro/src/lib/rare.mjs';
import { animals, data, rowsOf, words } from './rare-rows.mjs';

// everyday words for an animal that stands under another letter in our data: "nightingale" is the common nightingale
const PLAIN = 'anole blackbird buzzard blackcap corgi copperhead capercaillie canary chaffinch degu goshawk grackle goldfinch gurnard kiskadee lanternfly lorikeet merganser murre munia nightingale oriole panda panther phoebe pickerel pipistrelle pochard roller redshank sunfish sparrow slider seadragon skylark shelduck skimmer stonechat teal troupial urchin weaver wigeon whimbrel yabby'.split(' ');
const nice = (text) => text.replace(/^./, (first) => first.toUpperCase());
const everyday = new Map();
for (const [word, animal] of words) { const key = word.toLowerCase(); if (PLAIN.includes(key) && !(everyday.get(key)?.[1] >= animal[1])) everyday.set(key, animal); }

const letters = {};
for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
    letters[letter] = rowsOf([...animals.values()].filter(([name]) => flat(name)[0] === letter), ASKS[letter in ASKS ? letter : 'hasx'][2], {
        more: [...everyday].filter(([word]) => word[0] === letter).map(([word, animal]) => [nice(word), ...animal.slice(1)]),
        scientific: letter === 'x' // only X has too few everyday names
    });
}
fs.writeFileSync(path.join(data, 'letters.json'), `${JSON.stringify(letters).replace(/("[a-z]":\{"count")/g, '\n$1')}\n`);
console.log(Object.entries(letters).map(([letter, one]) => `${letter} ${one.known.length}+${one.uncommon.length}+${one.rare.length} photos, ${new Set(Object.values(one.kinds).flat().map(([name]) => name)).size} names`).join('\n'));
