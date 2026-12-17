'use strict';

// Applies data/stat-corrections.json to an animal record. The corrections are
// the December 2026 accuracy pass: ratings that were out of line with close
// relatives of the same size, and two weights the research left unmeasured.
// The research import calls this last, so re-running the import keeps them.
//
// When a headline rating moves, its sub-ratings move by the same amount, so
// the bars on the animal page still add up to the headline.

const SUBSTATS = Object.freeze({
    attack: ['raw_power', 'weaponry', 'ferocity'],
    defense: ['protection', 'toughness'],
    agility: ['maneuverability', 'speed'],
    stamina: ['endurance', 'recovery'],
    intelligence: ['tactics', 'senses'],
    special: ['abilities']
});

const round1 = (value) => Math.round(value * 10) / 10;
const clamp = (value) => Math.max(0, Math.min(100, value));

// Returns the record unchanged when there is nothing to do, otherwise a copy.
// A value that already equals its target is left alone, so applying twice is safe.
// Throws when the record holds neither the documented old value nor the new one:
// the research changed underneath, and the correction needs a fresh look.
function applyStatCorrection(record, correction) {
    if (!correction || !correction.set) return record;
    let next = record;
    for (const [key, target] of Object.entries(correction.set)) {
        const current = record[key];
        if (current === target) continue;
        const expected = correction.from ? correction.from[key] : undefined;
        if (expected !== undefined && current !== expected) {
            throw new Error(`${record.name}: ${key} is ${current}, but the correction expects ${expected} (to set ${target}). Review data/stat-corrections.json.`);
        }
        if (next === record) next = { ...record, substats: record.substats ? { ...record.substats } : record.substats };
        next[key] = target;
        if (SUBSTATS[key] && next.substats && typeof current === 'number') {
            const delta = target - current;
            for (const sub of SUBSTATS[key]) {
                if (typeof next.substats[sub] === 'number') next.substats[sub] = round1(clamp(next.substats[sub] + delta));
            }
        }
    }
    return next;
}

function applyStatCorrections(records, corrections) {
    const animals = (corrections && corrections.animals) || {};
    const names = new Set(records.map((record) => record.name));
    const unknown = Object.keys(animals).filter((name) => !names.has(name));
    if (unknown.length) throw new Error(`data/stat-corrections.json names animals that are not in the roster: ${unknown.join(', ')}`);
    return records.map((record) => applyStatCorrection(record, animals[record.name]));
}

module.exports = { SUBSTATS, applyStatCorrection, applyStatCorrections };
