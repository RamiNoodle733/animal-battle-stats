// node scripts/images/build-rare-road-ar.mjs
// The wordless road is already cropped around the jeep by build-rare-road-ja.
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import road from '../../data/rare/abroad/road/ar.json' with { type: 'json' };

const label = color => sharp({ text: {
    text: '<span foreground="' + color + '">' + road['Never Heard Of It'] + '</span>',
    font: 'Changa ExtraBold 144', fontfile: '.cache/ar-font/Changa.ttf', rgba: true
} }).resize({ width: 820, height: 166, fit: 'inside' }).png().toBuffer();
const ink = await label('#ffcf38');
const shadow = await label('#130e09');
const { width } = await sharp(ink).metadata();
const left = Math.round((1200 - width) / 2), top = 36;
const outline = [[0, -5], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 9]];
mkdirSync('images/ar-rare', { recursive: true });
await sharp('images/road/preview-ja.jpg')
    .composite([...outline.map(([x, y]) => ({ input: shadow, left: left + x, top: top + y })), { input: ink, left, top }])
    .jpeg({ quality: 91 }).toFile('images/ar-rare/preview-ar.jpg');
