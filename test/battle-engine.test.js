'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../js/battle-engine');
const roster = require('../animal_stats.json');
const profile = (value) => Object.fromEntries(model.FACTORS.map(({ key }) => [key, value]));

test('model is deterministic, symmetric and does not mutate source data', () => {
    const left = Object.freeze(profile(80));
    const right = Object.freeze(profile(60));
    const result = model.compare(left, right);
    assert.deepEqual(result, model.compare(left, right));
    assert.ok(Math.abs(result.probability + model.compare(right, left).probability - 1) < 1e-12);
    assert.equal(model.compare(left, left).probability, 0.5);
    assert.equal(result.simulations, 0);
    assert.equal(result.modelVersion, model.VERSION);
});

test('unknown facts do not penalize an animal; missing ratings remove the factor for both sides', () => {
    assert.deepEqual(model.compare({ ...profile(50), bite_force_psi: 0 }, profile(50)), model.compare({ ...profile(50), bite_force_psi: 2000 }, profile(50)));
    // Sourced bite force and top speed are display facts: they never move fight chances.
    assert.deepEqual(
        model.compare({ ...profile(50), bite_force_n: 0, speed_mps: 0 }, profile(50)),
        model.compare({ ...profile(50), bite_force_n: 16000, speed_mps: 30 }, profile(50))
    );
    const result = model.compare({ ...profile(50), attack: null }, { ...profile(50), attack: 90 });
    assert.equal(result.probability, 0.5);
    assert.deepEqual(result.missing, ['Attack']);
    assert.ok(Math.abs(result.coverage - 0.60) < 1e-12);
    assert.equal(model.compare({}, {}).probability, null);
    for (const value of [0, null, undefined, '', '100', NaN, Infinity, -1]) assert.equal(model.measurement(value), null);
    assert.equal(model.measurement(0.02), 0.02);
});

test('zero ratings are real values and database special_attack is supported', () => {
    assert.equal(model.compare({ special_attack: 0 }, { special: 100 }).coverage, 0.04);
    assert.equal(model.compare({ special_attack: 0 }, { special: 100 }).probability, 0.01);
    assert.equal(model.compare({ attack: '80' }, { attack: 80 }).probability, null);
    assert.equal(model.compare(profile(100), profile(0)).probability, 0.99);
    assert.equal(model.compare(profile(0), profile(100)).probability, 0.01);
});

test('all roster pairs produce finite bounded outputs and honest low confidence', () => {
    for (const left of roster) for (const right of roster) {
        const result = model.compare(left, right);
        assert.ok(result.probability >= 0.01 && result.probability <= 0.99, `${left.name} / ${right.name}`);
        assert.equal(result.confidence, 'Low');
        // The margin is the stat factors plus the body-size term (these profiles carry no traits).
        assert.ok(Math.abs(result.margin - result.size - result.factors.reduce((sum, factor) => sum + factor.contribution, 0)) < 1e-9);
        assert.ok(Math.abs(result.ratings - result.factors.reduce((sum, factor) => sum + factor.contribution, 0)) < 1e-9);
        assert.equal(result.specialist, 0);
        assert.equal(result.arena, 0);
    }
});

test('increasing a single modeled advantage never lowers its probability', () => {
    for (const { key } of model.FACTORS) {
        const baseline = model.compare(profile(50), profile(50)).probability;
        assert.ok(model.compare({ ...profile(50), [key]: 70 }, profile(50)).probability > baseline);
    }
    assert.throws(() => model.compare(null, {}), /profiles/);
});

test('body size settles big mismatches and stays symmetric', () => {
    const find = (name) => roster.find((animal) => animal.name === name);
    const cat = find('House Cat');
    const dog = find('German Shepherd');
    const statsOnly = (animal) => ({ ...animal, weight_kg: null });
    assert.ok(model.compare(cat, dog).probability < model.compare(statsOnly(cat), statsOnly(dog)).probability);
    assert.ok(Math.abs(model.compare(cat, dog).probability + model.compare(dog, cat).probability - 1) < 1e-12);
    assert.equal(model.compare(statsOnly(cat), dog).size, 0);
});

test('traits are optional, read from the profile and never change it', () => {
    const index = model.traitIndex({
        ground: { Hunter: [3, 1], Prey: [3, 2], Fish: [0, 3], Other: [3, 1] },
        team: ['Hunter'],
        kinds: { snake: ['Prey'] },
        specialists: [{ who: 'Hunter', against: { kind: 'snake' }, points: 12, why: 'A reason long enough to be shown on a page.' }]
    });
    assert.equal(index.traitsFor('Nobody'), null);
    assert.deepEqual(index.compact('Nobody'), {});
    assert.deepEqual({ ...index.traitsFor('Fish') }, { land: 0, water: 3, team: false });
    assert.deepEqual(index.compact('Hunter'), { gr: 31, tm: 1, ed: [[['snake'], 12, 'A reason long enough to be shown on a page.']] });
    assert.deepEqual(index.compact('Prey'), { gr: 32, kd: ['snake'] });
    const fighter = (name) => Object.freeze({ ...profile(50), name, weight_kg: 10, traits: index.traitsFor(name) });
    // The edge: 12 points for the hunter against the kind it hunts, whichever side it is on.
    const hunt = model.compare(fighter('Hunter'), fighter('Prey'));
    assert.equal(hunt.specialist, 12);
    assert.equal(hunt.margin, 12);
    assert.deepEqual(hunt.adjustments, [{ key: 'specialist', side: 'left', points: 12, why: 'A reason long enough to be shown on a page.' }]);
    assert.equal(model.compare(fighter('Prey'), fighter('Hunter')).margin, -12);
    assert.equal(model.compare(fighter('Hunter'), fighter('Other')).margin, 0);
    // An edge can name its prey instead of a kind.
    const byNameEdge = { ...profile(50), name: 'Stalker', traits: { land: 3, water: 1, team: false, edges: [{ vs: ['Other'], points: 7, why: 'x' }] } };
    assert.equal(model.compare(byNameEdge, fighter('Other')).specialist, 7);
    assert.equal(model.compare(byNameEdge, fighter('Prey')).specialist, 0);
    // The arena: off by default, and worth the table's points when picked.
    assert.equal(model.compare(fighter('Fish'), fighter('Other')).margin, 0);
    assert.equal(model.compare(fighter('Fish'), fighter('Other'), { arena: 'land' }).margin, -100);
    assert.equal(model.compare(fighter('Fish'), fighter('Other'), { arena: 'water' }).margin, 15);
    assert.equal(model.compare(fighter('Prey'), fighter('Other'), { arena: 'water' }).margin, 9);
    assert.equal(model.compare(fighter('Other'), fighter('Hunter'), { arena: 'water' }).arena, 0);
    assert.deepEqual(Object.keys(model.ARENAS), ['neutral', 'land', 'water']);
    // Teamwork: only a crowd of loners pays, and never more than LONER_PENALTY.
    assert.equal(model.compareGroups(fighter('Hunter'), fighter('Other'), 4, 1).teamwork, 0);
    assert.equal(model.compareGroups(fighter('Other'), fighter('Hunter'), 4, 1).teamwork, -model.LONER_PENALTY * 0.75);
    assert.equal(model.compareGroups(fighter('Other'), fighter('Prey'), 4, 4).teamwork, 0);
    // A profile without traits works as before.
    assert.equal(model.compare(profile(50), profile(50), { arena: 'water' }).probability, 0.5);
});

test('fights are not left to chance: the favourite wins and 50-50 is a draw', () => {
    assert.equal(model.outcome(0.51), 'left');
    assert.equal(model.outcome(0.49), 'right');
    assert.equal(model.outcome(0.95), 'left');
    assert.equal(model.outcome(0.5), 'draw');
    // shown as 50% either way round: a draw from both sides
    for (const p of [0.4951, 0.5049]) {
        assert.equal(model.outcome(p), 'draw');
        assert.equal(model.outcome(1 - p), 'draw');
    }
    assert.equal(model.outcome(null), 'draw');
    // every pair agrees from both sides
    for (const [left, right] of [[profile(60), profile(40)], [profile(50), profile(50)], [profile(51), profile(50)]]) {
        const there = model.outcome(model.compare(left, right).probability);
        const back = model.outcome(model.compare(right, left).probability);
        assert.equal(there === 'draw' ? 'draw' : there === 'left' ? 'right' : 'left', back);
    }
    assert.equal(model.outcome(model.compare(profile(50), profile(50)).probability), 'draw');
});
