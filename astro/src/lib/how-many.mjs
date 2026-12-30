import engine from '../../../js/battle-engine.js';
import { fewest } from './tale.mjs';

export const LIMIT = 1000;

// Keep the address order, even when the crowd is on the right. Like Versus,
// use the unrounded probability for the weaker side and the fight's actual
// outcome for the win. A narrow lead that displays as 50-50 is still a draw.
export function howMany(a, b, arena = 'neutral') {
    const compare = (na, nb) => engine.compareGroups(a, b, na, nb, { arena });
    const first = compare(1, 1).probability <= 0.5;
    const score = n => first ? compare(n, 1) : compare(1, n);
    const wins = n => engine.outcome(score(n).probability) === (first ? 'left' : 'right');
    // More fighters can only help their side. fewest bisects the interval.
    const need = fewest(wins, 1, LIMIT) || null;
    const percent = n => engine.percent(score(n).margin * (first ? 1 : -1));
    return { first, weak: first ? a : b, strong: first ? b : a, need, percent };
}
