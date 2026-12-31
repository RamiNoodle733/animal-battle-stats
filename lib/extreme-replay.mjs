// The pay check, the server record and the old device games use the same roster and pick rules.
import engineModule from '../js/battle-engine.js';
import pools from '../data/extreme-diff-fighters.json' with { type: 'json' };
import { EXTRAS, NOBODY, ROUNDS, canFight, deal, dealExtra, fight } from '../astro/src/lib/extreme-diff.mjs';
import { toModel } from '../astro/src/scripts/fighter.js';
import { makeRow } from './extreme-record.mjs';

const engine = engineModule || globalThis.ABSBattleEngine;

export function fightersOf(animals) {
    const fighters = { land: new Map(), water: new Map() };
    for (const animal of animals) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) fighters[arena].set(animal.s, toModel(animal));
    }
    return fighters;
}

export function resultsOf(fights, picks, fighters) {
    if (!Array.isArray(picks) || picks.length !== ROUNDS) return null;
    const used = new Set();
    const results = [];
    for (const [index, { slug, arena }] of fights.entries()) {
        const pick = picks[index];
        if (pick === null) { results.push(NOBODY); continue; }
        if (typeof pick !== 'string' || pick === slug || used.has(pick) || !fighters[arena].has(pick)) return null;
        used.add(pick);
        results.push(fight(engine, fighters[arena].get(pick), fighters[arena].get(slug), arena));
    }
    return results;
}

export function replayRow({ d, r, p, animal, z }, fighters) {
    if (!Number.isSafeInteger(d) || d < 0) return null;
    if (r !== null && (!Number.isSafeInteger(r) || r < 0 || r >= EXTRAS)) return null;
    const fights = r === null ? deal(d, pools) : dealExtra(r, pools, animal);
    const results = resultsOf(fights, p, fighters);
    const row = results && makeRow(d, r, p, fights, results, z);
    if (row && animal) row.animal = animal;
    return row;
}
