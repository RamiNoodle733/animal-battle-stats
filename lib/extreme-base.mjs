import { canFight } from '../astro/src/lib/extreme-diff.mjs';
import { toModel } from '../astro/src/scripts/fighter.js';

// Round days start at zero. An extra's seed is never its date.
export const MORE_SINCE = 11; // January 2, 2027
export const withMore = d => Number.isSafeInteger(d) && d >= MORE_SINCE;

// Without a list of those who look left, the animal says so itself (lf, pages/data/animals-lite.json.js).
export const mirrorPhoto = (animal, left, facesLeft) => animal.f
    ? animal.f === (left ? 'left' : 'right')
    : Boolean(facesLeft ? facesLeft.includes(animal.s) : animal.lf) === left;

export function baseFighters(animals) {
    const fighters = { land: new Map(), water: new Map() };
    for (const animal of animals) {
        const model = toModel(animal);
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) fighters[arena].set(animal.s, model);
    }
    return fighters;
}
