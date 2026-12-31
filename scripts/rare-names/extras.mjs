import fs from 'node:fs';
import { ASKS, LISTS, fits, flat, pointsOf } from '../../astro/src/lib/rare.mjs';
import { SHY, NEVER } from './exclude.mjs';
import { here, output, pairs, readJSON } from './files.mjs';
const photo = readJSON(here + 'photo.json');
// Later photo batches accompany answers, but do not reshuffle published examples.
const original = new Set(readJSON(here + 'used.json'));
const seen = new Map();
for (const f of fs.readdirSync(output + 'names'))
    for (const [n, v, p, g, , , extra] of readJSON(output + 'names/' + f).animals)
        if (!seen.has(n))
            seen.set(n, { n, v, p, g, shown: extra?.shown || n, pts: pointsOf(v) });
const all = [...seen.values()];
const odd = new Set(JSON.parse(fs.readFileSync(here + 'rebuilt-latin.json', 'utf8')).filter((n) => !/^(tyrannosaurus|velociraptor|triceratops|stegosaurus|megalodon|smilodon|spinosaurus|brachiosaurus|ankylosaurus|diplodocus|allosaurus)/i.test(n)));
const bare = (t) => [t, t.replace(/ed$/, ''), t.replace(/d$/, ''), t.replace(/s$/, '')];
const clear = (id, name) => {
    const words = LISTS[id];
    if (!words)
        return true;
    const tokens = flat(name).split(' ');
    if (id === 'beast')
        return tokens.length > 1 ? words.includes(tokens[0]) && !words.includes(tokens.join('')) : words.some((w) => name.toLowerCase().startsWith(w) && words.includes(name.toLowerCase().slice(w.length)));
    if (tokens.some((t) => bare(t).some((x) => words.includes(x))))
        return true;
    if (id === 'number' || id === 'place')
        return id === 'place' && tokens.some((t) => words.some((w) => w.length > 4 && t.startsWith(w)));
    return tokens.some((t) => words.some((w) => w.length > 2 && t.length - w.length > 2 && (t.startsWith(w) || t.endsWith(w))));
};
const ladders = {}, report = [];
const present = new Set(fs.readdirSync(output + 'names').flatMap(f => readJSON(output + 'names/' + f).animals.map(a => a[2]).filter(Boolean)));
const order = [...original].filter(id => present.has(id));
for (const [id, at] of pairs('credit-order').sort((a, b) => a[1] - b[1])) order.splice(at, 0, id);
const used = new Set([...order, ...present].filter(id => present.has(id)));
for (const id of Object.keys(ASKS)) {
    const list = all.filter((a) => fits(id, a.n, a.g) && clear(id, a.n) && !NEVER.test(a.n));
    const well = list.filter((a) => a.v >= 1000).length;
    const pool = list.filter((a) => original.has(a.p) && !odd.has(a.n) && !SHY.test(flat(a.n)) && a.n.length < 26);
    const ladder = [];
    for (const want of [12, 40, 66, 92]) {
        const near = pool.filter((a) => !ladder.includes(a) && Math.abs(a.pts - want) <= 15).sort((x, y) => Math.abs(x.pts - want) - Math.abs(y.pts - want))[0];
        if (near)
            ladder.push(near);
    }
    if (ladder.length < 4)
        for (const want of [12, 40, 66, 92]) {
            if (ladder.some((a) => Math.abs(a.pts - want) <= 15))
                continue;
            const near = list.filter((a) => !odd.has(a.n) && !SHY.test(flat(a.n)) && a.n.length < 26 && Math.abs(a.pts - want) <= 10).sort((x, y) => y.v - x.v)[0];
            if (near)
                ladder.push(near);
        }
    ladders[id] = ladder.sort((x, y) => x.pts - y.pts).map((a) => [a.shown, a.v, original.has(a.p) ? a.p : 0]);
    report.push(`${id} ${list.length}/${well}/${pool.length} ${ladder.map((a) => `${a.n} ${a.pts}`).join(', ')}`);
}
// Preserve daily-only examples from scripts/rare-calendar.mjs on a names rebuild.
if (fs.existsSync(output + 'ladders.json')) {
    for (const [id, rows] of Object.entries(readJSON(output + 'ladders.json'))) {
        if (!ASKS[id]) ladders[id] = rows;
    }
}
fs.writeFileSync(output + 'ladders.json', JSON.stringify(ladders));
fs.writeFileSync(output + 'credits.json', JSON.stringify(Object.fromEntries([...used].map((q) => [q, [photo[q].by || 'Wikimedia Commons', photo[q].l, photo[q].f.replace('File:', '')]]))));
fs.writeFileSync(output + 'count.json', JSON.stringify({ animals: all.length }));
fs.writeFileSync(here + 'rebuilt-used.json', JSON.stringify([...used]));
console.log('animals', all.length, 'photos', used.size);
console.log(report.join('\n'));
