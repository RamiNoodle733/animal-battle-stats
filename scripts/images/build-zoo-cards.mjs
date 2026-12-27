// A permanent preview, always the first close-up. Keep the answer out of the filename and text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { hide } from '../../astro/src/lib/again.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = path.join(root, '.cache/astro-dist/images/zoo');
fs.mkdirSync(out, { recursive: true });
for (const [pkg, face, weight] of [['big-shoulders-display', 'Big Shoulders Display', 900], ['inter', 'Inter', 700]]) {
    GlobalFonts.registerFromPath(path.join(root, 'node_modules/@fontsource', pkg, 'files', `${pkg}-latin-${weight}-normal.woff2`), face);
}
for (const { slug, name, order } of JSON.parse(fs.readFileSync(path.join(root, 'data/zoos.json')))) {
    const photo = await loadImage(fs.readFileSync(path.join(root, 'images/zoom', hide(order[0]), '1.webp')));
    const canvas = createCanvas(1200, 630);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#18191d';
    ctx.fillRect(0, 0, 1200, 630);
    ctx.drawImage(photo, 100, 0, 600, 600, 570, 0, 630, 630);
    ctx.fillStyle = '#fffaf0';
    ctx.font = '900 70px "Big Shoulders Display"';
    ctx.fillText(name, 40, 233, 490);
    ctx.fillStyle = '#ffce65';
    ctx.font = '700 34px Inter';
    ctx.fillText('Close-up of the day', 42, 295);
    ctx.font = '700 82px Inter';
    ctx.fillText('What is it?', 38, 430, 490);
    fs.writeFileSync(path.join(out, slug + '.jpg'), await canvas.encode('jpeg', 89));
}
