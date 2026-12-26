// Makes the pictures of the game out of cut-out photos: photos/animals and photos/shapes.json. Only animals named
// in photos.json. Run: node playable/tools/photos.mjs <folder of cut-outs> [<another one> …]   (a later folder wins)
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const folders = process.argv.slice(2).reverse();
const own = JSON.parse(await readFile(path.join(root, 'photos.json'), 'utf8'));
const there = async (file) => access(file).then(() => true, () => false);
const shapesFile = path.join(root, 'photos/shapes.json');
const shapes = await there(shapesFile) ? JSON.parse(await readFile(shapesFile, 'utf8')) : {};
const kept = (slug) => path.join(root, 'photos/animals', `${slug}.webp`);
await mkdir(path.join(root, 'photos/animals'), { recursive: true });
// The whole game stays under 4 MB, so every photo gets the best look that fits: a dolphin stays large, a hedgehog's spines cost more.
const MOST = 14600;
const LOOKS = [[560, 74], [540, 68], [520, 62], [500, 56], [470, 52], [440, 48], [400, 44], [380, 38]];

async function picture(source, slug) {
    const { data, info } = await sharp(source).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    let [left, top, right, bottom, solid] = [info.width, info.height, -1, -1, 0];
    for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
            const alpha = data[y * info.width + x];
            if (alpha > 128) solid += 1;
            if (alpha <= 12) continue;
            left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
    }
    const [width, height] = [right - left + 1, bottom - top + 1];
    const cut = sharp(source).extract({ left, top, width, height });
    let file = null;
    for (const [size, quality] of LOOKS) {
        file = await cut.clone().resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).webp({ quality, alphaQuality: 80, effort: 6, smartSubsample: quality > 60 }).toBuffer();
        if (file.length <= (size > 400 ? MOST : MOST * 1.2)) break;
    }
    await writeFile(kept(slug), file);
    const short = (value) => Math.round(value * 1000) / 1000;
    return [short(width / height), short(solid / (width * height))];
}
let made = 0;
const waiting = Object.keys(own).sort();
await Promise.all(Array.from({ length: 6 }, async () => { while (waiting.length) await one(waiting.shift()); }));
async function one(slug) {
    let file = null;
    for (const folder of folders) if (!file && await there(path.join(folder, `${slug}.png`))) file = path.join(folder, `${slug}.png`);
    if (!file) { if (!shapes[slug]) throw new Error(`${slug}: no cut-out`); return; }
    shapes[slug] = await picture(file, slug);
    made += 1;
}
for (const slug of Object.keys(shapes)) if (!own[slug]) { delete shapes[slug]; await rm(kept(slug), { force: true }); }
await writeFile(shapesFile, `{\n${Object.keys(shapes).sort().map((slug) => `  "${slug}": ${JSON.stringify(shapes[slug])}`).join(',\n')}\n}\n`);
console.log(`${made} made, ${(await readdir(path.join(root, 'photos/animals'))).length} in all`);
