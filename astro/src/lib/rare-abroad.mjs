// Rare Spawn in other languages (/de/rare-spawn, /es/rare-spawn …). The game is the one of lib/rare.mjs: seven questions, 25 seconds, 10 to
// 100 points. What a language does its own way is here: how names are compared, what fits a question, and that the points go by how often
// people open an animal's page on the Wikipedia of that language. The page and the server (lib/rare.js) use the same rules.
// data/rare/abroad/<language>/: game.json (every word, count: { top, low, known, heads }, the days), page.json, ladders.json, letters.json and names/<letter>.json.
import { GROUPS, KINDS, slips, belongs } from './rare.mjs';

export { ABROAD } from './rare-editions.mjs';

// Permanent ASCII spellings for both URLs and names files. In the game ё folds to е.
const RUSSIAN = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const arabicFiles = 'a b t th j h kh d dh r z s sh ss dd tt zz aa gh f q k l m n hh w y'.split(' ');
const spellings = 'a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch hard-sign yery soft-sign eh yu ya'.split(' ');
const KANA = 'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶヷヸヹヺ';
const kanaFiles = 'xa a xi i xu u xe e xo o ka ga ki gi ku gu ke ge ko go sa za shi ji su zu se ze so zo ta da chi di xtsu tsu du te de to do na ni nu ne no ha ba pa hi bi pi fu bu pu he be pe ho bo po ma mi mu me mo xya ya xyu yu xyo yo ra ri ru re ro xwa wa wi we wo n vu xka xke va vi ve vo'.split(' ');
const SPELLINGS = {
    ...Object.fromEntries([...ARABIC].map((letter, i) => [letter, 'ar-' + arabicFiles[i]])),
    ...Object.fromEntries([...KANA].map((letter, i) => [letter, 'k-' + kanaFiles[i]])),
    ...Object.fromEntries([...RUSSIAN].map((letter, index) => [letter, spellings[index]])),
    ñ: 'enie', ł: 'l-przekreslone', ś: 's-z-kreska', ż: 'z-z-kropka',
    å: 'aa', ä: 'ae', ö: 'oe', ç: 'c-cedilla', ş: 's-cedilla', ü: 'ue', ı: 'i-noktasiz', ğ: 'g-yumusak'
};
export const spell = (letter) => SPELLINGS[letter] || letter;
export const alphabet = (code) => (code === 'ja' ? KANA : code === 'ar' ? ARABIC : code === 'ru' ? RUSSIAN.replace('ё', '') : 'abcdefghijklmnopqrstuvwxyz');
export const fileLetter = (key) => (/^[a-zа-я]/.test(key) || KANA.includes(key[0]) || ARABIC.includes(key[0]) ? spell(key[0]) : /^\p{Script=Han}/u.test(key) ? 'kanji' : '0');
export const compounds = (code) => ['de', 'nl', 'sv', 'ja'].includes(code);

// Preserve the spelling for letter questions. The book also folds singular and plural endings.
const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ې': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ک': 'ك', 'گ': 'ك', 'ڭ': 'ك', 'چ': 'ج', 'پ': 'ب', 'ڤ': 'ف', 'ڥ': 'ف', 'ڨ': 'ق', 'ژ': 'ز', 'ہ': 'ه', 'ھ': 'ه', 'ۀ': 'ه' };
export const arabic = (text) => text.normalize('NFKC').replace(/\([^)]*\)/g, ' ').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[أإآٱىیېئؤکگڭچپڤڥڨژہھۀ]/g, (one) => FOLD[one]).replace(/ء/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[^\u0621-\u064a0-9]+/g, ' ').replace(/ة(?= |$)/g, 'ه').trim();
const KEEP = new Set(['الكه', 'الباكا', 'الباتروس', 'الياك', 'الفيس', 'الاسكا', 'الان', 'الاند', 'الازوري', 'الدر', 'اللاما'].map(arabic));
const article = (word) => (KEEP.has(word) ? word : word.replace(/^ال(?=.{2,})/, ''));
const ending = (word) => { const cut = (end, least) => { const short = word.replace(end, ''); return short !== word && short.length >= least ? short : null; }; return cut(/(يات|ات)$/, 3) ?? cut(/ه$/, 2) ?? word; };

export const cleanArabic = (text) => arabic(text).split(' ').map(article).join(' ');
const arabicLetters = text => cleanArabic(text).replace(/[^\p{L}]/gu, '');
const ARABIC_RULES = {
    ...Object.fromEntries(['four', 'five', 'six'].map((id, i) => [id, name => arabicLetters(name).length === i + 4])),
    long: name => /^\p{L}{8,}$/u.test(cleanArabic(name)),
    same: name => { const letters = arabicLetters(name); return letters.length > 2 && letters[0] === letters.at(-1); }
};

// Count the written kana before folding sounds. Small letters and ー each take one space.
const kana = (text) => text.normalize('NFKC').replace(/\([^)]*\)/g, '').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96))
    .replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
export const japanese = (text) => kana(text).replace(/^オ(?=(?:\p{Script=Han}+|ウマ|サル|サカナ|イヌ|ネコ|ウシ|トリ|キツネ|カメ|クマ)サン$)/u, '').replace(/(.)(サン|チャン|クン|サマ)$/, '$1')
    .replace(/ー/g, '').replace(/ヴ[ァィゥェォ]?/g, v => 'バビブベボ'['ァィゥェォ'.indexOf(v[1])] || 'ブ').replace(/ヂ/g, 'ジ').replace(/ヅ/g, 'ズ');
const writtenKana = (name) => { const word = kana(name); return /^[ァ-ヺー]+$/.test(word) ? word : ''; };
const JAPANESE = {
    ...Object.fromEntries(['four', 'five', 'six'].map((id, i) => [id, name => writtenKana(name).length === i + 4])),
    long: name => writtenKana(name).length >= 10,
    endsn: name => writtenKana(name).endsWith('ン')
};
// How the second half of a Latin name ends in kana: レックス, クルリヴァスタトル, エンシス, エレガンス, アメリカヌム.
export const LATIN = /^[ァ-ヺー]+(?:[スイニリミビシキギジチアラナタカマサダガパバヤムエ]|トル)$/;
const RENDAKU = ['サメ', 'カエル', 'クモ', 'サル', 'トリ', 'キツネ', 'カメ', 'カニ', 'ハチ', 'ハト', 'シカ', 'タヌキ', 'クマ']
    .map(word => [word, (word[0] + '\u3099').normalize('NFC') + word.slice(1)]);

const OTHER = { ß: 'ss', ł: 'l', ø: 'o', æ: 'ae', œ: 'oe', đ: 'd', ı: 'i', þ: 'th', ð: 'd' };
const bare = (text) => text.toLowerCase().normalize('NFD').replace(/и\u0306/g, 'й').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, ' ');
// letters without accents and nothing else: "Weißer Hai" is "weisser hai"
export const flat = (text) => bare(text).replace(/[ßłøæœđıþð]/g, (one) => OTHER[one]).replace(/[^a-zа-я0-9]+/g, ' ').trim();
// with its accents, for the words inside a name: there is no "rot" in "Kröte"
const spokenIn = (code) => (text) => text.toLocaleLowerCase(code).replace(/ё/g, 'е').replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// One animal or many, he or she: "Löwe" and "Löwen", "gato" and "gatas", "gatto" and "gatti" are the same. `least`: what has to be left of a word.
const cut = (word, end, least = 3) => { const short = word.replace(end, ''); return short.length >= least ? short : word; };
const STEM = {
    ru: (word) => cut(word, /(ыми|ими|ого|его|ому|ему|ами|ями|ая|яя|ое|ее|ый|ий|ой|ые|ие|ую|юю|ых|их|ым|им|ом|ем|ам|ям|ах|ях|ов|ев|ей|[аыияуео])$/),
    tr: (word) => cut(word, /l[ae]r(i|den|dan|in|a|e)?$/).replace(/g[iu]$/, 'k'),
    nl: (word) => cut(word, /(en|s)$/).replace(/([aeiou])\1([a-z])$/, '$1$2').replace(/([a-z])\1$/, '$1'),
    sv: (word) => cut(word, /(orna|arna|erna|or|ar|er|en|et|na|a)$/),
    id: (word) => word,
    de(word) {
        let now = word.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
        for (let before = ''; before !== now;) { before = now; now = cut(now, /(en|er|em|es|e|n|s)$/); }
        return now;
    },
    es: (word) => cut(cut(word, /s$/), /[aeo]$/).replace(/z$/, 'c'),
    pt: (word) => cut(cut(word.replace(/[oa][ea]s$|aos$/, 'ao').replace(/([aeou])is$/, '$1l').replace(/ns$/, 'm'), /s$/), /[aeo]$/),
    fr: (word) => cut(word.replace(/eaux$/, 'eau').replace(/([^e])aux$/, '$1al'), /[sx]$/),
    it: (word) => cut(word, /[aeio]{1,2}$/, 2).replace(/([cg])h$/, '$1'),
    pl: (word) => cut(word, /(ow|ie|[aeioy])$/)
};
// Words that sound the same: "caballo" and "cavallo", "Fuchs" and "Fux"
const SOUND = {
    ru: [[/[ъь]/g, ''], [/тс/g, 'ц']],
    tr: [[/([aeiou])g/g, '$1']],
    nl: [[/ij/g, 'ei'], [/au/g, 'ou'], [/ph/g, 'f']],
    sv: [[/ck/g, 'k'], [/skj|stj/g, 'sj']],
    id: [[/oe/g, 'u'], [/tj/g, 'c'], [/dj/g, 'j']],
    de: [[/ph/g, 'f'], [/th/g, 't'], [/v/g, 'f'], [/chs/g, 'x'], [/ck/g, 'k'], [/tz/g, 'z'], [/y/g, 'i'], [/ie/g, 'i'], [/dt/g, 't'], [/([aou])h/g, '$1']],
    es: [[/v/g, 'b'], [/ch/g, '1'], [/h/g, ''], [/ll/g, 'y'], [/c([ei])/g, 's$1'], [/z/g, 's'], [/qu/g, 'k'], [/c/g, 'k'], [/g([ei])/g, 'j$1'], [/w/g, 'gu']],
    pt: [[/ch/g, 'x'], [/h/g, ''], [/c([ei])/g, 's$1'], [/z/g, 's'], [/qu/g, 'k'], [/c/g, 'k'], [/g([ei])/g, 'j$1'], [/ou/g, 'o'], [/y/g, 'i']],
    fr: [[/ph/g, 'f'], [/th/g, 't'], [/y/g, 'i'], [/eau|au/g, 'o'], [/ai|ei/g, 'e'], [/qu/g, 'k'], [/c([ei])/g, 's$1'], [/c/g, 'k'], [/h/g, ''], [/e$/g, '']],
    it: [[/h/g, ''], [/qu|cu/g, 'k'], [/c([aou])/g, 'k$1'], [/y/g, 'i']],
    pl: [[/rz/g, 'z'], [/ch/g, 'h'], [/w/g, 'f'], [/u/g, 'o'], [/om|on|em|en/g, (one) => (one[0] === 'o' ? 'a' : 'e')]]
};

// The questions that ask for a kind of animal, for a word in its name and for its letters
const KIND = { ...GROUPS, anybird: 'v', anyfish: 'f' };
export const WORDS = ['colour', 'body', 'food', 'job', 'place', 'size', 'direction', 'number', 'sky', 'water', 'plant', 'beast'];
const whole = (name) => flat(name).replace(/[^\p{L}]/gu, '');
const SPELLED = {
    four: (name) => whole(name).length === 4,
    five: (name) => whole(name).length === 5,
    six: (name) => whole(name).length === 6,
    long: (name) => /^\p{L}{10,}$/u.test(flat(name)),
    double: (name) => /(\p{L})\1/u.test(bare(name)),
    same: (name) => whole(name).length > 1 && whole(name)[0] === whole(name).at(-1)
};

// said and count: the two files of the language. What comes back has the names and the ways of lib/rare.mjs.
export function makeTongue(code, said, count) {
    const ja = code === 'ja';
    const ar = code === 'ar';
    const stem = ja ? word => word : ar ? ending : STEM[code];
    const spoken = ja ? kana : ar ? cleanArabic : spokenIn(code);
    // A Turkish compound can be written together or apart. Fold dotted and dotless i only after local casing.
    const plain = ja ? japanese : ar ? cleanArabic : code === 'tr' ? (text) => flat(text.toLocaleLowerCase(code)) : flat;
    const joined = text => text.split(' ').map(stem).join('');
    const keyOf = text => joined(plain(text));
    const { words } = said;
    const normalized = ja ? japanese : ar ? cleanArabic : flat;
    const set = (list) => new Set(list.map(normalized));
    const articles = set(words.articles);
    // what somebody typed, without "der" or "mi" in front
    const clean = ar ? cleanArabic : (typed) => { const parts = plain(typed).split(' '); while (parts.length > 1 && articles.has(parts[0])) parts.shift(); return parts.join(' '); };
    const heads = new Map(Object.entries(count.heads)); // "hai": "s", the word that says what kind of animal it is, by its stem
    const headsOf = (group) => [...heads].filter(([, of]) => group.includes(of)).map(([word]) => word);

    /* ---------------------------------------------------------------- the questions */

    // In German, Dutch and Swedish a word stands inside another one ("Rotfuchs"). Elsewhere it is a word of its own, or the start or the end of one ("petirrojo").
    const within = ar ? (token, word) => token === word : ja ? (token, word) => token.includes(word) : compounds(code)
        ? (token, word) => (word.length > 3 ? token.includes(word) : token.startsWith(word) || token.endsWith(word))
        : (token, word) => token === word || (code === 'ru' && stem(token) === stem(word)) || (word.length > 3 && (token.startsWith(word) || token.endsWith(word)));
    const holds = (list) => {
        const all = [...new Set(list.map(spoken))].filter(Boolean);
        return (name) => { const text = spoken(name); const tokens = text.split(' '); return all.some((word) => (word.includes(' ') ? ` ${text} `.includes(` ${word} `) : tokens.some((token) => within(token, word)))); };
    };
    const inName = Object.fromEntries(WORDS.filter((id) => id !== 'beast').map((id) => [id, holds(words[id])]));
    const animal = holds(words.beast || words.ends);
    const alone = set(words.beast || words.ends);
    inName.beast = (name) => !alone.has(normalized(name)) && animal(name);
    if (ar) {
        const heads = set(words.ends);
        inName.beast = name => {
            const [first, ...rest] = spoken(name).split(' ');
            return rest.some(word => alone.has(word)) || (heads.has(first) && !/سمك|طاير/.test(first) && /بحر|نهر|ماء|ارض|رمل/.test(rest.join(' ')));
        };
    }
    if (ja) {
        // Whatever animal stands in the letters counts, like the cow in ウシガエル. At the very end of a name it's what the animal is,
        // like the cat in ヤマネコ, unless that's really another kind: カワセミ is no cicada (beast_end).
        inName.beast = name => {
            const text = kana(name).replace(/(?:亜科|亜目|科|属|目|綱|類|族)$/, '');
            return words.beast.some(word => { const at = text.indexOf(word); return at >= 0 && at < text.length - word.length; }) || words.beast_end.some(word => text.endsWith(word));
        };
    }
    if (ja) for (const [id, list] of Object.entries(words.no_words || {})) {
        const exclude = set(list), match = inName[id], sure = set(words.yes_words?.[id] || []); // a ウミウシ is no cow
        const fragments = words.no_parts?.[id] || [];
        inName[id] = name => sure.has(japanese(name)) || !exclude.has(japanese(name)) && match(fragments.reduce((s, part) => s.replaceAll(part, '〇'), kana(name)));
    }
    const letters = ja ? writtenKana : ar ? arabicLetters : whole;
    const rules = new Map();
    // [the question, what it says to a real animal that doesn't fit, who fits]
    function askOf(id) {
        if (rules.has(id)) return rules.get(id);
        if (id.includes('+')) {
            const parts = id.split('+');
            const rule = KIND[parts[0]] ? { group: parts.map(part => KIND[part]).join('') }
                : { fits: name => parts.includes(letters(name)[0]) };
            const ask = [...said.asks[id], rule];
            rules.set(id, ask);
            return ask;
        }
        const [, way, letter] = /^(has)?(\p{L})$/u.exec(id) || [];
        const fill = (lines) => lines.map((line) => line.replace('{letter}', ja ? letter : letter.toLocaleUpperCase(code)));
        const ask = letter ? [...fill(said.asks[way || 'starts']), { fits: way ? (name) => letters(name).includes(letter) : (name) => letters(name)[0] === letter }]
            : [...said.asks[id], KIND[id] ? { group: KIND[id] } : { fits: (ja ? JAPANESE : ar ? ARABIC_RULES : SPELLED)[id] || inName[id] }];
        rules.set(id, ask);
        return ask;
    }
    const right = (rule, name, groups) => (rule.group ? [...rule.group].some(group => belongs(groups, group)) : rule.fits(name));
    const fits = (id, name, groups) => right(askOf(id)[2], name, groups);

    /* ---------------------------------------------------------------- the names */

    const pointsOf = (looks) => Math.round(Math.max(10, Math.min(100, 10 + 90 * Math.log(count.top / Math.max(1, looks)) / Math.log(count.top / count.low))));
    const letterOf = fileLetter;
    // A letter with many names comes in pieces: "c" has its best-known animals, and "c0", "c1" … the others by their second letter
    const partOf = (key) => { const cuts = count.split?.[letterOf(key)]; return cuts === undefined || key.length < 2 ? '' : String([...cuts].filter((cut) => key[1] >= cut).length); };
    // The files somebody's word needs. "blanco" can be a "tiburón blanco", and "pez koi" is a "koi".
    function filesFor(typed, id) {
        const text = clean(typed);
        const key = ja ? text : ar ? joined(text) : keyOf(text);
        if (!key) return [];
        const parts = text.split(' ');
        if (ar) {
            const keys = [key];
            if (parts.length > 1 && heads.has(stem(parts[0]))) keys.push(joined(parts.slice(1).join(' ')));
            return [...new Set(keys.flatMap(k => [letterOf(k), letterOf(k) + partOf(k)]))];
        }
        const group = !ja && id && askOf(id)[2].group;
        const needed = [...new Set([key, ...(parts.length > 1 ? parts.map(stem) : []), ...(group ? headsOf(group).slice(0, 3) : [])].filter(Boolean).map((one) => letterOf(one) + partOf(one)))].slice(0, 6);
        if (ja && partOf(key)) return [letterOf(key), ...needed];
        return [...new Set(needed.flatMap((file) => (/\D\d+$/.test(file) ? [file.replace(/\d+$/, ''), file] : [file])))];
    }
    // names/<letter>.json and its pieces: { animals: [[name, look-ups or null, photo or 0, groups, latin, as]], names: ["what people type|animal"] }
    // Reading one takes a phone a moment, so each file is read once, and a book is only the files somebody needs side by side. All animals
    // with the same name are in the same file.
    const pages = new WeakMap();
    function pageOf(file) {
        if (pages.has(file)) return pages.get(file);
        const page = new Map();
        for (const line of file.names) {
            const at = line.lastIndexOf('|');
            const text = line.slice(0, at);
            const one = file.animals[line.slice(at + 1)];
            const key = keyOf(text);
            const had = page.get(key);
            if (!had) page.set(key, [{ text, animal: one }]);
            else had.push({ text, animal: one });
        }
        pages.set(file, page);
        return page;
    }
    function bookOf(...files) {
        const all = files.map(pageOf);
        return {
            get: (key) => all.map((page) => page.get(key)).find(Boolean),
            * [Symbol.iterator]() { for (const page of all) yield* page; }
        };
    }
    const itself = set(words.own || []);
    const nice = ja ? stem : (text) => text.replace(code === 'nl' ? /^(ij|.)/iu : /^./u, (first) => first.toLocaleUpperCase(code));
    // The animal under the name that fits: its own one, or the one that was typed
    function fit(rule, { text, animal: [name, looks, photo, groups, latin, as] }) {
        if (ja && !rule.group && words.readings?.[text]) text = words.readings[text];
        // Judge a kana alias on its own spelling. For kanji use the animal's reading.
        const own = (!ja || rule.group || !writtenKana(text) || keyOf(text) === keyOf(name)) && right(rule, name, groups);
        const typed = (own ? latin : !rule.group) && right(rule, text, groups);
        const shown = typed ? nice(text) : own ? nice(name) : null;
        return shown && { name: shown, looks, photo, points: pointsOf(looks || 0), ...(as && { as: nice(as) }) };
    }
    // The one that goes by that name first, then the best known. An animal without a page never comes before one that has one. Of two kinds
    // with the same stem the one spelled like that counts, a "lagarto" (lizard) is no "lagarta" (caterpillar), unless it's much rarer: a
    // "gata" is a cat. words.own has the ones that are meant all the same: "caballa" is a mackerel and no "caballo", "ворона" a crow and no "ворон".
    // Such a word stays that animal when it doesn't fit, too: "puma" is no dog breed, although there is a Pumi.
    //
    // What it pays in Japanese: two animals of one name pay by the better known one, and some names are better known than their animal's
    // number says (count.seen, made by add.mjs).
    const famous = (name) => count.seen?.[keyOf(name)] || 0;
    const best = (rule, found, key, text) => {
        const named = ({ got }) => got.looks !== null && keyOf(got.name) === key;
        const all = (found || []).map((one) => ({ text: normalized(one.text), groups: one.animal[3], own: one.animal[0], got: fit(rule, one) })).filter(({ got }) => got).sort((a, b) => named(b) - named(a) || (b.got.looks || 0) - (a.got.looks || 0));
        const top = all[0];
        const exact = all.filter((one) => one.text === text);
        if (text && !exact.length && itself.has(text) && found?.some((one) => flat(one.text) === text)) return undefined;
        const own = text && top && (itself.has(text) || !exact.some((one) => one.groups === top.groups)) && exact.find((one) => one.got.looks !== null && (one.got.points <= top.got.points + 15 || itself.has(text)));
        const got = (own || top)?.got;
        const most = ja && got ? Math.max(...all.flatMap((one) => [one.got.looks || 0, famous(one.text), famous(one.own)])) : 0;
        return most > (got?.looks || 0) ? { ...got, looks: most, points: pointsOf(most) } : got;
    };
    const sound = (key) => SOUND[code].reduce((text, [from, to]) => text.replace(from, to), key).replace(/(.)\1+/g, '$1');

    /* ---------------------------------------------------------------- the verdict */

    const humans = set(words.human);
    const nothing = set(words.nothing || []);
    const respectful = set(said.quiet?.words || []);
    const quiet = set(words.quiet || []); // spellings that count and are never shown
    // "Wildschwein" is one, "Meerschweinchen" isn't
    const pigs = words.pig.map(normalized);
    const others = words.no_pig.map(normalized);
    const wild = set(words.wild || []);
    const isPig = (text) => {
        if (ar) {
            const key = joined(text);
            return !others.some(word => joined(word) === key) && pigs.some(word => word === 'رتيت' ? text.split(' ').includes(word) : key.includes(joined(word)));
        }
        if (ja) {
            for (const other of others) text = text.replaceAll(other, ' ');
            return pigs.some(word => /^[a-z]/.test(word) ? text === word : text.includes(word));
        }
        // An adjective can also name the animal when it stands alone.
        if (wild.size) text = text.split(' ').filter((word) => !wild.has(word)).join(' ') || text;
        if (others.some((word) => ` ${text} `.includes(` ${word} `) || (word.length > 4 && text.replace(/ /g, '').includes(word.replace(/ /g, ''))))) return false;
        return pigs.some((word) => ` ${text} `.includes(` ${word} `) || (compounds(code) && word.length > 4 && text.includes(word)));
    };
    // { is: 'yes', name, looks, photo, points, as, said }, 'no' (a real animal that doesn't fit), 'pig', 'human' or 'unknown'
    // said: another of its own names, when that was typed
    function judge(id, typed, book) {
        const text = clean(typed);
        const key = ja ? text : ar ? joined(text) : keyOf(text);
        if (humans.has(text)) return { is: 'human' };
        if (key.length < (ja ? 1 : 2)) return { is: 'unknown' };
        // (a wild horse is a "dziki koń", and "dzik" alone is the pig)
        if (isPig(text) && (ja || ar || pigs.includes(text) || !book.get(key))) return { is: 'pig' };
        const rule = askOf(id)[2];
        const yes = (found) => ({ is: 'yes', ...found });
        // (which animals it could have been, so the page can say why not: data/rare/abroad/ja/near.json)
        const refused = (rows) => ({ is: 'no', of: [...new Set(rows.map(({ animal }) => animal[0]))] });
        if (ar) {
            if (nothing.has(text)) return { is: 'unknown' };
            let rows = book.get(key);
            // The first noun gives the kind. Only remove it for a known animal
            // of that kind, and never reinterpret a complete name in the book.
            const [head, ...tail] = text.split(' ');
            const group = heads.get(stem(head));
            if (!rows && group && tail.length) rows = book.get(tail.map(stem).join(''))?.filter(row => belongs(row.animal[3], group));
            if (!rows?.length) return { is: 'unknown' };
            // Judge the letters actually typed, even when the safe display name
            // is different. Every reading of one name pays the same distance.
            const match = rows.find(row => right(rule, typed, row.animal[3]));
            if (!match) return refused(rows);
            const [name, looks, photo, , hiddenId] = match.animal;
            const quietLine = !name || text.split(' ').some(w => respectful.has(w));
            return yes({ name, looks, photo, points: pointsOf(looks), ...(quietLine && { line: said.quiet?.line || '' }), ...(hiddenId && { hiddenId }) });
        }
        if (ja) {
            const found = book.get(key);
            // A spelling we don't show counts as if the animal's own name stood there.
            const meant = found && quiet.has(key) ? found[0].animal[0] : '';
            const exact = meant ? found.map((one) => ({ ...one, text: meant })) : found;
            if (exact) {
                const first = meant ? best(rule, exact, keyOf(meant), clean(meant)) : best(rule, exact, key, text);
                if (!first) return refused(exact);
                const said = !meant && keyOf(first.name) !== key && exact.find(({ text: own, animal }) => nice(animal[0]) === first.name && writtenKana(own))?.text;
                // Whoever types ダンゴムシ sees ダンゴムシ, not the family our number comes from (オカダンゴムシ科).
                const family = /[綱目科属族類]$/;
                if (said && /[綱目科属族類]$|[a-z]/i.test(first.name) && !family.test(said)) return yes({ ...first, name: said, hiddenId: first.name });
                return yes(said ? { ...first, said } : first);
            }
            if (nothing.has(key)) return { is: 'unknown' };
            // A fossil by both its names is the one we have by the first: ステゴサウルス・ステノプス.
            const [front, ...back] = typed.normalize('NFKC').trim().split(/[・\s]+/);
            const suffix = back.join('');
            // A different common animal or a place is not a species ending. Listed names already matched above.
            const genus = writtenKana(front).length > 2 && LATIN.test(suffix)
                && (!alone.has(clean(suffix)) || clean(suffix) === clean(front)) && !words.place.includes(suffix)
                && book.get(clean(front));
            if (genus) {
                const got = best(rule, genus);
                return got ? yes(got) : refused(genus);
            }
            // Only a compound may voice its second word. A sturgeon (チョウザメ)
            // keeps its real group, even when written with サメ.
            for (const pair of RENDAKU) for (const end of pair) {
                if (key.length <= end.length || !key.endsWith(end)) continue;
                const rows = book.get(key.slice(0, -end.length) + pair[1 - pair.indexOf(end)]);
                if (rows) {
                    const got = best(rule, rows);
                    return got ? yes(got) : refused(rows);
                }
            }
            if (!/^[ァ-ヺ]+$/.test(key) || writtenKana(typed).length < 5) return { is: 'unknown' };
            // A single kana slip only, and only to an animal people look up: among 40,000 little-known names nearly every slip would meet one.
            // Don't guess between two equally close animals.
            let near;
            for (const [name, rows] of book) {
                if (Math.abs(key.length - name.length) > 1 || !/^[ァ-ヺ]+$/.test(name) || slips(key, name, 1) > 1) continue;
                if (!rows.some(row => row.animal[1] !== null && writtenKana(row.text).length >= 5)) continue;
                const got = best(rule, rows);
                if (!got || (near && near.name !== got.name)) return { is: 'unknown' };
                near = { ...yes(got), slip: { of: name, far: 1 } };
            }
            return near || { is: 'unknown' };
        }
        // ("räka" is a shrimp and no "råka", a rook: a word written with its accents means the animal that is spelled like that)
        const written = typed.trim().toLocaleLowerCase(code);
        const spelled = (one) => one.text.toLocaleLowerCase(code) === written;
        const under = book.get(key);
        const meant = /[^\x20-\x7e]/.test(written) && under?.some(spelled);
        const found = meant ? under.filter((one) => spelled(one) || flat(one.text) !== text) : under;
        // ("bola" is a ball, although "bois" has the same stem)
        const exact = nothing.has(text) && !found?.some((one) => flat(one.text) === text) ? undefined : found;
        // медвед is also the stem of медведи. Prefer the missing sign in медведь to an unrelated stem.
        if (code === 'ru' && key === whole(text) && !exact?.some((one) => whole(one.text) === key)) {
            const signed = `${key}ь`;
            const match = best(rule, book.get(signed), signed);
            if (match) return { ...yes(match), slip: { of: signed, far: 1 } };
        }
        const first = best(rule, exact, key, text);
        // "gato" is also a name of a ray and of a shark: where the name is the question, the cat itself has to fit
        const other = first && rule.fits && !rule.fits(typed) && flat(first.name) !== text && exact.some(({ animal: [name] }) => flat(name) === text);
        if (first && !other) return yes(first);
        // "Tisch" is no slip of "Fisch"
        if (nothing.has(text)) return { is: exact ? 'no' : 'unknown' };
        // "blanco" for a shark, "Hammer" too. A real animal stays that animal.
        if (rule.group && !exact) for (const head of headsOf(rule.group)) {
            const found = best(rule, book.get(head + key)) || best(rule, book.get(key + head));
            if (found) return yes(found);
        }
        // "pez koi", "perro labrador", "Labrador Hund": that word only says what it is
        const parts = text.split(' ');
        for (const [at, part] of parts.length > 1 ? parts.entries() : []) {
            const group = heads.get(stem(part));
            const own = group && (book.get(keyOf(parts.filter((_, index) => index !== at).join(' '))) || []).filter(({ animal: [, , , groups] }) => groups.includes(group));
            const found = own && best(rule, own);
            if (found) return yes(found);
        }
        if (exact) return { is: 'no' };
        if (key.length < 4 && !(code === 'ru' && key.length === 3)) return { is: 'unknown' };
        // The start of a name with one more word: "ballena joro" isn't, "águila cabeza" is
        const longer = [];
        for (const [, found] of book) for (const one of found) if (one.text.length > text.length && flat(one.text).startsWith(`${text} `) && flat(one.text).split(' ').length === parts.length + 1) longer.push(one);
        const begun = parts.length > 1 && best(rule, longer);
        if (begun) return yes(begun);
        // A slip of the finger: the nearest name counts. If that is a real animal that doesn't fit, it stays that animal, and what kind of animal
        // somebody said has to be there too: a "requin blanc" never becomes a "héron blanc".
        const kinds = [...heads.keys()].filter((head) => head.length > 2 && (parts.length > 1 ? parts.some((part) => stem(part) === head) : key.length > head.length + 2 && key.endsWith(head)));
        const heard = sound(key);
        let near = null;
        let real = 9;
        for (const [name, found] of book) {
            if (Math.abs(name.length - key.length) > 3 || !kinds.every((head) => name.includes(head))) continue;
            const long = Math.max(key.length, name.length);
            const most = long >= 13 ? 3 : long >= 8 ? 2 : long >= 5 ? 1 : 0;
            const sign = code === 'ru' && key.replace(/[ъь]/g, '') === name.replace(/[ъь]/g, '');
            const far = sign || sound(name) === heard ? 1 : slips(key, name, most);
            if (!sign && far > most) continue;
            real = Math.min(real, far);
            if (near && far > near.far) continue;
            const own = best(rule, found);
            if (own && (!near || far < near.far || (own.looks || 0) > (near.right.looks || 0))) near = { far, right: own, name };
        }
        return near && near.far <= real ? { ...yes(near.right), slip: { of: near.name, far: near.far } } : { is: 'unknown' };
    }

    /* ---------------------------------------------------------------- what it says */

    const lineFor = (kind, name, turn) => said.jokes[kind][turn % said.jokes[kind].length].replace('{name}', name.toLocaleLowerCase(code));
    const verdict = (total) => said.verdicts[Math.min(4, Math.floor(total / 140))];
    const kindName = (id) => said.kinds[id] || KINDS.find((kind) => kind.id === id).name;
    return { code, askOf, judge, bookOf, filesFor, fits, keyOf, stem, clean, writtenKana, pointsOf, lineFor, verdict, kindName, nice, isPig: (typed) => isPig(clean(typed)), isQuiet: (name) => quiet.has(ja ? clean(name) : keyOf(name)) };
}
