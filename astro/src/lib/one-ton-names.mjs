import { NEVER_OURS } from './extreme-diff.mjs';
import { common } from '../../../lib/animal-label.mjs';

export const allowedName = slug => !NEVER_OURS.includes(slug);
export const article = word => (/^(?!eur)[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
export function called(land, slug) {
    if (!allowedName(slug)) return 'animal';
    const animal = land.get(slug);
    return common(animal.name ?? animal.n);
}
