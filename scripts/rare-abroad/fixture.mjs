// Step 4: test/fixtures/rare-answers-abroad.json from what the helpers typed, after build.mjs.
//   node fixture.mjs de es   writes these languages' answers into the cache (several at once can run side by side)
//   node fixture.mjs         puts all of them into the fixture
import fs from 'node:fs';
import { cache, here, root } from './where.mjs';

const { open } = await import('./typed.mjs');
const { ABROAD } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const { roundOf } = await import(`file:///${root}/astro/src/lib/rare-day.mjs`);
// a question and the lists whose animals are no answer to it
const NOT = { cat: ['dog', 'owl'], dog: ['cat', 'shark'], bear: ['shark', 'snake'], snake: ['owl', 'dog'], anybird: ['shark', 'dog', 'snake'], mammal: ['shark', 'owl', 'snake'], shark: ['owl', 'dog'], whale: ['dog', 'owl'], owl: ['shark', 'dog'], insect: ['shark', 'owl', 'dog'], anyfish: ['owl', 'dog'], frog: ['owl', 'dog'], spider: ['owl', 'dog'], dino: ['owl', 'cat'], horse: ['owl', 'cat'], reptile: ['owl', 'cat'] };
const out = {}, codes = process.argv.slice(2);
for (const code of codes) {
    const { game, ask, T } = open(code), typed = JSON.parse(fs.readFileSync(`${here}/typed/${code}.json`, 'utf8')); const right = {}, wrong = {}, odd = [];
    for (const [id, list] of Object.entries(typed)) for (const word of list) { const q = id === 'plain' ? T.keyOf(word)[0] : id.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace('ł', 'l'); if (!/^[a-z]/.test(q)) continue; if (ask(q, word).is === 'yes') (right[q] ??= []).push(word); }
    for (const q of Object.keys(right)) right[q] = [...new Set(right[q])];
    for (const [id, from] of Object.entries(NOT)) { if (!game.asks[id]) { odd.push(`no question ${id}`); continue; } for (const other of from) for (const word of (typed[other] || []).slice(0, 12)) { const got = ask(id, word); if (got.is === 'no') (wrong[id] ??= []).push(word); else if (got.is === 'yes') odd.push(`${id}: ${word} -> ${got.name}`); } }
    const nothing = game.words.nothing.filter((word) => T.keyOf(word).length > 2 && !Object.keys(game.asks).some((k) => ask(k, word).is === 'no')).slice(0, 40); for (const word of nothing) for (const id of [...Object.keys(game.asks).filter((k) => !['has', 'starts'].includes(k)), T.keyOf(word)[0]]) { const got = ask(id, word); if (got.is === 'yes') odd.push(`NOTHING ${id}: ${word} -> ${got.name}`); }
    const plainly = nothing.filter((word) => !odd.some((one) => one.startsWith('NOTHING') && one.includes(`: ${word} ->`)));
    out[code] = { right, wrong, nothing: plainly.slice(0, 20), first: game.plan.days[0], round: roundOf('k7m2x', game.plan).join(' ') };
    console.log(code, 'right', Object.values(right).flat().length, 'wrong', Object.values(wrong).flat().length, '| to look at:', [...new Set(odd)].slice(0, 25).join('; ') || 'none');
}
for (const [code, one] of Object.entries(out)) fs.writeFileSync(`${cache}/${code}/fixture.json`, JSON.stringify(one));
if (!codes.length) fs.writeFileSync(`${root}/test/fixtures/rare-answers-abroad.json`, `{\n${ABROAD.map((code) => [code, JSON.parse(fs.readFileSync(`${cache}/${code}/fixture.json`, 'utf8'))]).map(([code, one]) => `"${code}": ${JSON.stringify(one)}`).join(',\n')}\n}\n`);
