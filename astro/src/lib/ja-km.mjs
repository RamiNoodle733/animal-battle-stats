// How far the rounds of the Japanese road game get, in fourteen steps of 50 km: each finished round with the timer on counts its step
// (ja_km0 to ja_km13, docs/tally.md), and data/ja-km.json keeps the sums of all days (scripts/build-ja-km.mjs).
export const WIDE = 50;
export const STEPS = 14;
export const stepOfKm = (sum) => Math.min(STEPS - 1, Math.max(0, Math.floor(sum / WIDE)));

// "上位10%": ten in a hundred of all those rounds came this far or farther. The next bigger number on the list, so it never says more than
// is true. Nothing for the lower half, and nothing before a thousand rounds are counted.
const SAID = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50];
export function topOf(sum, { rounds = 0, steps = [] } = {}) {
    if (!(rounds >= 1000)) return 0;
    const at = stepOfKm(sum);
    const farther = steps.slice(at + 1).reduce((a, b) => a + b, 0) + steps[at] * (1 - Math.min(1, (sum - at * WIDE) / WIDE));
    return SAID.find((limit) => farther / rounds * 100 <= limit) || 0;
}
