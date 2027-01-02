// The page shows its question first. This file and the extra answers follow.
import { MORE_SINCE, availableOn, baseFighters, editions } from '../../../lib/extreme-roster.mjs';
import { say, tongue } from '../lib/tongue.mjs';
import { loadMoreAnimals } from './site.js';

// The answers from that day on: everybody from before, and the new ones behind them.
export async function expand(original, animals, readNames, signal, today) {
    const rows = await loadMoreAnimals(tongue(), signal);
    if (!rows.length || signal?.aborted) return;
    for (const row of availableOn(rows, today)) animals.set(row.s, row);
    return editions(rows, eligible => {
        const roster = original.roster.concat(eligible);
        return { roster, search: readNames?.(roster).lookUp, models: baseFighters(roster),
            news: (day, water) => newcomers(day, water, animals, eligible.length) };
    });
}

// For a week the second fight says who else can be sent now, with three names that fit the arena.
export function newcomers(d, water, animals, added) {
    if (d >= MORE_SINCE + 7) return '';
    const names = (water ? ['salmon', 'clownfish', 'seahorse'] : ['duck', 'cow', 'chicken']).map(s => animals.get(s)?.n);
    if (!names.every(Boolean)) return '';
    const [a, b, c] = tongue() === 'en' ? [names[0], names[1].toLowerCase(), names[2].toLowerCase()] : names;
    return say('{a} is in. So are {b}, {c} and {n} more animals.', { a, b, c, n: added - 3 });
}
