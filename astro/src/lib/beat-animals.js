// What the page /animals-i-could-beat-in-a-fight needs to know about one of its animals (and /data/beat-lists.json): its real size and photo
// from the size pages, and how many of 100 fights an average adult man wins against it in our battle model (lib/human.js).
import { getAnimal } from './catalog.js';
import { figure } from './sizes.js';
import { HUMAN_OPPONENTS, humansWin } from './human.js';

export const winsAgainst = (slug) => Math.round(humansWin(getAnimal(slug), 1) * 100);
export function beatAnimal(slug) {
    const { s, name, w, h, img, turn, left, hash, widths, row: [, , kg] } = figure(getAnimal(slug));
    return { s, name, w, h, img, turn, left, hash, widths, kg: kg && { metric: kg[0], imperial: kg[1] }, wins: winsAgainst(slug), page: HUMAN_OPPONENTS.some((one) => one.slug === slug) ? 1 : 0 };
}
