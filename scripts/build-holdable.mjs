// The animals an account can hold for a month, with their names: data/holdable.json. The links people send each other
// (/take/ostrich, server/player-links.js) know by it which animals have a fight that is close enough. The rule itself is in
// astro/src/lib/barely.js, and test/held.test.js says when an animal or its numbers changed and this has to run again:
// node scripts/build-holdable.mjs
import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ load(url, context, next) {
    if (url.endsWith('.json')) context.importAttributes = { type: 'json' };
    return next(url, context);
} });
const { holdable } = await import('../astro/src/lib/barely.js');
const { GET } = await import('../astro/src/pages/data/animals-lite.json.js');
const names = (await GET().json()).filter(({ s }) => holdable().has(s)).map(({ s, n }) => [s, n]);
writeFileSync(new URL('../data/holdable.json', import.meta.url), JSON.stringify(Object.fromEntries(names), null, 1) + '\n');
console.log(names.length + ' animals can be held');
