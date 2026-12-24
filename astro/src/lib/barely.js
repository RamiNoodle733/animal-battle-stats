// Build time: what a "Who barely beats an African Lion?" card says about an animal (components/WhoBarely.astro).
// The rules are in lib/barely.mjs.
import engine from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import names from '../../../data/known-animals.json';
import { GET as roster } from '../pages/data/animals-lite.json.js';
import { getAnimal } from './catalog.js';
import { arenaOf, askAbout, three } from './barely.mjs';
import { canFight, dayNumber, dayStart, deal } from './extreme-diff.mjs';
import { toModel } from '../scripts/fighter.js';

const model = engine || globalThis.ABSBattleEngine;
const known = new Set(names);
const lite = await roster().json();
const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(lite.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));

// The answers of a day nobody has played yet stay secret: on the day an animal is an opponent, and on the day before,
// its card shows the day's game instead. The site is built often, so the next hundred days travel with the pages.
const AHEAD = 100;
export const built = dayNumber(Date.now());
export const midnight = dayStart(built);
const busy = new Map();
for (let ahead = 0; ahead <= AHEAD; ahead += 1) {
    for (const { slug } of deal(built + ahead, pools)) busy.set(slug, [...(busy.get(slug) || []), ahead - 1, ahead]);
}

const cards = new Map();
// { ask, picks: [animal, animal, animal], hide: [days from the build on] }, or null when nobody barely beats it.
export function barely(slug) {
    if (!cards.has(slug)) {
        const arena = arenaOf(model, models, slug, pools);
        const picks = arena && three(model, models, slug, arena, known);
        cards.set(slug, picks ? { ask: askAbout(getAnimal(slug).name, arena), arena, picks: picks.map(getAnimal), hide: [...new Set(busy.get(slug))].filter((day) => day >= 0) } : null);
    }
    return cards.get(slug);
}
