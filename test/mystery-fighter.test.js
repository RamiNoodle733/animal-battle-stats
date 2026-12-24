'use strict';

// Mystery Fighter (/mystery-fighter): who hides, what a fight tells, and what the server pays for.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const plan = require('../data/mystery-fighters.json');
const about = require('../data/animal-clues.json');
const { FOUND, KINDS, TRIES, addDays, clues, hiddenOn, hide, homeOf, kindOf, known, newSave, numberOf, payFor, pointsFor, signs, unhide, weightOf } = require('../astro/src/lib/mystery.mjs');
const { replay } = require('../lib/mystery.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const animal = (s, t, w, gr = 30) => ({ s, t, w, gr });

test('every animal that hides is known, only once, and never two days in a row of the same kind and place', () => {
    assert.equal(new Set(plan.order).size, plan.order.length);
    assert.ok(plan.order.length > 200);
    for (const slug of plan.order) assert.ok(about[slug], slug);
    const type = new Map(require('../animal_stats.json').map((one) => [one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), one.type]));
    for (const [index, slug] of plan.order.entries()) {
        const next = plan.order[(index + 1) % plan.order.length];
        assert.ok(type.has(slug), slug);
        const alike = kindOf({ t: type.get(slug) }) === kindOf({ t: type.get(next) }) && about[slug].in.some((place) => about[next].in.includes(place));
        assert.ok(!alike || index === plan.order.length - 1, `${slug} and then ${next}`);
    }
    for (const [slug, { in: places, eats }] of Object.entries(about)) {
        assert.ok(places.length && new Set(places).size === places.length, slug);
        assert.ok(['animals', 'plants', 'both'].includes(eats), slug);
    }
    // No pigs (HALAL.md), and none of the photos that show another animal (January 6 list).
    for (const slug of ['wild-boar', 'warthog', 'giant-forest-hog', 'great-horned-owl', 'iguana', 'anaconda']) assert.ok(!plan.order.includes(slug), slug);
});

test('a day keeps its animal and the first day is number 1', () => {
    assert.equal(hiddenOn(plan.first - 1, plan), null);
    assert.equal(hiddenOn(plan.first, plan), plan.order[0]);
    assert.equal(hiddenOn(plan.first + plan.order.length, plan), plan.order[0]);
    assert.equal(numberOf(plan.first, plan), 1);
});

test('what a fight tells', () => {
    const facts = { lion: { in: ['africa'], eats: 'animals' }, badger: { in: ['africa', 'asia'], eats: 'animals' }, bear: { in: ['asia', 'europe'], eats: 'both' }, moose: { in: ['europe', 'north america'], eats: 'plants' } };
    const lion = animal('lion', 'Mammal', 190), badger = animal('badger', 'Mammal', 14), bear = animal('bear', 'Mammal', 200), moose = animal('moose', 'Marsupial', 500);
    assert.deepEqual(clues(lion, badger, facts), { weight: 'lighter', kind: 'yes', in: 'part', eats: 'yes' });
    assert.deepEqual(clues(bear, lion, facts), { weight: 'same', kind: 'yes', in: 'no', eats: 'part' });
    assert.deepEqual(clues(moose, lion, facts), { weight: 'lighter', kind: 'yes', in: 'no', eats: 'no' });
    assert.equal(weightOf(lion, moose), 'heavier');
    const told = (...tries) => known(tries.map((one) => ({ animal: one, clues: clues(one, badger, facts) })), facts);
    assert.deepEqual(told(lion).in, { is: null, sure: ['africa'], some: [], not: [] });
    // Asia or Europe, and then the moose rules out Europe.
    assert.deepEqual(told(bear).in, { is: null, sure: [], some: ['asia', 'europe'], not: [] });
    assert.deepEqual(told(bear, moose).in.sure, ['asia']);
    assert.equal(told(moose).eats.is, 'animals');
    assert.deepEqual(told(lion, moose).weight, { over: null, under: 190, about: null });
    assert.equal(KINDS[kindOf(moose)], 'Mammal');
    assert.equal(kindOf(animal('lobster', 'Invertebrate', 1)), 'sea');
    assert.equal(homeOf(animal('orca', 'Mammal', 5000, 3)), 'water');
    assert.equal(homeOf(animal('crocodile', 'Reptile', 400, 23)), 'land');
});

test('nothing that is sent to a friend gives the animal away', () => {
    for (const slug of Object.keys(about)) {
        assert.equal(unhide(hide(slug)), slug);
        assert.ok(!hide(slug).includes(slug.slice(0, 4)), slug);
        assert.match(hide(slug), /^[a-z-]+$/);
    }
    assert.equal(unhide('<script>'), unhide('script'));
    assert.equal(signs({ end: 'loss', clues: { weight: 'heavier', kind: 'yes', in: 'part', eats: 'no' } }), '💀🔼🟩🟨⬛');
    assert.ok(FOUND);
});

test('points, pay and days in a row', () => {
    assert.deepEqual([1, 4, TRIES].map((tries) => pointsFor(tries, true)), [800, 500, 100]);
    assert.equal(pointsFor(TRIES, false), 0);
    assert.deepEqual(payFor(500, 1), { coins: 600, xp: 110, lines: [{ key: 'finish', coins: 100, xp: 60 }, { key: 'found', coins: 500, xp: 50 }] });
    const save = newSave();
    const days = addDays(save, [{ day: 5, tries: ['b', 'c'], found: true }, { day: 4, tries: ['a'], found: true }]);
    assert.deepEqual(days.map(({ day, streak }) => [day, streak]), [[4, 1], [5, 2]]);
    assert.deepEqual([save.last, save.streak, save.played, save.found, save.days], [5, 2, 2, 2, [[4, 1], [5, 2]]]);
    // The same day never pays again.
    assert.equal(addDays(save, [{ day: 5, tries: ['b', 'c'], found: true }]).length, 0);
    assert.equal(days[1].lines.at(-1).key, 'streak');
});

test('the server only takes a game that could have been played', () => {
    const day = plan.first;
    const secret = plan.order[0];
    const others = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const fighters = { land: new Map([secret, ...others].map((slug) => [slug, {}])), water: new Map([['shark', {}]]) };
    const check = (tries, when = day) => replay({ day: when, tries }, fighters);
    assert.deepEqual(check(['a', secret]), { day, tries: ['a', secret], found: true, points: 700 });
    assert.deepEqual(check(others), { day, tries: others, found: false, points: 0 });
    assert.equal(check(['a', 'b']), null); // not finished
    assert.equal(check([secret, 'a']), null); // went on after finding it
    assert.equal(check(['a', 'a', secret]), null); // the same one twice
    assert.equal(check(['shark', secret]), null); // can't fight on land
    assert.equal(check([...others, secret]), null); // a ninth try
    assert.equal(check([secret], day - 1), null); // before the game existed
    for (const bad of [null, 'a', [], [7], [null]]) assert.equal(check(bad), null);
});

test('the page says how it works and shows nothing of today', () => {
    const page = read('astro/src/pages/mystery-fighter.astro');
    const script = read('astro/src/scripts/mystery-fighter.js');
    assert.match(page, /has nothing to do with The New York Times/);
    assert.doesNotMatch(page + script, /console\.log/);
    // Whoever hides is not named before the end, not even for a screen reader.
    assert.match(script, /'\[data-tag="them"\] b'\)\.textContent = '\?\?\?'/);
});
