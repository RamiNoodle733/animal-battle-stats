'use strict';

// What the battle engine knows about an animal beyond its six ratings and its
// weight (data/battle-traits.json): how well it fights on land and in deep
// water, whether it fights as a team, and the short list of specialist edges.
// The engine (js/battle-engine.js) reads these from `profile.traits` and builds
// that object itself (traitIndex), so the site, the API, the audit and the tests
// all hand it the same thing. This is the Node side: the table loaded, plus the
// check that the table is sound.

const engine = require('../js/battle-engine');
const table = require('../data/battle-traits.json');

const LEVELS = Object.freeze([0, 1, 2, 3]);
// traitsFor(name): the `traits` object for one animal, or null when it is not listed.
// compact(name): the same in the short form the browser gets (/data/animals-lite.json).
const { traitsFor, compact } = engine.traitIndex(table);

// A copy of the record with `traits` attached (the record itself when it is not listed).
function withTraits(animal) {
    const traits = animal && traitsFor(animal.name);
    return traits ? { ...animal, traits } : animal;
}

// Everything that can be wrong with the table, as a list of sentences. Empty when it is sound.
function problems(rosterNames) {
    const names = new Set([...rosterNames, 'Human']);
    const found = [];
    for (const name of names) {
        const ground = table.ground[name];
        if (!Array.isArray(ground) || ground.length !== 2 || !ground.every((level) => LEVELS.includes(level))) found.push(`${name}: no valid [land, water] entry in ground`);
        else if (ground[0] === 0 && ground[1] === 0) found.push(`${name}: cannot fight anywhere`);
    }
    for (const name of Object.keys(table.ground)) if (!names.has(name)) found.push(`ground lists an unknown animal: ${name}`);
    for (const name of table.team) if (!names.has(name)) found.push(`team lists an unknown animal: ${name}`);
    if (new Set(table.team).size !== table.team.length) found.push('team lists an animal twice');
    for (const [name, entry] of Object.entries(table.crowd || {})) {
        if (!names.has(name)) found.push(`crowd lists an unknown animal: ${name}`);
        if (!(entry && entry.share > 0 && entry.share < 1)) found.push(`crowd ${name}: share must be above 0 and below 1`);
        if (entry && entry.most !== undefined && !(entry.most > 0)) found.push(`crowd ${name}: most must be above 0`);
        if (!entry || typeof entry.why !== 'string' || entry.why.length < 30 || /—/.test(entry.why)) found.push(`crowd ${name}: needs a plain reason`);
    }
    for (const [kind, list] of Object.entries(table.kinds)) {
        if (!list.length) found.push(`kind "${kind}" is empty`);
        for (const name of list) if (!names.has(name)) found.push(`kind "${kind}" lists an unknown animal: ${name}`);
    }
    for (const rule of table.specialists) {
        const label = `specialist ${rule.who}`;
        if (!names.has(rule.who)) found.push(`${label}: unknown animal`);
        const against = rule.against || {};
        if (against.kind) { if (!table.kinds[against.kind]) found.push(`${label}: unknown kind "${against.kind}"`); }
        else if (Array.isArray(against.names) && against.names.length) { for (const name of against.names) if (!names.has(name)) found.push(`${label}: unknown opponent ${name}`); }
        else found.push(`${label}: needs a kind or a list of names`);
        if (!(rule.points > 0 && rule.points <= 25)) found.push(`${label}: points must be between 1 and 25`);
        if (typeof rule.why !== 'string' || rule.why.length < 30 || /—/.test(rule.why)) found.push(`${label}: needs a plain reason`);
    }
    return found;
}

module.exports = { table, traitsFor, withTraits, compact, problems };
