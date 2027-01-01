// The pictures of animals that are only in another maker's Roblox game (data/guest-animals.json), in the sizes that
// build-variants.js makes of ours. It runs right after that one and adds them to the same folder and list. A step of its own,
// because a change in build-variants.js encodes every photo and draws every card again.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import guests from '../../data/guest-animals.json' with { type: 'json' };

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, '.cache', 'image-variants');
const list = path.join(out, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(list, 'utf8'));
for (const [slug, { image }] of Object.entries(guests.animals)) {
    const photo = fs.readFileSync(path.join(root, image));
    const hash = createHash('sha1').update(photo).digest('hex').slice(0, 10);
    const { data: alpha, info: { width, height } } = await sharp(photo).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const make = async (wide, quality = 82) => {
        const name = `${slug}-${hash}-${wide}.webp`;
        const made = await sharp(photo).resize({ width: Math.min(wide, width) }).webp({ quality, alphaQuality: 90, effort: 5 }).toFile(path.join(out, name));
        return { src: '/images/animals/v/' + name, width: made.width, height: made.height };
    };
    const variants = [];
    for (const wide of [256, 512, 960]) if (!variants.length || wide <= width) variants.push(await make(wide));
    const fill = Math.round(alpha.reduce((sum, a) => sum + (a > 128), 0) / alpha.length * 1000) / 1000;
    manifest[slug] = { hash, width, height, transparent: true, fill, variants, tiny: await make(128, 80) };
}
fs.writeFileSync(list, JSON.stringify(manifest, null, 1) + '\n');
console.log(`Guest pictures: ${Object.keys(guests.animals).join(', ')}.`);
