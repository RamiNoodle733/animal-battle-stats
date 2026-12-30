'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics.js');
const { pairs } = require('../data/matchup-pages-frozen.json');
const { howMany, LIMIT } = require('../astro/src/lib/how-many.mjs');
const { question, resultText } = require('../astro/src/lib/how-many-words.mjs');
const { ABROAD, FIGHTS } = require('../astro/src/lib/fights-abroad.mjs');

const traits = engine.traitIndex(require('../data/battle-traits.json'));
const animals = new Map(rankAnimals(require('../animal_stats.json')).map(a =>
    [a.slug, { ...a, special: a.special ?? a.special_attack, traits: traits.traitsFor(a.name) }]));
const play = (a, b, arena) => howMany(animals.get(a), animals.get(b), arena);

test('binary search matches counting one at a time for 40 real pairs in all three arenas', () => {
    const sample = [...FIGHTS, ['monarch-butterfly', 'goblin-shark'], ['python', 'reticulated-python'],
        ['hyena', 'gray-wolf'], ...pairs.filter(pair => pair.every(slug => animals.has(slug))).slice(0, 19)];
    assert.equal(new Set(sample.map(pair => pair.join('/'))).size, 40);
    for (const [x, y] of sample) for (const arena of ['neutral', 'land', 'water']) {
        const a = animals.get(x), b = animals.get(y);
        const compare = (na, nb) => engine.compareGroups(a, b, na, nb, { arena });
        const first = compare(1, 1).probability <= .5;
        const game = howMany(a, b, arena);
        assert.equal(game.weak.slug, first ? x : y);
        let expected = null;
        for (let n = 1; n <= 1000; n++) {
            const score = first ? compare(n, 1) : compare(1, n);
            if (engine.outcome(score.probability) !== (first ? 'left' : 'right')) continue;
            expected = n;
            break;
        }
        assert.equal(game.need, expected, [x, y, arena].join(' '));
    }
});

test('an exact tie keeps the first side, a rounded tie is not a victory, and the cap is inclusive', () => {
    const tie = play('python', 'reticulated-python');
    assert.equal(tie.first, true);
    assert.deepEqual([tie.percent(1), tie.need, tie.percent(2)], [50, 2, 69]);
    assert.equal(play('reticulated-python', 'python').first, true);
    const close = play('african-lion', 'african-elephant');
    assert.deepEqual([close.percent(45), close.need, close.percent(46)], [50, 46, 51]);
    const impossible = play('monarch-butterfly', 'goblin-shark');
    assert.equal(LIMIT, 1000);
    assert.equal(impossible.need, null);
    assert.ok(impossible.percent(LIMIT) <= 50);
    assert.equal(question(impossible).answer, 'Not even 1,000 of them.');
});

test('the result and the folded answer agree with the big fight whichever side has the crowd', () => {
    for (const pair of [['hyena', 'gray-wolf'], ['gray-wolf', 'hyena']]) {
        const game = play(...pair);
        const { heading, answer } = question(game);
        assert.equal(heading, 'How many gray wolves beat one hyena?');
        assert.equal(answer, 'It takes 2 gray wolves to beat one hyena in our battle calc.');
        const text = n => resultText('en', game.weak.name, n, game.percent(n), game.need).join(' ').trim();
        assert.equal(text(1), '1 gray wolf wins 26 times out of 100. Not enough.');
        assert.equal(text(2), '2 gray wolves win 53 times out of 100. Just enough.');
        assert.equal(text(6), "6 gray wolves: that's 4 more than it takes.");
    }
});

test('every translated fight has working labels, a question, an answer and all three results', () => {
    assert.equal(Object.keys(ABROAD).length, 8);
    for (const [code, language] of Object.entries(ABROAD)) for (const pair of FIGHTS) {
        const game = play(...pair);
        const { buttons, heading, answer } = question(game, code, language);
        const name = language.animals[game.weak.slug].name;
        assert.equal(buttons.length, 6);
        assert.ok(answer.includes(String(game.need)));
        for (const line of [heading, answer, ...buttons]) assert.ok(line && !/undefined|—/.test(line));
        for (const n of [1, game.need, game.need + 1]) {
            const text = resultText(code, name, n, game.percent(n), game.need).join(' ');
            assert.ok(text.includes(name) && !/undefined|—/.test(text), text);
        }
    }
});
