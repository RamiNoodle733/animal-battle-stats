// Our videos show an address, and a phone can't tap it: people type it. In December 2026, 5 of the 9 people who saw "This page
// wandered off" had typed "/mystery -fighter", "/teir-list/savvanha life" and the like. The error page opens what they meant.
export const PLACES = [
    '/feral', '/savannahlife', '/pixelsavannah', '/100men', '/guess', '/beat', '/lion', '/live',
    '/extreme-diff', '/mystery-fighter', '/rare-spawn', '/never-heard-of-it', '/common-spawn', '/animal-bracket', '/guess-the-animal',
    '/one-ton', '/wrong-size', '/animals-i-could-beat-in-a-fight', '/dont-wake-the-lion', '/vs-chat', '/make-a-round', '/vote',
    '/compare', '/tier-list', '/tier-list/feral-animal-survival', '/tier-list/savannah-life', '/tier-list/pixel-savannah',
    '/games', '/roblox-games', '/rankings', '/stats', '/community', '/rewards', '/collection', '/profile', '/teachers', '/clicks',
    '/animal-wheel', '/most-mid', '/powerscaling', '/whats-new', '/login', '/signup'
];

const plain = (text) => text.toLowerCase().replace(/[^a-z0-9/]/g, '');

// How many letters are off. Two neighbours that changed places count as one.
export function apart(a, b) {
    let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const now = [i];
        for (let j = 1; j <= b.length; j++) {
            now[j] = Math.min(last[j] + 1, now[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], before[j - 2] + 1);
        }
        before = last;
        last = now;
    }
    return last[b.length];
}

// The one place somebody meant, or null. Three letters in ten may be off, and no other place may be about as near.
export function nearest(typed, places = PLACES) {
    const want = plain(typed);
    if (want.length < 5) return null;
    const [[off, place], [next] = [Infinity]] = places.map((one) => [apart(want, plain(one)), one]).sort((a, b) => a[0] - b[0]);
    if (off <= want.length * .3 && next - off >= Math.min(off, 2)) return place;
    // "/feral animal survival" and "/100 men vs gorilla" begin like an address of ours.
    return places.filter((one) => plain(one).length > 5 && want.startsWith(plain(one))).sort((a, b) => b.length - a.length)[0] || null;
}
