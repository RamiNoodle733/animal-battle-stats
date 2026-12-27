import fs from 'node:fs';
import { answers } from './answers.mjs';
import { here, output, load } from './files.mjs';
import { ASKS } from '../../astro/src/lib/rare.mjs';

const { right, wrong, refused, taken, spelling } = answers();
const n = Object.values(right).flat().length;
for (const [name, rows] of Object.entries({ refused, taken, spelling })) {
    fs.writeFileSync(here + name + '.txt', rows.join('\n'));
    if (name !== 'spelling' && rows.length) console.log(name, rows.join(', '));
}
const missing = Object.keys(ASKS).filter(id => !right[id]);
console.log(n, 'of', n + refused.length, 'accepted,', Object.values(wrong).flat().length, 'negative cases,', spelling.length, 'slips.');
if (missing.length) console.log('No coverage:', missing.join(', '));
if (missing.length || taken.length || refused.length * 1000 >= 3 * (n + refused.length)) process.exitCode = 1;

// Group aliases across shards, without double-counting the one-letter copies.
const rows = new Map();
for (const file of fs.readdirSync(output + 'names')) {
    if (file.length === 6 && file !== '0.json') continue;
    const { animals, names } = load(file.slice(0, -5));
    for (const word of names) {
        const [text, index] = word.split('|');
        const [name, views, , groups, , as] = animals[index];
        const key = name + '\t' + views;
        if (!rows.has(key)) rows.set(key, { name, views, groups, as, words: new Set() });
        if (text !== name) rows.get(key).words.add(text);
    }
}
const top = [...rows.values()].sort((a, b) => b.views - a.views).slice(0, 1500);
fs.writeFileSync(here + 'top.tsv', top.map(a => [a.name, a.views, a.as || '', a.groups, [...a.words].sort().join(', ')].join('\t')).join('\n'));
