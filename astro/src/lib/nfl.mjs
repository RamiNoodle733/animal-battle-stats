// A bracket that was on the site on December 27 and 28, 2026. Only the server still knows it (lib/game-replay.mjs, lib/bracket.js), so
// whoever finished it keeps it. The order in the file is its draw.
import entries from '../../../data/nfl-animals.json' with { type: 'json' };
import { fight } from './extreme-diff.mjs';
import { play } from './bracket.mjs';

export const teams = entries.map(entry => ({ ...entry, key: entry.team.toLowerCase() }));
const byKey = new Map(teams.map(team => [team.key, team]));
export const seeds = teams.map(team => team.key);

function result(engine, models, left, right) {
    // The ocean rule comes first, including when the two exceptions meet.
    for (const rule of ['water', 'small']) {
        const out = [left, right].find(team => team.special?.rule === rule);
        if (out) return { end: out === left ? 'loss' : 'win', hp: null, sentence: out.special.sentence };
    }
    return fight(engine, models.get(left.animal), models.get(right.animal), 'land');
}

export function playoffs(engine, models) {
    return play(engine, models, seeds, 'land', (a, b) => result(engine, models, byKey.get(a), byKey.get(b)));
}
