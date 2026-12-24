// One day of /animal-of-the-day as the page needs it: the animal of the random animal pages, plus where it lives, what it eats
// and two more facts (data/animal-words.json).
import { getAnimal } from './catalog.js';
import { entry, typeset } from './random-animals.js';
import { dayFrom, slugOn } from './animal-day.mjs';
import plan from '../../../data/animal-of-the-day.json';
import words from '../../../data/animal-words.json';

export const first = dayFrom(plan.first);
export const howMany = plan.order.length;
export function dayEntry(day) {
    const slug = slugOn(plan, day);
    const { in: _kinds, ...animal } = entry(getAnimal(slug));
    return { ...animal, lives: typeset(words[slug].lives), eats: typeset(words[slug].eats), more: words[slug].facts.map(typeset) };
}
