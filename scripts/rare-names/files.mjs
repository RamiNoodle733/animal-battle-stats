import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const here = root + '.cache/rare-names/';
export const output = root + 'data/rare/';
export const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const local = name => fileURLToPath(new URL(name, import.meta.url));
export const linesOf = name => fs.readFileSync(local(name + '.txt'), 'utf8').split(/\r?\n/).filter(s => s && !s.startsWith('#'));
export const pairs = name => linesOf(name).map(s => s.split('\t').map(x => x === '-' ? '' : x));
export const ordered = name => pairs(name).sort((a, b) => a.at(-1) - b.at(-1)).map(row => row.slice(0, -1));
export const load = id => {
    const file = output + 'names/' + id + '.json';
    return fs.existsSync(file) ? readJSON(file) : { animals: [], names: [] };
};
