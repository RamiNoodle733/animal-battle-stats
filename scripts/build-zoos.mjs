// Run locally with the private list as the only argument. Never put the list in the build.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { unhide } from '../astro/src/lib/again.mjs';

const slugs = ['potter-park', 'sedgwick-county', 'milwaukee-county', 'brevard', 'hogle', 'akron', 'franklin-park', 'blank-park', 'fort-wayne', 'tulsa'];
const photos = JSON.parse(fs.readFileSync(new URL('../data/zoom.json', import.meta.url)));
const available = new Set(photos.map(({ id }) => unhide(id)));

export function buildZoos(list, warn = console.warn) {
    return slugs.map((slug) => {
        const zoo = list.zoos.find(({ zoo }) => zoo.toLowerCase().replaceAll(' ', '-').endsWith(slug + '-zoo'));
        if (!zoo) throw new Error('Missing zoo: ' + slug);
        const { zoo: name, town, ready, left_out, photo_only = {} } = zoo;
        // The hand-made order first, then the animals that got their close-up later.
        const order = [...new Set([...zoo.order, ...Object.keys(photo_only)])].filter((animal) => {
            if (Object.hasOwn(left_out, animal)) return false;
            if (available.has(animal)) return true;
            warn(slug + ': no photo for ' + animal);
            return false;
        });
        if (!order.length) throw new Error('No photos for ' + slug);
        // Only animal names, keyed by our slugs. Never copy an entire source record.
        const aliases = Object.fromEntries(order.map((animal) => [animal, ready[animal]?.zoo_says ?? photo_only[animal]]));
        return { slug, name, town, order, of: name, aliases };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const list = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    const rows = buildZoos(list);
    const write = (file, value) => fs.writeFileSync(new URL('../data/' + file, import.meta.url), JSON.stringify(value, null, 2) + '\n');
    write('zoos.json', rows.map(({ slug, name, town, order, of }) => ({ slug, name, town, order, of })));
    write('zoo-names.json', Object.fromEntries(rows.map(({ slug, aliases }) => [slug, aliases])));
}
