// The best-known animals of a language for a helper: <code>/check.txt. node check.mjs [codes…]   (after build.mjs)
import fs from 'node:fs';
import { cache, here, root } from './where.mjs';

const { ABROAD, flat: standard, japanese } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const N = Number(process.env.N || 1700);
for (const code of process.argv.slice(2).length ? process.argv.slice(2) : ABROAD) {
    const flat = code === 'ja' ? japanese : standard;
    const all = JSON.parse(fs.readFileSync(`${cache}/${code}/built.json`, 'utf8')).filter((a) => !a.latin);
    // by how well-known it is there, and by how well-known it is in English when there is no page
    const rank = (a) => Math.max(a.looks ?? 0, a.looks === null ? a.v / 12 : 0, a.v / 40);
    const top = [...all].sort((a, b) => rank(b) - rank(a)).slice(0, N);
    const seen = new Set();
    fs.writeFileSync(`${cache}/${code}/check.txt`, top.map((a, i) => { seen.add(a.q); const others = a.names.slice(1).filter((n) => flat(n) !== flat(a.name)).slice(0, 5); return `${i + 1} | ${a.name} | ${others.join(', ')} | ${a.n} | ${a.looks ?? 'no page'}`; }).join('\n'));
    fs.writeFileSync(`${cache}/${code}/check.json`, JSON.stringify(top.map((a) => a.q)));
    console.log(code, top.length, 'lines', fs.statSync(`${cache}/${code}/check.txt`).size, 'bytes | last', top.at(-1).name, top.at(-1).looks);
}
