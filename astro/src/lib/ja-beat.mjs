import { shuffled } from './extreme-diff.mjs';
import japanese from '../../../data/tongues/small/ja-beat.json' with { type: 'json' };

export const FIRST = ['goose', 'raccoon', 'koala', 'capybara', 'red-panda', 'kangaroo', 'chimpanzee', 'gray-wolf', 'giant-panda', 'gorilla', 'grizzly-bear', 'african-elephant'];
const pick = list => list[Math.floor(Math.random() * list.length)];
export const fill = (line, values) => line.replace(/\{(\w+)\}/g, (_, key) => values[key]);

// Spread the easy ones and the zeroes separately, saving the previous hand for later in the next shuffle.
export function* rounds(pool) {
    let last = FIRST.map(s => pool.find(a => a.s === s));
    if (last.includes(undefined) || pool.length % FIRST.length) throw new Error('Incomplete hands');
    yield last;
    let bag = pool.filter(a => !last.includes(a));
    for (;;) {
        const count = bag.length / FIRST.length;
        const deck = shuffled(bag, String(Math.random())).sort((a, b) => last.includes(a) - last.includes(b));
        const easy = deck.filter(a => a.wins > 50);
        const hard = deck.filter(a => a.wins < 50 && a.wins);
        const zero = deck.filter(a => !a.wins);
        for (let left = count; left > 0; left--) {
            const hand = [...easy.splice(0, Math.ceil(easy.length / left)), ...zero.splice(0, Math.ceil(zero.length / left))];
            hand.push(...hard.splice(0, FIRST.length - hand.length));
            last = hand.sort((a, b) => b.wins - a.wins);
            yield last;
        }
        bag = pool;
    }
}

// The first hand is the same twelve for everybody, so what people answer there can stand beside the American poll's numbers.
// Twelve bits, the goose first, the elephant last: "b7c". '' for every other hand.
export const handOf = results => (results.length === FIRST.length && results.every(({ animal }, i) => animal.s === FIRST[i])
    ? results.reduce((bits, { yes }) => bits * 2 + Number(yes), 0).toString(16).padStart(3, '0') : '');
export function trustIn(hands) {
    const yes = FIRST.map(() => 0);
    let people = 0;
    for (const [bits, n] of Object.entries(hands)) {
        if (!/^[0-9a-f]{3}$/.test(bits) || !Number.isSafeInteger(n) || n < 0) throw new Error('Invalid hands');
        people += n;
        FIRST.forEach((_, i) => { if (parseInt(bits, 16) & (1 << (FIRST.length - 1 - i))) yes[i] += n; });
    }
    return { people, yes: Object.fromEntries(FIRST.map((s, i) => [s, people ? Math.round(100 * yes[i] / people) : 0])) };
}
export const tooBrave = ({ animal, yes }) => yes && animal.wins < 50;
export const bucket = percent => Math.floor(percent / 10) * 10;
// Lower human odds first. At equal odds put the heavier animal first.
export const bravest = results => results.filter(r => r.yes).map(r => r.animal).sort((a, b) => a.wins - b.wins || b.kg - a.kg);

export function beatGame(copy) {
    const greeting = s => copy.greetings[s] || pick(copy.others);
    const reply = ({ animal, yes }) => pick(copy.replies[(yes ? 'yes_' : 'no_') + (animal.wins > 50 ? 'favored' : 'unlikely')]);
    function score(results) {
        const hard = results.filter(r => r.animal.wins < 50).length;
        const over = results.filter(tooBrave).length;
        const percent = hard ? Math.round(100 * over / hard) : 0;
        const [, stamp, line] = copy.levels.find(([max]) => percent <= max);
        return { hard, over, percent, stamp, line };
    }
    function post(results, above) {
        const { share } = copy;
        const lines = [fill(share.title, score(results))];
        if (above && share.compare) lines.push(fill(share.compare, { n: above }));
        const picks = bravest(results).slice(0, 3);
        if (!picks.length) return [...lines, share.none].join('\n');
        const wins = picks.reduce((sum, a) => sum + a.wins, 0);
        lines.push(picks.length === 1 ? fill(share.only, { name: picks[0].n }) : fill(share.picks, { names: picks.map(a => a.n).join(share.separator) }));
        lines.push(fill(share.result, { wins, losses: 100 * picks.length - wins }));
        return lines.join('\n');
    }
    return { greeting, reply, score, post };
}

const ja = /* @__PURE__ */ beatGame(japanese);
// Consumers of the original Japanese API use these defaults. The page passes only its own words.
export const greeting = slug => ja.greeting(slug);
export const reply = answer => ja.reply(answer);
export const score = results => ja.score(results);
export const post = (results, above) => ja.post(results, above);

// Only completed rounds, never the duplicate hourly counts. null: too few to say anything.
export function comparison(days, percent, lang = 'ja', minimum = 50) {
    let total = 0, above = 0;
    for (const counts of Object.values(days)) {
        for (let p = 0; p <= 100; p += 10) {
            const n = counts[lang + '_beat_p' + p] ?? 0;
            if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid tally');
            total += n;
            if (p > bucket(percent)) above += n;
        }
    }
    return total < minimum ? null : Math.round(100 * above / total);
}

// Decide once at build time. No request from the phone and no hourly duplicates.
export function comparisonSource(lang, local, japan) {
    if (lang !== 'ja' && local && comparison(local.days, 0, lang, 1000) !== null) return { lang, days: local.days };
    return { lang: 'ja', days: japan.days };
}

// A borrowed comparison belongs on the page only, unless the edition also posts it.
export function comparisonWords(copy, lang, source, shareJapan = false) {
    const own = source === lang;
    const key = own && lang !== 'ja' ? 'compare_later' : 'compare';
    return { compare: copy[key], share: { ...copy.share, compare: own || shareJapan ? copy.share[key] : undefined } };
}
