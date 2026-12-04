#!/usr/bin/env node
// Copies each game's approved art into images/games/<slug>/ as WebP variants (and one 1200x630
// JPEG link preview), and prints every output's size for the game's data file. The sources are
// only read, never changed. Run again after the approved art changes:
//   node scripts/games/import-art.mjs
//
// Where the art comes from (and who approved it): docs/GAMES.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ABS = 'C:/Users/User/Documents/ChatGPT/Animal Battle Stats Roblox/assets/roblox';
const GAME2 = 'C:/Users/User/Documents/Roblox Workflow/03_Games/game-02/art/generated';
const QUIZ = `${GAME2}/2026-12-02-thumbnails`;
// The quiz's lion, retouched on 2026-12-03 (the photo showed the lion's private parts): icon and thumbnails 1 and 2.
const RETOUCH = `${GAME2}/2026-12-03-lion-retouch`;

// Each game's art as its Roblox page shows it (2026-12-03): the icon, then the page's thumbnails in their order there.
// [game slug, output name, source file, widths, crop to 16:9 first]
const JOBS = [
    // Animal Battle Stats: 9 Islands RPG keeps the ABS mark icon and one thumbnail, the gorilla card at -98 (asset 135218022731760).
    ['animal-battle-stats', 'icon', `${ABS}/store-page/2026-12-03/live/live-icon.png`, [256, 512]],
    ['animal-battle-stats', 'key-art', `${ABS}/store-page/hover-video/title/live-thumb-1-gorilla-98.png`, [640, 1280, 1920]],
    // Who Would Win? Animal Quiz: the retouched icon, then 109368267957541, 107949841898204, the orca and the gorilla.
    // (Never the two old lion thumbnails, 98803446136222 and 118529982067415, that Roblox still lists.)
    ['who-would-win-animal-quiz', 'icon', `${RETOUCH}/v3-icon-a-vs.png`, [256, 512]],
    ['who-would-win-animal-quiz', 'key-art', `${RETOUCH}/v3-thumb-1-polar-bear-vs-lion.png`, [640, 1280, 1920]],
    ['who-would-win-animal-quiz', 'how-many-cats', `${RETOUCH}/v3-thumb-2-how-many-cats.png`, [640, 1280]],
    ['who-would-win-animal-quiz', 'orca-vs-shark', `${QUIZ}/v2-thumb-3-orca-vs-shark.png`, [640, 1280]],
    ['who-would-win-animal-quiz', 'gorilla-vs-grizzly', `${QUIZ}/v2-thumb-4-gorilla-vs-grizzly.png`, [640, 1280]]
];
// Link previews (1200x630): the hub's and the quiz page's. (/roblox keeps its own, scripts/images/build-og.js.)
// [slug, source, which edge to keep when the 16:9 picture is cut to 1.9:1]
const PREVIEWS = [
    ['games', `${ABS}/store-page/hover-video/title/live-thumb-1-gorilla-98.png`, 'centre'],
    ['who-would-win-animal-quiz', `${RETOUCH}/v3-thumb-1-polar-bear-vs-lion.png`, 'north']
];

const outDir = (slug) => path.join(root, 'images', 'games', slug);
const report = [];

for (const [slug, name, source, widths, crop] of JOBS) {
    if (!fs.existsSync(source)) throw new Error(`Missing source art: ${source}`);
    fs.mkdirSync(outDir(slug), { recursive: true });
    let base = sharp(source);
    const meta = await base.metadata();
    if (crop) {
        // Center the largest 16:9 box (the slot and the stage are 16:9).
        const height = Math.min(meta.height, Math.round((meta.width * 9) / 16));
        const width = Math.min(meta.width, Math.round((height * 16) / 9));
        base = sharp(await base.extract({ left: Math.floor((meta.width - width) / 2), top: Math.floor((meta.height - height) / 2), width, height }).toBuffer());
    }
    for (const width of widths) {
        const file = path.join(outDir(slug), `${name}-${width}.webp`);
        const info = await base.clone().resize({ width, withoutEnlargement: true }).webp({ quality: name === 'icon' ? 88 : 80, effort: 6 }).toFile(file);
        report.push({ file: path.relative(root, file).replaceAll('\\', '/'), width: info.width, height: info.height, kb: Math.round(info.size / 1024) });
    }
}

for (const [slug, source, position] of PREVIEWS) {
    const dir = slug === 'games' ? path.join(root, 'images', 'games') : outDir(slug);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'preview.jpg');
    const info = await sharp(source).resize({ width: 1200, height: 630, fit: 'cover', position }).jpeg({ quality: 82, mozjpeg: true }).toFile(file);
    report.push({ file: path.relative(root, file).replaceAll('\\', '/'), width: info.width, height: info.height, kb: Math.round(info.size / 1024) });
}

console.table(report);
