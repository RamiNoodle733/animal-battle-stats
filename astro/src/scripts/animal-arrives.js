// How an animal arrives on the random animal pages and on /animal-of-the-day, the way it moves: birds glide in, sea animals swim
// in, both head first, and the rest drop onto the sand as heavily as they are, so an elephant shakes the place and a ladybug
// doesn't. The words come when it lands.
import { sfx, shake } from './sfx.js';

export const still = matchMedia('(prefers-reduced-motion: reduce)');

// 0 for ten grams and less, 1 for ten tonnes.
export const heft = (kg) => Math.min(1, Math.max(0, (Math.log10(kg || 0.001) + 2) / 6));
export function thud(weight, box) {
    if (weight > 0.78) sfx.impact(); else if (weight > 0.6) sfx.hit(); else if (weight > 0.45) sfx.select(); else if (weight > 0.15) sfx.tab(); else sfx.tick();
    if (weight > 0.6) shake(box, weight * weight * 1.3);
}

// animal: { kg, at: 'land' | 'water' | 'air', l: it looks to the left }. index: its place when several come at once.
// here(): false as soon as something newer is on the stage, so that nobody hears an animal that has gone.
// sound: false for one that comes by itself, before anybody has touched the page.
export function arrive({ box, img, words, animal, index = 0, sound = true, here = () => true }) {
    const weight = heft(animal.kg);
    const delay = index * 80;
    const tell = (after) => {
        if (words && !still.matches) words.animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170, delay: delay + after, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
    };
    if (animal.at !== 'land') {
        const side = animal.l ? 1 : -1;
        const from = animal.at === 'water' ? `translate(${48 * side}%, 6%) rotate(${-4 * side}deg)` : `translate(${44 * side}%, -62%) rotate(${-8 * side}deg) scale(.72)`;
        tell(170);
        if (!still.matches) img.animate([{ transform: from, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 520 + 260 * weight, delay, easing: 'cubic-bezier(.16, .84, .3, 1)', fill: 'backwards' });
        if (!index && sound) { if (animal.at === 'water') sfx.whoosh(); else sfx.back(); }
        return;
    }
    const fall = still.matches ? 0 : 210 + 80 * weight;
    tell(fall);
    if (!still.matches) {
        img.animate([{ transform: 'translateY(-125%)' }, { transform: 'none' }], { duration: fall, delay, easing: 'cubic-bezier(.45, 0, .9, .55)', fill: 'backwards' });
        img.animate([{ transform: 'none' }, { transform: `scale(${1.015 + 0.05 * weight}, ${0.98 - 0.09 * weight})`, easing: 'ease-out' }, { transform: 'none' }], { duration: 170 + 140 * weight, delay: delay + fall });
    }
    if (sound) setTimeout(() => { if (here()) thud(weight, box); }, delay + fall);
}
