import { ABROAD } from '../../astro/src/lib/rare-abroad.mjs';
// What else leads to an animal's page on its Wikipedia ("Stute" to "Hauspferd"): redirects/<code>.json { q: [names] }. node redirects.mjs [codes…]   (after prep.mjs)
import fs from 'node:fs';
import { cache, here, root } from './where.mjs';
const MOST = Number(process.env.N || 4500); fs.mkdirSync(`${cache}/redirects`, { recursive: true });
const { names } = JSON.parse(fs.readFileSync(`${cache}/got/labels.json`, 'utf8')); const wait = (ms) => new Promise((go) => setTimeout(go, ms)); const start = Date.now();
const ask = async (url) => { for (let k = 0; k < 9; k += 1) { try { const r = await fetch(url, { headers: { 'user-agent': 'animal-names-check/1.0' }, signal: AbortSignal.timeout(40000) }); const text = await r.text(); if (r.ok && text.startsWith('{')) { const j = JSON.parse(text); if (!j.error) return j; } } catch { /* once more */ } await wait(3000 * (k + 1)); } return null; };
for (const code of process.argv.slice(2).length ? process.argv.slice(2) : ABROAD) {
    const list = JSON.parse(fs.readFileSync(`${cache}/${code}/all.json`, 'utf8')).filter((a) => a.looks > 0 && !a.latin).slice(0, MOST); const of = new Map(list.map((a) => [names[a.q][code][1], a.q])); const titles = [...of.keys()]; const out = {}; let n = 0, lost = 0;
    for (let i = 0; i < titles.length; i += 50) { let more = {}; do { const u = `https://${code}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'redirects', rdprop: 'title', rdnamespace: '0', rdlimit: 'max', titles: titles.slice(i, i + 50).join('|'), format: 'json', formatversion: '2', ...more })}`; const j = await ask(u); if (!j) { lost += 1; break; }
        for (const p of j.query?.pages || []) for (const r of p.redirects || []) { const q = of.get(p.title); if (q) { (out[q] ??= []).push(r.title); n += 1; } } more = j.continue || null; await wait(120); } while (more); }
    fs.writeFileSync(`${cache}/redirects/${code}.json`, JSON.stringify(out)); console.log(code, titles.length, 'pages', n, 'redirects, lost', lost, Math.round((Date.now() - start) / 1000), 's');
}
