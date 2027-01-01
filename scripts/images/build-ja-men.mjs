// node scripts/images/build-ja-men.mjs (Yu Gothic Bold on Windows, Noto Sans CJK JP on Linux).
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import facing from '../../data/art-facing.json' with { type: 'json' };

const dir = 'images/men';
mkdirSync(dir, { recursive: true });
const human = await sharp('images/human/human.svg', { density: 144 }).resize({ height: 352 }).png().toBuffer();
const gorilla = await sharp('images/animals/gorilla.png').flop(!facing.left.includes('gorilla')).resize({ height: 424 }).png().toBuffer();
const file = 'C:/Windows/Fonts/YuGothB.ttc';
const font = existsSync(file) ? { font: 'Yu Gothic Bold 144', fontfile: file } : { font: 'Noto Sans CJK JP Heavy 144' };
const title = color => sharp({ text: { ...font, text: '<span foreground="' + color + '">何人必要？</span>', rgba: true } })
    .resize({ width: 704 }).png().toBuffer();
const gold = await title('#ffcf38');
const shadow = await title('#100b08');
await sharp('images/games/extreme-diff/land.webp').resize(1200, 630).modulate({ brightness: .76 })
    .composite([
        { input: human, left: 234, top: 227 },
        { input: gorilla, left: 775, top: 155 },
        ...[[0, -4], [-5, 0], [5, 0], [-4, 6], [4, 6], [0, 10]].map(([x, y]) => ({ input: shadow, left: 197 + x, top: 32 + y })),
        { input: gold, left: 197, top: 32 }
    ]).jpeg({ quality: 90 }).toFile(dir + '/preview-ja.jpg');
