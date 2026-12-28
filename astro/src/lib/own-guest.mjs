// For the page only: the server loads own-round.mjs and ships without week-standing.mjs (scripts/render/package-render.js).
import { ordinal } from './week-standing.mjs';

export function guestLine(place, count) {
    const where = count ? ordinal(place) + ' of ' + (count + 1) : 'the first one';
    return "You're " + where + '. Put your name on it.';
}
