// The order in the file is the playoff draw. Use team keys throughout, even for the two horses.
import entries from '../../../data/nfl-animals.json' with { type: 'json' };
import { canFight, fight, weight } from './extreme-diff.mjs';
import { play, whyOf } from './bracket.mjs';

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

export function record(games) {
    const total = end => games.filter(game => game.end === end).length;
    const ties = total('draw');
    return [total('win'), total('loss'), ...(ties ? [ties] : [])].join('-');
}

export function closest(games) {
    return games.filter(game => game.hp !== null).sort((a, b) => a.hp - b.hp)[0];
}

export function recap({ special, close }) {
    if (special) return special.sentence;
    const { team, end, hp } = close;
    if (end === 'draw') return `They tied the ${team}.`;
    return `${end === 'win' ? 'They beat the ' + team : 'The ' + team + ' beat them'} with ${hp} HP left.`;
}

function ocean(engine, models, home) {
    return teams.filter(other => {
        if (other.special) return false;
        const { traits, type } = models.get(other.animal);
        return canFight({ s: other.animal, gr: traits.land * 10 + traits.water, g: type === 'Bird' ? 'birds' : '' }, 'water');
    }).map(other => ({ team: other.team, ...fight(engine, models.get(home.animal), models.get(other.animal), 'water') }));
}

export function season(engine, models) {
    const rows = teams.map(team => ({ ...team, games: [] }));
    for (const [i, a] of rows.entries()) {
        for (const b of rows.slice(i + 1)) {
            const { end, hp, sentence } = result(engine, models, a, b);
            a.games.push({ team: b.team, key: b.key, end, hp, sentence });
            b.games.push({ team: a.team, key: a.key, end: { loss: 'win', win: 'loss', draw: 'draw' }[end], hp, sentence });
        }
        a.record = record(a.games);
        a.points = a.games.reduce((sum, game) => sum + ({ win: 2, draw: 1, loss: 0 })[game.end], 0);
        a.close = closest(a.games);
        if (a.special?.rule === 'water') a.ocean = ocean(engine, models, a);
    }
    rows.sort((a, b) => b.points - a.points);
    const strength = new Map(rows.map(row => [row.key, row.points]));
    for (const row of rows) {
        row.place = rows.findIndex(other => other.points === row.points) + 1;
        row.games.sort((a, b) => strength.get(a.key) - strength.get(b.key));
    }
    return rows;
}

// Build the display data once. No cardinal in the catalogue or the fight engine.
export function card(team, animal) {
    // The midpoint of the sourced range is only for scaling the photo in the arena.
    const bird = team.special?.rule === 'small';
    const img = bird ? { src: '/images/nfl/cardinal.webp', thumb: '/images/nfl/cardinal-320.webp', width: 960, height: 609, ar: 960 / 609, k: 1 } : animal.img;
    const label = bird ? 'Northern cardinal' : animal.name[0] + animal.name.slice(1).toLowerCase();
    const size = bird ? team.special.weight : weight(animal.weight_kg);
    return { s: team.animal, n: team.team, key: team.key, label, size, i: img.thumb, m: img.variants?.[1]?.src || img.src,
        ar: img.ar, k: img.k, w: bird ? 1.6 * 0.0283495 : animal.weight_kg, width: img.width, height: img.height };
}

export function bracketData(engine, models) {
    const cards = teams.map(team => card(team, models.get(team.animal)));
    const byTeam = new Map(teams.map(team => [team.key, models.get(team.animal)]));
    const fights = playoffs(engine, models).map(game => ({ ...game, why: game.sentence || whyOf(engine, byTeam, game, 'land') }));
    return { animals: seeds, cards, arena: 'land', name: 'NFL animal playoffs', fights };
}
