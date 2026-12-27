// The twelve parts of the names and the six languages' look-ups into got/labels.json and got/views.tsv (only the titles we need)
import fs from 'node:fs'; import zlib from 'node:zlib'; import readline from 'node:readline';
import { cache, here, root } from './where.mjs';
const all = { found: {}, latin: {}, names: {} }; const missing = [];
for (let i = 0; i < 12; i += 1) { const f = `${cache}/got2/names-${i}/names-${i}.json`; if (!fs.existsSync(f)) { console.log('no part', i); continue; } const one = JSON.parse(fs.readFileSync(f, 'utf8')); for (const k of ['found', 'latin', 'names']) Object.assign(all[k], one[k]); missing.push(...one.missing); }
const more = `${cache}/got/more.json`; if (fs.existsSync(more)) { const one = JSON.parse(fs.readFileSync(more, 'utf8')); for (const k of ['latin', 'names']) all[k] = { ...one[k], ...all[k] }; Object.assign(all.found, one.found); } // (written by more.mjs)
fs.mkdirSync(`${cache}/got`, { recursive: true }); fs.writeFileSync(`${cache}/got/labels.json`, JSON.stringify(all)); fs.writeFileSync(`${cache}/got/missing.json`, JSON.stringify(missing));
// How often each animal was looked up in the month: its page, and every other title that leads there ("Perro" leads to "Canis familiaris")
const looks = {}, lines = {}, extra = {}, pages = fs.existsSync(`${cache}/got/pages.json`) ? JSON.parse(fs.readFileSync(`${cache}/got/pages.json`, 'utf8')) : {}; // (written by pages.mjs; run this again after it)
for (const l of fs.readdirSync(`${cache}/got2/six`).map((file) => file.slice(0, 2)).sort()) { // every language whose look-ups were fetched
    const to = new Map(), put = (title, q) => { const t = `${l}.wikipedia ${title.replace(/ /g, '_')}`; if (!to.has(t)) to.set(t, q); };
    for (const [q, o] of Object.entries(all.names)) if (o[l]?.[1]) put(o[l][1], q);
    const own = to.size, more = `${cache}/redirects/${l}.json`; if (fs.existsSync(more)) for (const [q, titles] of Object.entries(JSON.parse(fs.readFileSync(more, 'utf8')))) for (const title of titles) put(title, q);
    for (const [q, ...titles] of Object.values(pages[l] || {})) for (const title of titles) put(title, q);
    looks[l] = {}; lines[l] = 0; extra[l] = to.size - own;
    for await (const line of readline.createInterface({ input: fs.createReadStream(`${cache}/got2/six/${l}.tsv.gz`).pipe(zlib.createGunzip()), crlfDelay: Infinity })) { lines[l] += 1; const at = line.lastIndexOf('\t'), q = to.get(line.slice(0, at)); if (q) looks[l][q] = (looks[l][q] || 0) + Number(line.slice(at + 1)); }
}
fs.writeFileSync(`${cache}/got/looks.json`, JSON.stringify(looks));
console.log('names', Object.keys(all.names).length, 'latin', Object.keys(all.latin).length, 'without an answer', missing.length, '| pages', JSON.stringify(lines), '| other titles', JSON.stringify(extra), '| animals with look-ups', Object.entries(looks).map(([l, o]) => `${l} ${Object.keys(o).length}`).join(', '));
