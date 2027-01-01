// Keep the catalogue and the English fight model on the build side.
import ja from '../../../data/tongues/ja.json';
import { LISTS, POLL } from './beat.mjs';
import { beatAnimal } from './beat-animals.js';
import { NEVER_OURS } from './extreme-diff.mjs';
import { picture, photoPlace } from './size-html.mjs';
import { getAnimal } from './catalog.js';
import { measured } from './body.js';

const excluded = new Set([...NEVER_OURS,
    'house-cat', 'maine-coon', 'german-shepherd', 'american-pit-bull-terrier', 'rottweiler', 'belgian-malinois',
    'tibetan-mastiff', 'kangal', 'dingo', 'african-wild-dog',
    'king-cobra', 'rattlesnake', 'monitor-lizard', 'komodo-dragon', 'tasmanian-devil'
]);

// Match the poll's wording where it asked about the broader animal.
const asked = { 'bald-eagle': 'ワシ', 'gray-wolf': 'オオカミ', 'saltwater-crocodile': 'ワニ', 'african-elephant': 'ゾウ', 'african-lion': 'ライオン' };
export function beatPool() {
    const pool = [];
    for (const s of LISTS.flat()) {
        const n = ja.names[s]?.name;
        if (excluded.has(s) || !n) continue;
        const animal = beatAnimal(s);
        const { w, h, left, widths, wins } = animal;
        if (wins === 50) continue; // Neither side is favored. Every answer here has a clear side.
        const poll = POLL.said.find(p => p.slug === s);
        const kg = measured(getAnimal(s), 'weight_kg');
        pool.push({ s, n, w, h, left, wins, kg, place: photoPlace(animal),
            m: picture(animal, widths.find(width => width >= 512) || widths.at(-1)), i: picture(animal, widths[0]),
            ...(poll && { poll: { name: asked[s] || n, percent: poll.percent } }) });
    }
    return pool;
}
