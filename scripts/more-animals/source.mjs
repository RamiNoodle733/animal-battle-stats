import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {animalId} from '../../lib/animal-identity.js';
export const here = fileURLToPath(new URL('.', import.meta.url));
export const local = file => fs.readFileSync(here + file, 'utf8');
export const read = file => JSON.parse(local(file));
export const write = (file, text) => fs.writeFileSync(here + file, text.trimEnd() + '\n');
export const save = (file, rows) => write(file, JSON.stringify(rows, null, 2));
export const slug = s => s.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const old = read('../../animal_stats.json');
export const existing = new Map(old.map(a => [slug(a.name),a.name]));
for (const [s,words] of Object.entries(read('../../data/animal-other-names.json'))) {
    for (const word of words) if (!existing.has(slug(word))) existing.set(slug(word), existing.get(s));
}
export const idFor = name => animalId({slug:slug(name)});
export function index() {
    const byTitle = new Map(), byWord = new Map();
    const folder = '../../data/rare/names/';
    for (const f of fs.readdirSync(here + folder).sort()) {
        const {animals, names} = read(folder + f);
        for (const a of animals) if (!byTitle.has(a[0]) || byTitle.get(a[0])[1] < a[1]) byTitle.set(a[0],a);
        for (const line of names) {
            const cut = line.lastIndexOf('|');
            const key = slug(line.slice(0,cut));
            if (!byWord.has(key)) byWord.set(key, animals[Number(line.slice(cut + 1))]);
        }
    }
    const sorted = [...byTitle.values()].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'en'));
    const titles = new Map(sorted.slice().reverse().map(a => [slug(a[0]),a]));
    const lookup = name => byTitle.get(name) ?? titles.get(slug(name)) ?? byWord.get(slug(name));
    const credits = read('../../data/rare/credits.json');
    const files = new Set(fs.readdirSync(here + '../../images/rare/s/'));
    const photo = row => !!(row?.[2] && credits[row[2]] && files.has(row[2]+'.webp'));
    return {sorted,lookup,photo};
}
