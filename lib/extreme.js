'use strict';

// Extreme Diff on the server. A browser sends the animals someone picked; the day's seven fights are
// dealt and fought again here with the game's own rules and numbers, and that is the score that counts.
// Nothing the browser says about the result is read.

const fs = require('node:fs/promises');
const path = require('node:path');
const pools = require('../data/extreme-diff-fighters.json');
const { EXTRAS, dayNumber, deal, dealExtra, totalOf } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, replayRow, resultsOf } = require('./extreme-replay.mjs');
const { KEPT_DAYS, panicField } = require('./extreme-pay.mjs');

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

let loading = null;
function loadFighters() {
    loading ||= readAnimals().then(animals => fightersOf(animals, require('../data/more-animals.json')))
        .catch((error) => { loading = null; throw error; });
    return loading;
}

// { picks, score, grades }, or null when these picks could never have been sent into these seven fights.
function fightAll(fights, picks, fighters, d) {
    const results = resultsOf(fights, picks, fighters, d);
    return results && { picks: [...picks], score: totalOf(results), grades: results.map((result) => result.grade) };
}

// { day, picks, score, grades }, or null when it was not played like that.
function replay({ day, picks, z } = {}, fighters) {
    const played = Number.isSafeInteger(day) && day >= 0 ? fightAll(deal(day, pools), picks, fighters, day) : null;
    return played && { day, ...played, ...panicField(z) };
}

// The same for extra rounds, { round, picks, score, grades }: the number a browser drew says which seven animals wait in it.
async function checkRounds(sent, starts) {
    const days = [starts, starts?.previous].filter(Boolean);
    let permits;
    const fighters = await loadFighters();
    const rounds = new Map();
    for (const item of sent.filter(Boolean)) {
        if (Object.keys(item).some(key => !['round', 'picks', 'score', 'start', 'animal', 'z'].includes(key))) continue;
        const { round, picks, start, animal } = item;
        let special;
        const save = start && days.find(day => day.starts.includes(start));
        const bound = save?.animals?.[start];
        if (bound && bound !== animal) continue;
        if (animal !== undefined) {
            if (!save) continue;
            if (!bound) {
                // Before starters were saved, only a weekly pick could lead the first extra.
                permits ||= await require('./week-winner').permits(days.map(day => day.day));
                if (save.starts.find(id => id.startsWith('extra-')) !== start || !permits(save.day, animal)) continue;
            }
            special = { animal };
        }
        if (start !== undefined && (typeof start !== 'string' || !/^extra-\d{1,5}-[a-f0-9]{24}$/.test(start) || !start.startsWith('extra-' + round + '-'))) continue;
        const d = save?.day ?? dayNumber();
        const played = Number.isSafeInteger(round) && round >= 0 && round < EXTRAS ? fightAll(dealExtra(round, pools, animal), picks, fighters, d) : null;
        if (played) rounds.set(round, { round, ...(start && { start }), ...(save && { startedDay: d }), ...special, ...played, ...panicField(item.z) });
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
        if (!game || Object.keys(game).some(key => !['day', 'picks', 'score', 'z'].includes(key))) continue;
        const checked = game.day <= today && game.day > today - KEPT_DAYS ? replay(game, fighters) : null;
        if (checked && !byDay.has(checked.day)) byDay.set(checked.day, checked);
    }
    return [...byDay.values()].sort((a, b) => a.day - b.day);
}

module.exports = { checkGames, checkRounds, dayNumber, fightAll, fightersOf, loadFighters, replay, replayRow };
