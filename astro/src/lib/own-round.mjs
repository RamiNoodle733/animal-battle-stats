import { fight, ROUNDS } from './extreme-diff.mjs';
import { ordinal } from './week-standing.mjs';

export function guestPlace(rows, score) {
    return rows.filter(row => row.score >= score).length + 1;
}

export function guestLine(place, count) {
    const where = count ? ordinal(place) + ' of ' + (count + 1) : 'the first one';
    return "You're " + where + '. Put your name on it.';
}

// Rows arrive in first-score order, with the same moderated names used by the table.
export function standingLine(rows) {
    const index = rows.findIndex(row => row.you);
    if (index < 0) return '';
    if (rows.length === 1) return "You're the first one. Send it to a friend.";
    const score = rows[index].score;
    const tied = rows.find(row => !row.you && row.score === score);
    if (tied) return 'Tied with ' + tied.name + '.';
    const points = n => n + (n === 1 ? ' point' : ' points');
    if (!index) return 'You lead by ' + points(score - rows[1].score) + '.';
    const ahead = rows[index - 1];
    return points(ahead.score - score + 1) + ' more and you pass ' + ahead.name + '.';
}

export function medalPlace(count, place, practice) {
    return !practice && count >= 2 && [1, 2, 3].includes(place) ? place : null;
}

// Some animals appear in both lists. Keep one slot per species and prefer water.
export function opponents({ land, water }) {
    const pool = new Map();
    for (const [arena, slugs] of Object.entries({ land, water })) {
        for (const slug of slugs) pool.set(slug, { slug, arena });
    }
    return pool;
}

export function chosen(slugs, pool) {
    if (!Array.isArray(slugs) || slugs.length !== ROUNDS || new Set(slugs).size !== ROUNDS) return null;
    return slugs.every(slug => pool.has(slug)) ? slugs.map(slug => pool.get(slug)) : null;
}

export function closeWins(engine, models, { slug, arena }) {
    const foe = models[arena].get(slug);
    if (!foe) return 0;
    let wins = 0;
    for (const [other, model] of models[arena]) {
        if (other === slug) continue;
        const result = fight(engine, model, foe, arena);
        if (result.end === 'win' && result.hp <= 15) wins++;
    }
    return wins;
}
