// The animals of other makers' Roblox games, ranked by how strong the real ones are (/tier-list/feral-animal-survival …).
// data/roblox-animal-games.json says where the lists come from. A name that isn't ours stops the build.
import data from '../../../data/roblox-animal-games.json';
import { animals } from './catalog.js';
import { findPair, verdict } from './matchups.js';

const bySlug = new Map(animals.map((animal) => [animal.slug, animal]));
const need = (value, what) => { if (!value) throw new Error(`roblox-animal-games.json: ${what}`); return value; };

export const ANIMAL_GAMES = Object.freeze(data.games.map((game) => ({
    ...game,
    animals: game.animals.map((slug) => need(bySlug.get(slug), slug)).sort((a, b) => a.rank - b.rank),
    fights: game.fights.map((slug) => { const pair = need(findPair(slug), slug); return { slug, a: pair.a, b: pair.b, result: verdict(pair.a, pair.b) }; }),
    day: new Date(`${game.read}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
})));
