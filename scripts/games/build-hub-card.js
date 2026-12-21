'use strict';

// Run with node scripts/games/build-hub-card.js when the featured rounds change.
// Add --wolves to render only the Nine Wolves invitation.
// Like the Roblox game art, the JPEG is checked in so Astro can stamp its URL
// from the final bytes before the production build copies images/ into dist/.
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const { mark } = require('../../data/brand.json');
const { images } = require('../../astro/src/scripts/clip-quiz/questions.json');

const root = path.resolve(__dirname, '../..');
const canvas = createCanvas(1200, 630);
const ctx = canvas.getContext('2d');
const gold = '#ffcf46';
const white = '#f7fbff';

function label(x, baseline, size, maxWidth, parts) {
    ctx.font = size + 'px ABS';
    const widths = parts.map(([text]) => ctx.measureText(text).width);
    const width = widths.reduce((a, b) => a + b);
    const scale = Math.min(1, maxWidth / width);
    ctx.save();
    ctx.translate(x - width * scale / 2, baseline);
    ctx.scale(scale, scale);
    ctx.shadowColor = '#020914';
    ctx.shadowOffsetY = 5;
    ctx.shadowBlur = 8;
    for (const [i, [text, color = white]] of parts.entries()) {
        ctx.fillStyle = color;
        ctx.fillText(text, 0, 0);
        ctx.translate(widths[i], 0);
    }
    ctx.restore();
}

function portrait(image, x, y, width, angle = 0, flip = false) {
    const height = width * image.height / image.width;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (flip) ctx.scale(-1, 1);
    ctx.shadowColor = '#02081799';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 10;
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    ctx.restore();
}

async function build(wolves) {
    const font = 'node_modules/@fontsource/big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2';
    if (!GlobalFonts.registerFromPath(path.join(root, font), 'ABS')) throw new Error('Missing ABS display font');
    const files = wolves ? ['images/ui/biome-forest.webp', 'images/animals/gray-wolf.png',
        'images/animals/grizzly-bear.png', 'images/animals/gorilla.png', 'astro/public/clip-quiz/' + images.vs]
        : ['images/ui/biome-ocean.webp', 'images/animals/orca.png',
            'astro/public/clip-quiz/' + images.goose, 'astro/public/clip-quiz/' + images.tuna];
    const [logo, hex, biome, ...art] = await Promise.all([mark, 'images/ui/hex-bg.webp', ...files]
        .map(file => loadImage(path.join(root, file))));

    ctx.fillStyle = ctx.createPattern(hex, 'repeat');
    ctx.fillRect(0, 0, 1200, 630);
    ctx.fillStyle = '#060d17a6';
    ctx.fillRect(0, 0, 1200, 630);
    ctx.drawImage(logo, 40, 10, 82, 82);
    label(335, 71, 52, 384, [['ANIMAL BATTLE STATS']]);
    label(946, 71, 52, 420, [[wolves ? 'PLAY WITH A FRIEND' : 'PLAY IN YOUR BROWSER', gold]]);

    // Separate the two games with a bevel. The orca pair is a portrait,
    // while the quiz shows every member of both teams facing each other.
    const left = wolves ? [282, '#baffbc', '#0d5036'] : [282, '#6feaff', '#003550'];
    for (const [x, light, dark] of [left, [879, '#ffdf88', '#77300c']]) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(602, 102);
        ctx.lineTo(x < 600 ? 0 : 1200, 102);
        ctx.lineTo(x < 600 ? 0 : 1200, 630);
        ctx.lineTo(504, 630);
        ctx.closePath();
        ctx.clip();
        const glow = ctx.createRadialGradient(x, 288, 15, x, 290, 390);
        glow.addColorStop(0, light);
        glow.addColorStop(1, dark);
        ctx.fillStyle = glow;
        ctx.globalAlpha = 0.93;
        ctx.fillRect(0, 102, 1200, 528);
        if (x < 600) ctx.drawImage(biome, 0, 102, 608, 870);
        const fade = ctx.createLinearGradient(0, 313, 0, 610);
        fade.addColorStop(0, '#050a1200');
        fade.addColorStop(0.74, '#050a12e8');
        fade.addColorStop(1, '#050a12');
        ctx.fillStyle = fade;
        ctx.fillRect(0, 310, 1200, 320);
        ctx.restore();
    }
    ctx.fillStyle = '#ffffff70';
    ctx.fillRect(0, 101, 1200, 2);
    ctx.beginPath();
    ctx.moveTo(602, 102);
    ctx.lineTo(504, 630);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0b121d';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#afc0d1';
    ctx.stroke();

    if (wolves) drawWolves(...art);
    else drawOcean(...art);
    const name = wolves ? 'nine-wolves.jpg' : 'six-orcas-geese-tuna.jpg';
    fs.writeFileSync(path.join(root, 'images/games', name), await canvas.encode('jpeg', 91));
}

function drawOcean(orca, goose, tuna) {
    portrait(orca, 283, 291, 526, -0.08, true);
    for (let i = 0; i < 6; i++) {
        const col = i % 3, row = Math.floor(i / 3);
        portrait(goose, 652 + 88 * col - 25 * row, 226 + 133 * row - 8 * col, 108);
    }
    portrait(tuna, 1020, 288, 307, -0.24);
    label(264, 575, 122, 445, [['SIX ', gold], ['ORCAS']]);
    label(858, 575, 99, 589, [['6 ', gold], ['GEESE VS '], ['1 ', gold], ['TUNA']]);
}

function drawWolves(wolf, bear, gorilla, vs) {
    // Countable pack, unrelated to how the player assigns it to fights.
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            portrait(wolf, 130 + col * 174 - row * 17, 187 + row * 110 - col * 9, 171, -0.07);
        }
    }
    portrait(bear, 716, 291, 270, 0, true);
    portrait(gorilla, 951, 280, 147);
    portrait(gorilla, 1109, 280, 147, 0, true);
    portrait(vs, 861, 303, 90);
    label(264, 575, 114, 445, [['NINE ', gold], ['WOLVES']]);
    label(858, 575, 99, 589, [['1 ', gold], ['GRIZZLY VS '], ['2 ', gold], ['GORILLAS']]);
}

build(process.argv.includes('--wolves')).catch(error => { console.error(error); process.exitCode = 1; });
