// The UTC day the game counts in: floor(unix seconds / 86400).
export const utcDay = (ms = Date.now()) => Math.floor(ms / 86400000);

// The game's TODAY'S MATCHUP on UTC day `day`: pairs[(day * step) % #pairs], as the game's Shared Game/Matchups counts it
// (from 1 there). The same pair stands on the game's stage that day.
export function pairForDay(pairs, step, day) {
    if (!pairs?.length) return null;
    const count = pairs.length;
    return pairs[(((day * step) % count) + count) % count];
}

// A famous pair's page on this site, from [a, b, page]: page 1 is its curated page /compare/a-vs-b, 2 is /compare/b-vs-a
// (curated pages put the higher-ranked animal first), 0 is none, so the Who Would Win tool on that pair.
export function pairHref([a, b, page]) {
    if (page === 1) return `/compare/${a}-vs-${b}`;
    if (page === 2) return `/compare/${b}-vs-${a}`;
    return `/compare?a=${a}&b=${b}`;
}
