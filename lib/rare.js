'use strict';

// Rare Spawn on the server. A browser sends what somebody typed on a day. The day's seven questions are looked up here and every answer is
// judged again, with the rules and the names the page uses, so only a game that could really have been played is ever paid
// (lib/rewards.js). Nothing the browser says about points is read.

const fs = require('node:fs');
const path = require('node:path');
const plan = require('../data/rare-days.json');
const { SIZE, bookOf, filesFor, judge, kindOf } = require('../astro/src/lib/rare.mjs');
const { FEWEST, questionsOn } = require('../astro/src/lib/rare-day.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { PAID_DAYS } = require('./extreme-pay.mjs');

const NAMES = path.join(__dirname, '..', 'data', 'rare', 'names');
const LONG = 48; // letters in an answer
// The names of a start are up to a few hundred KB, so only the last ones somebody needed stay in memory.
const KEPT = 12;
const books = new Map();
function bookFor(typed) {
    const starts = filesFor(typed);
    const key = starts.join();
    // (a start no animal has: there is no file, and nothing in it)
    const book = books.get(key) || bookOf(...starts.map((start) => {
        const file = path.join(NAMES, `${start}.json`);
        return /^[a-z0-9]{1,2}$/.test(start) && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] };
    }));
    books.delete(key);
    books.set(key, book);
    if (books.size > KEPT) books.delete(books.keys().next().value);
    return book;
}

// { day, typed, picks: [[name, points, photo] or null], points, kinds, best }, or null when nobody could have finished that day like this.
// An answer that isn't one (any more) is worth nothing, and the others still count.
function replay({ day, typed } = {}) {
    if (!Number.isSafeInteger(day) || !Array.isArray(typed) || typed.length !== SIZE) return null;
    const questions = questionsOn(day, plan);
    if (!questions || !typed.every((words) => words === null || (typeof words === 'string' && words.length <= LONG))) return null;
    const picks = [];
    for (const [at, words] of typed.entries()) {
        const got = words && filesFor(words).length ? judge(questions[at], words, bookFor(words)) : null;
        picks.push(got?.is === 'yes' && !picks.some((pick) => pick?.[0] === got.name) ? [got.name, got.points, got.photo] : null);
    }
    const good = picks.filter(Boolean);
    if (good.length < FEWEST) return null;
    const best = good.reduce((top, pick) => (pick[1] > top[1] ? pick : top));
    return {
        day,
        typed: typed.map((words, at) => (picks[at] ? words : null)),
        picks,
        points: good.reduce((sum, [, points]) => sum + points, 0),
        kinds: picks.map((pick) => (pick ? kindOf(pick[1]).id[0] : '-')).join(''),
        best: [best[0], best[1]]
    };
}

// Every game that checks out, oldest first, one for each day of the last week.
function checkRares(games, now = Date.now()) {
    const today = dayNumber(now);
    const byDay = new Map();
    for (const game of games) {
        const checked = game && game.day <= today && game.day > today - PAID_DAYS ? replay(game) : null;
        if (checked && !byDay.has(checked.day)) byDay.set(checked.day, checked);
    }
    return [...byDay.values()].sort((a, b) => a.day - b.day);
}

module.exports = { checkRares, replay };
