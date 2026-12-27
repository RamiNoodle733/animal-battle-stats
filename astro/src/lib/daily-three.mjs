// The three games of the day, and which of them are finished on this device. This reads what the games keep (extreme-diff-day.mjs,
// rare-day.mjs, mystery.mjs) without loading their rules, so that any page can say "2 of 3 done today".
import { ABROAD } from './counted.mjs';

const kept = (key) => {
    try { return JSON.parse(globalThis.localStorage.getItem(key)); } catch { return null; }
};
const DONE = {
    'extreme-diff': (day) => kept(`abs-extreme-diff-${day}`)?.picks?.length >= 7,
    'rare-spawn': (day) => kept(`abs-rare-${day}`)?.typed?.length >= 7 || ABROAD.some((code) => kept(`abs-rare-${code}-${day}`)?.typed?.length >= 7),
    'mystery-fighter': (day) => kept(`abs-mystery-${day}`)?.over === true
};
export const THREE = Object.keys(DONE);
export const doneOn = (day) => THREE.filter((game) => DONE[game](day));
