// Writes the IUCN Red List category of every animal's species to data/iucn-status.json, from Wikidata (property P141, which cites the
// Red List). What Wikidata has late, or can't say for one of our animals, stands under "byHand" with its reason and is never overwritten.
//
//   node scripts/research/iucn-status.mjs            asks Wikidata and writes the file; then run "npm run research:import"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = path.join(ROOT, 'data', 'iucn-status.json');
const NAMES = ['Extinct', 'Extinct in the Wild', 'Critically Endangered', 'Endangered', 'Vulnerable', 'Near Threatened', 'Least Concern', 'Data Deficient'];

const animals = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'animal-profiles.json'), 'utf8')).animals;
const kept = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { byHand: {} };
const species = Object.fromEntries(Object.entries(animals).map(([slug, animal]) => [slug, String(animal.scientificName || '').trim()]).filter(([, name]) => name));

const query = `SELECT ?name ?status WHERE {
    VALUES ?name { ${[...new Set(Object.values(species))].map((name) => JSON.stringify(name)).join(' ')} }
    ?taxon wdt:P225 ?name; p:P141 ?statement. ?statement ps:P141 ?category; wikibase:rank ?rank. FILTER(?rank != wikibase:DeprecatedRank)
    ?category rdfs:label ?status. FILTER(LANG(?status) = "en")
}`;
const response = await fetch('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': 'animal-status-check/1.0' },
    body: new URLSearchParams({ query }),
    signal: AbortSignal.timeout(60000)
});
if (!response.ok) throw new Error(`Wikidata answered ${response.status}`);
const said = {};
for (const row of (await response.json()).results.bindings) (said[row.name.value] ??= new Set()).add(row.status.value.replace(/ status$/, '').toLowerCase());

const list = {};
for (const slug of Object.keys(species).sort()) {
    const found = [...(said[species[slug]] || [])];
    // Two answers for one name are two different animals: that needs a look, not a guess.
    const status = found.length === 1 && NAMES.find((name) => name.toLowerCase() === found[0]);
    if (status) list[slug] = status;
}
fs.writeFileSync(FILE, `${JSON.stringify({
    about: 'IUCN Red List category of each animal\'s species, from Wikidata (P141). "byHand" wins: an entry there says why, and "species" names the animal the IUCN rates when ours is one form of it. Written by scripts/research/iucn-status.mjs, used by the research import.',
    date: new Date().toISOString().slice(0, 10),
    byHand: kept.byHand,
    animals: list
}, null, 2)}\n`);
console.log(`${Object.keys(list).length} of ${Object.keys(animals).length} animals, ${Object.keys(kept.byHand).length} by hand`);
