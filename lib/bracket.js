'use strict';

// The animal bracket on the server. A browser sends which bracket somebody filled in and their 15 answers. The fights are fought here, so
// the points are never read from the browser (lib/rewards.js pays for them).

const engine = require('../js/battle-engine.js');
const { brackets, themes } = require('../data/animal-brackets.json');
const { loadFighters } = require('./extreme');
const { decode, play, score, winnersOf } = require('../astro/src/lib/bracket.mjs');

// { id, count, points }, or null when there is no such bracket or an answer is missing.
function check({ id, picks } = {}, fighters) {
    const bracket = Number.isSafeInteger(id) ? brackets[id - 1] : null;
    const answers = typeof picks === 'string' ? decode(picks) : null;
    if (!bracket || !answers) return null;
    const { arena } = themes[bracket.theme];
    const { count, points } = score(winnersOf(bracket.animals, answers), play(engine, fighters[arena], bracket.animals, arena));
    return { id, count, points };
}

// Every bracket that checks out, each one once.
async function checkBrackets(sent) {
    const fighters = await loadFighters();
    const byId = new Map();
    for (const one of sent) {
        const checked = check(one || {}, fighters);
        if (checked && !byId.has(checked.id)) byId.set(checked.id, checked);
    }
    return [...byId.values()];
}

module.exports = { check, checkBrackets };
