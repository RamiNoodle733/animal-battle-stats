// Only the daily seven and ordinary extras enter the record.
import { panicField } from '../../../lib/extreme-pay.mjs';
import { NEVER_OURS } from './extreme-diff.mjs';
import { WIN_KEEP } from './win-keep.mjs';

export const collecting = game => WIN_KEEP && !game.past && !game.warm && !game.sent && !game.themed;
export const byHand = (game, i) => !(panicField(game.z).z >> i & 1);
export function earned(game, i) {
    const result = game.results[i];
    return collecting(game) && game.picks[i] && !NEVER_OURS.includes(game.picks[i]) && byHand(game, i)
        && result.end === 'win' && result.hp >= 1 && result.hp <= 15;
}
