// Which Roblox games about animals could get a page like /tier-list/feral-animal-survival?
//   node scripts/roblox-new-games.mjs [players, 1000]
// Asks Roblox's own search for games in which people play right now, and Google and YouTube how they complete "<game> tier list" and
// "<game> best". Only a game that people ask that about is worth a page, and only when its animals are real ones that it names. Changes nothing.
import fs from 'node:fs';

const LEAST = Number(process.argv[2]) || 1000;
const WORDS = [
    'animal survival', 'wild animal survival', 'savannah animals', 'animal life roleplay', 'ocean animals survival', 'shark survival', 'dinosaur survival',
    'wolf life', 'bird life', 'horse life', 'play as an animal', 'animal simulator', 'lion survival', 'insect survival', 'forest animals', 'animal battle', 'strongest animal'
];
const { games } = JSON.parse(fs.readFileSync(new URL('../data/roblox-animal-games.json', import.meta.url), 'utf8'));
const ours = new Set(games.map(({ universeId }) => universeId));
const ask = async (url) => (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) })).arrayBuffer();
const plain = (name) => name.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}'’ -]/gu, ' ').replace(/\s+/g, ' ').trim();

const found = new Map();
for (const word of WORDS) {
    const answer = await ask(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(word)}&pageType=all&sessionId=1`)
        .then((bytes) => JSON.parse(Buffer.from(bytes).toString('utf8'))).catch((error) => console.log(`${word}: ${error.message}`));
    for (const game of (answer?.searchResults || []).flatMap(({ contents }) => contents || [])) {
        if (game.playerCount >= LEAST && !ours.has(game.universeId)) found.set(game.universeId, game);
    }
}

const wanted = /tier list|best (animal|bird|fish|shark|dino|wolf|horse|insect|creature|character)|strongest/i;
const lines = [];
for (const game of [...found.values()].sort((a, b) => b.playerCount - a.playerCount)) {
    const name = plain(game.name);
    const asked = new Set();
    for (const tail of ['tier list', 'best']) {
        for (const place of ['', '&ds=yt']) {
            const [, list = []] = await ask(`https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us${place}&q=${encodeURIComponent(`${name} ${tail}`)}`)
                .then((bytes) => JSON.parse(Buffer.from(bytes).toString('latin1'))).catch(() => []);
            // Its whole name has to be in it, or it is about something else.
            for (const line of list) if (wanted.test(line) && name.toLowerCase().split(' ').slice(0, 2).every((part) => line.toLowerCase().includes(part))) asked.add(line);
        }
    }
    lines.push(`${asked.size ? 'ASKED ' : '      '}${String(game.playerCount).padStart(7)}  ${name.slice(0, 50)}${asked.size ? `: ${[...asked].slice(0, 5).join(' | ')}` : ''}  (${game.universeId})`);
}
console.log(lines.sort((a, b) => a.startsWith('ASKED') === b.startsWith('ASKED') ? 0 : a.startsWith('ASKED') ? -1 : 1).join('\n') || `no new game with ${LEAST} players`);
