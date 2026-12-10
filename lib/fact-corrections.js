'use strict';

// Applies data/fact-corrections.json to the roster. These are the facts the
// research reports do not cover, so the catalogue still carried its first
// values: whether an animal lives in groups, whether it is active at night,
// its habitat line, its diet list and the notes in battle_profile. The
// December 2026 fact check compared them with published sources; every
// correction names the source it rests on.
//
// A correction states the value it replaces (from) and the new one (set). A
// record that holds neither stops the import, so a correction is never applied
// blind after the data changed underneath. A field may be a dotted path
// (battle_profile.primary_environment). Lists are replaced whole.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function read(record, field) {
    return field.split('.').reduce((value, part) => (value === null || value === undefined ? undefined : value[part]), record);
}

// A copy of the record with one field set; the original is left as it was.
function write(record, field, value) {
    const [head, ...rest] = field.split('.');
    if (!rest.length) return { ...record, [head]: value };
    return { ...record, [head]: write(record[head] || {}, rest.join('.'), value) };
}

// Returns the record unchanged when there is nothing to do, otherwise a copy.
// A field that already holds its new value is left alone, so applying twice is safe.
function applyFactCorrection(record, entries) {
    let next = record;
    for (const entry of entries || []) {
        const current = read(next, entry.field);
        if (same(current, entry.set)) continue;
        if (!same(current, entry.from)) {
            throw new Error(`${record.name}: ${entry.field} is ${JSON.stringify(current)}, but the correction expects ${JSON.stringify(entry.from)} (to set ${JSON.stringify(entry.set)}). Review data/fact-corrections.json.`);
        }
        next = write(next, entry.field, entry.set);
    }
    return next;
}

function applyFactCorrections(records, corrections) {
    const animals = (corrections && corrections.animals) || {};
    const names = new Set(records.map((record) => record.name));
    const unknown = Object.keys(animals).filter((name) => !names.has(name));
    if (unknown.length) throw new Error(`data/fact-corrections.json names animals that are not in the roster: ${unknown.join(', ')}`);
    return records.map((record) => applyFactCorrection(record, animals[record.name]));
}

// What is wrong with the corrections file itself, as a list of sentences.
// Used by the tests, so a new entry cannot go in without a reason and a source.
function correctionProblems(corrections) {
    const problems = [];
    for (const [name, entries] of Object.entries((corrections && corrections.animals) || {})) {
        if (!Array.isArray(entries) || !entries.length) {
            problems.push(`${name}: needs a list of corrections`);
            continue;
        }
        const fields = new Set();
        for (const entry of entries) {
            const where = `${name}, ${entry.field}`;
            if (!entry.field || typeof entry.field !== 'string') problems.push(`${name}: a correction has no field`);
            if (fields.has(entry.field)) problems.push(`${where}: corrected twice`);
            fields.add(entry.field);
            if (!('from' in entry) || !('set' in entry)) problems.push(`${where}: needs both from and set`);
            else if (same(entry.from, entry.set)) problems.push(`${where}: from and set are the same`);
            if (!(typeof entry.why === 'string' && entry.why.length > 20)) problems.push(`${where}: needs a reason`);
            if (!/^https:\/\/\S+$/.test(String(entry.source || ''))) problems.push(`${where}: needs a source address`);
        }
    }
    return problems;
}

module.exports = { applyFactCorrection, applyFactCorrections, correctionProblems };
