import { rowKey } from '../../../lib/extreme-record.mjs';

// Each entry is one validated saved round, newest first. Never mix in a suggested swap,
// or reconstruct achievements for old aggregates which did not keep all seven fights.
export function careerFrom(rounds) {
    const supporters = new Map();
    const rivals = new Map();
    const marks = { only: [], best: [], perfect: [], extreme: [], land: [], water: [] };
    const routes = { land: 0, water: 0 };
    const history = [];
    const seen = new Set();
    let most = null;
    for (const { row, fights } of rounds) {
        if (!fights || seen.has(rowKey(row))) continue;
        seen.add(rowKey(row));
        const game = { row, fights, extremes: 0 };
        history.push(game);
        fights.forEach((fight, i) => {
            if (!fight.pick) return;
            const pick = { fight, i, game };
            const { arena, grade } = fight;
            routes[arena]++;
            if (grade === 'extreme') {
                marks.extreme.push(pick);
                marks[arena].push(pick);
                game.extremes++;
            }
            for (const key of ['only', 'best', 'perfect']) if (fight[key]) marks[key].push(pick);
            const byAnimal = supporters.get(fight.pick) || { slug: fight.pick, n: 0, points: 0 };
            byAnimal.n++;
            byAnimal.points += fight.points;
            supporters.set(fight.pick, byAnimal);
            const against = rivals.get(fight.foe) || { slug: fight.foe, n: 0, won: 0 };
            against.n++;
            if (fight.points) against.won++;
            rivals.set(fight.foe, against);
        });
        if (game.extremes && (!most || most.extremes < game.extremes)) most = game;
    }
    const strongest = [...supporters.values()].filter(a => a.n > 1 && a.points)
        .sort((a, b) => b.points / b.n - a.points / a.n || b.n - a.n)[0];
    const nemesis = [...rivals.values()].filter(a => !a.won && a.n > 1)
        .sort((a, b) => b.n - a.n)[0];
    const mean = games => Math.round(games.reduce((sum, game) => sum + game.row.s, 0) / games.length);
    const trend = history.length >= 10 ? [mean(history.slice(0, 5)), mean(history.slice(5, 10))] : null;
    return { marks, history, routes, strongest, nemesis, most, trend };
}
