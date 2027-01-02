// Which animal somebody means in another language, or in English: in a stream's chat (find) and in the box where an
// animal is typed (lookUp). The names are data/tongues/<language>.json's. English alone is makeFinder() in
// lib/extreme-chat.mjs and lookUp() in lib/animal-names.mjs, and neither knows about this file.
import { NICKNAMES, ALONE, joined, slips } from './animal-names.mjs';
import { makeFinder, FILLER as ENGLISH_FILLER } from './extreme-chat.mjs';
import { FILLER, NEVER, IN_PASSING, TAIL } from './tongue-chat.mjs';
import { folded, kana } from './tongue-letters.mjs';

export { folded, kana };
const ONLY_HIRAGANA = /^[ぁ-ゖー]+$/;

// roster: the animals, strongest first or not, with their English name in `en`. The file's other lists: general, the words
// English has too ("bear"); kinds, words for several animals that English has no word for; never, insults that are also an
// animal. Nobody can send in an animal with one of those.
export function makeTongue(roster, { names, general = {}, kinds = {}, never: insults = [] }, code) {
    const additions = roster.filter(animal => animal.f && animal.en);
    if (additions.length) names = { ...names, ...Object.fromEntries(additions.map(a => [a.s, { name: a.n, also: a.o }])) };
    const japanese = code === 'ja';
    const sorted = roster.slice().sort((a, b) => a.r - b.r);
    const english = makeFinder(roster.map((animal) => ({ ...animal, n: animal.en || animal.n })));
    const [filler, never, passing] = [FILLER, NEVER, IN_PASSING].map((lists) => new Set(folded(lists[code]).split(' ')));
    for (const word of insults) never.add(folded(word));
    // Every way to type a name: as it is, in one word, and in German with ae for ä and with the endings of "den Weißen Hai".
    const ways = (name) => {
        const all = [name];
        if (code === 'de') {
            if (/(?:er|es|en|em|e) /.test(name)) for (const end of ['e', 'er', 'es', 'en', 'em']) all.push(name.replace(/(?:er|es|en|em|e)(?= )/g, end));
            all.push(...all.map((way) => way.replace(/ä/gi, 'ae').replace(/ö/gi, 'oe').replace(/ü/gi, 'ue')));
        }
        const typed = all.map((way) => (japanese ? kana(folded(way)).replaceAll(' ', '') : folded(way)));
        return [...new Set([...typed, ...typed.map(joined)])].filter(Boolean);
    };
    const words = new Map(); // what somebody can type -> { slug, also }
    const learn = (name, said) => { for (const way of ways(name)) if (!words.has(way)) words.set(way, said); };
    for (const { s } of sorted) learn(names[s]?.name || '', { slug: s });
    for (const { s } of sorted) for (const name of names[s]?.also || []) learn(name, { slug: s });
    // "Hai" is every shark "shark" can mean, the strongest first. A mouse is nobody here, so it isn't a moose with a typo.
    const absent = new Set();
    const groups = Object.entries(general).map(([word, { name, also = [] }]) => ({ said: english(word), all: [name, ...also] }));
    for (const { said, all } of groups) if (said) for (const each of all) learn(each, { slug: said.slug, also: said.also });
    // A page without the newer animals leaves them out here, too.
    const here = new Set(roster.map(({ s }) => s));
    for (const [word, slugs] of Object.entries(kinds)) {
        const [slug, ...also] = slugs.filter((one) => here.has(one));
        if (slug) learn(word, { slug, ...(also.length && { also }) });
    }
    for (const { said, all } of groups) if (!said) for (const way of all.flatMap(ways)) if (!words.has(way)) absent.add(way);
    // They mix English into it: "I pick den Löwen".
    for (const word of ENGLISH_FILLER) if (!words.has(word)) filler.add(word);
    const theirs = new Set([...roster.map(({ en, n }) => folded(en || n)), ...Object.keys(NICKNAMES), ...Object.keys(ALONE)].flatMap((name) => [name, joined(name)]));
    for (const name of [...theirs]) for (const word of [name.split(' ').at(-1)]) if (word.length > 2 && english(word)?.also) theirs.add(word);

    const known = (text) => words.get(text) || words.get(joined(text)) || null;
    const inEnglish = (text) => (theirs.has(text) ? english(text) : null);
    // A letter wrong, or two in a very long word, but never the first. Several words go wrong one by one. Short words are
    // left alone: a Spanish "pero" is no "perro", and a German "schade" no "Schafe".
    const spelled = [...words, ...[...theirs].map((name) => [name, inEnglish(name)])].filter(([name, said]) => said && name.length > 6).map(([name, said]) => ({ parts: name.split(' '), said }));
    const misspelled = (text) => {
        const typed = text.split(' ');
        let [best, least, doubt] = [null, 3, false];
        for (const { parts, said } of spelled) {
            if (parts.length !== typed.length) continue;
            let wrong = 0;
            for (let at = 0; at < parts.length && wrong < 3; at += 1) {
                if (parts[at] === typed[at]) continue;
                const most = parts[at].length < 7 || typed[at].length < 6 || parts[at][0] !== typed[at][0] ? 0 : parts[at].length < 11 ? 1 : 2;
                const missed = most ? slips(typed[at], parts[at], most) : 3;
                wrong += missed > most ? 3 : missed;
            }
            if (wrong < least) [best, least, doubt] = [said, wrong, false];
            else if (wrong === least && best && said.slug !== best.slug) doubt = true;
        }
        return doubt ? null : best;
    };

    const inWords = (text) => {
        for (const loud of [folded(text).replace(/(.)\1{2,}/gu, '$1'), folded(text).replace(/(.)\1{2,}/gu, '$1$1')]) {
            let list = loud.split(' ').filter(Boolean);
            if (!list.length) return null;
            // A name can be long, and it can say a word twice: "mola mola".
            const name = !never.has(loud) && !filler.has(loud) && !absent.has(loud) && known(loud);
            if (name) return { slug: name.slug, ...(name.also && { also: name.also }), sure: true };
            for (let size = 1; size <= list.length / 2; size += 1) {
                if (list.length % size === 0 && list.every((word, index) => word === list[index % size])) { list = list.slice(0, size); break; }
            }
            const all = list.join(' ');
            const core = list.slice();
            while (core.length > 1 && filler.has(core[0])) core.shift();
            while (core.length > 1 && filler.has(core.at(-1))) core.pop();
            const bare = core.join(' ');
            if (never.has(bare) || absent.has(bare)) return null;
            if (!(core.length === 1 && filler.has(bare))) {
                const said = known(all) || known(bare) || (core.length <= 5 && (inEnglish(bare) || misspelled(bare)));
                if (said) return { slug: said.slug, ...(said.also && { also: said.also }), sure: true };
            }
            // Somewhere in a short sentence. The last one counts: "Löwe, nein warte, Nilpferd".
            if (list.length > 1 && list.length <= 8) {
                const found = [];
                for (let end = list.length; end > 0; end -= 1) {
                    for (let size = Math.min(4, end); size > 0; size -= 1) {
                        const part = list.slice(end - size, end).join(' ');
                        if (part.length < 3 || filler.has(part) || never.has(part) || passing.has(part)) continue;
                        const said = known(part) || (part.length > 4 && inEnglish(part));
                        if (said) { found.push({ slug: said.slug, ...(said.also && { also: said.also }) }); end -= size - 1; break; }
                    }
                }
                if (found.length) return { ...found[0], sure: false, ...(found.length > 1 && { before: found.slice(1) }) };
            }
        }
        return null;
    };

    // Japanese has no spaces, so a message is cut where the script changes: ライオン|かな. A word in hiragana alone counts
    // only as the whole message, because あり, しか and うま are said all the time and nobody means an ant, a deer or a horse.
    const inJapanese = (text) => {
        const whole = folded(text).replaceAll(' ', '').replace(/(.)\1{2,}/gu, '$1');
        if (!whole || whole.length > 40 || never.has(whole)) return null;
        for (const each of [whole, whole.replace(/^(.{2,}?)\1+$/, '$1'), whole.replace(/w+$/, ''), whole.replace(/ー+$/, ''), whole.replace(TAIL, '')]) {
            if (!each || never.has(each) || absent.has(kana(each))) continue;
            const said = known(kana(each)) || inEnglish(each);
            if (said) return { slug: said.slug, ...(said.also && { also: said.also }), sure: true };
        }
        const runs = whole.match(/\p{Script=Han}+|[ァ-ヺー]+|[ぁ-ゖ]+|[a-z]+/gu) || [];
        for (let end = runs.length; end > 0; end -= 1) {
            for (let size = Math.min(4, end); size > 0; size -= 1) {
                const part = runs.slice(end - size, end).join('');
                if (never.has(part) || (size === 1 && ONLY_HIRAGANA.test(part))) continue;
                const said = known(kana(part)) || (part.length > 3 && inEnglish(part));
                if (said) return { slug: said.slug, ...(said.also && { also: said.also }), sure: runs.length - size < 2 };
            }
        }
        return null;
    };

    // A busy chat repeats itself, so each message is worked out once.
    const seen = new Map();
    const find = (text) => {
        if (!seen.has(text)) {
            if (seen.size > 3000) seen.clear();
            seen.set(text, String(text).length > 120 ? null : (japanese ? inJapanese : inWords)(text));
        }
        return seen.get(text);
    };

    // For the box: every animal whose name here or in English fits what is typed so far, the best fit first.
    const type = (text) => (japanese ? kana(folded(text)).replaceAll(' ', '') : folded(text));
    const nicknames = Object.entries(NICKNAMES);
    const ledger = sorted.map((animal) => ({ animal, ways: [...new Set([names[animal.s]?.name || '', ...(names[animal.s]?.also || []), animal.en || animal.n, ...(animal.o || []), ...nicknames.filter(([, slug]) => slug === animal.s).map(([name]) => name)].flatMap((name) => (japanese ? ways(name) : [type(name), ...ways(name)])))].filter(Boolean) }));
    const lookUp = (query, requireMatch = false) => {
        const typed = type(query);
        if (!typed) return { found: [], word: '', sure: null };
        const said = words.get(typed) || words.get(joined(typed)) || (theirs.has(typed) ? english(typed) : null);
        const meant = said ? [said.slug, ...(said.also || [])] : [];
        const fits = ({ animal, ways: all }) => {
            if (meant.includes(animal.s)) return 200 - meant.indexOf(animal.s);
            // The name on the screen comes before another word for the same animal.
            return Math.max(...all.map((way, at) => {
                const fit = way === typed ? 100 : way.startsWith(typed) ? 80 : way.split(' ').some((word) => word.startsWith(typed)) ? 60 : typed.length > 1 && way.includes(typed) ? 40 : 0;
                // A lookup without a default choice must not award a name bonus to a non-match.
                return fit + (at || (requireMatch && !fit) ? 0 : 5);
            }));
        };
        let found = ledger.map((entry) => ({ animal: entry.animal, fit: fits(entry) })).filter(({ fit }) => fit).sort((a, b) => b.fit - a.fit || a.animal.r - b.animal.r).map(({ animal }) => animal);
        if (!found.length && typed.length > 3) {
            const slug = misspelled(typed)?.slug;
            found = ledger.filter(({ animal }) => animal.s === slug).map(({ animal }) => animal);
        }
        return { found, word: typed, sure: said || found[0]?.o?.some(name => type(name) === typed) ? found[0] : null };
    };
    return { find, lookUp, words };
}
