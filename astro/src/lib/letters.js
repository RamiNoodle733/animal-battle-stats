// "Animals that start with N" (data/letters.json, scripts/build-letters.mjs) and "Animals with stripes" (rare-lists.mjs, data/rare-lists.json,
// scripts/build-rare-lists.mjs): what each page shows, with the points Rare Spawn gives for each name, the way to our own page about the animal,
// and who took the photos.
import fs from 'node:fs';
import path from 'node:path';
import letters from '../../../data/letters.json';
import lists from '../../../data/rare-lists.json';
import { animals } from './catalog.js';
import { bookOf, filesFor, fits, keyOf, kindOf, pointsOf } from './rare.mjs';
import { GROUPS, LISTS, called, example } from './rare-lists.mjs';
import { OPEN } from './heard.mjs';
import { milesOf, stepOf } from './rare-scale.mjs';

export { called };
export const ALL = '/animals-a-to-z';
export const LETTERS = Object.keys(letters);
export const pathOf = (letter) => `/animals-that-start-with-${letter}`;
export const headingOf = (letter) => `Animals that start with ${letter.toUpperCase()}`;

// The best known one isn't always the one to put on the cover: L is for lion, not for lamprey.
const COVER = { d: 'Dolphin', g: 'Giraffe', i: 'Ibex', k: 'Koala', l: 'Lion', m: 'Moose', v: 'Vulture' };
const KINDS = {
    mammals: 'Mammals', birds: 'Birds', water: 'Fish and water animals', reptiles: 'Reptiles and amphibians', insects: 'Insects and spiders',
    breeds: 'Dog, cat and horse breeds', farmBreeds: 'Farm breeds', dinosaurs: 'Dinosaurs', others: 'Other animals'
};
const credits = JSON.parse(fs.readFileSync(path.resolve('data', 'rare', 'credits.json'), 'utf8'));
const pages = new Map(animals.map(({ name, slug }) => [keyOf(name), `/stats/${slug}`]));
export const creditOf = (photo) => {
    const [by, license, file] = credits[photo];
    return { by, license, href: `https://commons.wikimedia.org/wiki/${encodeURIComponent(file.replace(/ /g, '_'))}` };
};
const show = ([name, looks, photo]) => {
    const points = OPEN ? milesOf(looks) : pointsOf(looks);
    return { name, points, kind: (OPEN ? stepOf : kindOf)(points).id, href: pages.get(keyOf(name)), ...(photo && { photo: `/images/rare/${photo}.webp`, credit: creditOf(photo) }) };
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
// The names immediately under the heading, including the rare one from the three photos.
export const bestOf = ({ three, rows: [, , rare] }) => [three.at(-1), ...rare.filter((one) => !three.includes(one)).sort((a, b) => b.points - a.points)];

// The lists an animal of ours is on, the shortest list first: "with stripes" says more about a tiger than "mammals". Only the very animal
// counts here, not every one its name could mean.
const read = (...file) => JSON.parse(fs.readFileSync(path.resolve('data', 'rare', ...file), 'utf8'));
const spelled = new Set(GROUPS.at(-1)[1].map(({ id }) => id)); // "with 5 letters" says nothing about an animal
const members = LISTS.filter(({ id }) => !spelled.has(id)).sort((a, b) => lists[a.id].count - lists[b.id].count)
    .map((one) => [one, one.only && new Set(read('traits', `${one.id}.json`).names)]);
function entryOf(name) {
    const key = keyOf(name);
    const book = bookOf(...filesFor(name).filter((start) => fs.existsSync(path.resolve('data', 'rare', 'names', `${start}.json`))).map((start) => read('names', `${start}.json`)));
    const [me] = (book.get(key) || []).map(({ animal }) => animal).sort((a, b) => (keyOf(b[0]) === key) - (keyOf(a[0]) === key) || b[1] - a[1]);
    return me;
}
export function animalOf(name) {
    const entry = entryOf(name);
    if (entry?.[0] !== name || !entry[2]) throw new Error(`Missing Rare Spawn photo or name: ${name}`);
    return { ...show(entry), looks: entry[1], id: entry[2], groups: entry[3] };
}
export function listsOf(name) {
    const me = entryOf(name);
    const hidden = (one) => [...one.hide || ''].some((group) => me[3].includes(group));
    return me ? members.filter(([one, names]) => !hidden(one) && example(one.id, me[0]) && (names ? names.has(me[0]) : fits(one.ask, me[0], me[3]))).map(([one]) => one) : [];
}
// photos of a list's rare animals, the rarest first
export const rarePhotos = ({ id }, but) => [...lists[id].uncommon, ...lists[id].rare].reverse().filter(([name]) => keyOf(name) !== keyOf(but) && example(id, name)).map(([, , photo]) => photo);
