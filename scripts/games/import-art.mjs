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
const QUIZ = 'C:/Users/User/Documents/Roblox Workflow/03_Games/game-02/art/generated/2026-12-02-thumbnails';

// [game slug, output name, source file, widths, crop to 16:9 first]
const JOBS = [
    ['animal-battle-stats', 'icon', `${ABS}/icon/icon_v4_1024.png`, [256, 512]],
    ['animal-battle-stats', 'key-art', `${ABS}/thumbnails/2026-11-14/source/01_faceoff_3p.png`, [640, 1080], true],
    ['animal-battle-stats', 'duels-won-by-skill', `${ABS}/thumbnails/2026-11-14/02_duels_won_by_skill.png`, [640, 1280]],
    ['animal-battle-stats', 'real-photo-cards', `${ABS}/thumbnails/2026-11-14/03_every_animal_is_a_real_photo_card.png`, [640, 1280]],
    ['animal-battle-stats', 'nine-islands', `${ABS}/thumbnails/2026-11-14/04_nine_islands_to_ride.png`, [640, 1280]],
    ['animal-battle-stats', 'fight-beside-friends', `${ABS}/thumbnails/2026-11-14/05_fight_beside_your_friends.png`, [640, 1280]],
    ['animal-battle-stats', 'guardians-last-stand', `${ABS}/thumbnails/2026-11-14/06_a_guardians_last_stand.png`, [640, 1280]],
    ['who-would-win-animal-quiz', 'icon', `${QUIZ}/v2-icon-a-vs.png`, [256, 512]],
    ['who-would-win-animal-quiz', 'key-art', `${QUIZ}/v2-thumb-1-polar-bear-vs-lion.png`, [640, 1280, 1920]],
    ['who-would-win-animal-quiz', 'how-many-cats', `${QUIZ}/v2-thumb-2-how-many-cats.png`, [640, 1280]],
    ['who-would-win-animal-quiz', 'orca-vs-shark', `${QUIZ}/v2-thumb-3-orca-vs-shark.png`, [640, 1280]],
    ['who-would-win-animal-quiz', 'gorilla-vs-grizzly', `${QUIZ}/v2-thumb-4-gorilla-vs-grizzly.png`, [640, 1280]]
];
// Link previews (1200x630): the hub's and the quiz page's. (/roblox keeps its own, scripts/images/build-og.js.)
// [slug, source, which edge to keep when the 16:9 picture is cut to 1.9:1]
const PREVIEWS = [
    ['games', `${ABS}/thumbnails/2026-11-14/01_who_would_win.png`, 'centre'],
    ['who-would-win-animal-quiz', `${QUIZ}/v2-thumb-1-polar-bear-vs-lion.png`, 'north']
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
