import { canFight } from '../astro/src/lib/extreme-diff.mjs';
import { toModel } from '../astro/src/scripts/fighter.js';

// Round days start at zero. An extra's seed is never its date.
export const MORE_SINCE = 11; // January 2, 2027
export const withMore = d => Number.isSafeInteger(d) && d >= MORE_SINCE;
export const forDay = (fighters, d) => withMore(d) && fighters.more || fighters;

// Without a list of those who look left, the animal says so itself (lf, pages/data/animals-lite.json.js).
export const mirrorPhoto = (animal, left, facesLeft) => animal.f
    ? animal.f === (left ? 'left' : 'right')
    : Boolean(facesLeft ? facesLeft.includes(animal.s) : animal.lf) === left;

// Other games read land and water directly. Only Extreme Diff selects the
// expanded maps, and only after checking the day on the round.
export function fightersOf(animals, extra = []) {
    const fighters = { land: new Map(), water: new Map() };
    const add = (maps, animal) => {
        const model = toModel(animal);
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) maps[arena].set(animal.s, model);
    };
    for (const animal of animals) if (!animal.f) add(fighters, animal);
    const additions = animals.filter(animal => animal.f).concat(extra);
    if (additions.length) {
        fighters.more = { land: new Map(fighters.land), water: new Map(fighters.water) };
        for (const animal of additions) add(fighters.more, animal);
    }
    return fighters;
}
