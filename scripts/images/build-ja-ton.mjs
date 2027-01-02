// node scripts/images/build-ja-ton.mjs
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { land } from '../build-one-ton.mjs';
import facing from '../../data/art-facing.json' with { type: 'json' };
import words from '../../data/tongues/small/ja-ton.json' with { type: 'json' };

const dir = 'images/ja-ton';
const cast = [
    ['polar-bear', 230, 425, 325, false],
    ['zebra', 590, 370, 360, true],
    ['bengal-tiger', 960, 455, 310, true]
];
if (cast.reduce((kg, [slug]) => kg + land.get(slug).weight_kg, 0) !== 1000) throw Error('Check the weights');
const photos = await Promise.all(cast.map(async ([slug, x, width, height, left]) => {
    const { data, info } = await sharp('images/animals/' + slug + '.png').trim()
        .flop(facing.left.includes(slug) !== left).resize(width, height, { fit: 'inside' })
        .png().toBuffer({ resolveWithObject: true });
    return { input: data, left: x - Math.round(info.width / 2), top: 597 - info.height };
}));
const file = 'C:/Windows/Fonts/YuGothB.ttc';
const font = existsSync(file) ? { font: 'Yu Gothic Bold 144', fontfile: file } : { font: 'Noto Sans CJK JP Heavy 144' };
async function label(text, color, width, top) {
    const ink = fill => sharp({ text: { ...font, text: '<span foreground="' + fill + '">' + text + '</span>', rgba: true } })
        .resize({ width }).png().toBuffer();
    const shadow = await ink('#130e09'), left = (1200 - width) / 2;
    return [...[[0, -4], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 9]].map(([x, y]) => ({ input: shadow, left: left + x, top: top + y })),
        { input: await ink(color), left, top }];
}
const scene = await sharp('images/games/extreme-diff/land.webp').resize(1200, 630).modulate({ brightness: .72 })
    .composite([...photos, ...await label(words['One Ton of Animals'], '#ffcf38', 650, 19),
        ...await label(words['1,000 kg'], '#fff5de', 260, 175)]).png().toBuffer();
mkdirSync(dir, { recursive: true });
await sharp(scene).jpeg({ quality: 90 }).toFile(dir + '/preview-ja.jpg');
await sharp(scene).resize(640, 336).webp({ quality: 84 }).toFile(dir + '/tile.webp');
