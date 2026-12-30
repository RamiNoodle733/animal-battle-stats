import facing from '../../../data/art-facing.json';
import { loadAnimalIndex } from './site.js';
import { whenSeen } from './review-seen.js';

export async function personalize(box, user) {
    let info;
    try { info = JSON.parse(sessionStorage.getItem('abs-review-preview')); } catch { return; }
    if (!info || info.who !== (user ? user.id : null)) return;
    // Count a real offer in view, separately from tapping the invitation in the dialog.
    const offer = document.querySelector('[data-offers] .plan');
    if (info.fromReview && offer) {
        try { sessionStorage.removeItem('abs-review-preview'); } catch { /* Session storage is optional. */ }
        whenSeen(offer, 'review_vip_seen');
    }
    const { score, gain, hp, choices } = info;
    if (![score, gain, hp, choices].every(Number.isSafeInteger) || score < 0 || gain < 0 || score + gain > 700 ||
        hp < 0 || hp > 100 || choices < 1 || choices > 10000) return;
    const list = await loadAnimalIndex();
    const pick = list.find(a => a.s === info.pick);
    const foe = list.find(a => a.s === info.foe);
    if (!pick || !foe || box.hidden) return;
    const pair = document.createElement('div');
    pair.className = 'vp-pair';
    const art = (a, left) => {
        const img = document.createElement('img');
        img.src = a.m;
        img.alt = a.n;
        if (facing.left.includes(a.s) === left) img.style.transform = 'scaleX(-1)';
        return img;
    };
    const points = document.createElement('b');
    points.textContent = score + '/700';
    pair.append(art(pick, true), points, art(foe, false));
    box.querySelector('.vp-pair')?.remove();
    box.prepend(pair);
    box.querySelector('[data-proof]').textContent = gain ? 'One swap in your round could have brought your score to ' + (score + gain) + '.'
        : info.only ? 'You found the only Extreme Diff out of ' + choices + ' picks. Find every one you’ve earned.'
            : 'See your best picks in every saved round.';
}
