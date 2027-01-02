'use strict';

// The research reports hold notes to us. Readers get only what is about the animal (lib/reader-text.js), and the IUCN's own category.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { forReaders } = require('../lib/reader-text');
const { animals } = require('../data/animal-profiles.json');
const iucn = require('../data/iucn-status.json');
const rankingAnswers = require('../data/ranking-answers.json');

const dist = path.join(__dirname, '..', 'dist');
const built = { skip: !fs.existsSync(path.join(dist, 'stats')) && 'dist/ isn’t built' };

test('a note to us goes, what is about the animal stays', () => {
    const cases = [
        ['Production copy should avoid unsupported lists of prey.', ''],
        ['This report does not invent a global status.', ''],
        ['ABS should reward this as a real behavioral trait without turning hair into a shield.', ''],
        ['No robust IUCN species assessment was recovered in this run.', ''],
        ['Do not equate public-health control with conservation status.', ''],
        ['Wing strikes and body collisions can create space, but should not be scored as if the wings were clubs.', 'Wing strikes and body collisions can create space.'],
        ['Females are larger than males and are therefore the ABS canonical combat sex.', 'Females are larger than males.'],
        ['Listed as Vulnerable (2018 assessment; the page itself was not readable in this run) and protected.', 'Listed as Vulnerable and protected.'],
        ['Only about 4 kg in the canonical specimen', 'Only about 4 kg in the rated specimen'],
        ['Extremely low absolute mass on the 225-animal scale.', 'Extremely low absolute mass on the scale.'],
        // The same words in plain facts.
        ['Many populations aggregate during migration and calving.', 'Many populations aggregate during migration and calving.'],
        ['Reproduction is slow, and a mole can pass 16.4 m of tunnel in an hour.', 'Reproduction is slow, and a mole can pass 16.4 m of tunnel in an hour.'],
        ['It hunts in packs. ABS must stay calm. It eats fish.', 'It hunts in packs. It eats fish.']
    ];
    for (const [text, wanted] of cases) assert.equal(forReaders(text), wanted);
    const washing = 'The familiar “washing” behavior should not be interpreted as hygiene; tactile exploration is central.';
    assert.equal(forReaders(washing, { fighting: false }), washing, 'a warning about its life is for readers too');
});

test('no animal page shows a note to us, and every animal still has its story', () => {
    const note = /\bproduction (?:copy|migration|pass|page)|\bmigration time\b|\bthis (?:report|run|pass)\b|\bresearch pass\b|\bold site\b|\bABS\b|\bcanonical\b/i;
    for (const [slug, animal] of Object.entries(animals)) {
        const { summary, narrative, sections = {}, funFacts, abilities, traits, combat = {}, specimen } = animal;
        const texts = [summary, ...(narrative || []), sections.habitat, sections.range, sections.diet, sections.social, sections.conservation, ...(funFacts || []), ...[...(abilities || []), ...(traits || [])].map((item) => item.description), combat.weapons, ...(combat.weaknesses || []), ...(combat.goodMatchups || []), ...(combat.badMatchups || []), ...(animal.sources || []).map((source) => source.supports), specimen];
        for (const text of texts) assert.doesNotMatch(String(text || ''), note, slug);
        assert.ok(summary && narrative?.length, `${slug} has a story`);
        // "Rated specimen: ABS should use a healthy mature adult male", or cut at the point of "5.4 kg".
        assert.doesNotMatch(specimen, /\bshould\b|^\d|^Use\b|\bat \d+\.$/, slug);
        assert.ok(specimen.length > 20, `${slug}: ${specimen}`);
    }
});

test('an animal has the category the IUCN gives it, never one that a report only mentions', async () => {
    const { STATUSES, isEndangered } = await import('../astro/src/lib/conservation.mjs');
    const status = (slug) => animals[slug].conservationStatus;
    assert.deepEqual(['elk', 'orca', 'polar-bear', 'alligator', 'bald-eagle', 'emperor-penguin', 'donkey', 'camel-spider'].map(status), ['Least Concern', 'Data Deficient', 'Vulnerable', 'Least Concern', 'Least Concern', 'Endangered', 'Domesticated', '']);
    for (const [slug, animal] of Object.entries(animals)) {
        assert.ok(!animal.conservationStatus || STATUSES.includes(animal.conservationStatus), `${slug}: ${animal.conservationStatus}`);
        assert.equal(animal.conservationStatus === 'Extinct', animal.extinct === true, `${slug} is ${animal.extinct ? 'extinct' : 'alive'}`);
        const known = iucn.byHand[slug]?.status ?? iucn.animals[slug];
        if (known !== undefined) assert.equal(animal.conservationStatus, known, `${slug}: run npm run research:import`);
        const answer = isEndangered(animal.name, animal, animal.sections?.conservation);
        assert.equal(Boolean(answer), Boolean(animal.conservationStatus), slug);
        assert.ok(answer.length <= 420, slug);
        assert.equal(answer.split('(').length, answer.split(')').length, `${slug}: ${answer}`);
    }
    for (const [slug, entry] of Object.entries(iucn.byHand)) assert.ok(animals[slug] && entry.why, slug);
    assert.equal(isEndangered('Grizzly Bear', animals['grizzly-bear']), 'No. The IUCN Red List has its species, the brown bear, as Least Concern.');
    assert.match(isEndangered('Emperor Penguin', animals['emperor-penguin'], animals['emperor-penguin'].sections.conservation), /April 9, 2026\..+2080s/, 'what is new stays');
    assert.match(isEndangered('Gorilla', animals.gorilla, animals.gorilla.sections.conservation), /Mountain gorillas are Endangered\. .+1,000 by 2018/, 'whose numbers these are');
    assert.match(isEndangered('Polar Bear', animals['polar-bear'], animals['polar-bear'].sections.conservation), /under the U\.S\. Endangered Species Act/, 'U.S. ends no sentence');
    assert.doesNotMatch(isEndangered('African Wild Dog', animals['african-wild-dog'], animals['african-wild-dog'].sections.conservation), /The species is Endangered\./);
    assert.match(isEndangered('Tiger', { conservationStatus: 'Endangered' }, 'Endangered on the IUCN Red List. About 4,000 are left.'), /^Yes\. The IUCN Red List has the Tiger as Endangered\. About 4,000 are left\.$/);
});

test('the ranking pages ask in Google what people type, and no whale lives on land', built, () => {
    const folder = path.join(dist, 'rankings'); const files = fs.readdirSync(folder).filter((name) => name.endsWith('.html'));
    assert.ok(files.length >= 10, `${files.length} rankings`);
    for (const file of files) {
        const page = fs.readFileSync(path.join(folder, file), 'utf8');
        const line = page.match(/<meta name="description" content="([^"]*)"/)[1];
        assert.ok(line.length <= 158, `${file}: ${line.length} letters`);
        if (rankingAnswers[path.basename(file, '.html')]?.answers) continue;
        if (/-(?:in|on)-/.test(file)) { assert.match(line, /^What is the \w+ (?:native )?animal (?:in|on) .+\? (?:Compare|See) .+\.$/, file); continue; }
        assert.match(line, /^(?:What|Which) .+\? \d+ real animals ranked (?:by|from) .+ watch them fight\./, file);
    }
    const all = fs.readFileSync([path.join(dist, 'rankings.html'), path.join(folder, 'index.html')].find((file) => fs.existsSync(file)), 'utf8');
    const land = all.match(/>What is the strongest land animal\?<\/\w+>([\s\S]{0,600}?)<\/p>/);
    assert.ok(land, 'the page answers it');
    assert.doesNotMatch(land[1], /Whale|Orca|Megalodon/);
});
