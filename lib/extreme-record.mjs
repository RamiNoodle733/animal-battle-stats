import { packGrades, panicField, reallyPlayed, unpackGrades } from './extreme-pay.mjs';
import { NEVER_OURS } from '../astro/src/lib/extreme-diff.mjs';

export const rowKey = ({ d, r }) => r === null ? `D${d}` : `E${d}-${r}`;
const won = (grade) => !['none', 'loss', 'draw'].includes(grade);

export function makeRow(d, r, picks, fights, results, z) {
    const grades = results.map(({ grade }) => grade);
    if (grades.length !== 7 || !reallyPlayed(grades)) return null;
    return {
        d, r, p: [...picks], ...panicField(z), o: fights.map(({ slug }) => slug), g: packGrades(grades),
        x: grades.filter(grade => grade === 'extreme').length,
        h: results.map(({ hp }) => hp), s: results.reduce((sum, result) => sum + result.points, 0)
    };
}

function entry(table, slug) {
    if (!table.has(slug)) table.set(slug, [slug, 0, 0]);
    return table.get(slug);
}
const ranked = (table) => [...table.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0]));

// `early`: extra rounds that were paid before their fights were kept. They count as rounds, and so does what a note knows of them.
export function addUp(rows, { days = [], wins = {}, top = 0, early = null } = {}) {
    const grades = { extreme: 0, high: 0, mid: 0, low: 0, no: 0, draw: 0, loss: 0, none: 0 };
    const stats = {
        rounds: 0, daily: 0, extra: 0, fights: 0, won: 0, points: 0, average: 0,
        top: { score: top, d: null, r: null }, grades, closest: null, animals: [], opponents: [], since: null,
        // Every animal that won with 15 HP or less: slug -> [lowest HP, day]. See astro/src/lib/win-keep.mjs.
        kept: {}
    };
    const seen = new Set();
    const animals = new Map();
    const opponents = new Map();
    const dailyWins = new Map();
    // `z`: one bit for each pick that PANIC! made. Those wins count, but nobody chose the animal, so it isn't theirs.
    function count({ d, r, p, o, g, h, s, z }) {
        const panic = panicField(z).z || 0;
        const key = rowKey({ d, r });
        if (seen.has(key)) return;
        const ends = unpackGrades(g);
        if (!reallyPlayed(ends)) return;
        seen.add(key);
        stats.rounds++;
        stats[r === null ? 'daily' : 'extra']++;
        stats.points += s;
        if (stats.since === null || d < stats.since) stats.since = d;
        if (s > stats.top.score || (s === stats.top.score && stats.top.d === null)) stats.top = { score: s, d, r };
        ends.forEach((grade, i) => {
            grades[grade]++;
            stats.fights++;
            const win = won(grade);
            if (win) stats.won++;
            if (o?.[i]) {
                const foe = entry(opponents, o[i]);
                foe[1]++;
                if (win) foe[2]++;
            }
            if (!p?.[i]) return;
            const animal = entry(animals, p[i]);
            animal[1]++;
            if (!win) return;
            animal[2]++;
            if (grade === 'extreme' && !(panic >> i & 1) && !NEVER_OURS.includes(p[i]) &&
                h[i] >= 1 && h[i] <= 15 && !(stats.kept[p[i]]?.[0] <= h[i])) stats.kept[p[i]] = [h[i], d];
            if (r === null) dailyWins.set(p[i], (dailyWins.get(p[i]) || 0) + 1);
            if (!stats.closest || h[i] < stats.closest.hp) {
                stats.closest = { you: p[i], them: o[i], arena: i === 2 || i === 5 ? 'water' : 'land', hp: h[i], d, r };
            }
        });
    }
    for (const row of rows) count(row);
    for (const [d, s, g] of days) count({ d, r: null, s, g });
    // The old win counters cover daily games only, including days with full rows.
    for (const [slug, n] of Object.entries(wins)) {
        const missing = n - (dailyWins.get(slug) || 0);
        if (missing <= 0) continue;
        const animal = entry(animals, slug);
        animal[1] += missing;
        animal[2] += missing;
    }
    stats.average = stats.rounds ? Math.round(stats.points / stats.rounds) : 0;
    if (early?.rounds) {
        stats.rounds += early.rounds;
        stats.extra += early.rounds;
        grades.extreme += early.extreme;
        stats.fights += early.extreme;
        stats.won += early.extreme;
        stats.early = early;
    }
    stats.animals = ranked(animals);
    stats.opponents = ranked(opponents);
    return stats;
}
