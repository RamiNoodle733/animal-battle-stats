#!/usr/bin/env node
// The Most Mid Animal: every animal on the site against every other one, once, on the neutral ground
// every published result uses, and then whoever is exactly in the middle. Writes data/most-mid.json.
//
//   node scripts/awards/most-mid.mjs             show the table, write nothing
//   node scripts/awards/most-mid.mjs --write     write the file
//
// The file is a dated record of one year's award. Certificates with these numbers are out in the
// world, so later corrections to an animal's stats don't change it: run it again for the next award.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const engine = require(path.join(root, 'js', 'battle-engine.js'));
const metrics = require(path.join(root, 'lib', 'animal-metrics.js'));
const traits = engine.traitIndex(JSON.parse(readFileSync(path.join(root, 'data', 'battle-traits.json'), 'utf8')));

// An animal that is on the site under two names counts once: the same species, where one name is only
// the end of the other. "Python" is the reticulated python and "Anaconda" the green anaconda. Breeds
// and subspecies are animals of their own here. The longer name stays.
const species = (animal) => (animal.scientific_name || '').trim().toLowerCase();
export function findDoubles(animals) {
    return animals.flatMap((animal) => {
        const full = species(animal) && animals.find((other) => species(other) === species(animal) && other.name.toLowerCase().endsWith(` ${animal.name.toLowerCase()}`));
        return full ? [[animal.slug, full.slug]] : [];
    });
}

export function runEveryFight() {
    const listed = metrics.rankAnimals(JSON.parse(readFileSync(path.join(root, 'animal_stats.json'), 'utf8')));
    const doubles = findDoubles(listed);
    const again = new Set(doubles.map(([slug]) => slug));
    const animals = listed.filter((animal) => !again.has(animal.slug)).map((animal) => ({ ...animal, special: animal.special ?? animal.special_attack, traits: traits.traitsFor(animal.name) }));
    const table = animals.map((animal) => ({ slug: animal.slug, name: animal.name, won: 0, lost: 0, drawn: 0, chance: 0 }));
    let fights = 0;
    for (let i = 0; i < animals.length; i += 1) {
        for (let j = i + 1; j < animals.length; j += 1) {
            const { probability } = engine.compare(animals[i], animals[j]);
            const outcome = engine.outcome(probability);
            const [left, right] = [table[i], table[j]];
            fights += 1;
            left.chance += probability;
            right.chance += 1 - probability;
            if (outcome === 'draw') { left.drawn += 1; right.drawn += 1; }
            else if (outcome === 'left') { left.won += 1; right.lost += 1; }
            else { right.won += 1; left.lost += 1; }
        }
    }
    // A win is a point and a draw is half of one. Level animals are split by their average win chance.
    const points = (animal) => animal.won + animal.drawn / 2;
    table.sort((a, b) => points(b) - points(a) || b.chance - a.chance);
    return { fights, table, points, doubles };
}

const { fights, table, points, doubles } = runEveryFight();
const place = Math.floor(table.length / 2);
const middle = table[place];
const above = table.filter((animal) => points(animal) > points(middle)).length;
const below = table.filter((animal) => points(animal) < points(middle)).length;
const show = (animal) => `${String(table.indexOf(animal) + 1).padStart(3)}  ${animal.name.padEnd(24)} ${animal.won} won, ${animal.lost} lost, ${animal.drawn} drawn`;
console.log(`${table.length} animals, ${fights.toLocaleString('en-US')} fights, battle model ${engine.VERSION}`);
console.log(`Counted once: ${doubles.map(([slug, full]) => `${slug} is ${full}`).join(', ') || 'nothing was listed twice'}`);
console.log(table.slice(place - 3, place + 4).map(show).join('\n'));
console.log(`In the middle: ${middle.name}, ${above} above and ${below} below`);
if (above !== below) throw new Error('Nobody is exactly in the middle: the page and the certificate say as many are above as below, so their words need a look first');

if (process.argv.includes('--write')) {
    const now = new Date();
    const award = {
        year: now.getUTCFullYear(),
        ranOn: now.toISOString().slice(0, 10),
        model: engine.VERSION,
        animals: table.length,
        fights,
        // [short name, the same animal's full name]: on the site twice, counted once
        doubles,
        winner: { slug: middle.slug, name: middle.name, rank: place + 1, won: middle.won, lost: middle.lost, drawn: middle.drawn, above, below },
        // [slug, won, lost, drawn], best record first
        table: table.map((animal) => [animal.slug, animal.won, animal.lost, animal.drawn])
    };
    const json = JSON.stringify(award, null, 2).replace(/\[\s+("[^"]+"),\s+("[^"]+")\s+\]/g, '[$1, $2]').replace(/\[\s+("[^"]+"),\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2, $3, $4]');
    writeFileSync(path.join(root, 'data', 'most-mid.json'), `${json}\n`);
    console.log('Wrote data/most-mid.json');
}
