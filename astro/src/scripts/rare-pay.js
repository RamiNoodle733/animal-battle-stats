// What a finished day of Rare Spawn pays (components/RareSpawn.astro, scripts/day-pay.js). The server judges every answer again (lib/rare.js).
import { addDays, newSave } from '../lib/rare-day.mjs';
import { tongue } from '../lib/tongue.mjs';
import { makeDayPay } from './day-pay.js';
import { newRules } from '../lib/rare-scale.mjs';

// A day pays once, whatever language it was played in. A game the account finished in another language isn't this page's game, so it never
// takes its place here.
export const makeRarePay = (game) => makeDayPay({
    ...game,
    action: 'rare',
    labels: { ...(tongue() === 'ar' ? { finish: 'Today’s 7', streak: 'Streak' } : { finish: 'Playing today' }), get points() { return newRules(game.today(), null, tongue()) ? 'Your miles' : 'Your points'; } },
    rules: { addDays, newSave },
    send: ({ day, typed }) => ({ day, typed, ...(tongue() !== 'en' && { tongue: tongue() }) }),
    ours: (theirs) => (theirs.tongue || 'en') === tongue(),
    same: (theirs, mine) => theirs.typed.join('|') === mine?.typed.join('|')
});
