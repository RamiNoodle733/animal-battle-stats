import data from '../../../data/roblox-matchups.json';
import { getAnimal } from './catalog.js';
import { findPair } from './matchups.js';
import { pairForDay, pairHref, utcDay } from './matchup-link.js';

// The game's famous pairs for the home's TODAY'S MATCHUP, in the game's order (the daily rule counts through them),
// each [a, b, page] (matchup-link.js pairHref: which curated page it has, if any), and the rule's step. The page shows
// the build day's pair and the browser counts the visitor's own day the same way, so it is right every day without a
// new build. (scripts/roblox/import-matchups.js admits only site animals, so both animals of every pair are here.)
export const TODAY = Object.freeze({
    step: data.step,
    pairs: data.pairs.map(([a, b]) => [a, b, findPair(`${a}-vs-${b}`) ? 1 : findPair(`${b}-vs-${a}`) ? 2 : 0])
});

export function todaysPair(day = utcDay()) {
    const pair = pairForDay(TODAY.pairs, TODAY.step, day);
    return { a: getAnimal(pair[0]), b: getAnimal(pair[1]), href: pairHref(pair) };
}
