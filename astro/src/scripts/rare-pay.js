// What a finished day of Rare Spawn pays (components/RareSpawn.astro, scripts/day-pay.js). The server judges every answer again (lib/rare.js).
import { addDays, newSave } from '../lib/rare-day.mjs';
import { makeDayPay } from './day-pay.js';

export const makeRarePay = (game) => makeDayPay({
    ...game,
    action: 'rare',
    labels: { finish: 'Playing today', points: 'Your points' },
    rules: { addDays, newSave },
    send: ({ day, typed }) => ({ day, typed }),
    same: (theirs, mine) => theirs.typed.join('|') === mine?.typed.join('|')
});
