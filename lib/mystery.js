'use strict';

// Mystery Fighter on the server. A browser sends the animals somebody tried on a day; who was hiding that day and who could enter are
// looked up here, so only a game that could really have been played is ever paid (lib/rewards.js). Nothing the browser says about how
// it went is read.

const plan = require('../data/mystery-fighters.json');
const { loadFighters } = require('./extreme');
const { TRIES, hiddenOn, pointsFor } = require('../astro/src/lib/mystery.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { PAID_DAYS } = require('./extreme-pay.mjs');

// { day, tries, found, points }, or null when nobody could have finished that day like this.
function replay({ day, tries } = {}, fighters, secret = null) {
    if (!Number.isSafeInteger(day) || !Array.isArray(tries) || !tries.length || tries.length > TRIES || new Set(tries).size !== tries.length) return null;
    const hidden = secret || hiddenOn(day, plan);
    if (!hidden) return null;
    const arena = fighters.land.has(hidden) ? 'land' : 'water';
    if (!tries.every((slug) => typeof slug === 'string' && fighters[arena].has(slug))) return null;
    const at = tries.indexOf(hidden);
    const found = at >= 0;
    if (found ? at !== tries.length - 1 : tries.length !== TRIES) return null;
    return { day, tries: [...tries], found, points: pointsFor(tries.length, found) };
}

// Every game that checks out, oldest first, one for each day in the requested window.
async function checkMysteries(games, now = Date.now(), windowDays = PAID_DAYS) {
    const fighters = await loadFighters();
    const today = dayNumber(now);
    const byDay = new Map();
    for (const game of games) {
        const checked = game && game.day <= today && game.day > today - windowDays ? replay(game, fighters) : null;
        if (checked && !byDay.has(checked.day)) byDay.set(checked.day, checked);
    }
    return [...byDay.values()].sort((a, b) => a.day - b.day);
}

module.exports = { checkMysteries, replay };
