// Whether a guess was the hidden animal, without sending all their names to every page: two characters stand for each one.
// data/mystery-codes.json comes from data/mystery-fighters.json: node scripts/build-mystery-codes.mjs (test/mystery-code.test.js)
export function codeOf(slug) {
    let n = 7;
    for (const c of String(slug)) n = (n * 31 + c.charCodeAt(0)) % 1296;
    return n.toString(36).padStart(2, '0');
}

export function wasHidden(slug, day, { first, order }) {
    const at = (day - first) % (order.length / 2) * 2;
    return codeOf(slug) === order.slice(at, at + 2);
}
