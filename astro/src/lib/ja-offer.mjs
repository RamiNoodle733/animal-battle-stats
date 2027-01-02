// What 初耳アニマル offers when it doesn't know a name: the animal that is one or two letters away, the longest animal the name ends with,
// or the one before the dot. Only what somebody nearly typed, so it never gives an answer away. One tap takes it (astro/src/scripts/ja-offer.js).
const VOICED = Object.fromEntries([...'ガギグゲゴザジズゼゾダジズデドバビブベボパピプペポ'].map((letter, i) => [letter, 'カキクケコサシスセソタチツテトハヒフヘホハヒフヘホ'[i]]));

function oneOff(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let from = 0, back = 0;
    while (from < a.length && from < b.length && a[from] === b[from]) from += 1;
    while (back < a.length - from && back < b.length - from && a.at(-1 - back) === b.at(-1 - back)) back += 1;
    return Math.max(a.length, b.length) - from - back <= 1;
}

// Two letters forgotten, two too many, or the right ones in another order.
const inside = (short, long) => [...long].reduce((at, letter) => at + (letter === short[at]), 0) === short.length;
const letters = (name) => [...name].sort().join('');
function twoOff(a, b) {
    const more = b.length - a.length;
    return more ? Math.abs(more) < 3 && (more > 0 ? inside(a, b) : inside(b, a)) : letters(a) === letters(b);
}

const known = (rows) => Math.max(...rows.map(({ animal }) => animal[1] ?? -1));

// book: the names with the same first letter, as the page has them already. tails: everyday names by their key.
// never: what we don't show as an example either, even if somebody may type it. Gives [name, whether it's a guess at a slip], the best first.
export function offersFor(typed, rules, book, tails, never) {
    const key = rules.keyOf(typed), all = [], add = (name, slip = false) => {
        if (name && !never.test(name) && !rules.isQuiet(name) && !all.some(([had]) => had === name)) all.push([name, slip]);
    };
    if (/^[ァ-ヺ]{5,}$/.test(key)) {
        const near = [], farther = [];
        for (const [name, rows] of book) {
            if (name[0] !== key[0]) continue;
            if (name[1] === key[1] && oneOff(key, name)) near.push([rows[0].text, known(rows)]);
            // From there on only an animal people look up, and the end has to be right too.
            else if (name.slice(-2) === key.slice(-2) && known(rows) >= 50 && (oneOff(key, name) || twoOff(key, name))) farther.push([rows[0].text, known(rows)]);
        }
        for (const list of [near, farther]) for (const [name] of list.sort((a, b) => b[1] - a[1]).slice(0, 2)) add(name, true);
    }
    for (let i = 1; i <= key.length - (/^[ァ-ヺ]+$/.test(key) ? 3 : 2); i += 1) {
        const end = key.slice(i);
        add(tails.get(end) || tails.get((VOICED[end[0]] || end[0]) + end.slice(1)) || (/^\p{Script=Han}/u.test(end) && book.get(end)?.[0].text));
    }
    const [front, ...rest] = typed.normalize('NFKC').trim().split(/[・\s]+/);
    if (rest.length && front.length > 2) add(book.get(rules.keyOf(front))?.[0].text);
    return all;
}
