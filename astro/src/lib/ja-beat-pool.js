// Keep the catalogue and the English fight model on the build side.
import ja from '../../../data/tongues/small/ja-beat.json';
import { LISTS } from './beat.mjs';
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

export function beatPool({ names, leave_out = [] } = ja) {
    const pool = [];
    for (const s of LISTS.flat()) {
        const n = names[s];
        if (excluded.has(s) || leave_out.includes(s) || !n) continue;
        const animal = beatAnimal(s);
        const { w, h, left, widths, wins } = animal;
        if (wins === 50) continue; // Neither side is favored. Every answer here has a clear side.
        const kg = measured(getAnimal(s), 'weight_kg');
        pool.push({ s, n, w, h, left, wins, kg, place: photoPlace(animal),
            m: picture(animal, widths.find(width => width >= 512) || widths.at(-1)), i: picture(animal, widths[0]) });
    }
    return pool;
}
