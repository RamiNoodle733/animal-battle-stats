// /extreme-diff#take-ostrich: an ordinary extra round in which exactly one of the seven opponents only just loses to the
// animal somebody came for. scripts/take-it.js asks for it, and test/take-it.test.js checks every animal.
import starters from '../../../data/first-fights.json' with { type: 'json' };
import { dealExtra, EXTRAS, fight, secretOn, unseenFirst } from './extreme-diff.mjs';

export const TRIES = 600;
const seed = () => Math.floor(Math.random() * EXTRAS);
const any = list => list[Math.floor(Math.random() * list.length)];

// { seed, first, at, foe }, or null when no round fits: `at` is the one fight it wins with `most` HP or less, `first` the
// opponent the round opens with, as in every extra round. Today's and tomorrow's opponents are never the one.
export function roundFor({ engine, models, pools, slug, most, today, next = seed }) {
    const secret = secretOn(today, pools);
    const close = new Set();
    for (const arena of ['land', 'water']) {
        const mine = models[arena].get(slug);
        for (const foe of mine ? pools[arena] : []) {
            if (foe === slug || !models[arena].has(foe)) continue;
            const { end, hp } = fight(engine, mine, models[arena].get(foe), arena);
            if (end === 'win' && hp <= most) close.add(arena + ':' + foe);
        }
    }
    if (![...close].some(foe => !secret.has(foe.split(':')[1]))) return null;
    const fits = foe => close.has(foe.arena + ':' + foe.slug);
    const open = starters.filter(foe => foe !== slug && !secret.has(foe) && !close.has('land:' + foe));
    const unseen = new Set(unseenFirst() || open);
    const fresh = open.filter(foe => unseen.has(foe));
    // An opponent that only ever comes first gets there without a starter in front of it.
    for (const first of [any(fresh.length ? fresh : open), undefined]) {
        for (let i = 0; i < TRIES; i++) {
            const day = next();
            const rounds = dealExtra(day, pools, first);
            const at = rounds.findIndex(fits);
            if (at < (first ? 1 : 0) || secret.has(rounds[at].slug) || rounds.slice(at + 1).some(fits)) continue;
            return { seed: day, first, at, foe: rounds[at].slug };
        }
    }
    return null;
}
