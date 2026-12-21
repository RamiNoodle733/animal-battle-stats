// Card URLs only accept complete, unambiguous matchups. Match the simulator's
// cap and parameter order without changing its behavior for partial links.
export const MAX_COUNT = 1000000;

// Keep the opening, arena and card in agreement for the cutouts whose
// facing has been checked. Other animals keep each view's existing default.
export function mirrorArt(slug, side, defaultRight = false) {
    const right = ['hippopotamus', 'mongoose', 'king-cobra'].includes(slug) ||
        (defaultRight && slug !== 'african-elephant');
    return right === (side === 'b');
}

// Use a single portrait with the numeric count above six, even at the cap.
export const portraitCount = count => count > 6 ? 1 : count;

// The share sheet and both crawler handlers use the same artwork. A pick
// or a result must never be part of this public image address. New artwork
// gets a fresh cache key; the server still accepts previously shared v1 URLs.
export function cardPath({ a, b, na, nb, arena }) {
    return `/matchup-card/v2/${a}/${na}/${b}/${nb}/${arena}.jpg`;
}

// Preserve a valid challenge pick in the destination URL only.
export function matchupParams({ a, b, na, nb, arena }, { challenge = false, pick } = {}) {
    const params = new globalThis.URLSearchParams({ a, b });
    if (na > 1) params.set('na', String(na));
    if (nb > 1) params.set('nb', String(nb));
    if (arena !== 'neutral') params.set('arena', arena);
    if (challenge) {
        params.set('challenge', '1');
        if (pick === 'a' || pick === 'b') params.set('pick', pick);
    }
    return params;
}

export function readMatchup(params, roster) {
    for (const field of ['a', 'animal', 'b', 'na', 'nb', 'arena', 'challenge', 'pick']) {
        if (params.getAll(field).length > 1) return null;
    }
    if (params.has('challenge') && params.get('challenge') !== '1') return null;
    if (params.has('a') && params.has('animal')) return null;
    const a = params.get('a') ?? params.get('animal');
    const b = params.get('b');
    if (!roster.has(a) || !roster.has(b) || a === b) return null;
    const arena = params.get('arena') ?? 'neutral';
    const pick = params.get('pick');
    if (!['neutral', 'land', 'water'].includes(arena) || ![null, 'a', 'b'].includes(pick)) return null;
    const count = key => {
        const value = params.get(key) ?? '1';
        return /^[1-9]\d{0,6}$/.test(value) && Number(value) <= MAX_COUNT ? Number(value) : null;
    };
    const na = count('na'), nb = count('nb');
    return na && nb ? { a, b, na, nb, arena, pick } : null;
}
