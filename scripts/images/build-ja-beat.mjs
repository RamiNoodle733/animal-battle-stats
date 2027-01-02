// node scripts/images/build-ja-beat.mjs [language]. Use the same arena, photo and silhouette as build-ja-men.
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { BEAT_LANGS } from '../../astro/src/lib/beat-editions.mjs';
import facing from '../../data/art-facing.json' with { type: 'json' };

const lang = process.argv[2] || 'ja';
if (!BEAT_LANGS.includes(lang)) throw new Error('Expected one of ' + BEAT_LANGS.join(', '));
const { default: copy } = await import('../../data/tongues/small/' + lang + '-beat.json', { with: { type: 'json' } });
const dir = 'images/' + lang + '-beat';
mkdirSync(dir, { recursive: true });
const human = await sharp('images/human/human.svg', { density: 144 }).resize({ height: 204 }).png().toBuffer();
// Both at true size: 360 cm against 175 cm.
const elephant = await sharp('images/animals/african-elephant.png').trim().flop(!facing.left.includes('african-elephant')).resize({ height: 420 }).png().toBuffer();
const file = 'C:/Windows/Fonts/YuGothB.ttc';
const font = lang === 'ar' ? { font: 'Changa ExtraBold 144', fontfile: '.cache/ar-font/Changa.ttf' }
    : lang === 'ko' ? { font: 'Malgun Gothic Bold 144', fontfile: 'C:/Windows/Fonts/malgunbd.ttf' }
    : existsSync(file) ? { font: 'Yu Gothic Bold 144', fontfile: file } : { font: 'Noto Sans CJK JP Heavy 144' };
async function label(words, color, width, left, top) {
    const ink = fill => sharp({ text: { ...font, text: '<span foreground="' + fill + '">' + words + '</span>', rgba: true } })
        .resize({ width }).png().toBuffer();
    const shadow = await ink('#130e09');
    return [...[[0, -4], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 9]].map(([x, y]) => ({ input: shadow, left: left + x, top: top + y })),
        { input: await ink(color), left, top }];
}

const labels = lang === 'ar'
    ? [...await label(copy.title, '#ffcf38', 455, 372, 18), ...await label(copy.subtitle, '#fff5de', 230, 232, 274)]
    : [...await label(copy.title, '#ffcf38', 872, 177, 26), ...await label(copy.subtitle, '#fff5de', ...(lang === 'ko' ? [272, 214, 292] : [201, 260, 300]))];
const scene = await sharp('images/games/extreme-diff/land.webp').resize(1200, 630).modulate({ brightness: .72 })
    .composite([{ input: elephant, left: 492, top: 162 }, { input: human, left: 318, top: 378 }, ...labels])
    .png().toBuffer();
await sharp(scene).jpeg({ quality: 90 }).toFile(dir + '/preview-' + lang + '.jpg');
if (lang === 'ja') await sharp(scene).resize(640, 336).webp({ quality: 84 }).toFile(dir + '/tile.webp');
