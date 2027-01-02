// Step 3 per language: letters.json, what "Tiere mit N" shows. node letters.mjs [codes…]
import fs from 'node:fs';
import { smallRoad } from '../../astro/src/lib/rare-editions.mjs';
import { cache, here, root } from './where.mjs';
import { BAD, FAMILY_NAME, FRESH } from './shown.mjs';

const { open } = await import('./typed.mjs');
const { FAMILY, PIG } = await import(`file:///${root}/scripts/families.mjs`);
const { ABROAD, alphabet, flat } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const read = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (or !== undefined && e.code === 'ENOENT') return or; throw e; } };
const OWN = { tr: [...'çğıöşü'], sv: [...'åäö'], es: ['ñ'], pl: ['ł', 'ś', 'ż'] }, KNOWN = 14, MOST = 36, PHOTOS = 12, RARE = 24;
const kinds = {
    mammals: (g) => /[MCdHWcwSehrmbB]/.test(g), birds: (g) => g.includes('v'), water: (g) => /[fskq]/.test(g), reptiles: (g) => /[xAgnzt]/.test(g) && !g.includes('D'),
    insects: (g) => /[ilya]/.test(g), dinosaurs: (g) => g.includes('D'), others: (g) => g === ''
};
// an animal with a word for a pig in its name isn't shown (it counts in the game)
const PIG_WORDS = { ru: /свин|кабан|бородавочн/i, tr: /domuz/i, nl: /varken|zwijn/i, sv: /svin|gris/i, id: /babi/i, de: /schwein(?!swal)|ferkel/i, es: /cerd|puerc|cochin|marran/i, fr: /(^|\s|-)(cochon(?! d'inde)|porc|sanglier|pourceau)(\s|-|$)/i, it: /maial|cinghial|porco(?!spino)/i, pl: /świni|dzik(an|u|a)?(\s|$)|prosi/i, pt: /porco(?!-espinho)|javal/i };
const spread = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor(i * (list.length - 1) / (most - 1))]));
for (const code of process.argv.slice(2).length ? process.argv.slice(2) : ABROAD) {
    if (smallRoad(code)) continue;
    const { T, ask } = open(code), fix = read(`${here}/fix/${code}.json`, {}), hide = new Set((fix.hide || []).map((n) => T.keyOf(n)));
    const all = read(`${cache}/${code}/built.json`), out = {}, report = [], shown = [];
    const special = OWN[code] || [];
    const letters = [...alphabet(code), ...special];
    if (code === 'tr') letters.sort((a, b) => a.localeCompare(b, code));
    for (const letter of letters) {
        const base = flat(letter);
        const mine = all.filter(({ name }) => { const first = name[0].toLocaleLowerCase(code); return special.includes(first) || special.includes(letter) ? first === letter : flat(name)[0] === letter; });
        const good = mine.filter(({ n, name, looks, latin, g }) => looks >= 15 && (!latin || g.includes('D')) && !FAMILY.has(n) && !PIG.test(n) && !hide.has(T.keyOf(name)) && !(FRESH.includes(code) && (BAD[code].test(name) || FAMILY_NAME.test(name))) && name.length <= 34 && !/[\/,;:]/.test(name)
            && !/idae$|inae$|iformes$|artige$|ähnliche$|(oidea|oidei|odea|odei|acea|omorpha|odonta|somata|phasmatodea|elasmaria|terrapene|kształtne)$/i.test(name) && !PIG_WORDS[code].test(name) && !(g.includes('D') && /(poda|ischia|morpha|sauria|saurier|raptora|raptoria|ceratopsia|cephalia|tanurae|phora|oidea|formes|theria)$/i.test(n))).map((a) => ({ ...a }));
        // the game's own word on a name
        const once = new Map();
        for (const a of good) { const got = ask(base, a.name); if (got.is !== 'yes' || got.name !== a.name) continue; a.looks = got.looks; a.p = got.photo; const had = [...once.values()].find((b) => (a.p && b.p === a.p) || T.keyOf(b.name) === T.keyOf(a.name)); if (!had) once.set(a.q, a); }
        const list = [...once.values()].filter((a) => a.looks).sort((a, b) => b.looks - a.looks), photo = list.filter((a) => a.p), P = (a) => T.pointsOf(a.looks);
        const row = (a) => [a.name, a.looks, a.p || 0], tier = (from, to) => photo.filter((a) => P(a) >= from && P(a) < to);
        const one = { count: mine.length, known: tier(0, 40).slice(0, PHOTOS).map(row), uncommon: tier(40, 72).slice(0, PHOTOS).map(row), rare: tier(72, 101).slice(-RARE).map(row), kinds: {} };
        for (const [kind, is] of Object.entries(kinds)) { const some = list.filter((a) => is(a.g)); if (some.length) one.kinds[kind] = [...some.slice(0, KNOWN), ...spread(some.slice(KNOWN), MOST - KNOWN)].map((a) => [a.name, a.looks]); }
        const names = new Set([...one.known, ...one.uncommon, ...one.rare, ...Object.values(one.kinds).flat()].map(([n]) => n)); report.push(`${letter} ${names.size}`);
        const small = (code === 'tr' && letter === 'ü') || (code === 'ru' && letter === 'й');
        if (names.size < (small ? 3 : 8) || one.known.length + one.uncommon.length + one.rare.length < (small ? 2 : 3)) { report.push(`(${letter} left out)`); continue; }
        out[letter] = one; const by = new Map(list.map((a) => [a.name, a])); shown.push(...[...names].map((n) => `${n} | ${by.get(n).n} | ${by.get(n).looks}`));
    }
    const target = `${root}/data/rare/abroad/${code}/letters.json`;
    const newline = fs.existsSync(target) && fs.readFileSync(target, 'utf8').includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(target, JSON.stringify(out).replace(/("[^"]":\{"count")/g, `${newline}$1`));
    fs.writeFileSync(`${cache}/${code}/shown.txt`, [...new Set(shown)].join('\n'));
    console.log(code, new Set(shown).size, 'names shown |', report.join(', '));
}
