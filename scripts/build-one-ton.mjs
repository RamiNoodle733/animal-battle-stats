// Run by hand once. A change to this file's output would also change old links.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import records from '../animal_stats.json' with { type: 'json' };
import pools from '../data/extreme-diff-fighters.json' with { type: 'json' };
import metrics from '../lib/animal-metrics.js';
import traits from '../lib/battle-traits.js';
import engine from '../js/battle-engine.js';
import { canFight, fight } from '../astro/src/lib/extreme-diff.mjs';

// The same rated animals and ground rules as catalog.js, without needing an image build.
export const land = new Map(metrics.rankAnimals(records)
    .filter(a => canFight(traits.compact(a.name), 'land'))
    .map(a => [a.slug, traits.withTraits(a)]));

export function counts() {
    return Object.fromEntries(pools.land.map(slug => [slug, [...land].filter(([s, a]) =>
        s !== slug && fight(engine, a, land.get(slug), 'land').end === 'win').length]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    writeFileSync(new URL('../data/one-ton.json', import.meta.url), JSON.stringify(counts(), null, 2) + '\n', { flag: 'wx' });
}
