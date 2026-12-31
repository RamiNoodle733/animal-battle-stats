// Pictures and numbers of Rare Spawn for other pages: the three owls of its example, the rarest one last.
import fs from 'node:fs';
import path from 'node:path';
import { kindOf, pointsOf } from './rare.mjs';
import { milesOf, stepOf } from './rare-scale.mjs';

const read = (name) => JSON.parse(fs.readFileSync(path.resolve('data', 'rare', name), 'utf8'));
// how many animals it knows, and the example with its photos and points
export const known = read('count.json').animals;
export const owls = read('ladders.json').owl.map(([name, looks, photo]) => ({ name, looks, points: pointsOf(looks), kind: kindOf(pointsOf(looks)).id, photo: `/images/rare/${photo}.webp` }));
export const signs = ['Lion', 'Numbat'].map(name => {
    const [, looks, photo] = read('names/' + name[0].toLowerCase() + '.json').animals.find(row => row[0] === name);
    return [name, looks, photo];
});
export const mileOwls = owls.map(row => ({ ...row, points: milesOf(row.looks), kind: stepOf(milesOf(row.looks)).id }));
export const rarest = owls.at(-1);
