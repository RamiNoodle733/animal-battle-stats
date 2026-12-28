// At build time, join the scientific names to the book's stable record names.
import fs from 'node:fs';
import path from 'node:path';
import { bookOf, keyOf } from '../../../lib/rare.mjs';
import profiles from '../../../../../data/animal-profiles.json';

export function GET() {
    const folder = path.resolve('data', 'rare', 'names');
    const book = bookOf(...fs.readdirSync(folder).map(file => JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'))));
    const entries = new Map();
    for (const [slug, { scientificName }] of Object.entries(profiles.animals)) {
        // A generic species doesn't identify a breed, a domesticated form or a hybrid.
        if (scientificName === 'Canis familiaris' || ['maine-coon', 'fighting-bull', 'fancy-rat', 'africanized-honey-bee'].includes(slug)) continue;
        const records = book.get(keyOf(scientificName)) || book.get(keyOf(scientificName.split(' ').slice(0, 2).join(' ')));
        if (!records) continue;
        // Prefer Bengal tiger to Tiger, and Reticulated Python to the duplicate Python.
        const exact = records.find(({ animal }) => keyOf(animal[0]) === keyOf(slug));
        const name = (exact || records[0]).animal[0];
        if (exact || !entries.has(name)) entries.set(name, slug);
    }
    return Response.json(Object.fromEntries(entries));
}
