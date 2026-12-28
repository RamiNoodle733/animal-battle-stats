'use strict';

const { dayNumber } = require('./game-day.mjs');
const { PAID_DAYS, packGrades, nextStreak } = require('./extreme-pay.mjs');
const { DAILY, dailyPay, cardGames } = require('./daily-run.mjs');
const { play, dayAt } = require('../astro/src/lib/game-day.mjs');
const plans = require('../data/game-days.json');
const rosters = new Map();

function roster(code) {
    if (!rosters.has(code)) {
        const { animals } = require('../data/roblox-animal-games.json').games.find(game => game.code === code);
        const cards = require('../data/game-numbers.json')[code];
        rosters.set(code, new Map(animals.map(slug => {
            const card = cards.animals[slug];
            return [slug, { ...cards.classes?.[card.class], ...card, slug }];
        })));
    }
    return rosters.get(code);
}

function replay(code, sent, now = Date.now(), windowDays = PAID_DAYS) {
    if (!cardGames.includes(code) || !sent) return null;
    const { day, picks } = sent;
    const today = dayNumber(now);
    if (!Number.isSafeInteger(day) || day > today || day <= today - windowDays || !DAILY[code].finished(sent)) return null;
    const round = dayAt(plans[code], day);
    const result = round && play(round.fights, picks, roster(code));
    return result ? { day, picks, points: result.points, grades: result.grades, finished: true } : null;
}

function checkDays(code, sent, now, windowDays) {
    const rows = new Map();
    for (const entry of sent) {
        const row = replay(code, entry, now, windowDays);
        if (row && !rows.has(row.day)) rows.set(row.day, row);
    }
    return [...rows.values()].sort((a, b) => a.day - b.day);
}

const newSave = () => ({ last: null, streak: 0, best: 0, shield: null, played: 0, total: 0, top: 0, extremes: 0, days: [] });
function addDays(eco, code, rows) {
    const save = eco[code] ||= newSave();
    const added = [];
    for (const { day, points, grades } of rows) {
        if (save.last !== null && day <= save.last) continue;
        const { streak, shield, shielded } = nextStreak(save, day);
        Object.assign(save, { last: day, streak, shield, best: Math.max(save.best, streak),
            played: save.played + 1, total: save.total + points, top: Math.max(save.top, points) });
        save.extremes += grades.filter(grade => grade === 'extreme').length;
        save.days = [...save.days, [day, points, packGrades(grades)]];
        added.push({ day, points, streak, shielded, ...dailyPay(points, streak, 'points') });
    }
    return added;
}

module.exports = { replay, checkDays, newSave, addDays };
