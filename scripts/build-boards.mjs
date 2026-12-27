// Run node scripts/build-boards.mjs after the names, lists or ranking inputs change.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fits, flat } from '../astro/src/lib/rare.mjs';
import { LISTS, called, example } from '../astro/src/lib/rare-lists.mjs';
import { BAD, ORDER, kindOf, ruleOf } from '../astro/src/lib/common-spawn.mjs';
import { traitWord } from '../astro/src/lib/trait-word.mjs';
import { animals, data, judged, printable, words } from './rare-rows.mjs';
import { EVERYWHERE, LEAD, NOT, PHOTO, PLAIN, REGIONS, WEIGHT, YES } from './boards/hand.mjs';

const books = JSON.parse(fs.readFileSync(new URL('./boards/books.json', import.meta.url), 'utf8'));
const traitsFor = (id) => JSON.parse(fs.readFileSync(path.join(data, 'rare', 'traits', id + '.json'), 'utf8'));
const home = new Map();
for (const id of [...Object.keys(REGIONS), 'asia', 'europe']) {
    for (const name of ruleOf(id, traitsFor(id)).only) home.set(name, (home.get(name) || 0) + 1);
}
const plain = new Set(PLAIN.map((name) => name.toLowerCase()));
const candidates = [...animals.values()].filter((a) => printable(a) || plain.has(a[0].toLowerCase()));
// The letter judge can return the spelling typed ("Panda") instead of the animal ("Giant panda").
const spellings = new Set([...plain, ...candidates.map(([name]) => name.toLowerCase())]);
const aliases = new Map();
for (const [word, [name, looks]] of words) {
    const lower = word.toLowerCase();
    if (spellings.has(lower) && lower !== name.toLowerCase()) aliases.set(lower + ':' + looks, name);
}
const titles = { cat: 'Cats, wild or tame', wolf: 'Wolves, foxes and wild dogs' };
const boards = {};
for (const id of ORDER) {
    const list = LISTS.find((one) => one.id === id);
    const letter = id.length === 1;
    const question = letter ? `Animals that start with ${id.toUpperCase()}` : titles[id] || called(list);
    const rule = ruleOf(id, list?.only && traitsFor(id));
    const skip = new Set([...EVERYWHERE, ...(NOT[id] || '').split(',')]);
    const fitsHere = (name) => rule.only ? rule.only.has(name) : animals.has(name) && fits(id, name, animals.get(name)[3]);
    const pool = new Map();
    for (const [name, looks] of candidates) {
        if (skip.has(name) || BAD.test(name)) continue;
        if (letter ? flat(name)[0] === id : fitsHere(name)) pool.set(name, looks);
    }
    // A short name must mean the same animal on this board as it does on its own.
    for (const name of PLAIN) {
        const initial = name[0].toLowerCase();
        if (skip.has(name) || (letter && initial !== id)) continue;
        const free = judged(ruleOf(initial), name);
        const got = judged(rule, traitWord(id, name));
        if (got.is !== 'yes' || free.is !== 'yes' || (got.as || got.name) !== (free.as || free.name)) continue;
        if (!letter && !fitsHere(free.as || free.name) && !fitsHere(name)) continue;
        pool.delete(name);
        pool.set(name, got.looks);
    }
    const w = WEIGHT[id] ?? 0.5;
    const scored = [...pool].map(([name, looks]) => {
        const share = Math.max(0.05, books[name.toLowerCase()] || 0);
        return [name, (1 - w) * Math.log(looks) + w * Math.log(share * 300)];
    });
    const seen = new Set(), top = [], more = [];
    const lead = LEAD[id]?.split(',') || [];
    for (const name of [...lead, ...scored.sort((a, b) => b[1] - a[1]).map(([one]) => one)]) {
        if (!lead.includes(name) && (!example(id, name) || (REGIONS[id] && !YES[id]?.includes(name) && home.get(name) > REGIONS[id]))) continue;
        const got = judged(rule, traitWord(id, name));
        const other = letter && aliases.get(name.toLowerCase() + ':' + got.looks);
        const animal = got.as || other || got.name;
        if (got.is !== 'yes' && lead.includes(name)) throw new Error(`${name} doesn't count on ${id}`);
        if (got.is !== 'yes' || seen.has(animal) || BAD.test(animal)) continue;
        seen.add(animal);
        if (top.length < 10) top.push([name, animals.get(PHOTO[name])?.[2] || got.photo || 0, ...(animal === name ? [] : [animal])]);
        // A kind of what stands on a line opens that line, so it has no place of its own.
        else if (letter || !top.some(([line]) => kindOf(line, { name: animal, groups: animals.get(animal)?.[3] }))) more.push(animal);
        if (more.length === 30) break;
    }
    if (top.length < 10) throw new Error(`Too few animals on ${id}`);
    boards[id] = { question, top, more };
}
const json = `{\n${Object.entries(boards).map(([id, board]) => `"${id}":${JSON.stringify(board)}`).join(',\n')}\n}\n`;
const bytes = gzipSync(json).length;
console.log(ORDER.length, 'boards,', bytes, 'bytes gzipped');
if (bytes > 45000) throw new Error('Boards are too large');
fs.writeFileSync(path.join(data, 'boards.json'), json);
const lines = Object.entries(boards).map(([id, { question, top }]) => `| ${id} | ${question} | ${top.map(([name]) => name).join(', ')} |`);
fs.writeFileSync(path.join(data, '../docs/common-spawn.md'), [
    '# Common Spawn boards', '',
    'Ranked by how often English books use the name and how often its Wikipedia page is looked up. What a board is best known for comes first. [Google Books Ngram](https://books.google.com/ngrams) covers 2018 to 2022 here, English Wikipedia covers November 2026. Names run from first to tenth.',
    '', '| ID | Question | Animals |', '|---|---|---|', ...lines, ''
].join('\n'));
