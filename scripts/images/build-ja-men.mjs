// node scripts/images/build-ja-men.mjs (Yu Gothic Bold on Windows, Noto Sans CJK JP on Linux).
// The link's picture and the tile: the hundred of the English pages (astro/src/scripts/crowd-scene.js) against one gorilla.
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import facing from '../../data/art-facing.json' with { type: 'json' };

const dir = 'images/men';
mkdirSync(dir, { recursive: true });
const CROWD = [24, 22, 20, 18, 16]; // from the back row to the front one
const shape = await sharp('images/human/human.svg', { density: 144 }).resize({ height: 400 }).png().toBuffer();
const { width, height } = await sharp(shape).metadata();
const crowd = [];
for (const [depth, men] of CROWD.entries()) {
    const h = 204 + depth * 21, from = 30 + depth * 4, to = 660 - depth * 10 - h * width / height, foot = 440 + depth * 29;
    const sprites = await Promise.all(Array.from({ length: 9 }, async (_, i) => {
        const tall = Math.round(h * (.95 + i / 90)), one = await sharp(shape).resize({ height: tall }).png().toBuffer();
        const size = await sharp(one).metadata();
        const dark = { create: { width: size.width, height: size.height, channels: 4, background: { r: 12, g: 9, b: 12, alpha: .66 - depth * .14 } } };
        return sharp(one).composite([{ input: dark, blend: 'atop' }]).png().toBuffer();
    }));
    for (let i = 0; i < men; i += 1) {
        // No two stand alike: a little taller, a little to the side.
        const at = (i * 7 + depth * 5) % 9, odd = at / 9, tall = Math.round(h * (.95 + at / 90));
        crowd.push({ input: sprites[at], left: Math.round(from + (to - from) * i / (men - 1) + (odd - .5) * 9), top: Math.round(foot - tall + (odd - .5) * 5) });
    }
}
const gorilla = await sharp('images/animals/gorilla.png').trim().flop(!facing.left.includes('gorilla')).resize({ height: 420 }).png().toBuffer();
const broad = (await sharp(gorilla).metadata()).width;
const ground = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><filter id="b" x="-20%" y="-150%" width="140%" height="400%"><feGaussianBlur stdDeviation="11"/></filter></defs>'
    + '<ellipse cx="925" cy="572" rx="' + Math.round(broad * .46) + '" ry="20" fill="#000" fill-opacity=".6" filter="url(#b)"/></svg>');
const scene = await sharp('images/games/extreme-diff/land.webp').resize(1200, 630).modulate({ brightness: .76 })
    .composite([{ input: ground, left: 0, top: 0 }, ...crowd, { input: gorilla, left: Math.round(925 - broad / 2), top: 160 }]).png().toBuffer();
await sharp(scene).extract({ left: 40, top: 96, width: 1120, height: 534 }).resize(640, 336, { fit: 'cover' }).webp({ quality: 82 }).toFile(dir + '/tile.webp');

const file = 'C:/Windows/Fonts/YuGothB.ttc';
const font = existsSync(file) ? { font: 'Yu Gothic Bold 144', fontfile: file } : { font: 'Noto Sans CJK JP Heavy 144' };
const title = color => sharp({ text: { ...font, text: '<span foreground="' + color + '">何人必要？</span>', rgba: true } })
    .resize({ width: 704 }).png().toBuffer();
const gold = await title('#ffcf38');
const shadow = await title('#100b08');
await sharp(scene).composite([
    ...[[0, -4], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 10]].map(([x, y]) => ({ input: shadow, left: 248 + x, top: 34 + y })),
    { input: gold, left: 248, top: 34 }
]).jpeg({ quality: 90 }).toFile(dir + '/preview-ja.jpg');
