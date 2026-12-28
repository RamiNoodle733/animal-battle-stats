// These tools have their own lists (sizes or photos) instead of animals-lite.
// Ask for just the extra names when someone searches.
import { meant } from '../lib/animal-names.mjs';
import { searchAnimals } from '../lib/animal-search.mjs';

export const otherNames = () => import('../../../data/animal-other-names.json').then(file => file.default).catch(() => ({}));

export function options(list, names, text, limit = 5) {
    const rows = list.map((animal, r) => ({ n: animal.n || animal.name, s: animal.s, o: names[animal.s], r, animal }));
    return meant(rows, text, searchAnimals).slice(0, limit).map(row => row.animal);
}
