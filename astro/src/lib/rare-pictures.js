// Pictures and numbers of Rare Spawn for other pages: the three owls of its example, the rarest one last.
import fs from 'node:fs';
import path from 'node:path';
import { kindOf, pointsOf } from './rare.mjs';

const read = (name) => JSON.parse(fs.readFileSync(path.resolve('data', 'rare', name), 'utf8'));
// how many animals it knows, and the example with its photos and points
export const known = read('count.json').animals;
export const owls = read('ladders.json').owl.map(([name, looks, photo]) => ({ name, looks, points: pointsOf(looks), kind: kindOf(pointsOf(looks)).id, photo: `/images/rare/${photo}.webp` }));
export const rarest = owls.at(-1);
