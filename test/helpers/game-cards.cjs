'use strict';

// Count from the individual bouts. No ranking, day catalog, score or FAQ helpers.
const { fight, packFight } = require('../../astro/src/lib/game-fight.mjs');

// When two game cards tie on every ranking key, the page keeps the real animals' order.
function siteSlugs(game) {
    const { rankAnimals } = require('../../lib/animal-metrics');
    return rankAnimals(require('../../animal_stats.json')).map(a => a.slug).filter(s => game.animals.includes(s));
}

function standings(cards, slugs) {
    const animals = [...slugs, ...Object.keys(cards.animals).filter(s => cards.animals[s].photo === false)].map(slug => {
        const card = cards.animals[slug];
        return { slug, ...cards.classes?.[card.class], ...card, wins: 0, losses: 0, draws: 0 };
    });
    for (const [i, a] of animals.entries()) for (const b of animals.slice(i + 1)) {
        const winner = fight(a, b).winner?.animal;
        if (!winner) { a.draws++; b.draws++; }
        else { winner.wins++; (winner === a ? b : a).losses++; }
    }
    const strength = a => Number((a.health * (1 + (a.plates || 0) / 100) * a.damage * (a.bites ?? 1)).toPrecision(13));
    return animals.sort((a, b) => b.wins - a.wins || strength(b) - strength(a));
}

function dailyResult(pick, foe, count) {
    const { winner } = packFight(pick, foe, count, 1);
    if (winner?.animal !== pick) return { grade: winner ? 'loss' : 'draw', points: 0, hp: 0 };
    const full = pick.health + pick.health * (pick.armor || 0);
    const hp = Math.min(99, Math.max(1, Math.round(winner.left * 100 / full)));
    const grade = hp <= 15 ? 'extreme' : hp <= 35 ? 'high' : hp <= 70 ? 'mid' : hp <= 90 ? 'low' : 'no';
    return { hp, points: hp === 1 ? 100 : 100 - hp, grade };
}

function dayResults(animals, row, picks) {
    const results = row.map((key, i) => {
        if (!picks[i]) return { grade: 'none', points: 0, hp: 0 };
        const [slug, count = 1] = key.split('*').reverse();
        return dailyResult(animals.get(picks[i]), animals.get(slug), Number(count));
    });
    return { results, points: results.reduce((sum, item) => sum + item.points, 0), grades: results.map(item => item.grade) };
}

function packSize(one, many) {
    for (let n = 1; n <= 50; n++) if (packFight(one, many, n).winner?.animal === many) return n;
    return 0;
}

function upgrades(ranked, key) {
    const options = ranked.filter(a => Number.isFinite(a[key]) && (key === 'price' || a.wins));
    // A budget is useful only if its best choice wins more than any cheaper choice.
    const budgets = [...new Set(options.map(a => a[key]))].sort((a, b) => a - b);
    return budgets.map(n => options.find(a => a[key] === n))
        .filter(a => !options.some(b => b[key] < a[key] && b.wins >= a.wins));
}

// The opening round is kept across updates. Its opponents stay, but even old picks can score differently.
function firstFeralDay() {
    const plan = require('../../data/game-days.json').feral;
    const cards = require('../../data/game-numbers.json').feral;
    const picks = ['hippopotamus', 'african-lion', 'saltwater-crocodile', 'grizzly-bear', 'komodo-dragon', 'king-cobra', 'asian-elephant'];
    const animals = new Map(Object.entries(cards.animals).filter(([, a]) => a.photo !== false)
        .map(([slug, a]) => [slug, { ...cards.classes[a.class], ...a }]));
    const score = dayResults(animals, plan.days[0], picks);
    return { plan, picks, animals, ...score, extremes: score.grades.filter(g => g === 'extreme').length };
}

module.exports = { siteSlugs, standings, dailyResult, dayResults, packSize, upgrades, firstFeralDay };
