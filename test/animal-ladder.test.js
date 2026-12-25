'use strict';

// The Animal Ladder's rules and pay: every step has to win, nobody climbs twice, and a day pays for its best ladder only.
const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics');
const traits = require('../lib/battle-traits');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../astro/src/lib/ladder.mjs');
const { groupOf } = require('../lib/battle-traits');

const list = require('../data/ladder-animals.json');
const roster = rankAnimals(require('../animal_stats.json'));
const model = (animal) => ({ ...animal, special: animal.special ?? animal.special_attack, traits: traits.traitsFor(animal.name) });
const lite = (slug) => ({ s: slug });
const models = new Map(roster.filter(({ slug }) => list.includes(slug)).map((animal) => [animal.slug, model(animal)]));

test('a ladder holds when every animal beats the one before it, and breaks at any other step', () => {
    const { heightOf, START } = rules;
    assert.equal(START, 'ladybug');
    assert.equal(heightOf(engine, models, ['hornet', 'rabbit', 'house-cat', 'raccoon', 'gray-wolf', 'grizzly-bear', 'african-elephant']), 7);
    assert.equal(heightOf(engine, models, ['gray-wolf', 'house-cat']), null, 'a cat doesn’t beat a wolf');
    assert.equal(heightOf(engine, models, ['hornet', 'hornet']), null, 'twice');
    assert.equal(heightOf(engine, models, ['ladybug']), null, 'the first one again');
    assert.equal(heightOf(engine, models, ['unicorn']), null, 'nobody we have');
    assert.equal(heightOf(engine, models, ['megalodon']), null, 'only a drawing of it');
    assert.equal(heightOf(engine, models, ['wild-boar']), null, 'no pigs');
    assert.equal(heightOf(engine, models, ['polar-bear', 'hippopotamus'], 'gray-wolf'), 2, 'from another animal');
});

test('it goes from the ladybug to the elephant, and there is always somebody to name before that', () => {
    const { above, canClimb } = rules;
    const climbers = list.filter((slug) => canClimb(lite(slug)));
    assert.deepEqual(climbers, list, 'data/ladder-animals.json holds exactly who can climb');
    const open = new Map(climbers.map((slug) => [slug, above(engine, models, slug).length]));
    assert.deepEqual(climbers.filter((slug) => !open.get(slug)), ['african-elephant']);
    assert.ok(open.get('ladybug') > 250);
});

test('the day’s best ladder pays for up to thirty animals, and everybody new pays once', () => {
    const { FIRST, PAY, newSave, payOut } = rules;
    const ladder = (...chain) => ({ start: 'ladybug', chain });
    const one = payOut([ladder('hornet', 'house-cat', 'gray-wolf')], newSave(), list, 5);
    assert.deepEqual([one.animals, one.fresh, one.coins, one.xp], [3, 3, 3 * PAY.coins + 3 * FIRST.coins, 3 * PAY.xp + 3 * FIRST.xp]);
    assert.deepEqual([one.save.day, one.save.height, one.save.best], [5, 3, 3]);
    assert.equal(payOut([ladder('hornet', 'house-cat', 'gray-wolf')], one.save, list, 5).more, false, 'the same one again');
    const two = payOut([ladder('rabbit', 'gorilla')], one.save, list, 5);
    assert.deepEqual([two.animals, two.fresh, two.save.height, two.save.best], [0, 2, 3, 3], 'lower, but with two new ones');
    const three = payOut([ladder('hornet', 'rabbit', 'house-cat', 'gorilla')], two.save, list, 5);
    assert.deepEqual([three.animals, three.fresh, three.save.height], [1, 0, 4], 'one higher');
    const next = payOut([ladder('hornet')], three.save, list, 6);
    assert.deepEqual([next.animals, next.save.day, next.save.height, next.save.best], [1, 6, 1, 4], 'another day');
    assert.equal(payOut([{ start: 'gray-wolf', chain: ['gorilla', 'polar-bear'] }], newSave(), list, 5).save.best, 0, 'the best one starts at the ladybug');
    assert.equal(payOut([ladder(...list.slice(0, 50))], newSave(), list, 5).animals, PAY.most);
    const many = payOut([ladder('hornet', 'house-cat'), ladder('hornet', 'rabbit', 'gorilla')], newSave(), list, 5);
    assert.deepEqual([many.animals, many.fresh], [3, 4], 'a guest’s ladders, all at once');
});

test('what a step is called, and who somebody has climbed with', () => {
    const { meetFirst, seenOf, stepName, together, pack, unpack } = rules;
    assert.deepEqual([0, 5, 20, 60, 200].map(stepName), ['perfect', 'small', '', 'big', 'huge']);
    const { seen, fresh } = meetFirst('0', ['gorilla', 'hornet', 'gorilla', 'nobody'], list);
    assert.deepEqual(fresh, ['gorilla', 'hornet']);
    assert.deepEqual(seenOf(seen, list), ['gorilla', 'hornet']);
    assert.deepEqual(meetFirst(seen, ['hornet', 'rabbit'], list).fresh, ['rabbit']);
    assert.deepEqual(seenOf(together(seen, meetFirst('0', ['zebra'], list).seen), list), ['gorilla', 'hornet', 'zebra']);
    assert.deepEqual(seenOf('nonsense', list), []);
    const chain = ['hornet', 'zebra', list[0], list.at(-1)];
    assert.deepEqual(unpack(pack(chain, list), list), chain);
    assert.deepEqual(unpack('x', list), []);
});

test('a hint is always an animal that gets past, the closest well known one', () => {
    const { helper, beats } = rules;
    const known = new Set(require('../data/known-animals.json').filter((slug) => models.has(slug)));
    for (const last of ['ladybug', 'house-cat', 'gray-wolf', 'polar-bear', 'asian-elephant']) {
        const slug = helper(engine, models, last, [], known);
        assert.ok(beats(engine, models, slug, last), `${slug} against ${last}`);
    }
    assert.equal(helper(engine, models, 'african-elephant', [], known), null);
});

test('words that everybody types: a dog is one of ours, a mouse isn’t yet', () => {
    const { kindOf, notYet } = rules;
    assert.equal(kindOf('dog').word, 'dog');
    assert.equal(kindOf('Dogs').word, 'dog');
    for (const kind of ['dog', 'bird', 'snake', 'lizard', 'monkey', 'deer', 'antelope', 'parrot', 'beetle', 'ant', 'ape']) for (const slug of kindOf(kind).slugs) assert.ok(models.has(slug), slug);
    assert.equal(kindOf('gorilla'), null);
    assert.equal(notYet('mouse'), 'mouse');
    assert.equal(notYet('chickens'), 'chicken');
    assert.equal(notYet('gorilla'), null);
    const names = new Set(roster.map(({ name }) => name.toLowerCase()));
    for (const word of ['mouse', 'chicken', 'duck', 'snail', 'cow', 'toad']) assert.ok(!names.has(word), `${word} is here now: take it out of NOT_YET`);
});

test('the server climbs every ladder again before it pays', { skip: !fs.existsSync(path.join(__dirname, '..', 'dist', 'data', 'animals-lite.json')) }, async () => {
    const { checkLadders } = require('../lib/ladder');
    const good = { start: 'ladybug', chain: ['hornet', 'house-cat', 'gray-wolf'] };
    assert.deepEqual(await checkLadders({ ladders: [good, { start: 'ladybug', chain: ['gray-wolf', 'house-cat'] }, { chain: ['orca'] }, null, { start: 'ladybug', chain: [] }] }), [good]);
    assert.deepEqual(await checkLadders({}), []);
    assert.deepEqual(await checkLadders({ ladders: 'all of them' }), []);
});
