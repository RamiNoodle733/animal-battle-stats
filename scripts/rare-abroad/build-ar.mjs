// node scripts/rare-abroad/build.mjs 11 ar
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { alphabet, cleanArabic, fileLetter, makeTongue } from '../../astro/src/lib/rare-abroad.mjs';
import { edition, banks, calendar } from '../rare-calendar.mjs';
import { packNames } from './pack.mjs';

const NEVER = /الله|النبي|(^| )نبي( |$)|رسول|ملاك|ملائك|شيطان|شياطين|إبليس|عفريت|(^| )الجن( |$)|إله|آلهة|مقدس|قديس|راهب|أسقف|كاردينال|كردينال|صليب|بوذا|زيوس|فينوس|أبولو|هرقل|هرقول|ميدوزا|سفنكس|أبو الهول|تنين|ساحر|مصاص (ال)?دماء|العيد|الميلاد|(^| )الحب( |$)|الجنة|عروس|حورية|(^| )الموت( |$)|نبيذ|خمر|زنجي|(^| )عبد( |$)|إنسان/;

const cache = '.cache/ar-names/';
const out = 'data/rare/abroad/ar/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (name, data) => fs.writeFileSync(out + name + '.json', JSON.stringify(data));

// Only sum titles of animal pages. An unrelated person, city or disease
// with the same spelling is not a measure of an animal's popularity.
function pageCounts(animals, pages, redirects) {
    const counts = new Map();
    for (const line of gunzipSync(fs.readFileSync(cache + 'ar.tsv.gz')).toString('utf8').split('\n')) {
        const at = line.indexOf('\t');
        if (at > 0) counts.set(line.slice('ar.wikipedia '.length, at), Number(line.slice(at + 1)));
    }
    const exact = new Map();
    for (const [id, , , looks] of animals) {
        const title = pages[id]?.[1]?.replaceAll(' ', '_');
        if (!title) continue;
        const titles = [title, ...(redirects[title] || [])];
        const total = titles.reduce((sum, t) => sum + (counts.get(t) || 0), 0);
        for (const t of titles) exact.set(t.replaceAll('_', ' '), Math.max(looks || 0, total, exact.get(t) || 0));
    }
    return exact;
}

export function buildArabic(first, reset) {
    const { animals } = read(cache + 'animals.json');
    const { words: pay } = read(cache + 'words-pay.json');
    const pages = read(cache + 'wikidata.json');
    const redirects = read(cache + 'second-titles.json');
    const daily = fs.readFileSync(cache + 'said.txt', 'utf8').trim().split(/\r?\n/).map(line => line.split(' = '));
    const { page, ...game } = read('scripts/rare-abroad/said/ar.json');
    const { words } = game;
    // The job keeps the four non-pigs in the original book playable, even
    // though the revised copy puts them in the refusal list.
    words.no_pig = ['خنزير غينيا', 'خنزير هندي', 'خنزير الأرض', 'خنزير البحر'];
    words.pig = [...words.pig.filter(w => !words.no_pig.includes(w)), 'خنزر', 'رتيت'];
    const source = read('scripts/rare-abroad/said/source.json').lines;
    game.lines = Object.fromEntries(Object.entries(source).map(([id, line]) => [line, game.lines[id]]));
    const { lines, header } = read(cache + 'account-ar.json');
    const road = read('data/rare/abroad/road/ar.json');
    for (const [key, label] of Object.entries(header)) if (road[key] !== label) throw new Error('Header differs: ' + key);
    // Keep untranslated account and weekly lines explicitly empty, never English.
    Object.assign(game.lines, read('scripts/rare-abroad/said/extra.json').ar);
    for (const key of ['Language', 'Level {n}', 'Continue with Google', 'Continue with Roblox', 'Log in', 'No connection. Refresh the page.']) game.lines[key] = road[key];
    game.lines['Just a name and a password'] = lines['Choose a name and a password'];
    game.lines['Make a free account to keep it.'] = lines['Make a free account'];
    game.lines['Your points'] = road['Your miles'];
    game.lines['{n} days in a row'] = road['{n} days'];
    const count = game.count = { top: 5000, low: 40, known: animals.length, heads: {}, familiar: 41 };
    const { keyOf, stem } = makeTongue('ar', game, count);
    const titles = pageCounts(animals, pages, redirects);
    const photos = new Set(fs.readdirSync('images/rare/s'));
    const rows = new Map(animals.map(r => [r[0], r]));
    // The initial export removed even the names of unrelated animals with
    // this word. Restore only the reviewed exceptions and their redirects.
    for (const [id, aliases] of [['Q79803', words.no_pig.slice(0, 2)], ['Q46212', [words.no_pig[2]]], ['Q10867', [words.no_pig[3]]]]) {
        const title = pages[id][1].replaceAll(' ', '_');
        const extra = [title, ...(redirects[title] || [])].map(t => t.replaceAll('_', ' ')).filter(t => words.pig.some(word => t.includes(word)));
        words.no_pig.push(...extra);
        rows.get(id).push(...aliases, ...extra);
    }
    words.no_pig = [...new Set(words.no_pig)];
    // Three everyday entries have no matching English row in the book.
    const other = { Tadpole: 'A', Reptile: 'x', Amphibian: 'A' };
    const preferred = new Map();
    const floors = new Map();
    // The requested November distances for these specific animals use their
    // own readership, before the broad cat and dog family floors in words-pay.
    const ownPage = new Set(['Cat', 'Wolf']);
    for (const [en, list] of daily) {
        const names = list.split('|');
        const row = animals.find(r => r[1]?.toLowerCase() === en.toLowerCase() && r.includes(names[0]))
            || animals.find(r => r.slice(5).includes(names[0])) || [en, en, other[en], null, names[0]];
        if (row[2] === undefined) throw new Error('Missing ' + en);
        if (!rows.has(row[0])) rows.set(row[0], row);
        row.push(...names);
        for (const word of names) {
            const k = keyOf(word);
            if (!preferred.has(k)) preferred.set(k, new Set());
            preferred.get(k).add(row);
            if (!Number.isFinite(pay[word])) throw new Error('No distance for ' + en);
            floors.set(k, Math.max(floors.get(k) || 0, ownPage.has(en) ? row[3] : pay[word]));
        }
    }
    count.known = rows.size;
    // Names of a breed or a place. Standing next to an animal they aren't a second one.
    const bare = new Set(read(cache + 'more-words.json').map(cleanArabic));
    words.beast = [...new Set(animals.filter(r => r[3] > 400).flatMap(r => r.slice(5)).map(cleanArabic).filter(w => w && !w.includes(' ') && !bare.has(w)))];
    // Infer the kind from the first word of a multi-word name only.
    const groups = new Map(words.ends.map(w => [keyOf(w), []]));
    for (const [, , group, , name] of animals) {
        const [first, second] = cleanArabic(name || '').split(' ');
        if (second && group) groups.get(stem(first))?.push(group);
    }
    for (const [head, list] of groups) {
        const common = [...new Set(list.join(''))].filter(c => list.filter(g => g.includes(c)).length >= list.length * .7);
        if (list.length >= 3 && common.length) count.heads[head] = common.find(c => !'Mxfv'.includes(c)) || common[0];
    }
    const rules = makeTongue('ar', game, count);
    const privateWords = new Set(game.quiet.words.map(cleanArabic));
    const byKey = new Map();
    for (const row of rows.values()) {
        for (const word of new Set(row.slice(5))) {
            const k = keyOf(word);
            if (k.length < 2 || rules.isPig(word)) continue;
            if (!byKey.has(k)) byKey.set(k, { entries: new Map(), looks: floors.get(k) ?? null });
            const item = byKey.get(k);
            const n = Math.max(item.looks ?? -1, row[3] ?? -1, titles.get(word) ?? -1);
            item.looks = n < 0 ? null : n;
            if (!item.entries.has(row) && (!preferred.has(k) || preferred.get(k).has(row))) item.entries.set(row, word);
        }
    }
    const byLetter = new Map();
    const candidates = [];
    for (const [key, { entries, looks }] of byKey) {
        const file = fileLetter(key);
        if (!byLetter.has(file)) byLetter.set(file, []);
        for (const [row, word] of entries) {
            const [id, , group, , shown] = row;
            const safe = shown && !NEVER.test(shown) && !cleanArabic(shown).split(' ').some(w => privateWords.has(w)) && !words.pig.some(w => shown.includes(w)) ? shown : '';
            const photo = safe && photos.has(id + '.webp') ? id : 0;
            const entry = [safe, looks, photo, group, ...(!safe ? [id] : [])];
            byLetter.get(file).push([key, word, entry]);
            if (photo && looks && keyOf(safe) === key && safe.length <= 24) candidates.push(entry);
        }
    }
    const files = packNames(byLetter, count, 'ar', true);
    fs.mkdirSync(out + 'names', { recursive: true });
    for (const [name, data] of files) write('names/' + name, data);
    const ladders = {};
    const previous = !reset && fs.existsSync(out + 'game.json') && read(out + 'game.json');
    game.plan = previous?.plan || { first, days: [] };
    const e = edition('ar', { game, ladders });
    for (const id of [...Object.keys(game.asks).filter(k => !['has', 'starts'].includes(k)), ...alphabet('ar')]) {
        const fit = candidates.filter(([name, , , groups]) => e.rules.fits(id, name, groups));
        const picked = [];
        for (const want of [22, 48, 72, 96]) {
            const diff = a => Math.abs(rules.pointsOf(a[1]) - want);
            const best = fit.sort((a, b) => diff(a) - diff(b) || a[0].length - b[0].length).find(([name, looks]) => {
                if (picked.some(row => row[0] === name)) return false;
                const got = e.ask(id, name);
                return got.name === name && got.looks === looks;
            });
            if (best) picked.push(best.slice(0, 3));
        }
        if (picked.length >= 3) ladders[id] = picked.sort((a, b) => b[1] - a[1]);
    }
    const bank = banks(e);
    if (!previous) {
        game.plan = calendar(e, bank, first);
        delete game.plan.dealt;
    }
    const used = new Set(game.plan.days.join(' ').split(' '));
    for (const id of used) if (!ladders[id]) throw new Error('No examples for ' + id);
    for (const id of Object.keys(game.asks)) if (id.includes('+') && !used.has(id)) delete game.asks[id];
    for (const id of Object.keys(ladders)) if (!used.has(id) && id !== 'owl') delete ladders[id];
    write('game', game);
    write('page', page);
    write('ladders', ladders);
    write('near', {});
    console.log('ar', count.known, 'animals,', byKey.size, 'keys,', files.size, 'files,', used.size, 'questions, first day', game.plan.days[0]);
}
