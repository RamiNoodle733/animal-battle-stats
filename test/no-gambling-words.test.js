'use strict';

// Owner content rule: no gambling words (odds, bet, wager) anywhere a visitor, a search
// engine or a screen reader can read. A fight has a "win chance". Names inside scripts
// (variables, API fields) are not page text and are not checked here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'stats', 'salamander.html'));
// (whole words, also beside an accent: a Spanish "mastín del Tíbet" isn't one)
const GAMBLING = /(?<![\p{L}\p{N}_])(odds|bets?|betting|wagers?|wagering|gambl\w*)(?![\p{L}\p{N}_])/iu;

const { cleanText } = require('../lib/wording');
const roster = require('../animal_stats.json');
const profiles = require('../data/animal-profiles.json').animals;

// Keys holding names of real things or references (as in test/wording.test.js).
const SKIP = new Set(['url', 'title', 'scientificName', 'scientific_name', 'sourceFile', 'contentHash', 'image', 'imageLead', 'name']);
function strings(value, key = '', out = []) {
    if (SKIP.has(key)) return out;
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) value.forEach((item) => strings(item, '', out));
    else if (value && typeof value === 'object') for (const [childKey, child] of Object.entries(value)) strings(child, childKey, out);
    return out;
}

test('animal data and research profiles use no gambling words', () => {
    const bad = [];
    for (const animal of roster) for (const text of strings(animal)) if (GAMBLING.test(text)) bad.push(`${animal.name}: ${text.match(GAMBLING)[0]}`);
    for (const [slug, profile] of Object.entries(profiles)) for (const text of strings(profile)) if (GAMBLING.test(text)) bad.push(`${slug}: ${text.match(GAMBLING)[0]}`);
    assert.deepEqual(bad, []);
});

test('the wording rules reword the research sentences that used them', () => {
    assert.equal(cleanText('a long open-ground fight turn the odds against it.'), 'a long open-ground fight turn the fight against it.');
    assert.equal(cleanText('Fish fighting for wagers has a long history in Thailand and Malaysia.'), 'Fish fighting has a long history in Thailand and Malaysia.');
});

test('the share cards are labelled with the win chance', () => {
    const scenes = fs.readFileSync(path.join(root, 'astro', 'src', 'scripts', 'card-scenes.js'), 'utf8');
    assert.ok(scenes.includes("'WIN CHANCE BY THE STATS'"));
    for (const file of ['scripts/card-scenes.js', 'scripts/share-card.js', 'scripts/card-reel.js', 'lib/previews.js']) {
        const source = fs.readFileSync(path.join(root, 'astro', 'src', file), 'utf8');
        // text drawn or shown: anything inside quotes or a template
        const literals = source.match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g) || [];
        assert.deepEqual(literals.filter((text) => GAMBLING.test(text.replace(/\$\{[^}]*\}/g, ''))), [], file);
    }
});

test('no built page, llms.txt or page data says odds, bet or wager', { skip: !built && 'dist/ not built' }, () => {
    const bad = [];
    const visit = (directory) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const file = path.join(directory, entry.name);
            if (entry.isDirectory()) { if (entry.name !== 'images' && entry.name !== '_astro') visit(file); continue; }
            if (!/\.(html|txt|xml|json|webmanifest)$/.test(entry.name)) continue;
            // the owner's admin page lists what the name filter blocks ("gambling"); it is signed-in only and noindex
            if (path.relative(dist, file) === 'admin.html') continue;
            let text = fs.readFileSync(file, 'utf8');
            // scripts hold names, not page text; structured data (ld+json) is read by search engines and stays in
            if (entry.name.endsWith('.html')) text = text.replace(/<script(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, '');
            const match = text.match(GAMBLING);
            if (match) bad.push(`${path.relative(dist, file)}: "${text.slice(Math.max(0, match.index - 40), match.index + 40).replace(/\s+/g, ' ')}"`);
        }
    };
    visit(dist);
    assert.deepEqual(bad.slice(0, 20), []);
});
