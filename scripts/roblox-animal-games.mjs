// Which animals did the Roblox games of /tier-list/<game> get since we read their pages?
//   node scripts/roblox-animal-games.mjs
// Prints every animal of ours whose name stands on a game's Roblox page but not on our list, and how many people play right now.
// A new one goes into "animals"; "added" holds only the names that came last, for the page's "What’s new". Then "read" and "listed" follow.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const { slugify } = createRequire(import.meta.url)('../lib/animal-metrics.js');
const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const { games } = read('data/roblox-animal-games.json');
const numbers = read('data/game-numbers.json');
const roster = read('animal_stats.json').map(({ name }) => [slugify(name), name.toLowerCase()]);
const answer = await fetch(`https://games.roblox.com/v1/games?universeIds=${games.map(({ universeId }) => universeId).join(',')}`);
const { data } = await answer.json();
for (const game of games) {
    const page = data.find(({ id }) => id === game.universeId);
    if (!page) { console.log(`${game.key}: Roblox doesn’t show it anymore`); continue; }
    const cards = numbers[game.code];
    if (cards && Date.parse(page.updated) > Date.parse(cards.updated)) {
        console.log(`${game.key}: CHANGED since its cards were read on ${cards.read}: read them again`);
    }
    const text = ` ${`${page.name} ${page.description}`.toLowerCase().replace(/[^a-z]+/g, ' ')} `;
    // "badger" stands in "honey badger" too: what is part of a name on our list is no news.
    const fresh = roster.filter(([slug, name]) => !game.animals.some((own) => own === slug || own.endsWith(`-${slug}`)) && text.includes(` ${name.replace(/[^a-z]+/g, ' ')} `)).map(([slug]) => slug);
    console.log(`${game.key}: ${page.playing} playing, updated ${page.updated.slice(0, 10)}, ${fresh.length ? `NEW: ${fresh.join(', ')}` : 'nothing new'}`);
}
