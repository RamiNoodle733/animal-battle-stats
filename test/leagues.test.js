'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { cleanName, sameAs, LeagueError } = require('../lib/leagues');
const { leagueOf, linkPreview, pageFor } = require('../server/player-links');

const root = path.resolve(__dirname, '..');
const rules = import('../astro/src/lib/league.mjs');
const say = (line, values = {}) => line.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

test('a week of the game runs from Monday to Sunday', async () => {
    const { weekOf } = await rules;
    const weekday = (day) => new Date(Date.UTC(2026, 11, 22 + day)).getUTCDay(); // 1 is Monday
    for (let day = 0; day < 60; day += 1) assert.equal(weekOf(day + 1) - weekOf(day), weekday(day + 1) === 1 ? 1 : 0, `day ${day + 1}`);
    assert.equal(weekOf(5), 0); // Sunday, December 27
    assert.equal(weekOf(6), 1); // Monday, December 28
});

// Tuesday (day 7) of the second week.
const ANNA = { id: 'a', name: 'Anna', animal: 'orca', days: [[4, 300, 'xxxxxxx'], [6, 200, 'xxxxxxx'], [7, 410, 'xxxxxxx']], sum: 910, played: 3 };
const BEN = { id: 'b', name: 'Ben', animal: 'goose', days: [[5, 650, 'xxxxxxx'], [6, 500, 'xxxxxxx']], sum: 1150, played: 2 };
const CLEO = { id: 'c', name: 'Cleo', animal: 'koala', days: [[7, 410, 'xxxxxxx']], sum: 410, played: 1 };
const DEE = { id: 'd', name: 'Dee', animal: 'llama', days: [], sum: 0, played: 0 };

test('today, this week and all time each have their own order, and the same score is the same place', async () => {
    const { inView, standings } = await rules;
    const rows = standings([DEE, BEN, CLEO, ANNA], 7);
    const order = (view) => inView(rows, view).map((row) => `${row.place[view] ?? '-'} ${row.name}`);
    assert.deepEqual(order('today'), ['1 Anna', '1 Cleo', '- Ben', '- Dee']); // Anna is ahead this week, Ben hasn't played today
    assert.deepEqual(order('week'), ['1 Anna', '2 Ben', '3 Cleo', '- Dee']);
    assert.deepEqual(order('all'), ['1 Ben', '2 Anna', '3 Cleo', '- Dee']);
    const [anna] = rows.filter(({ name }) => name === 'Anna');
    assert.deepEqual([anna.today, anna.week, anna.on, anna.all, anna.played], [{ score: 410, grades: 'xxxxxxx' }, 610, 0b11, 910, 3]);
    const zero = standings([{ ...DEE, days: [[7, 0, 'xxxxxxx']], played: 1 }], 7)[0];
    assert.deepEqual(zero.place, { today: 1, week: 1, all: 1 }, 'somebody who got nothing did play');
});

test('last week’s best is named once at least two people had points in it', async () => {
    const { winner } = await rules;
    assert.deepEqual(winner([ANNA, BEN, CLEO, DEE], 7), { names: ['Ben'], points: 650 });
    assert.deepEqual(winner([ANNA, { ...BEN, days: [[5, 300]] }], 7), { names: ['Anna', 'Ben'], points: 300 });
    assert.equal(winner([ANNA, CLEO, DEE], 7), null);
    assert.equal(winner([ANNA, BEN], 5), null, 'the game’s first week has none before it');
});

test('what goes to the group chat is today’s table and who it is waiting for', async () => {
    const { standings, tableWords } = await rules;
    const rows = standings([DEE, BEN, CLEO, ANNA], 7);
    assert.equal(tableWords({ name: 'Lunch table', rows }, 7, say), 'Lunch table, day 8\n1. Anna 410\n1. Cleo 410\nStill to play: Ben, Dee');
});

test('a code never spells a word, and the link and the picture know the same ones', async () => {
    const { CODE, LETTERS } = await rules;
    assert.doesNotMatch(LETTERS, /[aeiouyl01]/);
    assert.equal(new Set(LETTERS).size, LETTERS.length);
    for (const letter of 'abcdefghijklmnopqrstuvwxyz0123456789') {
        const code = letter.repeat(7);
        assert.equal(CODE.test(code), LETTERS.includes(letter), letter);
        assert.equal(pageFor(`/league/${code}`), LETTERS.includes(letter) ? '/extreme-diff' : null, letter);
        assert.equal(leagueOf(`/league-card/${code}.jpg`), LETTERS.includes(letter) ? code : null, letter);
    }
    for (const wrong of ['/league/k7m2x9', '/league/k7m2x9pp', '/league/k7m2x9p/x', '/league', '/league-card/k7m2x9p.png']) assert.equal(pageFor(wrong) || leagueOf(wrong), null, wrong);
    assert.equal(pageFor('/league/K7M2X9P'), '/extreme-diff', 'typed off a whiteboard');
});

test('a league’s link says nothing that somebody typed, and shows today’s table', () => {
    const head = ['title', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt'];
    const page = `<html><head><title>x</title><meta name="description" content="x">${head.slice(1).map((name) => `<meta ${name.startsWith('og') ? 'property' : 'name'}="${name}" content="x">`).join('')}</head></html>`;
    const preview = (query) => linkPreview(page, '/league/K7m2x9p', new URLSearchParams(query));
    const html = preview('d=5&n=3');
    assert.match(html, /Can you beat us\?/);
    assert.ok(html.includes('https://animalbattlestats.com/league/k7m2x9p"'));
    assert.match(html, /league-card\/k7m2x9p\.jpg\?d=5&(?:amp;)?n=3/);
    assert.ok(preview('d="><script>').includes('/league-card/k7m2x9p.jpg"'));
});

test('names are short, are names, and follow the rules every public name follows', () => {
    for (const [typed, kept] of [['  Sam ', 'Sam'], ['Big   Sam', 'Big Sam'], ['Zoë', 'Zoë'], ['Миша', 'Миша'], ['ゆき', 'ゆき'], ['Sam 2', 'Sam 2'], ['J.J.', 'J.J.']]) assert.equal(cleanName(typed, 20), kept);
    for (const wrong of ['', '   ', '...', 'x'.repeat(21), 'www.spam.com', 'go to spam.gg', 'https://x', 'fuck you', null, undefined]) {
        assert.throws(() => cleanName(wrong, 20), (error) => error instanceof LeagueError && error.why === 'name' && error.status === 400, String(wrong));
    }
    assert.equal(sameAs('Big Sam'), sameAs('bigSAM'));
    assert.notEqual(sameAs('Sam'), sameAs('Sam 2'));
});

test('everyone who can stand beside a name has a photo', async () => {
    const { FACES } = await rules;
    assert.equal(new Set(FACES).size, FACES.length);
    for (const slug of FACES) {
        assert.ok(fs.existsSync(path.join(root, 'images', 'animals', `${slug}.png`)), slug);
    }
});
