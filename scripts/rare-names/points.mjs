// Capture once, before a change. Never refresh the baseline on a compare.
import fs from 'node:fs';
import { ASKS, flat, pointsOf } from '../../astro/src/lib/rare.mjs';
import { ask } from './answers.mjs';
import { here, output, load, readJSON, root } from './files.mjs';

const path = here + 'points-before.json';
const capture = process.argv.includes('--save');
const names = new Set(), animals = new Set();
for (const f of fs.readdirSync(output + 'names')) {
    const file = load(f.slice(0, -5));
    for (const [n, v] of file.animals) animals.add(n + '\t' + v + '\t' + pointsOf(v));
    for (const line of file.names) names.add(line.slice(0, line.lastIndexOf('|')));
}
if (capture) {
    const scores = [];
    function keep(id, word) {
        const result = ask(id, word);
        if (result.is === 'yes') scores.push([id, word, result.points]);
    }
    for (const word of names) {
        const first = flat(word)[0];
        if (ASKS[first]) keep(first, word);
        else if (first === 'x') keep('hasx', word);
    }
    const plain = scores.length;
    const cases = readJSON(root + 'test/fixtures/rare-answers.json').right;
    for (const [id, words] of Object.entries(cases)) for (const word of words) keep(id, word);
    fs.writeFileSync(path, JSON.stringify({ animals: [...animals], scores }), { flag: 'wx' });
    console.log(animals.size, 'animals,', plain, 'plain answers,', scores.length - plain, 'typed answers saved');
} else {
    const before = readJSON(path);
    const lost = before.animals.filter(line => !animals.has(line));
    const changed = [];
    for (const [id, word, old] of before.scores) {
        const result = ask(id, word);
        if (result.points !== old) changed.push([id, word, old, result.points ?? result.is]);
    }
    console.log(before.animals.length, 'animals,', before.scores.length, 'answers checked.', lost.length, 'lost,', changed.length, 'changed.');
    if (lost.length || changed.length) {
        console.log(lost.slice(0, 15), changed.slice(0, 25));
        process.exitCode = 1;
    }
}
