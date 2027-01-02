// Keep dated expansion out of the opening screen.
import { MORE_SINCE, withMore, baseFighters } from './extreme-base.mjs';
export { MORE_SINCE, withMore, baseFighters, mirrorPhoto } from './extreme-base.mjs';

export const forDay = (fighters, d) => withMore(d) && fighters.more?.(d) || fighters;

// Share the same cutoff in the picker, reviews, and the server. Build at
// most one index per release, even when replaying months of old games.
export const availableOn = (rows, day) => rows.filter(a => (a.since ?? MORE_SINCE) <= day);
export function editions(rows, build) {
    const dates = [...new Set(rows.map(a => a.since ?? MORE_SINCE))].sort((a, b) => b - a);
    const cache = new Map();
    return day => {
        const date = dates.find(d => d <= day);
        if (date === undefined) return;
        if (!cache.has(date)) cache.set(date, build(availableOn(rows, date)));
        return cache.get(date);
    };
}

// Other games read land and water directly. Extra answers only enter dated rounds.
export function fightersOf(animals, extra = []) {
    const base = animals.filter(a => !a.f);
    const fighters = baseFighters(base);
    const additions = animals.filter(a => a.f).concat(extra);
    if (additions.length) fighters.more = editions(additions, rows => baseFighters(base.concat(rows)));
    return fighters;
}
