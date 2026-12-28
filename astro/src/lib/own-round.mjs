import { fight, ROUNDS } from './extreme-diff.mjs';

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
