import { guestLevel } from '../lib/guest-level.mjs';

// The home page offers an animal to somebody who has played. Its place is kept before the first paint (pages/index.astro) and
// stays open until the answer is here, so nothing below it moves. Without an answer it closes.
export async function startHomeTake(visitor, waitingSaved, loadAnimals) {
    const slot = document.querySelector('[data-home-take]');
    if (!slot) return; // HELD or TAKE is off
    if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    const user = await visitor;
    const known = !window.ABS_UNSURE && await waitingSaved.then(() => true, () => false);
    const played = known && (user ? user.lifetimeXp : guestLevel().xp);
    const view = played && await import('./home-take.js').catch(() => null);
    if (!view) slot.hidden = true;
    else return view.offerTake(slot, user, loadAnimals);
}
