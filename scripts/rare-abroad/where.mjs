// Where things are: the repo, what people wrote by hand (here: said, typed, fix), and the raw data, which is too big for the repo (.cache/rare-abroad).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url)).replaceAll('\\', '/');
export const root = path.resolve(here, '..', '..').replaceAll('\\', '/');
export const cache = `${root}/.cache/rare-abroad`;

// These names lead to a page that isn't about the animal: the sport, the play, the soldier
const NONE = new Set(['Cricket', 'Hamlet', 'Racehorse', 'Phobetor', 'Grenadier', 'Hussar', 'Soldier', 'Scud', 'Wild mouse', 'Spookyfish', 'Terrorbird', 'Blackfox', 'Zhangcha duck', 'Leviathan', 'Habu']);
// Every animal of the English game that Wikidata knows: { q, n: English name, v: look-ups there, g: groups, l: only a Latin name, p: photo }.
// own.json has the ones that came from Wikidata; the ones somebody added by name got their ids from their English pages (`found`).
export function ours() {
    const read = (file) => JSON.parse(fs.readFileSync(`${cache}/${file}`, 'utf8'));
    const own = read('own.json'), { found } = read('got/labels.json'), had = new Set(own.map((one) => one.q)), english = new Map(), same = new Map();
    for (const file of fs.readdirSync(`${root}/data/rare/names`)) for (const animal of JSON.parse(fs.readFileSync(`${root}/data/rare/names/${file}`, 'utf8')).animals) {
        same.set(animal[0], [...(same.get(animal[0]) || []), animal]);
        const old = english.get(animal[0]);
        if (!old || (old[5] && !animal[5]) || (!old[5] === !animal[5] && animal[1] > old[1])) english.set(animal[0], animal);
    }
    // "Shark" is a moth too: the photo tells which one it is
    for (const one of own) {
        const right = same.get(one.n)?.length > 1 && same.get(one.n).find((animal) => animal[2] === one.q);
        if (right) Object.assign(one, { v: right[1], g: right[3], p: right[2] });
    }
    for (const [n, q] of Object.entries(found)) {
        const animal = english.get(n);
        if (!animal || had.has(q) || NONE.has(n)) continue;
        had.add(q);
        own.push({ q, n, v: animal[1], g: animal[3], ...(animal[4] && { l: 1 }), ...(animal[2] && { p: animal[2] }) });
    }
    return own;
}

export const baseFile = (code) => {
    const site = `${root}/data/tongues/${code}.json`;
    return fs.existsSync(site) ? site : `${here}/base/${code}.json`;
};
