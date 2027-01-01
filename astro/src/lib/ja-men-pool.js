// Build only. Ship the integer percent changes, not the whole catalogue or a second copy of the battle model.
import ja from '../../../data/tongues/ja.json';
import facing from '../../../data/art-facing.json';
import { getAnimal } from './catalog.js';
import { HUMAN_OPPONENTS, humanPercent, menToWin } from './human.js';
import { NEVER_OURS } from './extreme-diff.mjs';
import { fewest } from './tale.mjs';
import { LIMIT } from './ja-men.mjs';

const excluded = new Set([...NEVER_OURS, 'gray-wolf', 'german-shepherd', 'american-pit-bull-terrier', 'rottweiler',
    'great-white-shark', 'orca', 'walrus', 'saltwater-crocodile']);
const more = ['giraffe', 'wolverine', 'zebra', 'yak', 'gaur', 'asian-elephant'];

// For each percentage, the first count that reaches it. Some counts skip several percentages.
function curve(animal) {
    const starts = [];
    const top = humanPercent(animal, LIMIT);
    for (let percent = 1; percent <= top; percent++) {
        starts.push(fewest(n => humanPercent(animal, n) >= percent, 0, LIMIT));
    }
    return starts;
}

export function menPool() {
    const pool = [];
    for (const animal of new Set([...HUMAN_OPPONENTS, ...more.map(getAnimal)])) {
        const { slug: s, img, weight_kg: w } = animal;
        if (excluded.has(s) || animal.biome === 'ocean' || animal.group === 'sea') continue;
        const need = menToWin(animal);
        if (need <= 1 || need > LIMIT) continue;
        pool.push({ s, n: ja.names[s].name, w, m: img.src, i: img.thumb || img.src, mirror: !facing.left.includes(s), need, starts: curve(animal) });
    }
    return pool;
}
