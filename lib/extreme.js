'use strict';

// Extreme Diff on the server. A browser sends the animals someone picked; the day's seven fights are
// dealt and fought again here with the game's own rules and numbers, and that is the score that counts.
// Nothing the browser says about the result is read.

const fs = require('node:fs/promises');
const path = require('node:path');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const { EXTRAS, NOBODY, ROUNDS, canFight, dayNumber, deal, dealExtra, fight, totalOf } = require('../astro/src/lib/extreme-diff.mjs');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { KEPT_DAYS } = require('./extreme-pay.mjs');

const SITE_ORIGIN = 'https://animalbattlestats.com';
const LIST = 'data/animals-lite.json';

// The animals exactly as the page got them: the list the build wrote, from this host's own copy of the
// site when it has one.
async function readAnimals() {
    const file = path.join(path.resolve(process.env.ABS_STATIC_DIR || path.join(__dirname, '..', 'dist')), ...LIST.split('/'));
    try {
        return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
        const response = await fetch(`${process.env.ABS_SELF_ORIGIN || SITE_ORIGIN}/${LIST}`, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`The animal list answered ${response.status}`);
        return response.json();
    }
}

function fightersOf(animals) {
    const fighters = { land: new Map(), water: new Map() };
    for (const animal of animals) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) fighters[arena].set(animal.s, toModel(animal));
    }
    return fighters;
}

let loading = null;
function loadFighters() {
    loading ||= readAnimals().then(fightersOf).catch((error) => { loading = null; throw error; });
    return loading;
}

// { picks, score, grades }, or null when these picks could never have been sent into these seven fights.
function fightAll(fights, picks, fighters) {
    if (!Array.isArray(picks) || picks.length !== ROUNDS) return null;
    const used = new Set();
    const results = [];
    for (const [index, { slug, arena }] of fights.entries()) {
        const pick = picks[index];
        if (pick === null) { results.push(NOBODY); continue; }
        if (typeof pick !== 'string' || pick === slug || used.has(pick) || !fighters[arena].has(pick)) return null;
        used.add(pick);
        results.push(fight(engine, fighters[arena].get(pick), fighters[arena].get(slug), arena));
    }
    return { picks: [...picks], score: totalOf(results), grades: results.map((result) => result.grade) };
}

// { day, picks, score, grades }, or null when it was not played like that.
function replay({ day, picks } = {}, fighters) {
    const played = Number.isSafeInteger(day) && day >= 0 ? fightAll(deal(day, pools), picks, fighters) : null;
    return played && { day, ...played };
}

// The same for extra rounds, { round, picks, score, grades }: the number a browser drew says which seven animals wait in it.
async function checkRounds(sent) {
    const fighters = await loadFighters();
    const rounds = new Map();
    for (const { round, picks } of sent.filter(Boolean)) {
        const played = Number.isSafeInteger(round) && round >= 0 && round < EXTRAS ? fightAll(dealExtra(round, pools), picks, fighters) : null;
        if (played) rounds.set(round, { round, ...played });
    }
    return [...rounds.values()];
}

// Every game that checks out, oldest first, one for each day up to today. A device keeps KEPT_DAYS of them,
// so anything older was made up.
async function checkGames(games, now = Date.now()) {
    const fighters = await loadFighters();
    const today = dayNumber(now);
    const byDay = new Map();
    for (const game of games) {
        const checked = game && game.day <= today && game.day > today - KEPT_DAYS ? replay(game, fighters) : null;
        if (checked && !byDay.has(checked.day)) byDay.set(checked.day, checked);
    }
    return [...byDay.values()].sort((a, b) => a.day - b.day);
}

module.exports = { checkGames, checkRounds, dayNumber, fightersOf, loadFighters, replay };
