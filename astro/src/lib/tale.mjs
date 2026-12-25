// What two animals are to each other in words, for the Versus screen and for its pages.

// The smallest number of one side that wins. `wins(count)` asks the model; 0 when not even `most` of them do.
export function fewest(wins, from = 1, most = 1000000) {
    let [low, high] = [from, most];
    if (low >= high || !wins(high)) return 0;
    while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (wins(middle)) high = middle; else low = middle;
    }
    return high;
}

const SAME = 1.1; // closer than this and nobody would see it
const times = (ratio) => {
    const near = ratio < 10 ? Math.round(ratio * 10) / 10 : Number(ratio.toPrecision(2));
    return near === 2 ? 'twice' : `${near.toLocaleString('en-US')} times`;
};
// Who is ahead and by how much, or null without a measurement for both.
function lead([a, b], key) {
    const [x, y] = [Number(a[key]) || 0, Number(b[key]) || 0];
    if (!x || !y) return null;
    const ratio = Math.max(x, y) / Math.min(x, y);
    return { by: x >= y ? a : b, than: x >= y ? b : a, ratio, same: ratio < SAME };
}
// What the lighter one has going for it: the rating it leads by the most, if anybody would notice.
const BETTER = { attack: 'hits harder', defense: 'is tougher', agility: 'is more agile', stamina: 'has more stamina', intelligence: 'is smarter' };
function strength(one, other) {
    const [best] = Object.keys(BETTER).map((key) => [key, (Number(one[key]) || 0) - (Number(other[key]) || 0)]).sort((x, y) => y[1] - x[1]);
    return best[1] >= 5 ? BETTER[best[0]] : '';
}
// "The Polar Bear is 2.6 times as heavy, the Siberian Tiger is 1.9 times as fast."  Each of the two: { name, weight, speed } and its
// ratings. Few animals have a top speed somebody measured, so most of these go "..., but the Gorilla is smarter."
export function inShort(a, b) {
    const heavy = lead([a, b], 'weight');
    const fast = lead([a, b], 'speed');
    if (heavy && fast) {
        if (heavy.same && fast.same) return 'They weigh about the same and are about as fast as each other.';
        if (heavy.same) return `They weigh about the same, but the ${fast.by.name} is ${times(fast.ratio)} as fast.`;
        if (fast.same) return `The ${heavy.by.name} is ${times(heavy.ratio)} as heavy as the ${heavy.than.name}, and about as fast.`;
        return heavy.by === fast.by
            ? `The ${heavy.by.name} is ${times(heavy.ratio)} as heavy as the ${heavy.than.name} and ${times(fast.ratio)} as fast.`
            : `The ${heavy.by.name} is ${times(heavy.ratio)} as heavy, the ${fast.by.name} is ${times(fast.ratio)} as fast.`;
    }
    const one = heavy || fast;
    if (!one) return '';
    const word = heavy ? 'heavy' : 'fast';
    const but = heavy && !one.same && strength(one.than, one.by);
    if (but) return `The ${one.by.name} is ${times(one.ratio)} as heavy, but the ${one.than.name} ${but}.`;
    return one.same ? (heavy ? 'They weigh about the same.' : 'They are about as fast as each other.') : `The ${one.by.name} is ${times(one.ratio)} as ${word} as the ${one.than.name}.`;
}
