// Step 5, from W: the new pages' dates into data/page-updates.json. node updates.mjs 2026-12-27
import { TONGUES } from '../../astro/src/lib/tongue.mjs';
import fs from 'node:fs';
import { cache, here, root } from './where.mjs';
const day = process.argv[2]; if (!/^2026-12-\d\d$/.test(day)) throw new Error('which day?'); process.chdir(root);
const { TONGUES_OF_LETTERS, lettersOf, allPath, pathOf } = await import(`file:///${root}/astro/src/lib/letters-abroad.js`);
const { TONGUES_OF_RARE, pathIn } = await import(`file:///${root}/astro/src/lib/rare-tongues.js`);
const file = `${root}/data/page-updates.json`, text = fs.readFileSync(file, 'utf8'), all = JSON.parse(text); let n = 0; const put = (at) => { if (Object.hasOwn(all, at)) return; all[at] = day; n += 1; };
for (const code of TONGUES_OF_RARE) { put(pathIn(code)); put(pathIn(code, true)); put(`/games-like-krillion/${code}`); if (TONGUES[code]) { put(`/${code}`); put(`/${code}/tier-list`); } }
for (const code of TONGUES_OF_LETTERS) { put(allPath(code)); for (const letter of lettersOf(code)) put(pathOf(code, letter)); }
put('/rare-spawn'); put('/rare-spawn/unlimited');
const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(file, `${JSON.stringify(sorted, null, /\n {4}"/.test(text) ? 4 : 2)}\n`.replace(/\n/g, text.includes('\r\n') ? '\r\n' : '\n')); console.log(n, 'addresses,', Object.keys(sorted).length, 'in all');
