// Way Too Close (/guess-the-animal): guess the animal from a zoomed in photo. Five photos a round, six looks at each, the closest one first.
// scripts/zoom.js runs it. data/zoom.json has the photos: { id: the animal's name mixed up (again.mjs), x, y: the point that stays where it
// is while the camera moves back, r: how much more every look shows, v: looks 2 to 6 were cut again }. The files are images/zoom/<id>/<look>.webp,
// and <look>-<v>.webp after another cut: pictures are kept for a year under one address. Look 1 never changes, somebody may have guessed from it.
import { dealer, newCode, shuffled } from './again.mjs';

export const PHOTOS = 5;
// What an animal is worth at the first look, at the second, and so on
export const WORTH = Object.freeze([100, 80, 60, 40, 20, 10]);
export const LOOKS = WORTH.length;
export const FULL = PHOTOS * WORTH[0];
export const fileOf = ({ id, v }, look) => `/images/zoom/${id}/${look}${v && look > 1 ? `-${v}` : ''}.webp`;

const lines = [[450, 'show off.'], [350, 'ok those eyes are different.'], [250, 'pretty good from this close.'], [120, 'maybe take a step back.'], [0, 'way too close. we know.']];
export const verdict = sum => lines.find(([from]) => sum >= from)[1];

// Japanese names don't end in a separate family word. Keep judging both guesses by their original names.
const last = animal => (animal.en || animal.n).toLowerCase().split(/[\s-]+/).at(-1);
export function closeGuess(who, guess, general, translate) {
    if (!guess || last(guess) !== last(who)) return '';
    const kind = last(who);
    if (!general) return `So close. It’s another ${kind}.`;
    const group = general[kind]?.name;
    return group ? translate('So close. A {kind}, but another {kind}.', { kind: group }) : translate('So close!');
}

// The code of a round always brings the same photos, so a friend gets them too. A code of five letters deals from the first DEALT photos:
// new ones go to the end of the list and need a longer code, or every link that somebody sent would change.
export const DEALT = 200;
// What everybody starts with
export const FIRST = '7n7fm';
export const roundOf = (code, photos) => shuffled(photos.slice(0, DEALT), code).slice(0, PHOTOS);
// A new round with as few photos as possible that this device had before
export function newRound(photos, seen = []) {
    let best = null;
    for (let go = 0; go < 1000 && best?.old !== 0; go += 1) {
        const code = newCode();
        const old = roundOf(code, photos).filter(({ id }) => seen.includes(id)).length;
        if (!best || old < best.old) best = { code, old };
    }
    return best.code;
}
// The round that starts with one certain photo: its own page has it (pages/guess-the-animal/[photo].astro)
export function roundFrom(id, photos) {
    if (!photos.slice(0, DEALT).some((photo) => photo.id === id)) return null;
    const next = dealer(id);
    let code;
    do code = newCode(next); while (roundOf(code, photos)[0].id !== id);
    return code;
}

// What stays on this device: { code, look, tries: [slug or null], got: [points], seen: [id], best }. look and tries are of the photo that is up,
// which is number got.length of its round.
const KEY = 'abs-zoom';
let here = null; // storage can be blocked, so the last one also stays here until the page closes
export function kept() {
    try {
        const game = JSON.parse(globalThis.localStorage.getItem(KEY));
        if (Array.isArray(game?.got) && Array.isArray(game.tries) && Array.isArray(game.seen)) return game;
    } catch { /* storage is blocked, or somebody else wrote there */ }
    return here;
}
export function keep(game) {
    here = JSON.parse(JSON.stringify(game));
    try { globalThis.localStorage.setItem(KEY, JSON.stringify(game)); } catch { /* storage is blocked */ }
}
