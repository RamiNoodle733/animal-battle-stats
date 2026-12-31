import { count, say } from '../lib/tongue.mjs';

// What a guest has earned and not kept yet, for the pay under a result and for the offer under the place in the week.
export const waitingLine = (coins, xp) => say('{bp} BattlePoints and {xp} XP are waiting for you.', { bp: count(coins), xp: count(xp) });
