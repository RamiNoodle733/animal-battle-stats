'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fight, fullHealth, shown, startHealth, closePairs, otherPairs, bestBuys, photoNote,
    resultWords, tierFor, standing, firstPair, gameRanking, gameQuestions, animalWords } = require('../astro/src/lib/game-fight.mjs');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');

const one = { name: 'One', slug: 'one', health: 20, damage: 4, bites: 1, speed: 5, stamina: 3 };
const two = { name: 'Two', slug: 'two', health: 12, damage: 2, bites: 2, speed: 8, stamina: 6 };
const three = { name: 'Three', slug: 'three', health: 2, damage: 1, bites: 1 };

test('the first bites land at zero and both last bites count, in either order', () => {
    const result = fight(one, two);
    assert.equal(result.time, 2);
    assert.deepEqual(result.sides.map(s => [s.needed, s.hits.length, s.left]), [[3, 3, 10], [10, 5, 0]]);
    assert.deepEqual(result.sides[0].hits, [{ at: 0, left: 8 }, { at: 1, left: 4 }, { at: 2, left: 0 }]);
    assert.equal(result.winner.animal, one);
    const reverse = fight(two, one);
    assert.deepEqual(reverse.sides, result.sides.slice().reverse());
    assert.deepEqual(reverse.winner, result.winner);
    assert.equal(fight(three, one).time, 0);
    assert.equal(fight(three, one).winner.left, 19);
    assert.equal(fight(one, one).winner, null);
    assert.equal(fight(three, { ...three, damage: 2, health: 1 }).winner, null);
});

test('armor is spent first and exact decimal bites stay on the right side of the boundary', () => {
    const armored = { ...one, armor: .1 };
    assert.equal(fullHealth(armored), 22);
    assert.equal(fight(armored, two).winner.left, 12);
    assert.equal(fight(armored, two).sides[1].needed, 11);
    const a = { ...one, health: 11, damage: 3, bites: .6 };
    const b = { ...two, health: 9, damage: 5, bites: .3 };
    assert.equal(fight(a, b).winner.left, 1);
    assert.equal(fight({ ...a, health: 10 }, b).winner, null);
    const decimal = { ...one, health: .14, damage: .01, bites: .7 };
    const result = fight(decimal, decimal);
    assert.equal(result.sides[0].needed, 14);
    assert.equal(result.sides[0].hits.length, 14);
    assert.equal(result.winner, null);
});

test('tiers include each boundary with half a win per draw, wins then health times damage a second set order', () => {
    for (const [min, tier, below] of [[85, 'S', 'A'], [70, 'A', 'B'], [50, 'B', 'C'], [30, 'C', 'D'], [12, 'D', 'F']]) {
        assert.equal(tierFor(min - 1, 2, 100), tier);
        assert.equal(tierFor(min - 1, 1, 100), below);
    }
    const twin = { ...one, slug: 'twin', name: 'Twin', bites: 1.01, health: 19 };
    const list = standing([three, two, twin, one]);
    assert.deepEqual(list.map(a => [a.name, a.wins]), [['Twin', 3], ['One', 2], ['Two', 1], ['Three', 0]]);
    const tied = standing([one, { ...twin, bites: 1, health: 19, damage: 4.5 }, three]);
    assert.equal(tied[0].name, 'Twin');
    assert.deepEqual(tied[0].ties, [{ name: 'One', slug: 'one' }]);
    assert.deepEqual(tied[0].beats, [{ name: 'Three', slug: 'three' }]);
    assert.equal(tied[0].draws, 1);
    assert.equal(tied[2].losses, 2);
    assert.equal(tied[2].losesTo.length, 2);
});

test('a partial roster keeps the real board and a complete one starts with the latest addition and bear', () => {
    const roster = [{ slug: 'one', name: 'One', class: 'Real class' }, { slug: 'two', name: 'Two', stamina: 80 }];
    assert.equal(gameRanking(roster), null);
    for (const bites of [0, -1, NaN, undefined]) {
        assert.equal(gameRanking(roster, { animals: { one, two: { ...two, bites } } }), null);
    }
    assert.equal(gameRanking(roster, { animals: { one } }), null);
    const ranked = gameRanking(roster, { animals: { one, two } });
    assert.equal(ranked[0].class, undefined);
    const partial = gameRanking(roster, { animals: { one, two: { health: 12, damage: 2, bites: 2 } } });
    assert.doesNotMatch(animalWords(partial[1]), /stamina|class/);
    assert.deepEqual(firstPair(ranked, ['two']), ranked);
    const bear = { ...three, slug: 'polar-bear' };
    assert.deepEqual(firstPair([...ranked, bear], ['one', 'two']), [ranked[1], bear]);
});

test('results, animal facts and questions come from the same fights and cards', () => {
    assert.deepEqual(resultWords(fight(one, two), 'Test'), {
        title: 'One wins with 10 health left',
        detail: 'It needs 3 bites, 2 seconds. The Two would need 10 bites.',
        share: 'One beats Two in Test with 10 health left. Can your animal beat it?'
    });
    assert.match(resultWords(fight(one, one), 'Test').title, /draw/);
    const ranked = standing([{ ...one, slug: 'polar-bear', class: 'Small', ability: 'Rush', does: 'runs', effect: 'bleeding' },
        { ...two, slug: 'elephant-seal' }, three]);
    assert.match(animalWords(ranked[0]), /4 damage a second.*Small.*Rush: it runs\. Its bite causes bleeding\./);
    assert.doesNotMatch(animalWords(ranked[2]), /undefined|ability|class/);
    assert.deepEqual(bestBuys(ranked), []);
});

const cards = numbers.feral;
const feral = games.find(g => g.code === 'feral');
const roster = feral.animals.map(slug => ({ slug, name: 'Real name' }));
const ranked = gameRanking(roster, cards);
const animal = slug => ranked.find(a => a.slug === slug);

test('only the first attack is stronger, scavenging and rage start strictly below the cutoffs', () => {
    const predator = { ...one, ...cards.classes.Predator };
    assert.deepEqual(fight(predator, two).sides[0].hits.map(h => h.left), [6, 2, 0]);
    const scavenger = { ...one, damage: 10, ...cards.classes.Scavenger };
    const target = { ...one, health: 100, damage: 1 };
    assert.deepEqual(fight(scavenger, target).sides[0].hits.slice(-3).map(h => h.left), [20, 10, 0]);
    assert.deepEqual(fight(scavenger, { ...target, health: 99 }).sides[0].hits.slice(-3).map(h => h.left), [19, 7, 0]);
    const hurt = { ...one, health: 100, damage: 1, rage: animal('honey-badger').rage };
    const hits = fight(hurt, { ...target, damage: 10 }).sides[0].hits;
    assert.equal(hits[7].at, 7);
    assert.ok(Math.abs(hits[8].at - 7 - 1 / 1.5) < 1e-6);
    const seal = animal('elephant-seal');
    assert.equal(startHealth(seal), '600 + 60 armor');
    assert.equal(fullHealth(seal), 660);
    assert.equal(startHealth(animal('polar-bear')), '440');
    assert.equal(shown(.1), 1);
});

test('all FERAL fights are symmetric, including simultaneous last hits', () => {
    for (const [i, a] of ranked.entries()) for (const b of ranked.slice(i + 1)) {
        const forward = fight(a, b), reverse = fight(b, a);
        assert.deepEqual(reverse.sides, forward.sides.slice().reverse());
        assert.equal(reverse.winner?.animal, forward.winner?.animal);
        assert.equal(reverse.time, forward.time);
    }
    for (const [a, b, left] of [['polar-bear', 'siberian-tiger', 61], ['elephant-seal', 'polar-bear', 188],
        ['siberian-tiger', 'african-lion', 40]]) {
        const { winner } = fight(animal(a), animal(b));
        assert.equal(winner.animal.slug, a);
        assert.equal(shown(winner.left), left);
    }
    for (const [a, b] of [['vulture', 'harpy-eagle'], ['grizzly-bear', 'saltwater-crocodile']]) {
        const { winner, sides, time } = fight(animal(a), animal(b));
        assert.equal(winner, null);
        for (const side of sides) assert.deepEqual(side.hits.at(-1), { at: time, left: 0 });
    }
});

test('the top ten, all Amber upgrades, and the pool of close fights', () => {
    assert.deepEqual(ranked.slice(0, 10).map(a => [a.name, a.wins]), [
        ['Asian Elephant', 32], ['Elephant Seal', 31], ['White Rhino', 30], ['Hippopotamus', 29], ['Polar Bear', 28],
        ['Saltwater Crocodile', 26], ['Grizzly Bear', 26], ['Siberian Tiger', 25], ['African Lion', 24], ['American Bison', 23]
    ]);
    assert.deepEqual(bestBuys(ranked).map(a => [a.price, a.name, a.wins]), [
        [0, 'Gray Wolf', 13], [3000, 'Cougar', 17], [4000, 'Alligator Snapping Turtle', 20],
        [7000, 'Orangutan', 21], [8000, 'American Bison', 23], [14000, 'Hippopotamus', 29],
        [15000, 'White Rhino', 30], [21000, 'Elephant Seal', 31], [25000, 'Asian Elephant', 32]
    ]);
    const pairs = closePairs(ranked);
    assert.ok(pairs.length > 1);
    for (const [a, b] of pairs) {
        assert.ok(a !== b && [a, b].every(slug => ranked.slice(0, 25).includes(animal(slug))));
        const { winner } = fight(animal(a), animal(b));
        assert.ok(winner && winner.left < fullHealth(winner.animal) * .15);
        assert.deepEqual(otherPairs(pairs, a, b), otherPairs(pairs, b, a));
        assert.equal(otherPairs(pairs, b, a).length, pairs.length - 1);
    }
});

test('FERAL facts and questions use the same numbers, class rules and names as the table', () => {
    const questions = gameQuestions({ ...feral, animals: roster }, ranked, 'December 28, 2026', cards);
    assert.equal(questions.length, 22);
    for (const { q, a } of questions) {
        assert.match(a, /\d/, q);
        assert.doesNotMatch(q + ' ' + a, /\b(odds|bets?|betting|luck|lucky|prizes?|chances?|undefined|NaN)\b|[—–]/i);
    }
    const answer = prefix => questions.find(({ q }) => q.startsWith(prefix)).a;
    assert.match(answer('What is the best'), /Asian Elephant.*all 32.*980 health, 34 damage and 0.6 bites a second.*31 wins.*30/);
    assert.match(answer('What should'), /Gray Wolf.*13 wins.*Cougar.*3,000.*17 wins.*American Bison.*8,000.*23 wins.*Hippopotamus.*14,000.*29 wins/);
    assert.doesNotMatch(answer('What should'), /Orangutan|Rhino|Elephant/);
    assert.match(answer('Tiger or'), /Polar Bear, with 61 health left.*440 health and 27.*Siberian Tiger.*350 and 23/);
    assert.match(answer('Is the polar'), /number 5 of 33.*28 animals.*Hippopotamus.*21,000 Amber/);
    assert.equal(answer('What is the fastest'), 'The Cheetah and the Peregrine Falcon share first place at speed 60.');
    assert.match(answer('What does the C'), /600.*390.*200.*90/);
    assert.match(answer('What do the classes'), /50%.*10%.*20%.*20%.*5 seconds.*twice as fast/);
    assert.match(answer('Where do'), /Combat.*December 28, 2026.*460.*440.*Elasmonian Games/);
    assert.match(answer('What isn’t'), /46 health.*160/);
    for (const a of ranked) assert.ok(answer('What animals').includes(a.name));
    assert.match(animalWords(animal('polar-bear'), cards.currency), /21.6 damage a second.*50%.*Polar Pound: it tackles.*bleeding.*992 pounds.*Tundra.*21,000 Amber/);
    assert.match(animalWords(animal('honey-badger'), cards.currency), /20% more damage.*Under 30% health it bites 50% faster/);
    assert.match(animalWords(animal('gray-wolf'), cards.currency), /all regions. Everybody starts with it/);
    assert.equal(photoNote(ranked), 'For the White-Tailed Deer and the Giant Salamander we show a red deer and a hellbender.');
});

test('each populated game has a real date and a complete roster of plausible cards', () => {
    for (const [code, { read, animals }] of Object.entries(numbers)) {
        if (code === 'about') continue;
        const game = games.find(item => item.code === code);
        assert.ok(game, code);
        if (!Object.keys(animals).length && !read) continue;
        assert.match(read, /^\d{4}-\d\d-\d\d$/);
        assert.equal(new Date(read).toISOString().slice(0, 10), read);
        assert.deepEqual(Object.keys(animals).sort(), game.animals.slice().sort());
        for (const [slug, card] of Object.entries(animals)) {
            for (const [key, max] of Object.entries({ health: 100000, damage: 10000, bites: 100, speed: 1000, stamina: 10000 })) {
                assert.ok(Number.isFinite(card[key]) && card[key] > 0 && card[key] <= max, code + '/' + slug + ' ' + key);
            }
            if (card.armor != null) assert.ok(Number.isFinite(card.armor) && card.armor >= 0 && card.armor <= 1, slug);
            for (const key of ['class', 'ability', 'does', 'effect']) if (key in card) assert.equal(typeof card[key], 'string', slug);
        }
    }
});
