import { fullHealth, packFight } from './game-fight.mjs';
import { pointsFor, gradeFor, totalOf, ROUNDS } from './extreme-diff.mjs';
import { plural } from '../../../lib/animal-label.mjs';

export function dayAt(plan, day) {
    if (!plan || !Number.isSafeInteger(day) || day < plan.first) return null;
    const index = (day - plan.first) % plan.days.length;
    return { fights: plan.days[index], best: plan.best[index] };
}

export function opponent(key, animals) {
    const [slug, n] = key.split('*').reverse();
    const animal = animals.get(slug);
    const count = Number(n || 1);
    const name = count === 1 ? animal.name : count + ' ' + plural(animal.name);
    return { animal, count, name, full: count * fullHealth(animal) };
}

const percent = (left, full) => Math.max(1, Math.min(99, Math.round(100 * left / full)));
export function scoreFight(pick, foe) {
    if (!pick) return { points: 0, grade: 'none', hp: 0 };
    const battle = packFight(pick, foe.animal, foe.count);
    const [solo, others] = battle.sides;
    const win = battle.winner === solo;
    const hp = win ? percent(solo.left, fullHealth(pick)) : 0;
    return { battle, hp, points: win ? pointsFor(hp) : 0,
        grade: win ? gradeFor(hp) : battle.winner ? 'loss' : 'draw',
        left: others.left ? percent(others.left, foe.full) : 0 };
}

export function answersFor(key, animals) {
    const foe = opponent(key, animals);
    const wins = [];
    for (const animal of animals.values()) {
        if (animal === foe.animal) continue;
        const { points, hp } = scoreFight(animal, foe);
        if (points) wins.push({ slug: animal.slug, hp, points });
    }
    return wins.sort((a, b) => b.points - a.points);
}

// Also check partial device saves before resuming them.
export function play(fights, picks, animals) {
    if (!Array.isArray(picks) || picks.length > ROUNDS) return null;
    const used = new Set();
    const results = [];
    for (const [i, slug] of picks.entries()) {
        const foe = opponent(fights[i], animals);
        if (slug !== null && (!animals.has(slug) || used.has(slug) || slug === foe.animal.slug)) return null;
        used.add(slug);
        results.push(scoreFight(animals.get(slug), foe));
    }
    return { results, points: totalOf(results), grades: results.map(row => row.grade) };
}
