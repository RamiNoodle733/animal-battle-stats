'use strict';

// Fact corrections (data/fact-corrections.json, lib/fact-corrections.js): the
// facts no research report covers, corrected against published sources in the
// December 2026 fact check. The research import applies them on every build.

const test = require('node:test');
const assert = require('node:assert/strict');

const { applyFactCorrection, applyFactCorrections, correctionProblems } = require('../lib/fact-corrections');
const corrections = require('../data/fact-corrections.json');
const statCorrections = require('../data/stat-corrections.json');
const roster = require('../animal_stats.json');

const byName = new Map(roster.map((animal) => [animal.name, animal]));

test('a correction replaces a label, a list and a nested note, and leaves the rest alone', () => {
    const record = {
        name: 'Test Owl', isNocturnal: false, diet: ['Varied'], habitat: 'Varied',
        battle_profile: { primary_environment: 'Varied', strengths: ['silent flight'] }
    };
    const fixed = applyFactCorrection(record, [
        { field: 'isNocturnal', from: false, set: true },
        { field: 'diet', from: ['Varied'], set: ['mice', 'voles'] },
        { field: 'battle_profile.primary_environment', from: 'Varied', set: 'Grasslands' }
    ]);
    assert.equal(fixed.isNocturnal, true);
    assert.deepEqual(fixed.diet, ['mice', 'voles']);
    assert.deepEqual(fixed.battle_profile, { primary_environment: 'Grasslands', strengths: ['silent flight'] });
    assert.equal(fixed.habitat, 'Varied');
    // The record handed in is not changed.
    assert.equal(record.isNocturnal, false);
    assert.deepEqual(record.diet, ['Varied']);
    assert.equal(record.battle_profile.primary_environment, 'Varied');
});

test('a correction that is already in the data changes nothing', () => {
    const record = { name: 'Test Owl', isNocturnal: true, diet: ['mice', 'voles'] };
    const again = applyFactCorrection(record, [
        { field: 'isNocturnal', from: false, set: true },
        { field: 'diet', from: ['Varied'], set: ['mice', 'voles'] }
    ]);
    assert.equal(again, record);
    assert.equal(applyFactCorrection(record, undefined), record);
});

test('a correction stops when the data underneath is neither the old value nor the new one', () => {
    const record = { name: 'Test Owl', habitat: 'Barns', battle_profile: {} };
    assert.throws(
        () => applyFactCorrection(record, [{ field: 'habitat', from: 'Varied', set: 'Open grassland' }]),
        /Test Owl: habitat is "Barns", but the correction expects "Varied"/
    );
    assert.throws(
        () => applyFactCorrection(record, [{ field: 'battle_profile.primary_environment', from: 'Varied', set: 'Grasslands' }]),
        /battle_profile\.primary_environment is undefined/
    );
});

test('a correction for an animal that is not in the roster is refused', () => {
    assert.throws(
        () => applyFactCorrections([{ name: 'Test Owl' }], { animals: { 'No Such Animal': [{ field: 'isSocial', from: true, set: false }] } }),
        /not in the roster: No Such Animal/
    );
});

test('every correction has a field, both values, a reason and a source', () => {
    assert.deepEqual(correctionProblems(corrections), []);
    assert.deepEqual(correctionProblems({ animals: { Owl: [{ field: 'isSocial', from: true, set: true, why: 'short' }] } }), [
        'Owl, isSocial: from and set are the same',
        'Owl, isSocial: needs a reason',
        'Owl, isSocial: needs a source address'
    ]);
});

test('the fact corrections are in the data', () => {
    const again = applyFactCorrections(roster, corrections);
    assert.deepEqual(again.filter((record, index) => record !== roster[index]).map((record) => record.name), []);
    const count = Object.values(corrections.animals).reduce((sum, entries) => sum + entries.length, 0);
    assert.ok(count >= 150, `only ${count} corrections`);
});

test('corrected text keeps the catalogue format', () => {
    const bad = [];
    for (const [name, entries] of Object.entries(corrections.animals)) {
        for (const entry of entries) {
            const value = entry.set;
            if (entry.field === 'isSocial' || entry.field === 'isNocturnal') {
                if (typeof value !== 'boolean') bad.push(`${name}, ${entry.field}: not true or false`);
            } else if (entry.field === 'diet' || entry.field === 'battle_profile.strengths') {
                const max = entry.field === 'diet' ? 4 : 5;
                if (!Array.isArray(value) || !value.length || value.length > max || value.some((item) => typeof item !== 'string' || !item.trim() || /^varied$/i.test(item))) {
                    bad.push(`${name}, ${entry.field}: needs one to ${max} named items`);
                }
            } else if (typeof value !== 'string' || !value.trim() || /^varied$/i.test(value) || /[.—]$/.test(value)) {
                bad.push(`${name}, ${entry.field}: needs a short line with no full stop`);
            }
        }
    }
    assert.deepEqual(bad, []);
});

test('the labels a visitor reads follow the corrections', () => {
    // The stats page says "Social" or "Mostly solitary", and adds "nocturnal".
    assert.equal(byName.get('Black Bear').isSocial, false);
    assert.equal(byName.get('Barn Owl').isSocial, false);
    assert.equal(byName.get('Barn Owl').isNocturnal, true);
    assert.equal(byName.get('Great Horned Owl').isNocturnal, true);
    assert.equal(byName.get('Okapi').isNocturnal, false);
    // Untouched neighbours stay as they were.
    assert.equal(byName.get('Gray Wolf').isSocial, true);
    assert.equal(byName.get('African Lion').isNocturnal, false);
    assert.equal(byName.get('Octopus').habitat, 'Cold rocky coasts and kelp forests of the North Pacific');
    assert.deepEqual(byName.get('Osprey').diet, ['fish']);
});

test('the anglerfish fights at the size of the fish the site describes', () => {
    // The entry is a 77 cm female Kroyer's deep-sea anglerfish. Its weight used to be the
    // 50 g of the 18 cm species the entry replaced, and the ratings had been cut to match.
    const anglerfish = byName.get('Anglerfish');
    assert.equal(anglerfish.scientific_name, 'Ceratias holboelli');
    assert.equal(anglerfish.length_cm, 77);
    assert.equal(anglerfish.weight_kg, 5.5);
    assert.deepEqual(statCorrections.animals.Anglerfish.set, { weight_kg: 5.5 });
    assert.equal(anglerfish.attack, 27);
    assert.equal(anglerfish.defense, 16);
});
