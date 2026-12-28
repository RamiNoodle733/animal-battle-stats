'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { animals } = require('../data/animal-profiles.json');
const corrections = require('../data/profile-corrections.json');
const { applyProfileCorrections } = require('../lib/profile-corrections');
const { parseResearchProfile } = require('../scripts/research/parse-research-profile');

const banned = /\b(?:carnassial\w*|utili[sz]\w*|weapon systems?|high[- ]force|should|blood\w*|bleed\w*|luck\w*|magic\w*|myth\w*|evolv\w*|evolution\w*|adapted for|latin)\b/i;
const instructions = /\b(?:should|must) (?:not )?be (?:portrayed|treated|used|represented|interpreted|scored)\b/i;

test('every fighter has short, distinct reader copy and simple weak points', () => {
    const openings = new Map();
    for (const [slug, profile] of Object.entries(animals)) {
        const { weapons, weaknesses } = profile.combat;
        assert.ok(weapons.length >= 110 && weapons.length <= 270, slug);
        const count = weapons.match(/[.!?](?=\s|$)/g)?.length;
        assert.ok(count >= 2 && count <= 4 && /[.!?]$/.test(weapons), slug);
        assert.ok(weaknesses.length >= 1 && weaknesses.length <= 3, slug);
        for (const point of weaknesses) assert.ok(point.trim() && point.split(/\s+/).length <= 7, slug);
        const text = [weapons, ...weaknesses].join(' ');
        assert.doesNotMatch(text, banned, slug);
        assert.ok(!profile.scientificName || !text.toLowerCase().includes(profile.scientificName.toLowerCase()), slug);
        const opening = weapons.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g).slice(0, 4).join(' ');
        openings.set(opening, (openings.get(opening) || 0) + 1);
        assert.ok(openings.get(opening) <= 6, opening);
        const { summary, narrative, sections, funFacts, abilities, traits, sources, combat } = profile;
        assert.doesNotMatch(JSON.stringify([summary, narrative, sections, funFacts, abilities, traits, combat,
            sources.map(source => source.supports)]), instructions, slug);
    }
});

// The original reports remain independent of the copy applied on import.
// The only numbers used in these summaries are lengths. Reject any unpaired number.
test('each measurement comes from this animal and has a correctly rounded conversion', () => {
    for (const [slug, profile] of Object.entries(animals)) {
        const text = [profile.combat.weapons, ...profile.combat.weaknesses].join(' ');
        if (!/\d/.test(text)) continue;
        const markdown = fs.readFileSync(path.join(__dirname, '..', profile.sourceFile), 'utf8').replace(/\r\n?/g, '\n');
        const old = parseResearchProfile(markdown, { slug });
        const measurements = new Set([...old.combat.weapons.matchAll(/\b\d+(?:\.\d+)? (?:mm|cm)\b/g)].map(match => match[0]));
        const rest = text.replace(/\b(\d+(?:\.\d+)?) (cm|mm) \((\d+(?:\.\d+)?) in\)/g, (_, value, unit, inches) => {
            assert.ok(measurements.has(value + ' ' + unit), slug);
            const digits = inches.split('.')[1]?.length || 0;
            assert.equal((value / (unit === 'mm' ? 25.4 : 2.54)).toFixed(digits), inches, slug);
            return '';
        });
        assert.doesNotMatch(rest, /\d/, slug);
    }
});

test('the import preserves the edits and flags a changed report', () => {
    assert.deepEqual(applyProfileCorrections(animals, corrections), animals);
    const slug = 'polar-bear';
    const edited = corrections.animals[slug];
    const original = { contentHash: edited.contentHash, combat: { weapons: 'Before', weaknesses: [] } };
    const only = { animals: { [slug]: edited } };
    const result = applyProfileCorrections({ [slug]: original }, only);
    assert.equal(result[slug].combat.weapons, edited.weapons);
    assert.deepEqual(result[slug].combat.weaknesses, edited.weaknesses);
    assert.equal(original.combat.weapons, 'Before');
    assert.throws(() => applyProfileCorrections({ [slug]: { ...original, contentHash: 'changed' } }, only), /polar-bear/);
});
