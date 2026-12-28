import engineModule from '../js/battle-engine.js';
import brackets from '../data/animal-brackets.json' with { type: 'json' };
import { decode, play, score, winnersOf } from '../astro/src/lib/bracket.mjs';
import { playoffs, seeds, teams } from '../astro/src/lib/nfl.mjs';
import { LISTS, isDone } from '../astro/src/lib/beat.mjs';

export function listResult({ id, picks }, models) {
    if (!Number.isSafeInteger(id) || !LISTS[id - 1] || !isDone(picks)) return null;
    const yes = LISTS[id - 1].filter((_, i) => Number(picks[i]) < 2);
    const result = { yes: yes.length };
    for (const slug of yes) {
        const kg = models.get(slug)?.weight_kg;
        if (!kg) return null;
        if (!result.kg || kg > result.kg) Object.assign(result, { slug, kg });
    }
    return result;
}

export function bracketResult({ id, picks }, models) {
    const answers = typeof picks === 'string' && decode(picks);
    if (!answers) return null;
    const nfl = id === 'nfl';
    const one = nfl ? { animals: seeds } : Number.isSafeInteger(id) && brackets.brackets[id - 1];
    if (!one) return null;
    const { animals, theme } = one;
    const needed = nfl ? teams.filter(team => !team.special).map(team => team.animal) : animals;
    if (!needed.every(s => models.has(s))) return null;
    const engine = engineModule || globalThis.ABSBattleEngine;
    const fights = nfl ? playoffs(engine, models) : play(engine, models, animals, brackets.themes[theme].arena);
    const result = score(winnersOf(animals, answers), fights);
    return { right: result.count, champion: result.right.at(-1) };
}
