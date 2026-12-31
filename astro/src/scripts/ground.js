// Only catalog slugs can become image URLs. A missing background leaves the
// animal and label intact, or the usual arena behind it.
import grounds from '../../../data/grounds.json';
import { WIN_KEEP } from '../lib/win-keep.mjs';
import { step } from '../lib/guest-level.mjs';
import { say, tongue } from '../lib/tongue.mjs';

export { grounds };
export const highest = level => grounds.findLast(item => item.level <= level);
export const nextGround = level => grounds.find(item => item.level > level);
export function photo(slug, width = 96) {
    if (WIN_KEEP && slug === 'gold') return width === 96 ? '/images/grounds/gold-96.webp'
        : '/images/games/extreme-diff/gold-land' + (width === 800 ? '-800' : '') + '.webp';
    return grounds.some(item => item.slug === slug) ? `/images/grounds/${slug}-${width}.webp` : '';
}
export const shade = slug => photo(slug)
    ? ` style="background:linear-gradient(#0004,#0004),url('${photo(slug)}') center/cover"` : '';

export function goal({ level, xp, prestige }) {
    const english = tongue() === 'en'; // the places have English names only
    const next = !prestige && nextGround(level);
    if (!next) return english ? (WIN_KEEP ? 'All places earned by level are open.' : 'All places are open.') : '';
    let left = -(xp || 0);
    for (let n = level; n < next.level; n++) left += step(n);
    const n = Math.max(0, left).toLocaleString(english ? 'en-US' : tongue());
    return english ? `${n} XP to level ${next.level}: the ${next.name.toLowerCase()}` : say('{n} XP to level {level}', { n, level: next.level });
}

export function guestScene(level) {
    const place = highest(level);
    return place ? `<p class="ground-guest" style="grid-column:1/-1;margin:0 auto;padding:16px 12px;max-width:320px;font-size:16px;color:white;background:linear-gradient(#0008,#0009),url('${photo(place.slug, 800)}') center/cover">You’d start at level ${level}, in the ${place.name.toLowerCase()}.</p>` : '';
}

// The existing scene stays underneath while the selected photo loads.
export function scene(base, slug, width = 800) {
    if (!base) return;
    const url = WIN_KEEP && slug === 'gold' && base.classList.contains('pf-water')
        ? '/images/games/extreme-diff/gold-water-800.webp' : photo(slug, width);
    const previous = base.nextElementSibling;
    if (previous?.hasAttribute('data-ground')) {
        if (previous.getAttribute('src') === url) return;
        previous.remove();
    }
    if (!url) return;
    const img = document.createElement('img');
    img.className = base.className;
    img.dataset.ground = slug;
    img.alt = '';
    img.style.objectFit = 'cover';
    img.onerror = () => img.remove();
    img.src = url;
    base.after(img);
}
