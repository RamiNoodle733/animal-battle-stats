'use strict';

// The class kit at /teachers. The words are in data/class-kit.json; every result comes from
// the battle engine here, the way the site runs a fight. The PDFs (scripts/teachers/build-class-kit.mjs),
// the page (astro/src/pages/teachers.astro) and the test (test/class-kit.test.js) all read
// the fights from this file, so they cannot tell teachers different things.

const crypto = require('node:crypto');
const engine = require('../js/battle-engine');
const { withTraits } = require('./battle-traits');
const kit = require('../data/class-kit.json');
const roster = require('../animal_stats.json');

const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const bySlug = new Map(roster.map((animal) => [slugOf(animal.name), animal]));
const percent = (probability) => Math.round(probability * 100);

// "1.8 pounds", "101 pounds", "4,000 pounds": tenths for small animals, hundreds for the heaviest.
function pounds(kg) {
    const value = kg * 2.20462;
    if (value < 10) return `${value.toFixed(1)} pounds`;
    const rounded = value >= 1000 ? Math.round(value / 100) * 100 : Math.round(value);
    return `${String(rounded).replace(/\B(?=(\d{3})+$)/g, ',')} pounds`;
}

function side(slug, count = 1) {
    const animal = bySlug.get(slug);
    const facts = kit.animals[slug];
    if (!animal || !facts) throw new Error(`Class kit: no animal or facts for "${slug}"`);
    const name = kit.names[animal.name] || animal.name;
    return {
        slug,
        count,
        name,
        label: count > 1 ? `${count} ${kit.plurals[slug]}` : name,
        weight: `${pounds(animal.weight_kg)}${count > 1 ? ' each' : ''}`,
        kg: animal.weight_kg * count,
        fighter: withTraits(animal),
        ...facts
    };
}

function resolve(fight, index) {
    const left = side(fight.left, fight.leftCount);
    const right = side(fight.right, fight.rightCount);
    const run = (leftCount, rightCount) => engine.compareGroups(left.fighter, right.fighter, leftCount, rightCount).probability;
    const probability = run(left.count, right.count);
    const outcome = engine.outcome(probability);
    const winner = outcome === 'draw' ? null : outcome === 'left' ? left : right;
    const loser = winner === left ? right : left;
    const chance = percent(winner === right ? 1 - probability : probability);
    const alone = run(1, 1);
    const fill = (text) => text
        .replace('{solo}', percent(loser === left ? alone : 1 - alone))
        .replace('{losing}', 100 - chance);
    return { number: index + 1, left, right, winner, loser, chance, group: left.count > 1 || right.count > 1, why: fill(fight.why), life: fill(fight.life), printed: fight };
}

const fights = () => kit.fights.map(resolve);

// Everything the kit says that the engine or the animal data does not back up. Empty when they agree.
function problems(list = fights()) {
    const found = [];
    for (const { number, winner, loser, chance, printed } of list) {
        if (winner?.slug !== printed.winner) { found.push(`fight ${number}: the kit prints ${printed.winner}, the engine says ${winner ? winner.slug : 'a draw'}`); continue; }
        if (chance !== printed.chance) found.push(`fight ${number}: the kit prints ${printed.chance}%, the engine says ${chance}%`);
        if (Boolean(printed.smallerWins) !== winner.kg < loser.kg) found.push(`fight ${number}: smallerWins does not match the weights`);
        if (printed.timesHeavier && !(winner.kg > loser.kg * printed.timesHeavier)) found.push(`fight ${number}: the winner is not ${printed.timesHeavier} times as heavy`);
    }
    return found;
}

// A fingerprint of everything the kit prints, kept beside the PDFs in data/class-kit-files.json:
// it changes when a result, a weight or a word does, so old PDFs cannot stay on the site unnoticed.
function fingerprint(list = fights()) {
    const strip = ({ fighter: _fighter, ...rest }) => rest;
    const printed = list.map((fight) => ({ ...fight, left: strip(fight.left), right: strip(fight.right), winner: fight.winner?.slug, loser: fight.loser.slug }));
    return crypto.createHash('sha256').update(JSON.stringify([printed, kit.grades, kit.minutes, kit.standard])).digest('hex');
}

module.exports = { kit, fights, problems, fingerprint };
