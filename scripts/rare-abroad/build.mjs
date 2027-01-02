// Step 2 per language: names files, game.json, page.json, ladders.json -> W/data/rare/abroad/<code>. node build.mjs [first day] [codes…] [--new-days]
import fs from 'node:fs';
import { baseFile, cache, here, ours, root, fixOf } from './where.mjs';
import { BAD, CLERGY, FAMILY_NAME, FRESH } from './shown.mjs';

const read = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (or !== undefined && e.code === 'ENOENT') return or; throw new Error(`${f}: ${e.message}`); } };
const { ABROAD, alphabet, compounds, fileLetter, flat: standard, japanese, makeTongue, WORDS } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const en = await import(`file:///${root}/astro/src/lib/rare.mjs`);
const { FAMILY } = await import(`file:///${root}/scripts/families.mjs`);
const NEW_DAYS = process.argv.includes('--new-days'), args = process.argv.slice(2).filter((a) => a !== '--new-days');
const FIRST = Number(args[0] || 6), codes = args.length > 1 ? args.slice(1) : ABROAD;
const own = ours(), ourOwn = new Map(own.map((o) => [o.q, o])), byOwn = new Map(own.map((o) => [o.n, o.q]));
const enName = new Map(); // an English name -> our animal
for (const f of fs.readdirSync(`${root}/data/rare/names`)) { const { animals, names } = read(`${root}/data/rare/names/${f}`); for (const line of names) { const at = line.lastIndexOf('|'); const a = animals[line.slice(at + 1)]; const k = en.keyOf(line.slice(0, at)); const its = (one) => (en.keyOf(one[0]) === k ? 1e9 : 0) + one[1]; if (!enName.has(k) || its(enName.get(k)) < its(a)) enName.set(k, a); } } // ("crow" is the crow first, and only then what a rooster does)
// ("Condor" is a plain word in English: it counts as the Andean condor)
const plainOf = (english) => enName.get(en.keyOf(english))?.[5];
const qOf = (english) => { const a = enName.get(en.keyOf(english)); return a && (a[5] && byOwn.get(a[5]) || byOwn.get(a[0])); };
// Every pig and peccary, by its English name. ("Hirschferkel" and "Tubarão-porco" are none.)
const PIGS = /\b(wild boar|boar|warthog|babirusa|peccar(y|ies)|pecari|suinae|potamochoerus|bushpig|forest hog|river hog|pygmy hog|sus)\b/i;
// "Giftschlange" and "Tropenfisch" are no animal of their own where they have no page
const VAGUE = /^(venomous|pelagic|marine|freshwater|deep-sea|tropical|blind|feathered|placental|coldwater|forage|demersal|antarctic|electric|walking|amphibious|toxic|parasitic|sea worm|sea snail|land snail|big cat|cavefish|saber-toothed predator|cleaner fish|egg-fish|waterbird|seabird|diving bird|true parrot|free-ranging|soft-shell crab)\b/i;
// a correction names its animal by its id or by its English name
const idOf = (who) => (/^Q\d+$/.test(who) ? who : byOwn.get(who) || qOf(who));
const SOURCE = read(`${here}/said/source.json`), EXTRA = read(`${here}/said/extra.json`);
// the lines day-pay.js takes from the daily game
const PAY = ['You’re {n} this week', 'You’d be {n} this week', '{n} XP more and you pass {name}', '{name} is {n} XP behind you.', 'Nobody else has XP yet this week.', 'Take {n} place', 'One more round', 'You', 'Play Extreme Diff', '+{n} XP and more', 'Play Rare Spawn', 'Play Mystery Fighter',
    '{n} days in a row', 'Level {n}', 'Top level', 'Saving your score…', 'You’ve been logged out. <a>Log in</a> and this score gets saved.', 'Your score couldn’t be saved to your account.', 'Try again', 'This score is on an account. <a>Log in</a> to keep the streak going.',
    'Make a free account to keep it, and your {n}-day streak.', 'Make a free account to keep it.', 'Your score is safe on this device, but the server isn’t answering. <a>Refresh</a> to see what it pays.', 'Continue with Google', 'Continue with Roblox', 'Just a name and a password', 'Log in', 'Language'];
const THING = {
    ja: /一覧|飼育|飼い方|料理|の肉|の歴史|保護|生態|図鑑|絶滅|繁殖|狩り|動物園|水族館|の種類|の仲間|の品種|刺身|缶詰|漁業|の卵|の毛|の皮|の骨|の画像|の写真|の文化|の分布|の生息|の進化/,
    ru: /мясо|породы|разведени|список|молоко|охота|шерсть|история|укус|анатомия/i,
    tr: /\b(eti|sütü|avı|derisi|listesi|cinsleri|türleri|zehri)\b/i,
    nl: /(vlees|melk|jacht|huid|fokkerij|rassen|beet|ziekte|voer)$|^lijst /i,
    sv: /(kött|mjölk|jakt|skinn|raser|bett|sjukdom|foder)$|^lista /i,
    id: /^(daging|susu|kulit|daftar|jenis|ternak|budi daya|racun) /i, de: /(fleisch|zucht|sport|haltung|kot|milch|leder|fell|jagd|braten|rennen|haut|öl|tran|allergie|krankheit|schule|futter|stall|eier?|zahn|horn|geweih|gebiss|stamm(baum)?|geschichte|liste|gewicht|wurf|zaun|bestand|plage|biss|stich|gift|seuche|kunde|system|name|namen)$|^(liste|geschichte|anatomie)\b/i,
    es: /\b(carne|leche|caza|cr[ií]a|piel|huevos?|lista|anatom[ií]a|historia|cuerno|colmillo|veneno|picadura|mordedura|sangre|aceite|carrera|adiestramiento|raza|razas|reproducci[oó]n|evoluci[oó]n)\b/i, pt: /\b(carne|leite|ca[çc]a|cria[çc][aã]o|pele|ovos?|lista|anatomia|hist[oó]ria|chifre|veneno|picada|mordida|sangue|[oó]leo|corrida|adestramento|ra[çc]as?|reprodu[çc][aã]o|evolu[çc][aã]o)\b/i,
    fr: /\b(viande|[ée]levage|lait|chasse|peau|œufs?|oeufs?|liste|anatomie|histoire|corne|venin|piq[uû]re|morsure|sang|huile|course|dressage|races?|reproduction|[ée]volution)\b/i, it: /\b(carne|latte|allevamento|caccia|pelle|uov[ao]|lista|anatomia|storia|corno|veleno|puntura|morso|sangue|olio|corsa|addestramento|razz[ae]|riproduzione|evoluzione)\b/i,
    pl: /\b(mi[ęe]so|mleko|hodowla|polowani[ea]|jaj[oa]|sk[óo]ra|lista|anatomia|historia|r[óo]g|jad|ugryzienie|u[żz][ąa]dlenie|krew|olej|wy[śs]cigi?|tresura|rasy?|rozmna[żz]anie|ewolucja)\b/i };
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const code of codes) {
    const flat = code === 'ja' ? japanese : standard;
    const raw = read(`${here}/said/${code}.json`), fix = fixOf(code), wrong = [], leadsTo = new Map(), known = (who) => { const q = leadsTo.get(en.keyOf(who)) || idOf(who); if (!q) wrong.push(who); return q; }, tongues = read(baseFile(code)), daily = read(`${root}/data/tongues/daily/${code}.json`, {}).lines || EXTRA[code];
    const fresh = FRESH.includes(code);
    const words = { ...raw.words }; for (const [id, more] of Object.entries(fix.words || {})) words[id] = [...new Set([...words[id], ...more])];
    if (code === 'ja') Object.assign(words, { no_words: fix.no_words, no_parts: fix.no_parts, yes_words: fix.yes_words });
    else for (const [id, less] of Object.entries(fix.no_words || {})) words[id] = words[id].filter((w) => !less.includes(w));
    words.job = [...new Set([...words.job, ...CLERGY[code]])];
    // ---- the animals, each with the name it goes by first
    const drop = new Set((fix.drop || []).map(known)), swine = makeTongue(code, { ...raw, words }, { top: 6000, low: 120, heads: {} }).isPig;
    let all = read(`${cache}/${code}/all.json`).filter((a) => !drop.has(a.q) && !PIGS.test(a.n) && !(a.looks === null && VAGUE.test(a.n)));
    // Two of our English names can lead to the same animal ("African wild dog", "painted dog"): one entry that knows what both know.
    const once = new Map();
    for (const a of all) { const had = once.get(a.q); if (!had) once.set(a.q, a); else { had.g = [...new Set(had.g + a.g)].join(''); had.names = [...new Set([...had.names, ...a.names])]; had.p ||= a.p; } }
    all = [...once.values()]; const by = new Map(all.map((a) => [a.q, a]));
    const gone = read(`${cache}/${code}/all.json`).filter((a) => swine(a.names[0]) && !PIGS.test(a.n)).map((a) => `${a.names[0]} (${a.n})`);
    // the pages Wikidata doesn't lead to from the English word: "Schleiereule", "Klapperschlangen"
    const seenHere = read(`${cache}/got/looks.json`)[code];
    for (const [word, [q, title, asked]] of Object.entries(read(`${cache}/got/pages.json`, {})[code] || {})) {
        const a = enName.get(en.keyOf(word)), name = title.replace(/\s*\([^)]*\)/g, '').trim(); if (!a || drop.has(q) || swine(name) || swine(asked) || (fix.not || []).includes(word)) continue;
        if (!by.has(q)) { const one = { q, n: a[0], v: a[1], g: a[3], looks: seenHere[q] ?? 0, ...(a[2] && { p: a[2] }), names: [...new Set([asked, name])] }; all.push(one); by.set(q, one); }
        leadsTo.set(en.keyOf(word), q);
    }
    // Local names with no entry in the English list or the language's pages.
    for (const [id, n, g, ...names] of fix.rows || []) {
        const q = id || n;
        if (drop.has(q) || PIGS.test(n) || names.some(swine)) continue;
        if (!by.has(q)) {
            const a = { q, n, g, looks: null, names };
            by.set(q, a);
            all.push(a);
        } else {
            const a = by.get(q);
            a.names = [...new Set([...names, ...a.names])];
            delete a.latin;
        }
    }
    const put = (q, names, first = false) => { let a = by.get(q); if (!a && ourOwn.has(q) && names.length) { const { n, v, g, p } = ourOwn.get(q); a = { q, n, v, g, looks: null, ...(p && { p }), names: [] }; all.push(a); by.set(q, a); } if (!a) return false; const list = names.filter(Boolean); a.names = first ? [...new Set([...list, ...a.names])] : [...new Set([...a.names, ...list])]; if (first) { a.sure = 1; delete a.latin; } return true; };
    let fighters = 0; const lost = [], plainOnes = [];
    for (const [slug, { name, also = [] }] of Object.entries(tongues.names)) { const q = leadsTo.get(en.keyOf(slug.replace(/-/g, ' '))) || qOf(slug.replace(/-/g, ' ')); const a = q && by.get(q); if (!a) { if (fresh && q && !drop.has(q) && !PIGS.test(ourOwn.get(q)?.n) && put(q, [name, ...also], true)) continue; lost.push(slug); continue; } if (plainOf(slug.replace(/-/g, ' '))) { plainOnes.push([name, q], ...also.map((one) => [one, q])); continue; } if (a.sure) { put(q, [name, ...also]); continue; } put(q, [name, ...also], true); fighters += 1; }
    for (const [word, { name, also = [] }] of Object.entries(tongues.general)) { const q = leadsTo.get(en.keyOf(word)) || qOf(word); if (q) put(q, [name, ...also], !plainOf(word) && !by.get(q)?.sure); }
    for (const [who, names] of Object.entries(fix.names || {})) { const q = known(who); if (q && !put(q, names, true)) wrong.push(who); for (const one of own.filter((o) => o.n === who && o.q !== q && by.has(o.q))) put(one.q, names, true); for (const a of all) if (a.q === q || a.n === who) a.hand = 1; }
    for (const [who, names] of Object.entries(fix.also || {})) { const q = known(who); if (q && !put(q, names)) wrong.push(who); }
    for (const [name, names] of Object.entries(fix.more || {})) { const a = all.find((one) => one.names[0] === name); if (!a || !put(a.q, names)) wrong.push(name); }
    // Apply the same count before deriving short names, points and examples.
    for (const [id, looks] of Object.entries(fix.looks || {})) {
        const a = by.get(id);
        if (!a || !Number.isSafeInteger(looks) || looks < 0) throw new Error(`${code}: invalid look-ups for ${id}`);
        a.looks = looks;
    }
    const as = (fix.as || []).map(([word, who]) => [word, known(who)]).filter(([, q]) => q);
    // ---- one animal, not many: "Ameise" for "Ameisen", when the language's own pages know that name too
    const leads = read(`${cache}/redirects/${code}.json`, {}), { keyOf: like } = makeTongue(code, { ...raw, words }, { top: 6000, low: 120, heads: {} });
    const many = { ja: /$^/, ru: /[ыи]$/, tr: /l[ae]ri?$/, nl: /(en|s)$/, sv: /(or|ar|er)$/, id: /$^/, de: /(e|en|n|s|er)$/, es: /e?s$/, pt: /(s|is)$/, fr: /[sx]$/, it: /[ie]$/, pl: /[yie]$/ }[code], order = (t) => (code === 'it' ? 'oaei'.indexOf(flat(t).at(-1)) : code === 'pl' ? Number(many.test(flat(t))) : 0);
    for (const a of all) { const first = a.names[0], key = like(first); if (a.hand || a.latin || !many.test(flat(first))) continue;
        const one = [first, ...a.names, ...(leads[a.q] || [])].filter((n) => like(n) === key && flat(n) !== 'souri' && !/[0-9(]/.test(n)).filter((n) => { const x = flat(n), y = flat(first), cut = (t) => t.split(' ').slice(0, -1).join(' '); return code === 'it' || (x.length < y.length && (!compounds(code) || cut(x) === cut(y)) && (code !== 'pl' || !/e$/.test(y) || !/a$/.test(x))); })
            .sort((x, y) => (code === 'it' ? order(x) - order(y) : a.names.includes(y) - a.names.includes(x) || flat(y).length - flat(x).length))[0]; if (one && flat(one) !== flat(first)) a.names = [one, ...a.names]; }
    if (code === 'ja') {
        // Shorten taxonomic labels only after reserving everyday names, including fighters.
        const taken = new Set(all.map(a => like(a.names[0])));
        for (const a of all) {
            const short = a.names[0].replace(/(?<=[ァ-ヺー])(?:[上下亜]?[科目綱]|属|類|族)$/, '');
            if (!short || taken.has(like(short))) continue;
            a.names = [...new Set([short, ...a.names])];
            taken.add(like(short));
        }
    }
    const excluded = new Set(words.human.map(flat));
    // Whatever people call an animal counts, "божья коровка" (ladybug) and "peygamberdevesi" (mantis) too: shown.mjs only keeps such names out of the examples
    const allowed = (name) => !fresh || (!excluded.has(flat(name)) && !/[—–]/.test(name) && !swine(name));
    // a "Зубp" with a Latin p looks right and is none
    const pairs = [...'aceopxyABCEHKMOPTX'].map((latin, at) => [latin, [...'асеорхуАВСЕНКМОРТХ'][at]]);
    const oneScript = (name) => name.replace(/\p{L}+/gu, (word) => { const own = word.match(/[а-яё]/gi)?.length || 0, latin = word.match(/[a-z]/gi)?.length || 0; if (!own || !latin) return word;
        const swap = new Map(own >= latin ? pairs : pairs.map(([a, c]) => [c, a])); return [...word].map((letter) => swap.get(letter) || letter).join(''); });
    if (fresh) all = all.filter((a) => {
        a.names = [...new Set(code === 'ru' ? a.names.map(oneScript) : a.names)].filter(allowed);
        if (code === 'ja' && BAD.ja.test(a.names[0])) delete a.p;
        if (a.names.length && !/^(human|domestic pig|pig|wild boar)$/i.test(a.n)) return true;
        by.delete(a.q);
        return false;
    });
    // ---- the scale: as many animals above the two ends as in English, among those everybody has
    const paged = all.filter((a) => a.looks !== null && !a.latin).map((a) => a.looks).sort((a, b) => b - a);
    const round = (x) => { const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
    const top = fix.top || round(paged[110]), low = fix.low || Math.max(20, round(top / 50));
    // ---- the words that say what kind of animal it is: "hai" is a shark
    const base = makeTongue(code, { ...raw, words }, { top, low, heads: {} });
    const { keyOf, stem, nice } = base; const real = all.filter((a) => !a.latin);
    const sizeOf = {}; for (const a of real) for (const g of a.g) sizeOf[g] = (sizeOf[g] || 0) + 1;
    const heads = {};
    // is it the last part of a German name, or the first word of any other? "Geier" isn't in "Papageien", and a "Schildkröte" is no "Kröte"
    const ends = words.ends.map((one) => flat(one)).filter((one) => !one.includes(' '));
    const headOf = (word) => { const whole = flat(word), w = stem(whole); if (!compounds(code)) return (name) => stem(flat(name).split(' ')[0]) === w;
        if (code === 'ja') return name => like(name).endsWith(w);
        const tail = { de: '(e|en|n|s|er|es)?$', nl: '(en|s)?$', sv: '(ar|or|er|na|en)?$' }[code];
        const is = new RegExp(whole + tail), longer = ends.filter((one) => one !== whole && one.endsWith(whole)).map((one) => new RegExp(one + tail)); return (name) => { const t = flat(name).split(' ').at(-1); return is.test(t) && !longer.some((one) => one.test(t)); }; };
    for (const word of words.ends) { const w = stem(flat(word)); if (w.length < 2 || w.includes(' ')) continue; const its = headOf(word), with_ = real.filter((a) => (compounds(code) ? its(a.names[0]) : flat(a.names[0]).split(' ').map(stem).includes(w))); if (with_.length < 3) continue; const n = {}; for (const a of with_) for (const g of a.g) n[g] = (n[g] || 0) + 1;
        const right = Object.entries(n).filter(([g, k]) => k >= with_.length * .7 && !'Mx'.includes(g)).sort((a, b) => sizeOf[a[0]] - sizeOf[b[0]])[0] || Object.entries(n).filter(([, k]) => k >= with_.length * .8).sort((a, b) => sizeOf[a[0]] - sizeOf[b[0]])[0]; if (right) heads[w] = right[0]; }
    if (code === 'ja') for (const [group, forms] of Object.entries(fix.heads)) for (const form of forms) heads[like(form)] = group;
    if (code === 'id') Object.assign(heads, { ikan: 'f', burung: 'v', ular: 'n' });
    // ---- a plain word counts like the best-known animal it stands for: "Ente" like the mallard, and "Pfau" too, which has no page of its own
    const worth = (looks) => base.pointsOf(looks || 0), plainly = [], short = [];
    const asIs = new Map(); for (const a of all) for (const n of a.names) { const k = keyOf(n); if (!asIs.has(k)) asIs.set(k, []); asIs.get(k).push(a); }
    const ask = [...Object.entries(tongues.general).map(([word, { name }]) => [name, enName.get(en.keyOf(word))?.[3]]), ...words.ends.map((w) => [w, heads[stem(flat(w))]]),
        ...real.filter((a) => a.looks === null && en.pointsOf(a.v) <= 66 && !FAMILY.has(a.n)).map((a) => [a.names[0], a.g])];
    const done = new Set(as.map(([word]) => keyOf(word)));
    for (const [word, groups] of ask) {
        const key = keyOf(word), its = headOf(word); if (key.length < 2 || done.has(key)) continue; done.add(key);
        const mine = asIs.get(key) || [], own = Math.max(0, ...mine.filter((a) => keyOf(a.names[0]) === key).map((a) => a.looks || 0)) || Math.max(0, ...mine.map((a) => a.looks || 0));
        if (worth(own) <= 30 || (code === 'ja' && mine.some(a => a.looks !== null && keyOf(a.names[0]) === key))) continue;
        const like = (a) => a.looks > 0 && a.looks > own && (!groups || [...groups].some((g) => g !== 'M' && g !== 'x' && a.g.includes(g)) || (/^[Mx]*$/.test(groups) && a.g.includes(groups[0])));
        const kin = [...mine, ...(flat(word).includes(' ') ? [] : real.filter((a) => its(a.names[0])))].filter(like).sort((a, b) => b.looks - a.looks)[0];
        if (kin && worth(kin.looks) <= worth(own) - 5) plainly.push([word, kin]); else if (!mine.length || own === 0) short.push(word);
    }
    const count = { top, low, known: all.length, heads };
    // The road has its own fixed distance scale. Keep the same local familiarity
    // threshold as the other languages when choosing questions for children.
    if (code === 'ja') {
        const local = round(paged[110]);
        const scale = makeTongue(code, { ...raw, words }, { top: local, low: Math.max(20, round(local / 50)), heads });
        count.familiar = paged.findLast(n => scale.pointsOf(n) <= 62);
    }
    const game = { lines: {}, kinds: raw.kinds, jokes: raw.jokes, verdicts: raw.verdicts, asks: raw.asks, words, count };
    for (const [key, line] of Object.entries(SOURCE.lines)) game.lines[line] = raw.lines[key];
    Object.assign(game.lines, EXTRA[code]);
    for (const line of PAY) { game.lines[line] = (code === 'ja' ? EXTRA.ja[line] : null) ?? daily[line] ?? tongues.lines[line]; if (!game.lines[line]) throw new Error(`${code}: ${line}`); }
    const T = makeTongue(code, game, count);
    // ---- the names files
    const lines = new Map(), seen = new Map(), pigWords = new Set(raw.words.pig.map(flat));
    const add = (text, a, entry) => {
        if (!allowed(text)) return;
        const key = keyOf(text);
        if (!key || (code !== 'ja' && key.length < 2) || pigWords.has(flat(text))) return;
        const id = [key, entry[0], entry[3], entry[5] || ''].join('|');
        if (seen.has(id)) return;
        seen.set(id, 1);
        const letter = fileLetter(key);
        if (!lines.has(letter)) lines.set(letter, []);
        if (code === 'ja' && entry[2] && BAD.ja.test(text)) { entry = entry.slice(); entry[2] = 0; }
        lines.get(letter).push([key, text, entry]);
    };
    const people = new Set(words.human.map(flat)), isPeople = (text) => people.has(flat(text));
    const never = new Set([...(tongues.never || []), ...(raw.words.nothing || [])].map(flat)); let led = 0;
    for (const [who, names] of Object.entries(fix.without || {})) { const a = by.get(known(who)); if (a) a.names = a.names.filter((n) => !names.some((x) => flat(x) === flat(n))); else wrong.push(who); }
    // (a fish that goes by a pig's name gets its other name)
    all = all.filter((a) => { a.names = a.names.filter((n) => !pigWords.has(flat(n))); return a.names.length; });
    for (const a of all) { a.name = nice(a.names[0]); a.entry = [a.name, a.looks, a.p || 0, a.g, ...(a.latin ? [1] : [])]; for (const n of a.names) add(n, a, a.entry); }
    const byHand = new Set(as.map(([word]) => keyOf(word))); // fix.as says which animal a word means: nothing found by itself comes in between
    const mine = new Set([...[...seen.keys()].map((id) => id.split('|')[0]), ...byHand]);
    for (const a of all) for (const other of leads[a.q] || []) { const n = other.replace(/\s*\([^)]*\)/g, '').trim(), k = keyOf(n); if (!k || (code !== 'ja' && k.length < 3) || mine.has(k) || n.length > 40 || /[0-9:/,;"]/.test(n) || n.split(/\s+/).length > 4 || THING[code].test(n) || never.has(flat(n))) continue; add(n, a, a.entry); mine.add(k); led += 1; }
    // "Ammenhai" is the "Atlantischer Ammenhai", and "erizo" the "erizo común": the best-known one that has no shorter name of its own
    const small = /^(de|del|della|dei|delle|degli|di|da|do|dos|das|du|des|d|la|le|les|el|los|las|il|lo|gli|a|o|os|as|al|au|aux|en|em|et|e|y|z|i|w|na|und|mit|von|der|die|das|zu)$/; let shorter = 0;
    for (const a of all.filter((one) => one.looks > 0 && !one.latin).sort((x, y) => y.looks - x.looks).slice(0, 3000)) for (const n of a.names) {
        const breed = /[dHC]/.test(a.g), parts = n.split(breed ? /[\s-]+/ : /\s+/); if (parts.length < 2 || parts.length > 5) continue; // ("Labrador Retriever", "Savannah-Katze")
        for (let k = parts.length - 1; k > 0; k -= 1) { const some = compounds(code) && !breed ? parts.slice(-k) : parts.slice(0, k); if (small.test(flat(compounds(code) && !breed ? some[0] : some.at(-1)))) continue; const text = some.join(' '), key = keyOf(text);
            if ((fresh && !breed && !heads[stem(flat(text))]) || flat(text).length < 4 || mine.has(key) || never.has(flat(text)) || base.isPig(text) || isPeople(text)) continue; add(text, a, [nice(text), a.looks, a.p || 0, a.g, 0, a.name]); mine.add(key); shorter += 1; }
    }
    const plain = []; for (const [word, q] of [...as, ...[...plainOnes, ...plainly.map(([word, a]) => [word, a.q])].filter(([word]) => !byHand.has(keyOf(word)))]) { const a = by.get(q); if (!a) { plain.push(word); continue; } if (keyOf(word) === keyOf(a.name)) continue; const entry = [nice(word), a.looks, a.p || 0, a.g, 0, a.name]; add(word, a, entry); }
    // Two of one group with the same stem, a "ворона" (crow) and a "ворон" (raven): each counts as itself, unless it's only more of the same ("Dachse")
    const spelled = new Set((words.own || []).map(flat)), alike = new Map();
    for (const rows of lines.values()) for (const [key, text, entry] of rows) if (entry[1] > 0 && !entry[4] && !entry[5]) alike.set(key, [...(alike.get(key) || []), [flat(text), entry]]);
    for (const rows of alike.values()) { const [top, ...others] = [...new Set(rows.map(([, entry]) => entry))].sort((x, y) => y[1] - x[1]), best = flat(top[0]);
        for (const one of others) { const name = flat(one[0]), plural = many.test(name) && (!many.test(best) || name.startsWith(best)); if (one[1] >= 40 && one[3] === top[3] && name !== best && !plural && worth(one[1]) <= worth(top[1]) + 15 && !rows.some(([text, entry]) => entry === top && text === name)) spelled.add(name); } }
    words.own = [...spelled];
    const out = `${root}/data/rare/abroad/${code}`; fs.rmSync(`${out}/names`, { recursive: true, force: true }); fs.mkdirSync(`${out}/names`, { recursive: true });
    // a letter with many names: its best-known animals in one file, the others by their second letter (all animals with the same name stay together)
    const pack = (rows) => { const animals = [], names = [], at = new Map(); for (const [, text, entry] of rows) { if (!at.has(entry)) { at.set(entry, animals.length); animals.push(entry); } names.push(`${text}|${at.get(entry)}`); } return { animals, names }; };
    const files = new Map(), weigh = (rows) => { const { animals, names } = pack(rows); const text = JSON.stringify(animals) + JSON.stringify(names); return fresh ? Buffer.byteLength(text) : text.length; }; count.split = {};
    for (const [letter, rows] of lines) {
        if (weigh(rows) <= 190e3) { files.set(letter, pack(rows)); continue; }
        const same = new Map(); for (const row of rows) same.set(row[0], [...(same.get(row[0]) || []), row]);
        const best = (key) => Math.max(...same.get(key).map(([, , entry]) => entry[1] || 0)), top = new Set(); let size = 0;
        for (const key of [...same.keys()].map((key) => [key, best(key)]).sort((x, y) => y[1] - x[1]).map(([key]) => key)) { size += weigh(same.get(key)); if (size > 125e3) break; top.add(key); }
        files.set(letter, pack(rows.filter(([key]) => top.has(key))));
        const second = new Map(); for (const row of rows.filter(([key]) => !top.has(key)).sort((x, y) => (x[0][1] < y[0][1] ? -1 : x[0][1] > y[0][1] ? 1 : 0))) second.set(row[0][1], [...(second.get(row[0][1]) || []), row]);
        let part = [], cuts = '', at = 0; for (const [two, some] of second) { if (part.length && weigh([...part, ...some]) > 165e3) { files.set(`${letter}${at}`, pack(part)); at += 1; cuts += two; part = []; } part.push(...some); }
        files.set(`${letter}${at}`, pack(part)); count.split[letter] = cuts; if (at > 9) throw new Error(`${code} ${letter}: too many pieces`);
    }
    let bytes = 0; for (const [letter, { animals, names }] of files) { const text = JSON.stringify({ animals, names }); bytes += text.length; fs.writeFileSync(`${out}/names/${letter}.json`, text); }
    // ---- which questions have enough animals, and their examples
    const pointsOf = (a) => T.pointsOf(a.looks || 0);
    // (an example is what the game itself says to that name)
    const takes = (id, a) => { const got = T.judge(id, a.name, T.bookOf(...T.filesFor(a.name, id).map((f) => files.get(f) || { animals: [], names: [] }))); return got.is === 'yes' && got.name === a.name && got.points === pointsOf(a); };
    const NO_KIND = /^(ship's cat|free-ranging|feral|stray|working|herding|sheepdog|shepherd dog|guard dog|sled dog|hunting dog|hunting cat|lap dog|guide dog|war |police dog|street dog|pariah|wild cat|queen bee|puppy|kitten|foal|calf|chick|lab rat|laboratory|fancy rat|pet )/i;
    const hidden = new Set((fix.hide || []).map(keyOf)); // counts in the game, but is no example
    const good = real.filter((a) => (!fresh || !FAMILY_NAME.test(a.name)) && !NO_KIND.test(a.n) && a.p && a.looks > 0 && a.name.length <= 26 && !BAD[code].test(a.name) && !/[ií]dol|(idae|inae|iformes?|id[ée]s?|[íi]deos?|idi|owate|oidea|oidei|odea|tini)$/i.test(a.name) && !FAMILY.has(a.n) && !/^(pig|boar|human)/i.test(a.n));
    const token = (name, list) => { const t = name.toLocaleLowerCase(code).split(/[^\p{L}]+/u); return list.some((w) => w.length > 2 && t.some((x) => (compounds(code) ? x.startsWith(w) || (w.length > 4 && x.endsWith(w)) : x === w))); };
    const letters = [...alphabet(code)], inside = code === 'ja' ? [] : code === 'ru' ? [...'жцчшщыфй'] : ['x', 'y', 'z', 'q', 'k', 'w', 'j'], kinds = Object.keys(raw.asks).filter((id) => !WORDS.includes(id) && !['four', 'five', 'six', 'long', 'double', 'same', 'endsn', 'has', 'starts'].includes(id));
    const previous = NEW_DAYS ? null : read(`${out}/game.json`, {});
    const kept = previous?.plan, asked = new Set(kept ? [...kept.days, ...(kept.dealt || [])].join(' ').split(' ') : []);
    const ladders = {}, enough = {}, report = [];
    const odd = ['four', 'five', 'six', 'long', ...(code === 'ja' ? ['endsn'] : ['double', 'same']), ...inside.map(l => 'has' + l)];
    for (const id of [...kinds, ...WORDS, ...odd, ...letters]) {
        const fit = good.filter((a) => T.fits(id, a.name, a.g) && (id !== 'job' || !token(a.name, CLERGY[code])) && (code === 'ja' || !WORDS.includes(id) || (id === 'beast' ? new Set(words.ends.filter((w) => token(a.name, [w])).map((w) => stem(flat(w)))).size > 1 : token(a.name, words[id]))));
        if (code === 'ja' && id !== 'owl' && new Set(real.filter(a => a.looks && T.fits(id, a.name, a.g)).map(a => a.name)).size < 60) continue;
        const known = real.filter((a) => a.looks && pointsOf(a) <= 62 && T.fits(id, a.name, a.g)).length;
        enough[id] = [known, fit.length];
        // The intro needs owls even where only a few are well known. A question that is in the days already stays.
        if (code === 'ja' || (fresh && id === 'owl') ? fit.length < 3 : known < (asked.has(id) ? 4 : 6) || fit.length < 5) { report.push(`${id} ${known}/${fit.length}`); continue; }
        const picked = []; for (const want of [22, 48, 72, 96]) { const one = fit.filter((a) => !hidden.has(keyOf(a.name)) && !picked.includes(a) && !picked.some((p) => p.name.split(' ')[0] === a.name.split(' ')[0] && p.name.split(' ')[1] === a.name.split(' ')[1])).sort((a, b) => Math.abs(pointsOf(a) - want) - Math.abs(pointsOf(b) - want) || a.name.length - b.name.length).find((a) => takes(id, a)); if (one) picked.push(one); }
        if (picked.length < 3) continue;
        ladders[id] = picked.sort((a, b) => b.looks - a.looks).map((a) => [a.name, a.looks, a.p]);
    }
    // ---- the days
    const groups = { kind: kinds.filter((id) => ladders[id]), word: WORDS.filter((id) => ladders[id]), letter: letters.filter((id) => ladders[id]), odd: odd.filter((id) => ladders[id]) };
    const EASY = ['cat', 'dog', 'bear', 'snake', 'anybird', 'insect', 'mammal', 'shark', 'whale', 'anyfish', 'duck', 'wolf'].filter((id) => ladders[id]);
    // Out since December 26, 2026: what friends compare never changes, and a round from a link stays the round it was. So a language keeps its days;
    // only a language that is new gets some (or all of them with --new-days, before a release).
    // The daily pairs and common-letter examples come from rare-calendar.mjs.
    // A names-only rebuild must keep them and the old shared rounds playable.
    if (kept?.dealt || (code === 'ja' && kept)) {
        const published = read(`${out}/ladders.json`);
        for (const id of asked) {
            if (id.includes('+')) game.asks[id] = previous.asks[id];
            if (!ladders[id] && (code === 'ja' || id.includes('+') || id.startsWith('has'))) {
                const rows = published[id];
                ladders[id] = code === 'ja' ? rows.filter(([name]) => !BAD.ja.test(name)) : rows;
                if (code === 'ja' && ladders[id].length < 3) throw new Error('Too few safe Japanese examples for ' + id);
            }
        }
    }
    if (kept) { const gone = [...asked].filter((id) => !ladders[id]); if (gone.length) throw new Error(`${code}: its days ask for ${gone.join(', ')}, and that has no examples any more`); }
    const next = rng(code.charCodeAt(0) * 7919 + code.charCodeAt(1)); const last = new Map(); const days = [];
    for (let day = 0; day < 440 && !kept && code !== 'ja'; day += 1) { const today = [];
        const deal = (list) => { const free = list.filter((id) => !today.includes(id) && day - (last.get(id) ?? -99) > Math.min(3 + (list.length > 14 ? 3 : 0), list.length / 2)); const pool = (free.length ? free : list.filter((id) => !today.includes(id) && day - (last.get(id) ?? -99) > 3)).sort((a, b) => (last.get(a) ?? -99) - (last.get(b) ?? -99)); const id = pool[Math.floor(next() * Math.max(1, Math.ceil(pool.length / 2)))]; last.set(id, day); today.push(id); };
        deal(EASY); deal(groups.word); deal(groups.kind); deal(groups.letter); deal(groups.kind); deal(groups.odd); deal(groups.letter); if (today.some((id) => !id) || new Set(today).size !== 7) throw new Error(`${code} day ${day}: ${today}`);
        const [a, b, c, d, e, f, g] = today; days.push((day % 2 ? [a, b, c, d, f, e, g] : [a, d, c, b, e, g, f]).join(' ')); }
    game.plan = kept || { first: FIRST, days };
    if (code === 'ja' && !kept) {
        const { edition, banks, calendar } = await import('../rare-calendar.mjs');
        const e = edition(code, { game, ladders });
        game.plan = calendar(e, banks(e), FIRST);
        delete game.plan.dealt; // Daily and shared games use the same easy set from day one.
        const used = new Set(game.plan.days.join(' ').split(' '));
        for (const id of Object.keys(game.asks)) if (id.includes('+') && !used.has(id)) delete game.asks[id];
    }
    if (code === 'ja') {
        const used = new Set(game.plan.days.join(' ').split(' '));
        for (const id of Object.keys(ladders)) if (id !== 'owl' && id.length !== 1 && !used.has(id)) delete ladders[id];
    }
    // (French puts a space before : ; ? ! that must not end up at the end of a line)
    const tidy = (text) => (code === 'fr' ? text.replace(/ (?=[:;?!»])/g, '\u00a0').replace(/« /g, '«\u00a0') : text);
    fs.writeFileSync(`${out}/game.json`, tidy(JSON.stringify(game))); fs.writeFileSync(`${out}/page.json`, tidy(JSON.stringify({ ...raw.page, letters: raw.letters }))); fs.writeFileSync(`${out}/ladders.json`, JSON.stringify(ladders));
    fs.writeFileSync(`${cache}/${code}/built.json`, JSON.stringify(all.map(({ q, n, v, g, looks, p, name, names, latin }) => ({ q, n, v, g, looks, p, name, names, latin }))));
    fs.writeFileSync(`${cache}/${code}/ladders.txt`, Object.entries(ladders).map(([id, rows]) => `${id} (${T.askOf(id)[0]}): ${rows.map(([n, l]) => `${n} ${T.pointsOf(l)}`).join(', ')}`).join('\n'));
    fs.writeFileSync(`${cache}/${code}/plain.txt`, `${plainly.map(([word, a]) => `${word} counts like ${a.names[0]} (${a.n}) ${T.pointsOf(a.looks)}`).join('\n')}\n\nnothing to count like: ${short.join(', ')}\n`);
    console.log(code, 'animals', all.length, 'fighters', fighters, 'more names from redirects', led, 'shorter', shorter, 'not found', lost.length, lost.slice(0, 12).join(','), '| top', top, 'low', low, '| files', files.size, Math.round(bytes / 1024), 'KB, largest', Math.max(...[...files.values()].map((f) => JSON.stringify([f.animals, f.names]).length)) >> 10, 'KB | heads', Object.keys(heads).length, '| left out:', report.join(', '), '| plain words', plainly.length, 'without', short.length, plain.join(','), '| corrections without an animal', wrong.join(', '), '| have a word for a pig in their name', gone.length, '| day 1:', game.plan.days[0]);
}
