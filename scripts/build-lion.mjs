// The best-known answers to every question of Don't Wake the Lion with their photos, for "nobody said" after a round (data/lion.json). Run it by hand when the
// names of Rare Spawn change (data/rare/names): node scripts/build-lion.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fits } from '../astro/src/lib/rare.mjs';
import { QUESTIONS } from '../astro/src/lib/lion-questions.mjs';
import { FAMILY, PIG } from './families.mjs';

const data = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const MOST = 24;
const animals = new Map();
for (const file of fs.readdirSync(path.join(data, 'rare', 'names'))) {
    for (const [name, looks, photo, groups, latin] of JSON.parse(fs.readFileSync(path.join(data, 'rare', 'names', file), 'utf8')).animals) {
        if (!animals.has(name)) animals.set(name, { name, looks, photo, groups, latin });
    }
}
const known = [...animals.values()].sort((a, b) => b.looks - a.looks);
// With a photo, as long as there are enough of them.
const shown = (list) => { const seen = list.filter(({ photo }) => photo); return seen.length < 12 ? list : seen; };
const answers = Object.fromEntries(QUESTIONS.map((id) => [id, shown(known
    .filter(({ name, groups, latin }) => (!latin || id === 'dino') && !FAMILY.has(name) && !PIG.test(name) && fits(id, name, groups)))
    .slice(0, MOST).map(({ name, photo }) => [name, photo || 0])]));
fs.writeFileSync(path.join(data, 'lion.json'), `{\n${Object.entries(answers).map(([id, names]) => `    ${JSON.stringify(id)}: ${JSON.stringify(names)}`).join(',\n')}\n}\n`);
