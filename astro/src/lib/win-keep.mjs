// Win barely with an animal and it's yours: every animal that won a fight with 15 HP or less left.
// There is no second store. lib/extreme-record.mjs (addUp) reads `kept` out of the saved rounds: slug -> [lowest HP it won with, day of that win].
// An account's saved rounds are on the server, a guest's are on the device, and both go through that one function.
import { NEVER_OURS } from './extreme-diff.mjs';

// The one switch. Off shows nothing of it anywhere and changes no saved round.
export const WIN_KEEP = true;

export const rimOf = (hp) => hp === 1 ? 'gold' : hp <= 6 ? 'silver' : 'bronze';

// Every animal in these can win with 15 HP or less (test/win-keep.test.js proves it with the real fights).
export const SETS = [
    { id: 'bears', name: 'Bears', animals: ['black-bear', 'grizzly-bear', 'polar-bear', 'spectacled-bear', 'sun-bear'] },
    { id: 'big-cats', name: 'Big cats', animals: ['african-lion', 'bengal-tiger', 'siberian-tiger', 'jaguar', 'leopard', 'snow-leopard', 'cheetah', 'cougar'] }
];

export const has = (kept, slug) => Array.isArray(kept?.[slug]) && !NEVER_OURS.includes(slug);
export const wonOf = (set, kept) => set.animals.filter(slug => has(kept, slug)).length;
export const complete = (set, kept) => wonOf(set, kept) === set.animals.length;
export const setsDone = (kept) => SETS.filter(set => complete(set, kept)).map(({ id }) => id);
// The set somebody works on: the first one that isn't complete.
export const nextSet = (kept) => SETS.find(set => !complete(set, kept)) || null;
// The server's and the device's rounds together. The lower HP counts, a second win never takes anything away.
export function together(...all) {
    const kept = {};
    for (const one of all) for (const [slug, win] of Object.entries(one || {})) if (!kept[slug] || win[0] < kept[slug][0]) kept[slug] = win;
    return kept;
}
