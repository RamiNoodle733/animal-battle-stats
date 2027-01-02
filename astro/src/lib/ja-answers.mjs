import { milesOf, stepOf } from './rare-scale.mjs';

export function answerRows(ids, save, rules, best) {
    return ids.flatMap((id, i) => {
        if (!Array.isArray(best[id]) || !best[id].length) return [];
        const typed = save.typed[i], pick = save.picks[i];
        const points = typeof typed === 'string' && Number.isInteger(pick?.points) && pick.points > 0 && pick.points <= 100 ? pick.points : 0;
        const name = points ? (rules.isQuiet(typed) ? pick.name : typed) : '';
        const animals = best[id].map(([name, looks, photo]) => {
            const km = milesOf(looks);
            return { name, photo, km, kind: stepOf(km).id };
        });
        return { question: rules.askOf(id)[0], name, points, kind: stepOf(points).id, animals };
    });
}
