import fs from 'node:fs';
import { answers } from './answers.mjs';
import { root, readJSON } from './files.mjs';
import { ASKS } from '../../astro/src/lib/rare.mjs';

const { right, wrong, refused, taken } = answers();
const path = root + 'test/fixtures/rare-answers.json';
const old = readJSON(path);
for (const [kind, cases] of Object.entries({ right, wrong })) {
    for (const [id, words] of Object.entries(old[kind])) {
        for (const word of words) if (!cases[id]?.includes(word)) throw Error('Lost ' + kind + ' case ' + id + ': ' + word);
    }
}
if (taken.length || refused.length || Object.keys(ASKS).some(id => !right[id])) {
    throw Error('Review typed.mjs before regenerating: ' + [...refused, ...taken].join(', '));
}
const show = (o, order) => '{\n' + [...new Set([...Object.keys(order), ...Object.keys(o)])]
    .map(id => '    ' + JSON.stringify(id) + ': ' + JSON.stringify((o[id] || []).sort())).join(',\n') + '\n  }';
fs.writeFileSync(path, '{\n  "right": ' + show(right, old.right) + ',\n  "wrong": ' + show(wrong, old.wrong) + '\n}\n');
console.log(Object.values(right).flat().length, 'right,', Object.values(wrong).flat().length, 'wrong');
