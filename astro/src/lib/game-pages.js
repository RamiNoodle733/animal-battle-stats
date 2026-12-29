import numbers from '../../../data/game-numbers.json';
import { ANIMAL_GAMES } from './animal-games.js';
import { gameRanking } from './game-fight.mjs';

// One ranking per game for the static routes and the links on real animal pages.
export const guides = ANIMAL_GAMES.filter(game => game.pages === true).map(game => {
    const cards = numbers[game.code];
    const ranked = gameRanking(game.animals, cards);
    if (!ranked) throw new Error('Incomplete cards for ' + game.key);
    return { game, cards, ranked, path: '/tier-list/' + game.key };
});
