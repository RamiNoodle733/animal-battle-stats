'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { GlobalFonts, createCanvas, loadImage } = require('@napi-rs/canvas');
const { mark } = require('../data/brand.json');
const { team } = require('./challenge-preview');

const artwork = [mark, '/images/ui/hex-bg.webp', '/images/ui/vs.svg'];
GlobalFonts.registerFromPath(require.resolve('@fontsource/big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2'), 'ABS');

async function loadArt(file) {
    if (!file.endsWith('.svg')) return loadImage(file);
    // Skia expects the older xlink spelling for the human silhouette's <use>.
    const svg = (await readFile(file, 'utf8'))
        .replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
        .replace('<use href=', '<use xlink:href=')
        .replace('width="140" height="104"', 'width="420" height="312"');
    return loadImage(Buffer.from(svg));
}

async function renderCard(root, roster, round) {
    const { a, b, na, nb, arena } = round;
    const [logo, hex, vs, left, right] = await Promise.all(
        [...artwork, roster.get(a).image, roster.get(b).image].map(file => loadArt(path.join(root, file)))
    );
    const canvas = createCanvas(1200, 630);
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.imageSmoothingQuality = 'high';
    const gold = '#ffce49', blue = '#84defe';

    function text(value, x, y, size, maxWidth, color = '#fff') {
        ctx.font = `900 ${size}px ABS`;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y, maxWidth);
    }

    function side(image, dir, amount, name, color, light) {
        const x = 600 + dir * 300;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(600 + dir * 600, 0);
        ctx.lineTo(657, 0);
        ctx.lineTo(543, 630);
        ctx.lineTo(600 + dir * 600, 630);
        ctx.clip();
        const halo = ctx.createRadialGradient(x, 320, 5, x, 320, 396);
        halo.addColorStop(0, light);
        halo.addColorStop(1, '#090b10');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, 1200, 630);
        ctx.globalAlpha = 0.36;
        ctx.fillStyle = ctx.createPattern(hex, 'repeat');
        ctx.fillRect(0, 0, 1200, 630);
        ctx.globalAlpha = 1;
        const shade = ctx.createLinearGradient(0, 0, 0, 630);
        for (const [stop, alpha] of [[0, 0.94], [0.28, 0], [0.6, 0], [0.84, 0.9], [1, 1]]) {
            shade.addColorStop(stop, `rgba(6,8,12,${alpha})`);
        }
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, 1200, 630);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1200, 6);
        ctx.fillRect(0, 624, 1200, 6);
        ctx.restore();

        function fighter(offset, center, width, height, alpha) {
            const scale = Math.min(width / image.width, height / image.height);
            const w = image.width * scale, h = image.height * scale;
            ctx.save();
            ctx.translate(x + offset * dir, center);
            ctx.scale(dir, 1);
            ctx.shadowColor = '#000d';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 12;
            ctx.globalAlpha = alpha;
            ctx.drawImage(image, -w / 2, -h / 2, w, h);
            ctx.restore();
        }
        // Keep the exact count in the label even when drawing a crowd.
        if (amount === 1) fighter(0, 316, 506, 346, 1);
        else if (image.width > image.height) {
            fighter(131, 245, 257, 196, 0.89);
            if (amount > 2) fighter(-98, 239, 230, 184, 0.89);
            fighter(amount > 2 ? 12 : -42, 377, 360, 234, 1);
        } else {
            fighter(133, 291, 252, 272, 0.91);
            if (amount > 2) fighter(-117, 291, 212, 272, 0.91);
            fighter(amount > 2 ? 10 : -68, 329, 320, 335, 1);
        }
        const label = name.toUpperCase();
        ctx.font = '900 76px ABS';
        if (amount > 1 && ctx.measureText(label).width > 800) {
            const split = label.indexOf(' ');
            text(label.slice(0, split), x, 537, 50, 502, '#fff');
            text(label.slice(split + 1), x, 592, 57, 502, color);
        } else text(label, x, 578, 76, 512, color);
    }

    side(left, -1, na, team(roster, a, na), gold, '#eaaa44');
    side(right, 1, nb, team(roster, b, nb), blue, '#47acd9');
    const seam = ctx.createLinearGradient(0, 110, 0, 524);
    seam.addColorStop(0, '#ffffff00');
    seam.addColorStop(0.5, '#fff');
    seam.addColorStop(1, '#ffffff00');
    ctx.strokeStyle = seam;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(637, 110);
    ctx.lineTo(562, 524);
    ctx.stroke();
    ctx.drawImage(vs, 460, 211, 280, 208);
    ctx.drawImage(logo, 35, 33, 97, 97);
    text('WHO WOULD WIN?', 600, 114, 98, 810);
    if (arena !== 'neutral') text(arena === 'water' ? 'DEEP WATER' : 'ON LAND', 600, 435, 34, 148);
    try {
        return await canvas.encode('jpeg', 90);
    } finally {
        canvas.width = canvas.height = 1;
    }
}

module.exports = { renderCard, artwork };
