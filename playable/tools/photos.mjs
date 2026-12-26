// Makes the pictures of the game out of cut-out photos: photos/big, photos/small and photos/shapes.json. Only animals named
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
for (const size of ['big', 'small']) await mkdir(path.join(root, 'photos', size), { recursive: true });

async function picture(file, slug) {
    const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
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
    const cut = sharp(file).extract({ left, top, width, height });
    const to = (size) => path.join(root, 'photos', size, `${slug}.webp`);
    await cut.clone().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78, alphaQuality: 88, effort: 6 }).toFile(to('big'));
    await cut.clone().resize({ width: 200, height: 160, fit: 'inside', withoutEnlargement: true }).webp({ quality: 76, effort: 6 }).toFile(to('small'));
    const short = (value) => Math.round(value * 1000) / 1000;
    return [short(width / height), short(solid / (width * height))];
}
let made = 0;
for (const slug of Object.keys(own).sort()) {
    let file = null;
    for (const folder of folders) if (!file && await there(path.join(folder, `${slug}.png`))) file = path.join(folder, `${slug}.png`);
    if (!file) { if (!shapes[slug]) throw new Error(`${slug}: no cut-out`); continue; }
    shapes[slug] = await picture(file, slug);
    made += 1;
}
for (const slug of Object.keys(shapes)) if (!own[slug]) { delete shapes[slug]; for (const size of ['big', 'small']) await rm(path.join(root, 'photos', size, `${slug}.webp`), { force: true }); }
await writeFile(shapesFile, `{\n${Object.keys(shapes).sort().map((slug) => `  "${slug}": ${JSON.stringify(shapes[slug])}`).join(',\n')}\n}\n`);
console.log(`${made} made, ${(await readdir(path.join(root, 'photos/big'))).length} in all`);
