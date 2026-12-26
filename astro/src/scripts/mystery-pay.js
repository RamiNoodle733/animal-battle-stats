// What a finished day of Mystery Fighter pays (components/MysteryFighter.astro, scripts/day-pay.js). The server looks up who was hiding
// (lib/mystery.js).
import { addDays, newSave } from '../lib/mystery.mjs';
import { makeDayPay } from './day-pay.js';

export const makeMysteryPay = (game) => makeDayPay({
    ...game,
    action: 'mystery',
    labels: { finish: 'Playing today', found: 'Finding it' },
    rules: { addDays, newSave },
    send: ({ day, tries }) => ({ day, tries }),
    same: (theirs, mine) => theirs.tries.join() === mine?.tries.join()
});
