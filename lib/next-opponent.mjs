import pools from '../data/extreme-diff-fighters.json' with { type: 'json' };
import zoom from '../data/zoom.json' with { type: 'json' };
import { deal } from '../astro/src/lib/extreme-diff.mjs';
import { hide } from '../astro/src/lib/again.mjs';

// Adding a photo must never change a guess somebody already made.
const photos = new Map(zoom.slice(0, 200).map(photo => [photo.id, photo]));
const days = new Map();

export function nextOpponent(day) {
    if (!Number.isSafeInteger(day) || day < 0 || day > Math.floor(Number.MAX_SAFE_INTEGER / 86400000)) return null;
    if (days.has(day)) return days.get(day);
    let opponent = null;
    for (const [at, { slug, arena }] of deal(day, pools).entries()) {
        const photo = photos.get(hide(slug));
        if (!photo) continue;
        const { id, x, y, r, v } = photo;
        opponent = Object.freeze({ day, slug, at, arena, id, x, y, r, ...(v && { v }) });
        break;
    }
    // Old photo URLs still work. Bound the cache even if somebody visits every one.
    if (days.size >= 32) days.delete(days.keys().next().value);
    days.set(day, opponent);
    return opponent;
}
