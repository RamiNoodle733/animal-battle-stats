// "Animals that start with N" (data/letters.json, scripts/build-letters.mjs) and "Animals with stripes" (rare-lists.mjs, data/rare-lists.json,
// scripts/build-rare-lists.mjs): what each page shows, with the points Rare Spawn gives for each name, the way to our own page about the animal,
// and who took the photos.
import fs from 'node:fs';
import path from 'node:path';
import letters from '../../../data/letters.json';
import lists from '../../../data/rare-lists.json';
import { animals } from './catalog.js';
import { keyOf, kindOf, pointsOf } from './rare.mjs';
import { called } from './rare-lists.mjs';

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

function page({ count, known, uncommon, rare, kinds }, cover, words, only) {
    const rows = [known, uncommon, rare].map((row) => row.map(show));
    const lists = Object.entries(kinds).map(([kind, names]) => ({ heading: only && Object.keys(kinds).length < 2 ? only : `${KINDS[kind]} ${words}`, names: names.map(show) }));
    const photos = rows.flat();
    const best = photos.find(({ name }) => name === cover) || photos[0];
    const rarest = [...rows[2]].reverse();
    const names = [...new Set([...photos, ...lists.flatMap((list) => list.names)].sort((a, b) => a.points - b.points).map(({ name }) => name))];
    return {
        rows: [rows[0], rows[1], rarest], lists, photos, count, names, cover: best,
        // one from every row, from the best known to the rarest: what the points mean, seen at a glance
        three: [best, rows[1].filter((one) => one !== best)[Math.floor(rows[1].length / 2)], rarest.find((one) => one !== best)].filter(Boolean),
        some: [...new Set([best, ...rows[1], ...rows[0], ...rarest, ...lists.flatMap((list) => list.names)].map(({ name }) => name))].slice(0, 4)
    };
}
export const letterPage = (letter) => ({ letter, ...page(letters[letter], COVER[letter], `that start with ${letter.toUpperCase()}`) });
export const listPage = (one) => page(lists[one.id], one.cover, one.words, `More ${called(one, 'x').slice(2)}`);
