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
    assert.ok(Math.abs(result.coverage - 0.72) < 1e-12);
    assert.equal(model.compare({}, {}).probability, null);
    for (const value of [0, null, undefined, '', '100', NaN, Infinity, -1]) assert.equal(model.measurement(value), null);
    assert.equal(model.measurement(0.02), 0.02);
});

test('zero ratings are real values and database special_attack is supported', () => {
    assert.equal(model.compare({ special_attack: 0 }, { special: 100 }).coverage, 0.1);
    assert.equal(model.compare({ special_attack: 0 }, { special: 100 }).probability, 0.05);
    assert.equal(model.compare({ attack: '80' }, { attack: 80 }).probability, null);
    assert.equal(model.compare(profile(100), profile(0)).probability, 0.95);
    assert.equal(model.compare(profile(0), profile(100)).probability, 0.05);
});

test('all roster pairs produce finite bounded outputs and honest low confidence', () => {
    for (const left of roster) for (const right of roster) {
        const result = model.compare(left, right);
        assert.ok(result.probability >= 0.05 && result.probability <= 0.95, `${left.name} / ${right.name}`);
        assert.equal(result.confidence, 'Low');
        // The margin is the stat factors plus the body-size term.
        assert.ok(Math.abs(result.margin - result.size - result.factors.reduce((sum, factor) => sum + factor.contribution, 0)) < 1e-9);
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
