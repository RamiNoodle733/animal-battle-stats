import { ANIMAL_GAMES } from './animal-games.js';

export const embeds = ANIMAL_GAMES.filter(game => ['feral', 'savannah', 'pixel'].includes(game.code)).map(game => ({
    game, slug: game.code === 'feral' ? game.code : game.key, height: 450, title: game.short + ': who wins a 1v1?'
}));
