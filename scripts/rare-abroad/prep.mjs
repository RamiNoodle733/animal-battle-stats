// Step 1 per language: every animal with its names there, its look-ups there and its groups. -> <code>/all.json, <code>/check.txt (the best-known ones, for a helper)
import fs from 'node:fs';
import { baseFile, cache, here, ours, root } from './where.mjs';

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const { ABROAD, flat: standard, japanese, makeTongue } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const en = await import(`file:///${root}/astro/src/lib/rare.mjs`);
const { PIG } = await import(`file:///${root}/scripts/families.mjs`);
const own = ours();
const { latin, names } = read(`${cache}/got/labels.json`), seen = read(`${cache}/got/looks.json`);
const byName = new Map(own.map((o) => [en.keyOf(o.n), o]));
// our 345 fighters: their names were checked for the daily game
export const codes = process.argv.slice(2).length ? process.argv.slice(2) : ABROAD;
const LATIN = /^[A-Z][a-z]+(us|um|is|a|es|ii|i|ae|on|os|ops|ax|ix|ex|or|er|ns)( (cf\. )?[a-z-]+){0,3}$/;
for (const code of codes) {
    const flat = code === 'ja' ? japanese : standard;
    const said = read(`${here}/said/${code}.json`);
    const T = makeTongue(code, said, { top: 6000, low: 120, heads: {} });
    const tongues = read(baseFile(code));
    const never = new Set((tongues.never || []).map(flat));
    const all = [];
    let none = 0, onlyLatin = 0, pigs = 0;
    for (const { q, n, v, g, l, p, as } of own) {
        // An English fallback like "bear" can have its own Japanese page and readership.
        if (as && !(code === 'ja' && names[q]?.ja?.[1])) continue;
        // These English comparisons describe a nose, feet or tail, not the animal's family.
        const other = code === 'ja' && /\b(?:hog[- ](?:nosed|badger|deer)|pig-(?:tailed|footed|nosed))\b/i.test(n);
        if (PIG.test(n) && !other) { pigs += 1; continue; }
        const got = names[q]?.[code];
        if (!got) { none += 1; continue; }
        const [label, title, ...also] = got;
        const science = new Set([latin[q], l ? n : ''].flat().filter(Boolean).map(flat));
        const sci = (text) => science.has(flat(text)) || (/^[A-Z]\. /.test(text)) || [...science].some((s) => s && (flat(text) === s.split(' ')[0] || s.startsWith(`${flat(text)} `)));
        const list = [...new Set([label, title, ...also].filter(Boolean).map((t) => (code === 'ja' ? t.normalize('NFKC') : t).replace(/\s*\([^)]*\)/g, '').replace(/_/g, ' ').trim()))].filter((t) => t && t.length <= 48 && (flat(t).length > 1 || (code === 'ja' && /[一-鿿ァ-ヶ]/.test(flat(t)))) && !/[0-9]/.test(t) && !never.has(flat(t)));
        const real = list.filter((t) => !sci(t) && !(LATIN.test(t) && code !== 'de' && t.includes(' ') && !/ (de|del|da|do|di|du|la|el|le|des) /.test(t)));
        const looks = title ? seen[code][q] ?? 0 : null;
        const dino = g.includes('D');
        // "Boa" is a word people say, "Lates angustifrons" isn't
        if (!real.length && !dino && (l || list.every((t) => t.includes(' ')))) { onlyLatin += 1; if (list.length && (title || !l)) all.push({ q, n, v, g, looks, names: list.slice(0, 1), latin: 1, p }); continue; }
        // the everyday names first, and the scientific one counts too
        const good = real.length && !dino ? [...real, ...list.filter((t) => !real.includes(t))] : list;
        if (!good.length) { none += 1; continue; }
        all.push({ q, n, v, g, looks, names: good, p: as ? undefined : p });
    }
    all.sort((a, b) => (b.looks ?? -1) - (a.looks ?? -1));
    fs.mkdirSync(`${cache}/${code}`, { recursive: true });
    fs.writeFileSync(`${cache}/${code}/all.json`, JSON.stringify(all));
    const real = all.filter((a) => !a.latin), withPage = real.filter((a) => a.looks !== null);
    // what the scale would be: as many animals above `top` and `low` as in English
    const enLooks = own.map((o) => o.v).sort((a, b) => b - a), above = (list, x) => list.filter((v) => v >= x).length;
    const mine = withPage.map((a) => a.looks).sort((a, b) => b - a);
    const share = withPage.filter((a) => a.v > 3000 && a.looks > 0).map((a) => a.looks / a.v).sort((a, b) => a - b);
    console.log(code, 'all', all.length, 'real names', real.length, 'with a page', withPage.length, 'only Latin', onlyLatin, 'none', none, 'pigs', pigs, '| rank of 50,000 and 1,000 in English', above(enLooks, 50000), above(enLooks, 1000), '=> here', mine[above(enLooks, 50000)], mine[above(enLooks, 1000)], '| median share', share[share.length >> 1]?.toFixed(3), '| well-known without a page:', real.filter((a) => a.looks === null && a.v > 5000).length, real.filter((a) => a.looks === null && a.v > 5000).sort((a, b) => b.v - a.v).slice(0, 25).map((a) => `${a.names[0]} (${a.n})`).join(', '));
    console.log('   top', real.slice(0, 40).map((a) => `${a.names[0]} ${a.looks}`).join(', '));
}
