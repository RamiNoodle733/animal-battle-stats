'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { showcase } = require('../lib/player-profile');
const { addGames, newSave } = require('../lib/extreme-pay.mjs');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { weeksOf } = require('../astro/src/lib/extreme-diff-calendar.mjs');

const noon = (day) => dayStart(day) + 12 * 3600000;
const GOOD = ['extreme', 'high', 'mid', 'extreme', 'mid', 'high', 'mid'];
const PICKS = ['goose', 'lion', 'orca', 'wolf', 'bison', 'tuna', 'gorilla'];

// Someone's save after playing these days: [day, score, picks].
function played(games) {
    const extreme = newSave();
    for (const [day, score = 450, picks = PICKS] of games) {
        addGames(extreme, [{ day, score, grades: GOOD, picks }], day);
        extreme.game = { day, picks, score };
    }
    return { extreme };
}

test('a profile shows the scores and how each fight went', () => {
    const { extreme, titles, collection } = showcase(played([[0, 480], [1, 530]]), { now: noon(1) });
    assert.deepEqual(extreme, {
        day: 1, streak: 2, saving: false, best: 2, played: 2, top: 530, average: 505,
        days: [[0, 480, 'ehmemhm'], [1, 530, 'ehmemhm']]
    });
    assert.deepEqual(titles.map((title) => title.name), ['Certified Powerscaler', 'Day One']);
    assert.ok(titles.every((title) => title.desc));
    assert.equal(collection.count, 0);
});

test('today’s animals never show to anyone else', () => {
    const eco = played([[0], [1], [2, 450, ['goose', 'lion', 'SECRET', 'wolf', 'bison', 'tuna', 'gorilla']]]);
    const seen = showcase(eco, { now: noon(2) });
    assert.doesNotMatch(JSON.stringify(seen), /SECRET/);
    assert.ok(seen.mains.every((main) => main.count === 2), 'today’s wins are not counted yet');
    assert.equal(showcase(eco, { own: true, now: noon(2) }).mains[0].count, 3);
    // The day after, those fights are over.
    assert.equal(showcase(eco, { now: noon(3) }).mains[0].count, 3);
    // One win is luck, not a main.
    assert.deepEqual(showcase(played([[0]]), { own: true, now: noon(0) }).mains, []);
});

test('someone who never played gets an empty profile, and one title to go for', () => {
    for (const eco of [undefined, null, {}, { login: { run: 'x' } }]) {
        const { extreme, mains, titles, nextTitle } = showcase(eco, { own: true, now: noon(3) });
        assert.deepEqual(extreme, { day: 3, streak: 0, saving: false, best: 0, played: 0, top: 0, average: 0, days: [] });
        assert.deepEqual([mains, titles], [[], []]);
        assert.equal(nextTitle.name, 'Day One');
    }
    // Day One can only be earned in the first week.
    assert.equal(showcase({}, { own: true, now: noon(7) }).nextTitle.name, 'Locked In');
    assert.equal(showcase({}, { now: noon(7) }).nextTitle, undefined, 'only the owner sees what is next');
});

test('the next title is the one they are closest to', () => {
    const near = showcase(played([[0, 480]]), { own: true, now: noon(0) }).nextTitle;
    assert.deepEqual([near.name, near.have, near.need], ['Certified Powerscaler', 480, 520]);
});

const states = (rows) => rows.map((row) => row.map(({ state }) => state[0]).join(''));
const run = (rows) => rows.map((row) => row.map(({ run: on, link }) => (link ? '=' : on ? '-' : '.')).join(''));
const calendar = (days, today) => {
    const { extreme } = showcase(played(days.map((day) => [day])), { now: noon(today) });
    return weeksOf(extreme.days, today, extreme.streak);
};

test('the calendar shows the week they are in, with today still open', () => {
    assert.deepEqual(states(weeksOf([], 3)), ['ccctccc']);
    // Their first day was Day 2, so Day 1 is not a miss.
    assert.deepEqual(states(calendar([1, 2], 3)), ['cpptccc']);
    assert.deepEqual(run(calendar([1, 2], 3)), ['.=-....']);
    assert.deepEqual(states(calendar([1, 2, 3], 3)), ['cpppccc']);
});

test('a missed day ends the chain, unless the shield saved it', () => {
    // Day 4 is missed and saved. The chain runs across it.
    assert.deepEqual(states(calendar([1, 2, 4, 5], 5)), ['cppsppc']);
    assert.deepEqual(run(calendar([1, 2, 4, 5], 5)), ['.====-.']);
    // Two in a row is over.
    assert.deepEqual(states(calendar([0, 1, 4], 4)), ['ppmmpcc']);
    assert.deepEqual(run(calendar([0, 1, 4], 4)), ['....-..']);
    // Yesterday missed, and playing today would still save it.
    assert.deepEqual(states(calendar([1, 2], 4)), ['cppstcc']);
    assert.deepEqual(run(calendar([1, 2], 4)), ['.==-...']);
    // The streak ran out: nothing is lit.
    assert.deepEqual(run(calendar([1, 2], 6)), ['.......']);
});

test('the calendar keeps the last five weeks', () => {
    const days = Array.from({ length: 50 }, (_, day) => day);
    const rows = calendar(days, 49);
    assert.equal(rows.length, 5);
    assert.deepEqual([rows[0][0].day, rows[4][0].day, rows[4][0].state], [21, 49, 'played']);
    assert.equal(rows[0][0].link, true);
    // Someone who started this week sees one row, not four empty ones.
    assert.equal(calendar([48, 49], 49).length, 2);
});
