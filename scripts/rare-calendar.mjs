// node scripts/rare-calendar.mjs [en de ...]  (no network or source cache).
// Reproducible from the published name files. Never redeal old challenge links.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { argv } from 'node:process';
import { ABROAD, alphabet, makeTongue } from '../astro/src/lib/rare-abroad.mjs';
import { smallRoad } from '../astro/src/lib/rare-editions.mjs';
import * as daily from '../astro/src/lib/rare-daily.mjs';
import * as original from '../astro/src/lib/rare.mjs';
import { example } from '../astro/src/lib/rare-lists.mjs';
import { utcDay } from '../lib/game-day.mjs';
import { SHY, NEVER } from './rare-names/exclude.mjs';
import { eitherJa } from './rare-abroad/where.mjs';

import { FROM } from '../astro/src/lib/heard.mjs';
export const CHANGE = utcDay(Date.UTC(2027, 0, 6));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const words = line => line.split(' ');
const types = words('cat dog shark bear whale snake owl frog spider duck deer bat crab dino squid butterfly bee insect seal parrot penguin lizard turtle wolf anybird anyfish mammal reptile');
const tricks = words('colour food beast');
const pairs = words('bee+butterfly frog+lizard bear+deer parrot+penguin turtle+lizard owl+parrot seal+penguin shark+whale bat+spider turtle+duck shark+squid insect+spider bear+penguin snake+spider squid+crab parrot+butterfly snake+lizard bear+wolf cat+dog shark+seal frog+snake duck+parrot shark+snake turtle+snake owl+duck bear+cat spider+bee bat+snake shark+dino parrot+bear deer+duck frog+duck bear+shark squid+snake penguin+shark butterfly+bat parrot+bat duck+penguin shark+turtle');
const open = words('cat dog anybird anyfish mammal reptile insect whale snake wolf farm ocean africa australia asia europe northamerica southamerica');
const firstChoices = words('shark+whale cat+dog turtle+snake insect+spider bear+wolf frog+snake bear+cat snake+lizard');
const lastChoices = words('stripes spots horns shell nolegs legs8 webbed flippers nocturnal noflight');
export const playful = words('parrot+penguin owl+parrot bee+butterfly bear+penguin shark+dino shark+squid bear+shark turtle+duck spider+bee shark+seal shark+turtle seal+penguin penguin+shark parrot+butterfly bat+spider squid+crab frog+lizard');
const isLetter = id => id.length === 1 || id.startsWith('has') || id[1] === '+';
const unique = list => [...new Set(list)];

export function edition(code, building) {
    const en = code === 'en';
    const folder = en ? 'data/rare/' : 'data/rare/abroad/' + code + '/';
    const file = en ? 'data/rare-days.json' : folder + 'game.json';
    const game = building?.game ?? read(file);
    const plan = en ? game : game.plan;
    const rules = en ? daily : makeTongue(code, game, game.count);
    const ladders = building?.ladders ?? read(folder + 'ladders.json');
    const traits = {};
    if (en) for (const id of Object.keys(daily.TRAITS)) traits[id] = new Set(read(folder + 'traits/' + id + '.json').names);
    const animals = new Map();
    const files = new Map();
    for (const name of fs.readdirSync(folder + 'names')) {
        const data = read(folder + 'names/' + name);
        files.set(name.slice(0, -5), data);
        for (const row of data.animals) {
            const [name, looks, , groups, latin, as] = row;
            // Keep familiar dinosaur names such as Triceratops. Don't count spelling
            // variants or short words scored as another page as extra animals.
            if (!looks || as || (latin && !groups.includes('D')) || animals.get(name)?.[1] >= looks) continue;
            animals.set(name, row);
        }
    }
    const all = [...animals.values()].sort((a, b) => b[1] - a[1]);
    const known = all.filter(a => en ? a[1] > 10000 : smallRoad(code) ? a[1] >= game.count.familiar : rules.pointsOf(a[1]) <= 62);
    const fits = (id, [name, , , groups]) => {
        if (!en) return rules.fits(id, name, groups);
        if (traits[id]) return traits[id].has(name);
        if (id.startsWith('has')) return daily.ASKS[id][2].word(daily.flat(name));
        return id.split('+').some(part => original.fits(part, name, groups));
    };
    const empty = { animals: [], names: [] };
    const books = new Map();
    const ask = (id, typed) => {
        const starts = rules.filesFor(typed, id);
        // Each English prefix has the same dictionary for every question.
        // Reuse it for bulk audits without retaining a copy per trait.
        const trait = starts.at(-1)?.startsWith('@') && starts.pop();
        const key = starts.join();
        if (!books.has(key)) {
            books.set(key, rules.bookOf(...starts.map(start => files.get(start) || empty)));
        }
        const book = books.get(key);
        if (trait) {
            if (!files.has(trait)) files.set(trait, daily.bookOf(read(folder + 'traits/' + id + '.json')).only);
            book.only = files.get(trait);
        }
        return rules.judge(id, typed, book);
    };
    return { code, en, game, file, folder, plan, rules, ladders, traits, all, known, fits, ask };
}

const familiar = {
    stripes: 'Zebra', spots: 'Giraffe', horns: 'Rhinoceros', shell: 'Turtle', flippers: 'Walrus',
    webbed: 'Duck', nolegs: 'Snake', legs8: 'Spider', hooves: 'Horse', farm: 'Chicken',
    ocean: 'Dolphin', desert: 'Camel', africa: 'Lion', australia: 'Kangaroo', asia: 'Tiger',
    europe: 'Red fox', northamerica: 'Bison', southamerica: 'Jaguar', arctic: 'Polar bear',
    nocturnal: 'Owl', noflight: 'Ostrich'
};

// Use names with pictures the game already shows. Never promote an “also”
// answer (one possible kind of an animal) into a statement about the whole group.
function examples(e, id, pool) {
    const picked = [];
    const matches = pool.filter(row => e.fits(id, row) && (!e.en || id.split('+').every(part => example(part, row[0]))));
    const offset = [...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 0) % 13;
    for (const want of [10, 34 + offset, 58 + offset, 83 + offset]) {
        const diff = a => want === 10 && a[0] === familiar[id] ? -1 : Math.abs(e.rules.pointsOf(a[1]) - want);
        const row = matches.filter(a => !picked.includes(a)).sort((a, b) => diff(a) - diff(b) || a[0].length - b[0].length)
            .find(([name, looks]) => {
                const got = e.ask(id, name);
                return got.name === name && taken(e.code, got, looks);
            });
        if (row) picked.push(row);
    }
    return picked.sort((a, b) => b[1] - a[1]).map(a => a.slice(0, 3));
}

// Two choices let a child answer a small group in their own language. Use
// the game's own labels and the language's word for "or".
function addPair(e, id) {
    const { game, code } = e;
    const parts = id.split('+');
    const group = !isLetter(id);
    const join = new Intl.ListFormat(code, { type: 'disjunction' });
    const lines = group ? parts.map(part => game.asks[part][0]) : parts.map(part => part.toLocaleUpperCase(code));
    if (group && (code !== 'de' || /^Ein/i.test(lines[1]))) lines[1] = lines[1][0].toLocaleLowerCase(code) + lines[1].slice(1);
    const prompt = code === 'ja' ? (group ? lines.join('か、') : '「' + lines.join('」か「') + '」で始まる動物')
        : group ? join.format(lines) : game.asks.starts[0].replace('{letter}', join.format(lines));
    if (prompt.length > 48) return false;
    const refusal = code === 'ar' ? (group ? parts.map(part => game.asks[part][1]).join(' ') : game.asks.starts[1].replace('{letter}', join.format(lines))) : game.lines['Try again'];
    game.asks[id] = [prompt, code === 'ja' ? eitherJa(id) : refusal];
    return true;
}

// Whether a typed name is taken as the animal with these look-ups. In Japanese a name everybody knows counts more of them (count.seen).
export const taken = (code, got, looks) => got.is === 'yes' && !got.slip && (smallRoad(code) ? got.looks >= looks : got.looks === looks);

export function banks(e) {
    const { en, code, known, ladders, all, fits } = e;
    const letters = [...alphabet(code)].filter(l => !'qx'.includes(l) && (code !== 'ja' || ladders[l]));
    const candidates = en ? [...types, ...tricks, ...Object.keys(daily.TRAITS), ...letters, ...letters.map(l => 'has' + l), ...pairs].filter(id => daily.ASKS[id])
        : [...types, ...tricks, ...letters, ...letters.map(l => 'has' + l), ...pairs];
    if (code === 'ja') candidates.push('four', 'five', 'six', 'long', 'endsn');
    if (code === 'ar') candidates.push('four', 'five', 'six', 'long');
    // A pair of initials can include a scarce letter without making anybody rely on it.
    if (!en) for (let i = 0; i < letters.length - 1; i += 2) candidates.push(letters[i] + '+' + letters[i + 1]);
    const pool = en ? all.filter(([name, , image]) => image && name.length <= 24 && !SHY.test(name) && !NEVER.test(name)
        && !/idae$|inae$|sauria$|^dinosaur$|argonaut|aurochs|belemnite|cetacean|kissing |lobodontine|lovebird|[–—]/i.test(name))
        : [...new Map(Object.entries(ladders).filter(([id]) => !id.includes('+') && !id.startsWith('has')).flatMap(([, list]) => list)
            .map(([name]) => [name, all.find(a => a[0] === name)])).values()].filter(Boolean);
    const available = new Map();
    for (const id of candidates) {
        if (id === 'hasz') continue;
        if (!en && id.includes('+') && !addPair(e, id)) continue;
        if (code === 'ja') {
            const accepted = new Set();
            for (const row of all) {
                if (!fits(id, row)) continue;
                const got = e.ask(id, row[0]);
                if (taken(code, got, row[1])) accepted.add(got.as || got.name);
                if (accepted.size >= 60) break;
            }
            if (accepted.size < 60) continue;
        }
        const matches = known.filter(a => fits(id, a));
        if (matches.length < 15) continue;
        const typed = new Set();
        for (const [name, views] of matches) {
            const got = e.ask(id, name);
            if (taken(code, got, views)) typed.add(got.as || got.name);
            if (typed.size >= 15) break;
        }
        if (typed.size < 15) continue;
        if (!ladders[id]) {
            const rows = examples(e, id, pool);
            if (rows.length < 3) continue;
            ladders[id] = rows;
        }
        available.set(id, matches.length);
    }
    const count = id => available.get(id) || 0;
    const ids = [...available.keys()];
    const byCount = (a, b) => count(b) - count(a);
    const easy = [...open, ...(!en ? firstChoices : [])].filter(id => count(id)).slice(0, en ? 18 : 14);
    const fun = [...tricks, ...(en ? lastChoices : playful)].filter(id => count(id)).slice(0, 13);
    for (const id of ids) {
        if (fun.length >= 12) break;
        if (!easy.includes(id) && !fun.includes(id) && !isLetter(id)) fun.push(id);
    }
    const simple = [...ids.filter(id => id.length === 1).sort(byCount).slice(0, 8), ...ids.filter(id => id.startsWith('has')).sort(byCount).slice(0, 5)];
    const rest = ids.filter(id => ![...easy, ...simple, ...fun].includes(id));
    const spellingOf = id => isLetter(id) || (smallRoad(code) && ['four', 'five', 'six', 'long', 'endsn'].includes(id));
    const animals = rest.filter(id => !spellingOf(id));
    const spelling = rest.filter(spellingOf);
    return { easy, simple, animals, spelling, fun, available };
}

// A closed cycle: each of the first twelve days uses fresh questions. Mix
// neighbouring dates and unused questions only where both ten-day gaps hold.
export function calendar(e, bank, change = e.en ? FROM : smallRoad(e.code) ? e.plan.first : CHANGE) {
    const { easy, simple, animals, spelling, fun } = bank;
    const history = e.plan.days.slice(0, change - e.plan.first);
    const before = history.map(words);
    let state = [...e.code].reduce((n, c) => n * 31 + c.charCodeAt(0), 37);
    const next = () => (state = Math.imul(1664525, state) + 1013904223 >>> 0) / 4294967296;
    const pick = list => list[Math.floor(next() * list.length)];
    const decks = [easy, simple, animals, spelling, [...animals, ...spelling], spelling, fun];
    // Introduce the new lists with a familiar first answer. B and bird only
    // become available later in the week because of the published dates.
    const opening = e.en && change === CHANGE ? [
        ['cat', 'hasa', 'stripes'], ['farm', 'm', 'spots'], ['anybird', 's', 'shell'],
        ['ocean', 'hase', 'horns'], ['africa', 'g', 'noflight'], ['australia', 'b', 'flippers'],
        ['anyfish', 'haso', 'nocturnal']
    ] : [];
    const fixed = (day, slot) => opening[day]?.[[0, 1, 6].indexOf(slot)];
    const keys = id => id.replace(/^has(?=.$)/u, '').split('+');
    const overlaps = (id, row) => keys(id).some(key => row.some(other => keys(other).includes(key)));
    function seed() {
        const drawn = new Set(), days = [];
        for (let day = 0; day < 12; day++) {
            const recent = day < 10 ? before.slice(day - 10).flat() : [];
            const row = [];
            for (let slot = 0; slot < decks.length; slot++) {
                const first = fixed(day, slot);
                let options = decks[slot].filter(id => (!first || id === first) && !drawn.has(id) && !recent.includes(id) && !overlaps(id, row));
                if (slot === 4) {
                    const kind = animals.length - [...drawn].filter(id => animals.includes(id)).length > 11 - day;
                    options = options.filter(id => isLetter(id) !== kind);
                }
                if (!options.length) return null;
                const id = pick(options);
                row.push(id);
                drawn.add(id);
            }
            days.push(row);
        }
        return days;
    }
    let start;
    for (let attempt = 0; !start && attempt < 2000; attempt++) start = seed();
    if (!start) throw new Error(e.code + ' cannot fill the first twelve days');
    const days = Array.from({ length: 432 }, (_, i) => [...start[i % start.length]]);
    const room = (day, slot, id, move = -1) => {
        if (overlaps(id, days[day].filter((_, i) => i !== slot))) return false;
        for (let offset = -10; offset <= 10; offset++) {
            const at = day + offset;
            if (at < 0 && before.at(at)?.includes(id)) return false;
            const index = (at + days.length) % days.length;
            if (index !== move && days[index].includes(id)) return false;
        }
        return true;
    };
    for (let pass = 0; pass < 4; pass++) for (let i = 0; i < days.length; i++) {
        const j = (i + 1) % days.length;
        for (const [slot, deck] of decks.entries()) {
            if (fixed(i, slot)) continue;
            const a = days[i][slot], b = days[j][slot];
            if (!fixed(j, slot) && next() < 0.48 && room(i, slot, b, j) && room(j, slot, a, i)) {
                days[i][slot] = b;
                days[j][slot] = a;
            } else {
                const other = pick(deck);
                if (room(i, slot, other)) days[i][slot] = other;
            }
        }
    }
    const lines = days.map(([a, b, c, d, f, g, h], day) => [
        ...(day < opening.length || next() < 0.7 ? [a, b] : [b, a]), ...(next() < 0.5 ? [c, d, f, g] : [g, c, d, f]), h
    ].join(' '));
    return { first: e.plan.first, days: [...history, ...lines], repeatFrom: change, ...(e.plan.drives && { drives: e.plan.drives }), dealt: e.plan.dealt || e.plan.days.slice(0, 420) };
}

function build(code) {
    const e = edition(code);
    if (e.en) for (const id of Object.keys(e.ladders)) if (!original.ASKS[id]) delete e.ladders[id];
    const existing = new Set(Object.keys(e.ladders));
    const bank = banks(e);
    const plan = calendar(e, bank);
    const used = new Set(plan.days.flatMap(words));
    for (const id of Object.keys(e.ladders)) if (!existing.has(id) && !used.has(id)) delete e.ladders[id];
    if (!e.en) {
        for (const id of Object.keys(e.game.asks)) if (id.includes('+') && !used.has(id)) delete e.game.asks[id];
        e.game.plan = plan;
    }
    fs.writeFileSync(e.file, e.en ? JSON.stringify(plan, null, 1).replaceAll('\n', '\r\n') + '\r\n' : JSON.stringify(e.game));
    fs.writeFileSync(e.folder + 'ladders.json', JSON.stringify(e.ladders));
    const active = unique(plan.days.slice(plan.repeatFrom - plan.first).flatMap(words));
    console.log(code, active.length, 'questions, minimum', Math.min(...active.map(id => bank.available.get(id))), 'familiar answers');
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
    for (const code of argv.length > 2 ? argv.slice(2) : ['en', ...ABROAD]) build(code);
}

