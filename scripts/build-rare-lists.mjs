// The lists for "Animals with stripes", "Rare sharks" and the others (astro/src/lib/rare-lists.mjs) -> data/rare-lists.json. Which animals have stripes
// stands in data/rare/traits. Run it by hand when that or the names of Rare Spawn change:
//   node scripts/build-rare-lists.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ASKS, fits } from '../astro/src/lib/rare.mjs';
import { LISTS } from '../astro/src/lib/rare-lists.mjs';
import { animals, data, rowsOf } from './rare-rows.mjs';
import { breeds } from './rare-names/breeds.mjs';

const lists = {};
for (const { id, ask, hide, cover } of LISTS) {
    const only = ask ? null : new Set(JSON.parse(fs.readFileSync(path.join(data, 'rare', 'traits', `${id}.json`), 'utf8')).names);
    const all = [...animals.values()].filter(([name, , , groups]) => (only ? only.has(name) : fits(ask, name, groups)));
    lists[id] = { ...rowsOf(all.filter(([, , , groups]) => !(hide && groups.includes(hide))), only ? { only } : ASKS[ask][2], { cover }), count: all.length };
    if (id === 'farm') {
        const featured = breeds.slice(0, 60).map(({ name, views }) => [name, animals.get(name)?.[1] ?? views]);
        const featuredNames = new Set(featured.map(([name]) => name));
        for (const [kind, rows] of Object.entries(lists[id].kinds)) {
            lists[id].kinds[kind] = rows.filter(([name]) => !featuredNames.has(name));
        }
        lists[id].kinds.farmBreeds = featured;
        lists[id].count = only.size;
    }
}
fs.writeFileSync(path.join(data, 'rare-lists.json'), `${JSON.stringify(lists).replace(/("\w+":\{"count")/g, '\n$1')}\n`);
console.log(Object.entries(lists).map(([id, one]) => `${id} ${one.count}: ${one.known.length}+${one.uncommon.length}+${one.rare.length} photos, ${new Set(Object.values(one.kinds).flat().map(([name]) => name)).size} names`).join('\n'));
