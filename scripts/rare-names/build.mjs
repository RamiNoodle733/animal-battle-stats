// Rebuild English page titles, redirects and group memberships from the local November dump.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { flat, keyOf } from '../../astro/src/lib/rare.mjs';
import { here, ordered, pairs, linesOf, readJSON } from './files.mjs';
import { plant, PEOPLE, PIGPAGE, NOISE, HOLY } from './exclude.mjs';
import { finish, has } from './write.mjs';
const get = f => readJSON(here + f);
const lines = f => zlib.gunzipSync(fs.readFileSync(here + 'd4/' + f + '.gz')).toString('utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
const BY = Object.fromEntries(pairs('by')), SAY = Object.fromEntries(pairs('say')), ALONE = Object.fromEntries(pairs('alone'));
const PIGS = new Set(linesOf('pigs')), POUCH = new Set(linesOf('pouch')), ONLY_SOUNDS = new Set(linesOf('only_sounds'));
const LAST = ordered('last').map(([source, group]) => [new RegExp(source), group]);
const GAPS = ordered('gaps').map(([wide, more, source]) => [wide, more, new RegExp(source)]);
const hand = ordered('hand').map(([line]) => line);
const V = new Map(lines('views.tsv').map(([t, v]) => [t.replace(/_/g, ' '), +v]));
for (const [t, v] of Object.entries(get('looks.json')))
    if (!V.get(t))
        V.set(t, v);
const animals = new Map(); // by page title
const strip = (t) => t.replace(/ \([^)]*\)$/, '');
const add = (a, groups) => {
    if (!a.t)
        return;
    const had = animals.get(a.t) || { q: a.q, t: a.t, s: a.s || null, n: a.n, g: new Set(), names: new Map(), fresh: true };
    for (const x of groups)
        had.g.add(x);
    if (a.s && !had.s)
        had.s = a.s;
    animals.set(a.t, had);
    return had;
};
for (const f of fs.readdirSync(here).filter((f) => /^g-.*\.json$/.test(f)))
    for (const a of get(f))
        add(a, [f.slice(2, -5)]);

// The complete lists: what is missing in the short ones still gets its group (a rail is a bird, not a dinosaur)
for (const f of fs.readdirSync(here + 'g2'))
    if (BY[f.slice(0, -5)])
        for (const a of get('g2/' + f))
            animals.get(a.t)?.g.add(f.slice(0, -5));
for (const [f, g] of [['x-common.json', []], ['x-dogs.json', ['dogbreed']], ['x-cats.json', ['Felidae', 'catbreed']], ['x-horses.json', ['horsebreed']]])
    for (const a of get(f))
        if (animals.has(a.t) || f !== 'x-common.json' || !plant.test(strip(a.t)))
            add(a, g);
for (const a of get('all.json'))
    add(a, a.g || []);

// pages a look by eye found (cand/): real animals that Wikidata's groups had missed
for (const [t, letters] of pairs('selected')) {
    const a = add({ t, q: null }, []);
    a.letters = letters;
    a.found = true;
}

// by hand: everyday words, mixes and coats. "typed name = page title" makes a name, "page title : groups" makes an animal
for (const l of hand)
    if (/ : /.test(l)) {
        const [t, g] = l.split(' : ');
        const a = add({ q: null, t: t.trim(), n: 20 }, []);
        a.letters = g.trim() === '-' ? '' : g.trim();
    }
const latin = (a, text) => {
    const f = flat(text);
    return f === flat(a.s || '-') || /^[a-z]+(idae|inae|iformes|oidea|oidei|ini|ales|morpha|formes)$/.test(f) || (/^[a-z]+ [a-z]+( [a-z]+)?$/.test(f) && /(us|a|um|is|i|ae|ensis|es|ii|ens|or|ax|ix|ops|e|on|o|ys)$/.test(f) && f.split(' ')[0] === flat(a.s || '').split(' ')[0]);
};
const good = (text, title) => {
    const f = flat(text);
    return f.length > 1 && f.split(' ').length <= 6 && (title || !NOISE.test(f)) && !PEOPLE.test(f) && !HOLY.test(f) && !/[:/|]/.test(text) && !/\d{3}/.test(text);
};

// one name can be written in many ways: "Horse Fly", "Horse fly", "Horseflies"
const ways = (had, t, v) => {
    had.all ||= new Map();
    had.all.set(t, (had.all.get(t) || 0) + v);
    return had;
};
const shorter = (a, b) => {
    const x = flat(a), y = flat(b);
    return x.length < y.length && x.split(' ').length === y.split(' ').length;
};
const name = (a, text, w) => {
    const t = strip(text);
    if (!good(t, w > 4))
        return;
    const k = keyOf(t);
    if (k.length < 2)
        return;
    const had = a.names.get(k);
    const v = V.get(text) || 0;
    if (!had || had.w < w)
        a.names.set(k, ways({ text: t, w, v: (had?.v || 0) + v, all: had?.all }, t, v));
    else {
        had.v += v;
        ways(had, t, v);
    }
};

// Everything else in the complete lists that people have an English name for: the title of its page, or a redirect that ends like one ("basket star", "ivory snail")
{
    const texts = new Map();
    for (const [to, text, part] of lines('red.tsv')) {
        const t = to.replace(/_/g, ' ');
        if (!part && !animals.has(t)) {
            if (!texts.has(t))
                texts.set(t, []);
            texts.get(t).push(text);
        }
    }
    const ends = new Map();
    for (const a of animals.values()) {
        const w = flat(strip(a.t)).split(' ');
        if (w.length > 1 && !latin(a, strip(a.t)))
            ends.set(w.at(-1), (ends.get(w.at(-1)) || 0) + 1);
    }
    const last = (text) => {
        const w = flat(strip(text)).split(' ');
        return w.length > 1 && (ends.get(w.at(-1)) || 0) >= 3;
    };
    let more = 0;
    for (const f of fs.readdirSync(here + 'g2')) {
        const g = f.slice(0, -5);
        if (g === 'Sarcopterygii')
            continue;
        for (const a of get('g2/' + f)) {
            if (!a.t || PIGPAGE.test(a.t) || !V.get(a.t))
                continue;
            const had = animals.get(a.t);
            if (had) {
                if (had.listed)
                    had.g.add(g);
                continue;
            }
            if (/^(list|lists) of /i.test(a.t))
                continue;
            const own = !latin(a, strip(a.t)) && good(strip(a.t), true) && last(a.t);
            if (!own && !(texts.get(a.t) || []).some((x) => !latin(a, strip(x)) && good(strip(x)) && last(x)))
                continue;
            const one = add(a, [g]);
            one.listed = true;
            more++;
        }
    }
    console.log('from the complete lists', more);
}
for (const a of [...animals.values()]) {
    if (PEOPLE.test(flat(a.t)) || PEOPLE.test(flat(a.s || '')) || PIGS.has(a.t) || (a.g.has('Primates') && /^homo/i.test(a.s || ''))) {
        animals.delete(a.t);
        continue;
    }
    a.v = V.get(a.t.replace(/_/g, ' ')) || 0;
    name(a, a.t, 9);
    if (a.s)
        name(a, a.s, 5);
}
for (const [to, text, part] of lines('red.tsv')) {
    const a = animals.get(to.replace(/_/g, ' '));
    if (!a)
        continue;
    if (!part)
        a.v += V.get(text) || 0;
    name(a, text, part ? 2 : 4);
}
for (const [text, to] of lines('extra.tsv')) {
    const a = to && animals.get(to.replace(/_/g, ' '));
    if (a?.found) {
        a.v += V.get(text) || 0;
        name(a, text, 4);
    }
}
const alt = get('n-altc.json'), byQ = new Map([...animals.values()].filter((a) => a.q).map((a) => [a.q, a]));
for (const [q, l] of Object.entries(alt)) {
    const a = byQ.get(q);
    if (a)
        for (const t of l)
            name(a, t, 3);
}
for (const x of get('all.json')) {
    const a = animals.get(x.t);
    if (a)
        for (const t of x.r || [])
            name(a, t, 3);
}

// Index existing spellings once so a correction need not scan all 64,000 animals.
const owners = new Map();
for (const a of animals.values())
    for (const k of a.names.keys()) {
        if (!owners.has(k))
            owners.set(k, []);
        owners.get(k).push(a);
    }
const lost = [];
for (const l of hand)
    if (/ ==? /.test(l)) {
        const only = / == /.test(l), [typed, to] = l.split(/ ==? /).map((x) => x.trim());
        const a = animals.get(to);
        if (!a) {
            lost.push(l);
            continue;
        }
        const k = keyOf(typed);
        for (const o of owners.get(k) || [])
            if (o !== a && (only || o.names.get(k)?.w < 9))
                o.names.delete(k);
        if (!owners.has(k))
            owners.set(k, []);
        if (!owners.get(k).includes(a))
            owners.get(k).push(a);
        a.names.set(k, { text: typed.replace(/^./, (c) => c.toUpperCase()), w: 8, v: 0, hand: true });
    }
for (const a of animals.values())
    a.q ||= 'x' + crypto.createHash('md5').update(a.t).digest('hex').slice(0, 9); // the name of its photo

// how most people write a name, in the singular, with capitals only where a page title has them
const CAP = new Map();
for (const a of animals.values())
    if (!a.g.has('dogbreed') && !a.g.has('catbreed') && !a.g.has('horsebreed') && !/^d|H|C/.test(a.letters || ''))
        for (const x of a.t.split(/[ -]/).slice(1)) {
            const k = x.toLowerCase();
            CAP.set(k, (CAP.get(k) || 0) + (x !== k ? 1 : -1));
        }
const calm = (t) => t.split(' ').map((x, i) => (i ? x.split('-').map((y, j) => ((CAP.get(y.toLowerCase()) || 0) > 0 || (j && /^[A-Z]/.test(y) === false) ? y : y.toLowerCase())).join('-') : x)).join(' ');
for (const a of animals.values())
    for (const x of a.names.values()) {
        if (x.hand || !x.all)
            continue;
        const l = [...x.all];
        const least = Math.min(...l.map(([t]) => flat(t).replace(/ /g, '').length));
        const one = l.filter(([t]) => flat(t).replace(/ /g, '').length === least).sort((p, q) => q[1] - p[1])[0][0];
        if (x.w === 9 && !/(ies|[^aeious]es|[bdfgklmnrtwy]s)$/.test(x.text))
            continue;
        if (x.w === 9 && /(ops|ochs|aves|thyes|formes|thrips|glires|ithes|saurus|ures|ales)$/i.test(x.text))
            continue;
        x.text = x.w === 9 ? one : calm(one);
    }

// an animal whose page has a Latin title goes by its best-known everyday name
for (const a of animals.values()) {
    a.name = SAY[a.t] || strip(a.t);
    if (a.t === 'Gorilla')
        continue;
    if (!latin(a, a.name) && flat(a.name) !== flat(a.s || '-'))
        continue;
    const say = [...a.names.values()].filter((x) => !latin(a, x.text) && !(a.g.has('Dinosauria') && x.w < 9) && !/^[a-z]+(ia|ida|ina|inae|ata|poda|morpha|oidea|formes|saurus|ptera|theria)$/.test(flat(x.text)) && (x.hand || x.v >= Math.max(25, a.v * 0.04) || (x.w === 3 && / /.test(a.t)))).sort((x, y) => (y.hand ? 1e9 : y.v) - (x.hand ? 1e9 : x.v))[0];
    if (say)
        a.name = say.text.replace(/^./, (c) => c.toUpperCase());
    else
        a.latin = true;
}
for (const a of animals.values()) {
    const x = a.names.get(keyOf(a.name));
    if (x && !SAY[a.t] && shorter(x.text, a.name))
        a.name = x.text.replace(/^./, (c) => c.toUpperCase());
}

// a snake is no lizard, a bird no dinosaur, a breed no wild dog

// no scientific group: then its last word says what it is ("Fur seal", "River dolphin", "Racing pigeon")
const byWord = (name) => LAST.find(([word]) => word.test(flat(name)))?.[1] || '';

// Wikidata's lists have gaps: no koala among the marsupials, no "giant Canada goose" among the geese. The end of a name fills them, inside the wide group that is known.
const lettersOf = (a) => {
    let l = narrow(a);
    const own = ALONE[a.name || strip(a.t)];
    if (own !== undefined && (!l || ['', 'eM', 'dWM', 'yi', 'rM', 'HM'].includes(own)))
        return own;
    const f = flat(a.name || strip(a.t));
    if (l.includes('M') && !l.includes('m') && (POUCH.has((a.s || '').split(' ')[0]) || POUCH.has(a.t.split(' ')[0])))
        l = 'm' + l;
    for (const [wide, more, end] of GAPS)
        if (l.includes(wide) && !l.includes(more) && end.test(f) && !(more === 'r' && l.includes('m')) && !(more === 'c' && /marsupial|tasmanian|sea /.test(f)))
            l = more === 'n' ? 'n' + l.replace('z', '') : more + l;
    return l;
};
const narrow = (a) => {
    if (a.letters !== undefined)
        return a.letters;
    const l = new Set([...a.g].flatMap((g) => [...(BY[g] || '')]));
    if (!l.size)
        for (const x of byWord(strip(a.t)) || byWord(a.name))
            l.add(x);
    if (l.has('n'))
        l.delete('z');
    if (l.has('v')) {
        l.delete('D');
        l.delete('x');
    }
    if (l.has('D'))
        l.add('x');
    if (l.has('d')) {
        l.delete('W');
        l.add('M');
    }
    return [...l].join('');
};

// general names: "green mamba" out of "Eastern green mamba", "goldfinch" out of "European goldfinch"
const known = new Map();
for (const a of animals.values())
    for (const [k, x] of a.names)
        if (x.w > 2) {
            const had = known.get(k);
            if (!had || had.v < a.v)
                known.set(k, a);
        }
{
    const ends = new Map();
    for (const a of animals.values()) {
        if (a.v < 100)
            continue;
        const mine = new Set();
        for (const x of a.names.values()) {
            if (latin(a, x.text))
                continue;
            const w = flat(x.text).split(' ');
            for (let i = 1; i < w.length; i++) {
                const s = w.slice(i).join(' ');
                if (s.length > 3 && (w.length - i > 1 || s.length > 4))
                    mine.add(s);
            }
        }
        for (const s of mine) {
            const had = ends.get(s) || { n: 0, best: null };
            had.n++;
            if (!had.best || had.best.v < a.v)
                had.best = a;
            ends.set(s, had);
        }
    }
    let more = 0, moved = 0;
    for (const [s, { n, best }] of ends) {
        const k = keyOf(s);
        const own = known.get(k);
        if (!own) {
            if ((n > 1 || s.includes(' ')) && best.v >= 200 && good(s)) {
                best.names.set(k, { text: s, w: 6, v: 0 });
                more++;
            }
        }
        else if (own !== best && own.found && own.v < best.v && keyOf(own.t) === k && lettersOf(own) === lettersOf(best)) {
            animals.delete(own.t);
            for (const [kk, x] of own.names)
                if (!best.names.has(kk))
                    best.names.set(kk, x);
            moved++;
        }
    }
    console.log('general names', more, 'pages that only list others', moved);
}

// A plain word counts like the best-known animal it stands for: "robin" has the look-ups of the European robin, not those of a page that only lists robins.

// By hand ("Foal > Horse") where the longer name doesn't end with the word.
const plain = (x) => [...new Set([strip(x.t), x.name])].filter((n) => !latin(x, n) && !/^[A-Z][a-z]+ [a-z]+(us|a|um|is|i|ae)$/.test(x.latin ? n : ''));
{
    const tails = new Map();
    for (const b of animals.values()) {
        if (!b.v || b.latin || ONLY_SOUNDS.has(b.t))
            continue;
        const ks = new Set();
        for (const n of plain(b)) {
            const w = n.split(' ');
            for (let i = 1; i < w.length; i++)
                ks.add(keyOf(w.slice(i).join(' ')));
        }
        for (const k of ks) {
            if (!tails.has(k))
                tails.set(k, []);
            tails.get(k).push(b);
        }
    }
    const kin = (a, b) => {
        const x = lettersOf(a), y = lettersOf(b);
        return [...x].every((l) => y.includes(l)) || (y && [...y].every((l) => x.includes(l)));
    };
    const top = (a, k, v) => (tails.get(k) || []).reduce((had, b) => (b !== a && b.v > (had?.v || v) && kin(a, b) ? b : had), null);
    for (const a of animals.values()) {
        if (!a.v)
            continue;
        for (const n of plain(a)) {
            const b = top(a, keyOf(n), a.as?.v || a.v);
            if (b)
                a.as = b;
        }
    }
    for (const l of hand)
        if (/ > /.test(l)) {
            const [word, to] = l.split(' > ').map((x) => x.trim());
            const a = animals.get(word), b = animals.get(to);
            if (!a || !b) {
                lost.push(l);
                continue;
            }
            a.as = b.as || b;
            if (!lettersOf(a))
                a.letters = lettersOf(b);
        }
    // "goldfinch" is only another name of a rare one here, and a better-known animal ends with it: then that one has the name too
    let shared = 0;
    const most = new Map();
    for (const a of animals.values())
        for (const [k, x] of a.names)
            if (x.w > 2) {
                const had = most.get(k);
                if (!had || had.v < (a.as?.v || a.v))
                    most.set(k, { a, v: a.as?.v || a.v, text: x.text });
            }
    for (const [k, { a, v, text }] of most) {
        if (plain(a).some((n) => keyOf(n) === k) || latin(a, text))
            continue;
        const b = top(a, k, v);
        if (b && !b.names.has(k)) {
            b.names.set(k, { text, w: 6, v: 0 });
            shared++;
        }
    }
    console.log('plain words that count like their best-known animal', [...animals.values()].filter((a) => a.as).length, 'names shared', shared);
}

// Old scientific names ("calandra ferruginea"): two or three Latin words, and the last one is no everyday word for an animal ("cape cobra")
const LASTS = new Map();
for (const a of animals.values()) {
    if (a.latin)
        continue;
    const w = flat(a.name).split(' ');
    if (w.length > 1)
        LASTS.set(w.at(-1), (LASTS.get(w.at(-1)) || 0) + 1);
}
const synonym = (text) => {
    const f = flat(text), w = f.split(' ');
    return /^[a-z]+ [a-z]+( [a-z]+)?$/.test(f) && w.slice(1).every((x) => /(us|a|um|is|i|ae|es|ii|ens|ops|on|os|ix|ax|ex|yx|o)$/.test(x)) && !LASTS.has(w.at(-1));
};
{
    const shards = {};
    const POPULAR = 4000;
    const into = (id, a, info, text) => {
        if (/\b(odds|bets?|betting|wagers?|wagering|gambl\w*)\b/i.test(text))
            return;
        const s = shards[id] ||= { animals: [], names: [], at: new Map() };
        if (!s.at.has(a)) {
            s.at.set(a, s.animals.length);
            s.animals.push(info);
        }
        s.names.push(`${text}|${s.at.get(a)}`);
    };
    for (const l of 'abcdefghijklmnopqrstuvwxyz0')
        shards[l] = { animals: [], names: [], at: new Map() };
    const seen = (a) => a.as?.v || a.v;
    for (const a of [...animals.values()].sort((x, y) => seen(y) - seen(x))) {
        if (!seen(a)) {
            continue;
        }
        const info = [a.name, seen(a), has(a.q) || (a.as ? has(a.as.q) : 0), lettersOf(a), ...(a.as ? [a.latin ? 1 : 0, a.as.name] : a.latin ? [1] : [])];
        for (const [k, x] of a.names) {
            if (x.w < 9 && !x.hand && x.w !== 3 && x.v < (a.listed ? 25 : 6) && latin(a, x.text))
                continue;
            if (x.w < 9 && !x.hand && x.w !== 5 && x.v < 15 && synonym(x.text)) {
                continue;
            }
            const text = flat(x.text) === flat(a.name) ? a.name : x.text.toLowerCase();
            const l = /[a-z]/.test(k[0]) ? k[0] : '0';
            const two = l === '0' ? '0' : k.slice(0, 2).replace(/[^a-z]/g, '0');
            if (two !== l)
                into(two, a, info, text);
            if (l === '0' || seen(a) >= POPULAR && (x.w === 9 || x.hand || x.v >= 40 || x.w === 6))
                into(l, a, info, text);
        }
    }
    finish(shards, V, lost);
}
