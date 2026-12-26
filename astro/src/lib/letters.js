// "Animals that start with N": what the page of every letter shows (data/letters.json, made by scripts/build-letters.mjs), with the points
// Rare Spawn gives for each name, the way to our own page about the animal, and who took the photos.
import fs from 'node:fs';
import path from 'node:path';
import letters from '../../../data/letters.json';
import { animals } from './catalog.js';
import { keyOf, kindOf, pointsOf } from './rare.mjs';

export const ALL = '/animals-a-to-z';
export const LETTERS = Object.keys(letters);
export const pathOf = (letter) => `/animals-that-start-with-${letter}`;
export const headingOf = (letter) => `Animals that start with ${letter.toUpperCase()}`;

// The best known one isn't always the one to put on the cover: L is for lion, not for lamprey.
const COVER = { d: 'Dolphin', g: 'Giraffe', i: 'Ibex', k: 'Koala', l: 'Lion', m: 'Moose', v: 'Vulture' };
const KINDS = {
    mammals: 'Mammals', birds: 'Birds', water: 'Fish and water animals', reptiles: 'Reptiles and amphibians', insects: 'Insects and spiders',
    breeds: 'Dog, cat and horse breeds', dinosaurs: 'Dinosaurs', others: 'Other animals'
};
const credits = JSON.parse(fs.readFileSync(path.resolve('data', 'rare', 'credits.json'), 'utf8'));
const pages = new Map(animals.map(({ name, slug }) => [keyOf(name), `/stats/${slug}`]));
const creditOf = (photo) => {
    const [by, license, file] = credits[photo];
    return { by, license, href: `https://commons.wikimedia.org/wiki/${encodeURIComponent(file.replace(/ /g, '_'))}` };
};
const show = ([name, looks, photo]) => {
    const points = pointsOf(looks);
    return { name, points, kind: kindOf(points).id, href: pages.get(keyOf(name)), ...(photo && { photo: `/images/rare/${photo}.webp`, credit: creditOf(photo) }) };
};

export function letterPage(letter) {
    const { count, known, uncommon, rare, kinds } = letters[letter];
    const rows = [known, uncommon, rare].map((row) => row.map(show));
    const lists = Object.entries(kinds).map(([kind, names]) => ({ heading: `${KINDS[kind]} that start with ${letter.toUpperCase()}`, names: names.map(show) }));
    const photos = rows.flat();
    const cover = photos.find(({ name }) => name === COVER[letter]) || photos[0];
    return {
        letter, rows, lists, photos, count, cover,
        names: [...new Set([...photos, ...lists.flatMap(({ names }) => names)].sort((a, b) => a.points - b.points).map(({ name }) => name))],
        // one from every row, from the best known to the rarest: what the points mean, seen at a glance
        three: [cover, rows[1].filter((one) => one !== cover)[Math.floor(rows[1].length / 2)], rows[2].at(-1)].filter(Boolean)
    };
}
