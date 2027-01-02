'use strict';

// Rare Spawn on the server. A browser sends what somebody typed on a day. The day's seven questions are looked up here and every answer is
// judged again, with the rules and the names the page uses, so only a game that could really have been played is ever paid
// (lib/rewards.js). Nothing the browser says about points is read. A game from /de/rare-spawn says `tongue: 'de'`: that language's questions,
// names and rules judge it (lib/rare-abroad.mjs in astro/src). A day pays once, whatever language it was played in.

const fs = require('node:fs');
const path = require('node:path');
const plan = require('../data/rare-days.json');
const { milesOf, stepOf, newRules } = require('../astro/src/lib/rare-scale.mjs');
const english = require('../astro/src/lib/rare-daily.mjs');
const { ABROAD, makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const { judgeSound, soundBox, soundOf } = require('../astro/src/lib/ja-sound.mjs');
const { FEWEST, questionsOn, roundOf } = require('../astro/src/lib/rare-day.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { PAID_DAYS } = require('./extreme-pay.mjs');

const { SIZE, kindOf } = english;
const DATA = path.join(__dirname, '..', 'data', 'rare');
const LONG = 48; // letters in an answer
// The names of a start are up to a few hundred KB, and making a book of them anew takes our small server a third of a second. A crowd that
// plays in one language asks for the same hundred files again and again: one account's sixty rounds once kept everybody else waiting until
// the server was restarted. So what was read stays, up to ten megabytes of files. In memory that is five times as much. The whole Japanese
// and Arabic book fits in.
const KEPT = 12;
const ROOM = 10e6;
const books = new Map();
const files = new Map();
function kept(map, key, make, full = () => map.size > KEPT) {
    const one = map.get(key) || make();
    map.delete(key);
    map.set(key, one);
    while (full() && map.size > 1) map.delete(map.keys().next().value);
    return one;
}
const sizes = new WeakMap();
const sizeOf = (one) => sizes.get(one) || 0;
const fullOf = () => { let sum = 0; for (const one of files.values()) sum += sizeOf(one); return sum > ROOM; };
// (a start no animal has: there is no file, and nothing in it)
const readNames = (file, start) => (/^(?:[a-z]{1,4}|hard-sign|soft-sign|(?:k|ar)-[a-z]{1,4}|kanji|0)\d?$/.test(start) && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] });
const namesIn = (file, start) => {
    const names = readNames(file, start);
    sizes.set(names, fs.existsSync(file) ? fs.statSync(file).size : 0);
    return names;
};
// A language's rules, questions and names, read once somebody plays in it.
const games = new Map([['en', { ...english, plan, folder: path.join(DATA, 'names') }]]);
function gameIn(tongue) {
    if (!games.has(tongue)) {
        const folder = path.join(DATA, 'abroad', tongue);
        const own = JSON.parse(fs.readFileSync(path.join(folder, 'game.json'), 'utf8'));
        games.set(tongue, { ...makeTongue(tongue, own, own.count), plan: own.plan, folder: path.join(folder, 'names') });
    }
    return games.get(tongue);
}
function bookFor(typed, id, tongue) {
    const { filesFor, bookOf, folder } = gameIn(tongue);
    const starts = filesFor(typed, id);
    const made = () => bookOf(...starts.map((start) => {
        if (start.startsWith('@') && Object.hasOwn(english.TRAITS, start.slice(1))) return require('../data/rare/traits/' + start.slice(1) + '.json');
        const file = path.join(folder, `${start}.json`);
        return kept(files, file, () => namesIn(file, start), fullOf);
    }));
    // (in the other languages a book is only the files side by side)
    return tongue === 'en' ? kept(books, starts.join(), made) : made();
}

// A Japanese name the book doesn't have may be an animal by its sound, like サイドワインダー.
function hear(typed, id) {
    const { folder, ...rules } = gameIn('ja');
    const box = soundBox(typed);
    if (!/^[0-9a-f]{2}$/.test(box)) return null;
    const file = path.join(folder, '..', 'sound', `${box}.json`);
    const found = soundOf(typed, kept(files, file, () => {
        const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
        sizes.set(all, fs.existsSync(file) ? fs.statSync(file).size : 0);
        return all;
    }, fullOf));
    return found && judgeSound(id, typed, rules, found, found.name && bookFor(found.name, id, 'ja').get(rules.clean(found.name)));
}

// { day, typed, picks: [[name, points, photo] or null], points, kinds, best, tongue (not in English) }, or null when nobody could have finished that day like this.
// An answer that isn't one (any more) is worth nothing, and the others still count.
function replay({ day, typed, tongue = 'en' } = {}, recordCode = null, record = false) {
    if (!Number.isSafeInteger(day) || !Array.isArray(typed) || typed.length !== SIZE || (tongue !== 'en' && !ABROAD.includes(tongue))) return null;
    const { filesFor, judge, plan: days, pointsOf } = gameIn(tongue);
    const questions = recordCode ? roundOf(recordCode, days) : questionsOn(day, days);
    if (!questions || !typed.every((words) => words === null || (typeof words === 'string' && words.length <= LONG))) return null;
    const miles = newRules(day, recordCode, tongue);
    const grade = miles ? stepOf : kindOf;
    const distance = tongue === 'en' ? milesOf : pointsOf;
    const used = new Set();
    const picks = [];
    for (const [at, words] of typed.entries()) {
        let got = words && filesFor(words, questions[at]).length ? judge(questions[at], words, bookFor(words, questions[at], tongue), miles || (tongue === 'en' && !recordCode && day >= days.repeatFrom)) : null;
        if (got?.is === 'unknown' && tongue === 'ja') got = hear(words, questions[at]) || got;
        const identity = got?.hiddenId || got?.name;
        if (got?.is !== 'yes' || used.has(identity)) picks.push(null);
        else {
            used.add(identity);
            picks.push([got.name, miles ? distance(got.looks) : got.points, got.photo]);
        }
    }
    const good = picks.filter(Boolean);
    if (record ? good.length !== typed.filter(words => words !== null).length : good.length < FEWEST) return null;
    const best = good.reduce((top, pick) => (pick[1] > top[1] ? pick : top), ['', 0]);
    return {
        day,
        typed: typed.map((words, at) => (picks[at] ? words : null)),
        picks,
        points: good.reduce((sum, [, points]) => sum + points, 0),
        kinds: picks.map((pick) => (pick ? grade(pick[1]).id[0] : '-')).join(''),
        best: [best[0], best[1]],
        ...(tongue !== 'en' && { tongue })
    };
}

// Every game that checks out, oldest first, one for each day in the requested window.
function checkRares(games, now = Date.now(), windowDays = PAID_DAYS) {
    const today = dayNumber(now);
    const byDay = new Map();
    for (const game of games) {
        const checked = game && game.day <= today && game.day > today - windowDays ? replay(game) : null;
        if (checked && !byDay.has(checked.day)) byDay.set(checked.day, checked);
    }
    return [...byDay.values()].sort((a, b) => a.day - b.day);
}

module.exports = { checkRares, replay, bookFor };
