// Build only. Use the same cards as TierListPage and the same photos as AnimalImage.
// Ranking all the pairs and reading the site catalogue cost nothing at request time.
import numbers from '../data/game-numbers.json';
import { ANIMAL_GAMES } from '../astro/src/lib/animal-games.js';
import { animals, guestImage, guests } from '../astro/src/lib/catalog.js';
import { NEVER_OURS } from '../astro/src/lib/extreme-diff.mjs';
import { fighterData } from '../astro/src/lib/game-animal.mjs';
import { gameRanking } from '../astro/src/lib/game-fight.mjs';
import { PAIRS } from '../astro/src/lib/matchups.js';

export { GET } from '../astro/src/pages/data/animals-lite.json.js';

function photo({ slug, img = guestImage(slug) }) {
    // The Discord build doesn't encode guest variants. The same cutout is served at its original address.
    return img?.variants[1]?.src || img?.variants[0]?.src || guests[slug]?.image;
}

export function fightData() {
    const games = {};
    for (const game of ANIMAL_GAMES) {
        const { code, key, short, maker, close, first = [], then = [], profiles = [] } = game;
        const cards = numbers[code];
        if (!cards) continue;
        const ranked = gameRanking(game.animals, cards);
        if (!ranked) throw new Error(`Incomplete cards for ${short}`);
        // Lead with the matchups and profiles featured on the game's own page.
        const featured = [...first, ...then.flat(), ...profiles.map(([slug]) => slug)];
        const order = (slug) => featured.includes(slug) ? featured.indexOf(slug) : featured.length;
        games[code] = {
            key, short, maker, close, read: cards.read,
            animals: ranked.filter(a => !NEVER_OURS.includes(a.slug)).sort((a, b) => order(a.slug) - order(b.slug)).map(a => ({
                ...JSON.parse(fighterData(a, game, () => false)), read: a.read, photo: photo(a)
            }))
        };
    }
    const real = animals.filter(a => !NEVER_OURS.includes(a.slug));
    return {
        games,
        // A missing photo doesn't remove a fighter. There is no living specimen of Megalodon to photograph.
        photos: Object.fromEntries(real.map(a => [a.slug, a.slug === 'megalodon' ? null : photo(a) || null])),
        pairs: PAIRS.filter(({ a, b }) => !NEVER_OURS.includes(a.slug) && !NEVER_OURS.includes(b.slug)).map(p => p.slug)
    };
}
