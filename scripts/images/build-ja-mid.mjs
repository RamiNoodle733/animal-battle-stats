// node scripts/images/build-ja-mid.mjs
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import award from '../../data/most-mid.json' with { type: 'json' };
import copy from '../../data/tongues/small/ja-mid.json' with { type: 'json' };
import facing from '../../data/art-facing.json' with { type: 'json' };

const { winner } = award;
const dir = 'images/ja-mid';
mkdirSync(dir, { recursive: true });
const file = 'C:/Windows/Fonts/YuGothB.ttc';
const font = existsSync(file) ? { font: 'Yu Gothic Bold 144', fontfile: file } : { font: 'Noto Sans CJK JP Heavy 144' };
async function label(words, color, width, left, top) {
    const ink = fill => sharp({ text: { ...font, text: '<span foreground="' + fill + '">' + words + '</span>', rgba: true } })
        .resize({ width }).png().toBuffer();
    const shadow = await ink('#130e09');
    return [...[[0, -4], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 9]].map(([x, y]) => ({ input: shadow, left: left + x, top: top + y })),
        { input: await ink(color), left, top }];
}

const alpaca = await sharp('images/animals/' + winner.slug + '.png').trim().flop(facing.left.includes(winner.slug))
    .resize(490, 440, { fit: 'contain', background: '#0000' }).png().toBuffer();
const scene = await sharp('images/games/extreme-diff/land.webp').resize(1200, 630).modulate({ brightness: .68 })
    .composite([{ input: alpaca, left: 32, top: 142 },
        ...await label(copy.headline, '#ffcf38', 1030, 90, 35),
        ...await label(copy.intro, '#fff5de', 545, 536, 218),
        ...await label(winner.won + copy.won + ' − ' + winner.lost + copy.lost, '#ffcf38', 630, 496, 314),
        ...await label(copy.middle, '#fff5de', 308, 654, 464)])
    .png().toBuffer();
await sharp(scene).jpeg({ quality: 90 }).toFile(dir + '/preview-ja.jpg');
await sharp(scene).resize(640, 336).webp({ quality: 84 }).toFile(dir + '/tile.webp');
