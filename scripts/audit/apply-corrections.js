#!/usr/bin/env node
'use strict';
// Writes data/stat-corrections.json into animal_stats.json, in place and without
// touching anything else in the file. Safe to run twice. The research import
// (npm run research:import) applies the same corrections on its own.
//
//   node scripts/audit/apply-corrections.js           apply
//   node scripts/audit/apply-corrections.js --check   exit 1 if any correction is missing

const fs = require('fs');
const path = require('path');
const { applyStatCorrections } = require('../../lib/stat-corrections');

const ROOT = path.resolve(__dirname, '..', '..');
const STATS_PATH = path.join(ROOT, 'animal_stats.json');
const corrections = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'stat-corrections.json'), 'utf8'));

const raw = fs.readFileSync(STATS_PATH, 'utf8');
const roster = JSON.parse(raw);
const next = applyStatCorrections(roster, corrections);
const changed = next.filter((record, index) => record !== roster[index]).map((record) => record.name);

if (process.argv.includes('--check')) {
    if (changed.length) {
        console.error(`animal_stats.json is missing corrections for: ${changed.join(', ')}. Run node scripts/audit/apply-corrections.js.`);
        process.exit(1);
    }
    console.log(`All ${Object.keys(corrections.animals).length} corrected animals are up to date.`);
} else {
    const text = `${JSON.stringify(next, null, 2)}\n`;
    fs.writeFileSync(STATS_PATH, raw.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text);
    console.log(changed.length ? `Corrected ${changed.length} animals: ${changed.join(', ')}` : 'Nothing to change.');
}
