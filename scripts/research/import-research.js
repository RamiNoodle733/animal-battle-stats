#!/usr/bin/env node
'use strict';

// Merges the automated research reports (animal-research-for-update/animals/*.md)
// into the site's canonical data.
//
//   data/legacy-animal-stats.json   frozen pre-research catalogue (never edited)
//   animal_stats.json               canonical catalogue = legacy + research overlay
//   data/animal-profiles.json       rich research content for profile pages
//   data/research-import-report.json per-animal parse status and warnings
//
// data/animal-measures.json (hand-curated) adds sourced bite forces and top
// speeds on top of the reports: bite_force_n (newtons) and speed_mps. They are
// display facts only: no rating, rank or fight chance reads them.
//
// data/stat-corrections.json (accuracy pass, December 2026) is applied last:
// ratings brought in line with close relatives of the same size. After it,
// data/fact-corrections.json (fact check, December 2026) corrects the facts no
// report covers: group living, night activity, habitat and diet.
//
// data/iucn-status.json (the IUCN Red List, scripts/research/iucn-status.mjs) says how
// threatened each animal is, and lib/reader-text.js takes notes to us out of the texts.
//
// animal_stats.json keeps its original schema because other consumers read it
// (the API, the Astro pages and the Roblox game's data build). New fields are
// additive only. Animals without a finished report keep their legacy values.
//
// Usage: node scripts/research/import-research.js [--check]
//   --check  exit 1 when the generated files are out of date (no writes)

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { animalId } = require('../../lib/animal-identity');
const { researchCommitDates } = require('../../lib/research-dates');
const { parseResearchProfile } = require('./parse-research-profile');
const { cleanRecord, cleanProfile } = require('../../lib/wording');
const { applyStatCorrections } = require('../../lib/stat-corrections');
const { applyProfileCorrections } = require('../../lib/profile-corrections');
const { applyFactCorrections } = require('../../lib/fact-corrections');

const ROOT = path.resolve(__dirname, '..', '..');
const RESEARCH_DIR = path.join(ROOT, 'animal-research-for-update', 'animals');
const LEGACY_PATH = path.join(ROOT, 'data', 'legacy-animal-stats.json');
const CANONICAL_PATH = path.join(ROOT, 'animal_stats.json');
const PROFILES_PATH = path.join(ROOT, 'data', 'animal-profiles.json');
const REPORT_PATH = path.join(ROOT, 'data', 'research-import-report.json');
const OVERRIDES_PATH = path.join(ROOT, 'data', 'research-overrides.json');
const MEASURES_PATH = path.join(ROOT, 'data', 'animal-measures.json');
const CORRECTIONS_PATH = path.join(ROOT, 'data', 'stat-corrections.json');
const PROFILE_CORRECTIONS_PATH = path.join(ROOT, 'data', 'profile-corrections.json');
const FACT_CORRECTIONS_PATH = path.join(ROOT, 'data', 'fact-corrections.json');
const IUCN = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'iucn-status.json'), 'utf8'));
const NEW_ANIMALS_DIR = path.join(ROOT, 'animal-research-for-update', 'new-animals');
const IMAGE_DIR = path.join(ROOT, 'images', 'animals');

const HEADLINE_KEYS = ['attack', 'defense', 'agility', 'stamina', 'intelligence', 'special'];
const SUBSTAT_KEYS = [
    'raw_power', 'maneuverability', 'endurance', 'recovery', 'tactics', 'senses',
    'ferocity', 'weaponry', 'protection', 'toughness', 'speed', 'abilities'
];
const FACT_KEYS = ['weight_kg', 'height_cm', 'length_cm', 'speed_mps', 'lifespan_years', 'bite_force_psi'];

function slugify(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

function readJson(filePath, fallback) {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function stableJson(value) {
    return `${JSON.stringify(value, null, 2)}\n`;
}

// Animal images are served with a one-year immutable cache, so their URLs
// carry a content hash: replacing a cutout changes the URL everywhere.
function versionImage(record) {
    let asset = String(record.image || '').split(/[?#]/, 1)[0];
    // A transparent PNG cutout at the conventional path replaces older JPEG photos.
    const cutout = `/images/animals/${slugify(record.name)}.png`;
    if (asset !== cutout && fs.existsSync(path.join(ROOT, cutout.slice(1)))) asset = cutout;
    const file = path.join(ROOT, asset.replace(/^\/+/, ''));
    if (!asset.startsWith('/images/animals/') || !fs.existsSync(file)) return record;
    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
    return { ...record, image: `${asset}?v=${hash}` };
}

function round1(value) {
    return Math.round(Number(value) * 10) / 10;
}

function ensureLegacySnapshot() {
    if (fs.existsSync(LEGACY_PATH)) return readJson(LEGACY_PATH);
    const current = readJson(CANONICAL_PATH, []);
    if (current.some((animal) => animal.research_status)) {
        throw new Error('animal_stats.json already contains research data; restore data/legacy-animal-stats.json from git instead of re-snapshotting.');
    }
    fs.writeFileSync(LEGACY_PATH, stableJson(current));
    return current;
}

function pickScientificName(legacyName, researchName) {
    if (!researchName) return legacyName;
    // Keep a more specific legacy trinomial (e.g. Panthera tigris altaica).
    if (legacyName && legacyName.startsWith(`${researchName} `)) return legacyName;
    return researchName;
}

function validateProfile(profile) {
    const problems = [];
    const missingHeadline = HEADLINE_KEYS.filter((key) => typeof profile.headline[key] !== 'number');
    if (missingHeadline.length) problems.push(`missing headline ratings: ${missingHeadline.join(', ')}`);
    const outOfRange = HEADLINE_KEYS.filter((key) => profile.headline[key] < 0 || profile.headline[key] > 100);
    if (outOfRange.length) problems.push(`headline ratings out of range: ${outOfRange.join(', ')}`);
    return problems;
}

function buildCanonicalRecord(legacy, profile, researchedAt, override) {
    const substats = {};
    for (const key of SUBSTAT_KEYS) {
        const value = profile.substats[key];
        substats[key] = typeof value === 'number' ? round1(value) : round1(profile.headline[fallbackHeadline(key)]);
    }
    const facts = {};
    for (const key of FACT_KEYS) {
        facts[key] = typeof profile.facts[key] === 'number' ? round1(profile.facts[key]) : legacy[key];
    }
    // Tiny animals need more precision than one decimal place.
    if (profile.facts.weight_kg > 0 && profile.facts.weight_kg < 1) facts.weight_kg = Number(profile.facts.weight_kg);
    // Research uses 0.0 for "no defensible measurement". Body mass drives game
    // scaling elsewhere (the Roblox build sizes hordes by it), so an unresolved
    // mass keeps the legacy estimate here; the profile marks it as unverified.
    if (!(facts.weight_kg > 0) && legacy.weight_kg > 0) facts.weight_kg = legacy.weight_kg;

    const record = {
        ...legacy,
        agility: round1(profile.headline.agility),
        attack: round1(profile.headline.attack),
        bite_force_psi: facts.bite_force_psi,
        defense: round1(profile.headline.defense),
        description: profile.description.length > 200
            ? `${profile.description.slice(0, 199).replace(/\s+\S*$/, '')}…`
            : profile.description,
        height_cm: facts.height_cm,
        intelligence: round1(profile.headline.intelligence),
        length_cm: facts.length_cm,
        lifespan_years: facts.lifespan_years,
        scientific_name: pickScientificName(legacy.scientific_name, profile.scientificName),
        special_abilities: profile.abilities.map((ability) => ability.name).filter(Boolean),
        speed_mps: facts.speed_mps,
        stamina: round1(profile.headline.stamina),
        substats,
        unique_traits: profile.traits.map((trait) => trait.name).filter(Boolean),
        updatedAt: `${researchedAt}T00:00:00.000Z`,
        weight_kg: facts.weight_kg,
        special: round1(profile.headline.special),
        research_status: 'researched',
        research_updated: researchedAt
    };
    if (record.special_abilities.length < 2) record.special_abilities = legacy.special_abilities;
    if (record.unique_traits.length < 2) record.unique_traits = legacy.unique_traits;
    return override ? { ...record, ...override } : record;
}

function fallbackHeadline(substat) {
    return {
        raw_power: 'attack', weaponry: 'attack', ferocity: 'attack',
        protection: 'defense', toughness: 'defense',
        maneuverability: 'agility', speed: 'agility',
        endurance: 'stamina', recovery: 'stamina',
        tactics: 'intelligence', senses: 'intelligence',
        abilities: 'special'
    }[substat];
}

function conservationOf(slug, profile) {
    const hand = IUCN.byHand?.[slug];
    const status = hand ? hand.status : IUCN.animals?.[slug] ?? profile.conservationStatus;
    return { conservationStatus: status, ...(hand?.species && { conservationSpecies: hand.species }) };
}

function buildProfileEntry(legacy, profile, meta) {
    return {
        name: legacy.name,
        status: 'researched',
        researchedAt: meta.researchedAt,
        sourceFile: `animal-research-for-update/animals/${meta.slug}.md`,
        contentHash: meta.contentHash,
        scientificName: pickScientificName(legacy.scientific_name, profile.scientificName),
        specimen: profile.specimen,
        specimenSex: profile.specimenSex,
        extinct: profile.extinct,
        summary: profile.summary,
        narrative: profile.narrative,
        sections: profile.sections,
        // The IUCN's own word (data/iucn-status.json) before what the report says about it.
        ...conservationOf(meta.slug, profile),
        funFacts: profile.funFacts,
        abilities: profile.abilities,
        traits: profile.traits,
        combat: profile.combat,
        derivedSubstats: profile.derivedSubstats,
        facts: profile.facts,
        unverifiedFacts: ['weight_kg', 'height_cm', 'length_cm', 'speed_mps', 'lifespan_years', 'bite_force_psi']
            .filter((key) => !(profile.facts[key] > 0)),
        sources: profile.sources,
        imageLead: profile.image
    };
}

// Animals added after the frozen catalogue: a base entry in
// animal-research-for-update/new-animals/<slug>.json (type, class, size, biome,
// habitat, diet, battle profile) plus a research report. One joins the roster
// only once its report is valid and its cutout photo is in images/animals/.
function newAnimalEntries() {
    if (!fs.existsSync(NEW_ANIMALS_DIR)) return [];
    return fs.readdirSync(NEW_ANIMALS_DIR)
        .filter((file) => file.endsWith('.json') && !file.endsWith('.example.json'))
        .sort()
        .map((file) => {
            const entry = readJson(path.join(NEW_ANIMALS_DIR, file));
            return { slug: path.basename(file, '.json'), base: { ...entry, image: `/images/animals/${path.basename(file, '.json')}.png` } };
        });
}

const nf = (value) => Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 });

function citation(source) {
    return [source.authors, source.year].filter(Boolean).join(' ');
}

// Sourced bite force and top speed for one animal (data/animal-measures.json),
// applied to its catalogue record and its profile. A measure replaces the
// report's value for that field and marks it verified; its source is listed first.
function applyMeasures(record, profile, measure) {
    if (!measure) return { record, profile };
    const next = { ...record };
    const nextProfile = { ...profile };
    const added = [];
    if (measure.span) {
        const { label, source } = measure.span;
        added.push({ title: source.title, url: source.url, supports: label + ' ' + record.length_cm + ' cm' });
    }
    if (measure.speedRemovedSource) {
        const { title, url } = measure.speedRemovedSource;
        added.push({ title, url, supports: measure.speedRemoved });
    }
    if (measure.bite) {
        // Small bites (insects, scorpions) keep one decimal so 0.6 N does not show as 1 N.
        next.bite_force_n = measure.bite.newtons < 10 ? Math.round(measure.bite.newtons * 10) / 10 : Math.round(measure.bite.newtons);
        const where = measure.bite.position && measure.bite.position !== 'not stated' ? ` at the ${measure.bite.position}` : '';
        added.push({
            title: measure.bite.source.title,
            url: measure.bite.source.url,
            supports: `Bite force ${nf(measure.bite.newtons)} N${where}, ${measure.bite.basis}. ${[measure.bite.context, citation(measure.bite.source)].filter(Boolean).join(' ')}`.trim()
        });
    }
    // A speed the spot-check could not source is taken off rather than kept.
    if (measure.speedRemoved) next.speed_mps = 0;
    if (measure.speed) {
        // A slow walk can lose a third of its precision before conversion to km/h.
        next.speed_mps = measure.speed.mps < 0.1 ? measure.speed.mps : round1(measure.speed.mps);
        added.push({
            title: measure.speed.source.title,
            url: measure.speed.source.url,
            supports: `${measure.speed.label || 'Top speed'} ${measure.speed.value} ${measure.speed.unit}, ${measure.speed.kind}. ${citation(measure.speed.source)}`.trim()
        });
    }
    nextProfile.measures = { ...measure };
    delete nextProfile.measures.correction;
    if (measure.speedRemoved) {
        nextProfile.facts = { ...nextProfile.facts, speed_mps: 0 };
        nextProfile.unverifiedFacts = [...new Set([...(nextProfile.unverifiedFacts || []), 'speed_mps'])];
    }
    if (measure.speed) {
        nextProfile.facts = { ...nextProfile.facts, speed_mps: next.speed_mps };
        nextProfile.unverifiedFacts = (nextProfile.unverifiedFacts || []).filter((key) => key !== 'speed_mps');
    }
    const urls = new Set(added.map((source) => source.url));
    nextProfile.sources = [...added, ...(nextProfile.sources || []).filter((source) => !urls.has(source.url))];
    return { record: next, profile: nextProfile };
}

function main() {
    const checkOnly = process.argv.includes('--check');
    const legacyAnimals = ensureLegacySnapshot();
    const overrides = readJson(OVERRIDES_PATH, {});
    const measures = readJson(MEASURES_PATH, { animals: {} }).animals || {};
    const previousProfiles = readJson(PROFILES_PATH, { animals: {} }).animals || {};
    // Last commit date of each report (lib/research-dates.js). Empty in a shallow
    // clone or without git: an unchanged report then keeps the date already recorded.
    const commitDates = researchCommitDates(ROOT);
    const today = new Date().toISOString().slice(0, 10);

    const researchFiles = fs.existsSync(RESEARCH_DIR)
        ? new Set(fs.readdirSync(RESEARCH_DIR).filter((file) => file.endsWith('.md')).map((file) => path.basename(file, '.md')))
        : new Set();

    const canonical = [];
    const profiles = {};
    const report = { researched: 0, legacy: 0, rejected: 0, animals: {} };

    for (const legacy of legacyAnimals) {
        const slug = slugify(legacy.name);
        if (!researchFiles.has(slug)) {
            canonical.push(versionImage(cleanRecord({ ...legacy, research_status: 'legacy', research_updated: null }, slug)));
            profiles[slug] = { name: legacy.name, status: 'legacy' };
            report.legacy += 1;
            report.animals[slug] = { status: 'legacy' };
            continue;
        }

        // Normalized so Windows checkouts (CRLF) and CI (LF) hash the same text.
        const markdown = fs.readFileSync(path.join(RESEARCH_DIR, `${slug}.md`), 'utf8').replace(/\r\n?/g, '\n');
        const contentHash = crypto.createHash('sha256').update(markdown).digest('hex').slice(0, 16);
        const profile = parseResearchProfile(markdown, { slug });
        const problems = validateProfile(profile);
        if (problems.length) {
            canonical.push(versionImage(cleanRecord({ ...legacy, research_status: 'legacy', research_updated: null }, slug)));
            profiles[slug] = { name: legacy.name, status: 'legacy' };
            report.rejected += 1;
            report.animals[slug] = { status: 'rejected', problems, warnings: profile.warnings };
            continue;
        }

        const previous = previousProfiles[slug];
        const researchedAt = commitDates.get(slug)
            || (previous && previous.contentHash === contentHash && previous.researchedAt)
            || today;
        // Owner wording rules (lib/wording.js) apply to everything generated.
        const merged = applyMeasures(
            buildCanonicalRecord(legacy, profile, researchedAt, overrides[legacy.name]),
            buildProfileEntry(legacy, profile, { slug, contentHash, researchedAt }),
            measures[slug]
        );
        canonical.push(versionImage(cleanRecord(merged.record, slug)));
        profiles[slug] = cleanProfile(merged.profile, slug);
        report.researched += 1;
        report.animals[slug] = profile.warnings.length
            ? { status: 'researched', warnings: profile.warnings }
            : { status: 'researched' };
    }

    const rosterSlugs = new Set(legacyAnimals.map((animal) => slugify(animal.name)));
    report.pending = 0;
    for (const { slug, base } of newAnimalEntries()) {
        if (rosterSlugs.has(slug) || slugify(base.name) !== slug) {
            report.animals[slug] = { status: 'pending', problems: [rosterSlugs.has(slug) ? 'already in the roster' : `name slugifies to ${slugify(base.name)}`] };
            report.pending += 1;
            continue;
        }
        rosterSlugs.add(slug);
        const problems = [];
        let profile = null;
        let markdown = '';
        if (!researchFiles.has(slug)) problems.push('no research report');
        else {
            markdown = fs.readFileSync(path.join(RESEARCH_DIR, `${slug}.md`), 'utf8').replace(/\r\n?/g, '\n');
            profile = parseResearchProfile(markdown, { slug });
            problems.push(...validateProfile(profile));
            if (profile.abilities.length < 2 || profile.traits.length < 2) problems.push('needs two abilities and two traits');
        }
        if (!fs.existsSync(path.join(IMAGE_DIR, `${slug}.png`))) problems.push('no cutout photo yet');
        if (problems.length) {
            report.animals[slug] = { status: 'pending', problems };
            report.pending += 1;
            continue;
        }
        const contentHash = crypto.createHash('sha256').update(markdown).digest('hex').slice(0, 16);
        const previous = previousProfiles[slug];
        const researchedAt = commitDates.get(slug)
            || (previous && previous.contentHash === contentHash && previous.researchedAt)
            || today;
        const merged = applyMeasures(
            buildCanonicalRecord({ ...base, _id: animalId({ ...base, slug }) }, profile, researchedAt, overrides[base.name]),
            buildProfileEntry(base, profile, { slug, contentHash, researchedAt }),
            measures[slug]
        );
        canonical.push(versionImage(cleanRecord(merged.record, slug)));
        profiles[slug] = cleanProfile(merged.profile, slug);
        report.researched += 1;
        report.animals[slug] = profile.warnings.length
            ? { status: 'researched', added: true, warnings: profile.warnings }
            : { status: 'researched', added: true };
    }

    const unknownFiles = [...researchFiles].filter((slug) => !rosterSlugs.has(slug));
    if (unknownFiles.length) report.unknownResearchFiles = unknownFiles;

    // Consistency corrections from the accuracy pass (data/stat-corrections.json) go on last,
    // then the fact check's corrections of the fields no report covers (data/fact-corrections.json).
    const corrected = applyFactCorrections(
        applyStatCorrections(canonical, readJson(CORRECTIONS_PATH, { animals: {} })),
        readJson(FACT_CORRECTIONS_PATH, { animals: {} })
    );

    const correctedProfiles = applyProfileCorrections(profiles, readJson(PROFILE_CORRECTIONS_PATH));
    const outputs = [
        [CANONICAL_PATH, stableJson(corrected)],
        [PROFILES_PATH, stableJson({ schemaVersion: 1, animals: correctedProfiles })],
        [REPORT_PATH, stableJson(report)]
    ];

    if (checkOnly) {
        const stale = outputs.filter(([filePath, content]) => !fs.existsSync(filePath) || fs.readFileSync(filePath, 'utf8') !== content);
        if (stale.length) {
            console.error(`Research data is out of date: ${stale.map(([filePath]) => path.relative(ROOT, filePath)).join(', ')}. Run npm run research:import.`);
            process.exit(1);
        }
        console.log(`Research data is current (${report.researched} researched, ${report.legacy} legacy, ${report.pending} new animals pending).`);
        return;
    }

    for (const [filePath, content] of outputs) fs.writeFileSync(filePath, content);
    console.log(`Research import: ${report.researched} researched, ${report.legacy} awaiting research, ${report.rejected} rejected, ${report.pending} new animals pending.`);
    const waiting = Object.entries(report.animals).filter(([, entry]) => entry.status === 'pending');
    if (waiting.length) console.log(`Pending new animals: ${waiting.map(([slug, entry]) => `${slug} (${entry.problems.join(', ')})`).join('; ')}`);
    if (unknownFiles.length) console.warn(`Research files without a roster animal: ${unknownFiles.join(', ')}`);
}

main();
