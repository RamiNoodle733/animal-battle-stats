import { availableOn, withMore } from '../../../lib/extreme-roster.mjs';
import { dayNumber } from '../../../lib/game-day.mjs';
import { loadAnimalIndex, loadMoreAnimals } from './site.js';

// For an existing score, a friend's round or a focused home opener. The
// timed game itself shows the question before it fetches the second list.
export async function extremeAnimals(day = dayNumber(), code = 'en') {
    const [base, extra] = await Promise.all([loadAnimalIndex(), withMore(day) ? loadMoreAnimals(code) : []]);
    return base.length ? base.concat(availableOn(extra, day)) : [];
}
