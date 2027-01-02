// Compact roster for client-side search, filters and the compare tool.
import { animals, compactTraits } from '../../lib/catalog.js';
import { speedKmh } from '../../lib/measurements.mjs';
import otherNames from '../../../../data/animal-other-names.json';
import facing from '../../../../data/art-facing.json';

export function GET() {
    const list = animals.map((animal) => ({
        n: animal.name,
        s: animal.slug,
        o: otherNames[animal.slug],
        sci: animal.scientific_name,
        t: animal.type,
        c: animal.class,
        g: animal.group,
        b: animal.biome,
        tier: animal.tier,
        p: animal.powerIndex,
        r: animal.rank,
        i: animal.img.thumb,
        m: animal.img.variants[1]?.src || animal.img.thumb,
        ar: animal.img.ar,
        k: animal.img.k,
        atk: animal.attack,
        def: animal.defense,
        agi: animal.agility,
        sta: animal.stamina,
        int: animal.intelligence,
        spl: animal.special,
        w: animal.weight_kg,
        v: animal.speed_mps,
        labels: animal.labels,
        kmh: animal.speed_mps > 0 && animal.speed_mps < 3 ? speedKmh(animal.speed_mps) : undefined,
        len: animal.length_cm,
        ht: animal.height_cm,
        bf: animal.bite_force_n || 0,
        ls: animal.lifespan_years,
        ab: (animal.special_abilities || []).slice(0, 2),
        cls: animal.class,
        res: animal.researched ? 1 : 0,
        lf: facing.left.includes(animal.slug) ? 1 : undefined, // the cutout looks left
        ...compactTraits(animal.name)
    }));
    return new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } });
}
