// The award's neutral-ground comparison. The phone imports this module only for a guest entrant.
import engine from '../../../js/battle-engine.js';
import { toModel } from '../scripts/fighter.js';

const points = p => ({ left: 1, draw: .5, right: 0 })[engine.outcome(p)];

// Recreate the tie breakers once at build time, in the award's original pairing order.
// The dated records and places on the page always come from most-mid.json.
export function chances(table, roster) {
    const original = new Set(table.map(([s]) => s));
    const base = roster.filter(a => original.has(a.s)).sort((a, b) => a.r - b.r);
    const models = base.map(toModel);
    const sums = new Map(base.map(a => [a.s, 0]));
    for (const [i, a] of base.entries()) {
        for (let j = i + 1; j < base.length; j++) {
            const { probability: p } = engine.compare(models[i], models[j]);
            sums.set(a.s, sums.get(a.s) + p);
            sums.set(base[j].s, sums.get(base[j].s) + (1 - p));
        }
    }
    return table.map(([slug]) => sums.get(slug));
}

// Insert one entrant. Each opponent also gains a game, including the reverse
// probability. All 346 have played 345 times, so chance sums compare as averages.
export async function enter(animal, table, sums, bySlug, pause) {
    const model = toModel({ ...animal, n: animal.en || animal.n });
    let won = 0, lost = 0, drawn = 0, chance = 0;
    const opponents = [];
    // Sum in the original order too. Two names of the same animal can
    // otherwise differ by a rounding error, breaking a genuine tie.
    const order = table.map(([s], index) => ({ other: bySlug.get(s), index })).sort((a, b) => a.other.r - b.other.r);
    for (const [i, { other, index }] of order.entries()) {
        if (pause && i % 64 === 0) await pause(i);
        const [, wins, , draws] = table[index];
        const { probability: p } = engine.compare(toModel({ ...other, n: other.en || other.n }), model);
        const point = points(p);
        opponents.push([wins + draws / 2 + point, sums[index] + p]);
        chance += 1 - p;
        if (point === 0) won++;
        else if (point === 1) lost++;
        else drawn++;
    }
    const score = won + drawn / 2;
    const ahead = opponents.filter(([n, sum]) => n > score || (n === score && sum >= chance));
    return { slug: animal.s, won, lost, drawn, place: ahead.length + 1, total: table.length + 1, later: true };
}
