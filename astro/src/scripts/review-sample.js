// A real extra deal with example picks. Never write the game, record, review key or rewards.
import engineModule from '../../../js/battle-engine.js';
import { fightersOf, replayRow } from '../../../lib/extreme-replay.mjs';
import { createReview } from '../lib/fight-review.mjs';
import { loadAnimalIndex } from './site.js';
import { openReview } from './review-panel.js';

export async function sample(opener) {
    const list = await loadAnimalIndex();
    const models = fightersOf(list);
    const reviewer = createReview(engineModule || globalThis.ABSBattleEngine, models);
    const row = replayRow({ d: 6, r: 15362, p: ['hedgehog', 'greyhound', 'anglerfish', 'orangutan',
        'pygmy-hippopotamus', 'bull-shark', 'spectacled-bear'] }, models);
    if (!row || !reviewer.inspect(row)) throw new Error('Sample unavailable');
    const animals = new Map(list.map(a => [a.s, a]));
    openReview({ row, animals, reviewer, opener, sample: true });
}
