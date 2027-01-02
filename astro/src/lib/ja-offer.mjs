// What 初耳アニマル offers when it doesn't know a name: the animal that is one letter away, the longest animal the name ends with, or the
// one before the dot. Only what somebody nearly typed, so it never gives an answer away. One tap takes it (astro/src/scripts/ja-offer.js).
const VOICED = Object.fromEntries([...'ガギグゲゴザジズゼゾダジズデドバビブベボパピプペポ'].map((letter, i) => [letter, 'カキクケコサシスセソタチツテトハヒフヘホハヒフヘホ'[i]]));

function oneOff(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let from = 0, back = 0;
    while (from < a.length && from < b.length && a[from] === b[from]) from += 1;
    while (back < a.length - from && back < b.length - from && a.at(-1 - back) === b.at(-1 - back)) back += 1;
    return Math.max(a.length, b.length) - from - back <= 1;
}

const known = (rows) => Math.max(...rows.map(({ animal }) => animal[1] ?? -1));

// book: the names with the same first letter, as the page has them already. tails: everyday names by their key.
// never: what we don't show as an example either, even if somebody may type it. Gives [name, whether it's a guess at a slip], the best first.
export function offersFor(typed, rules, book, tails, never) {
    const key = rules.keyOf(typed), all = [], add = (name, slip = false) => {
        if (name && !never.test(name) && !rules.isQuiet(name) && !all.some(([had]) => had === name)) all.push([name, slip]);
    };
    if (/^[ァ-ヺ]{5,}$/.test(key)) {
        const near = [];
        for (const [name, rows] of book) if (name.slice(0, 2) === key.slice(0, 2) && oneOff(key, name)) near.push([rows[0].text, known(rows)]);
        for (const [name] of near.sort((a, b) => b[1] - a[1]).slice(0, 2)) add(name, true);
    }
    for (let i = 1; i <= key.length - (/^[ァ-ヺ]+$/.test(key) ? 3 : 2); i += 1) {
        const end = key.slice(i);
        add(tails.get(end) || tails.get((VOICED[end[0]] || end[0]) + end.slice(1)) || (/^\p{Script=Han}/u.test(end) && book.get(end)?.[0].text));
    }
    const [front, ...rest] = typed.normalize('NFKC').trim().split(/[・\s]+/);
    if (rest.length && front.length > 2) add(book.get(rules.keyOf(front))?.[0].text);
    return all;
}
