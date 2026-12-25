'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { mark } = require('../data/brand.json');
const { plural } = require('../lib/animal-label.mjs');
const { mirrorArt } = require('../lib/challenge.mjs');
const { crowd } = require('../lib/crowd.mjs');
require('./card-font');

const artwork = [mark, '/images/ui/hex-bg.webp', '/images/ui/vs.svg'];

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

    function side(slug, image, dir, amount, color, light) {
        const animal = roster.get(slug);
        // Keep both the art and the labels clear of the VS badge and diagonal.
        const x = 600 + dir * 326;
        const flip = mirrorArt(slug, dir < 0 ? 'a' : 'b') ? -1 : 1;
        // The current cobra cutout has a detached piece in the lower left.
        // Frame only the main silhouette, and leave future photos untouched.
        const cobra = slug === 'king-cobra' && animal.image.endsWith('/king-cobra-0691a82cb2-512.webp');
        const inset = cobra ? image.width * 0.26 : 0;
        const sourceWidth = image.width - inset;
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

        function fighter(offset, center, width, height, back = 0) {
            const scale = Math.min(width / sourceWidth, height / image.height);
            const w = sourceWidth * scale, h = image.height * scale;
            ctx.save();
            ctx.translate(x + offset, center);
            ctx.scale(flip, 1);
            if (cobra) {
                ctx.beginPath();
                ctx.moveTo(-w, -h);
                ctx.lineTo(w, -h);
                ctx.lineTo(w, h);
                ctx.lineTo(0, h);
                ctx.lineTo(0, 0.32 * h);
                ctx.lineTo(-w, 0.32 * h);
                ctx.closePath();
                ctx.clip();
            }
            if (back) ctx.filter = `brightness(${Math.round(100 - 38 * back)}%)`;
            else {
                ctx.shadowColor = '#000d';
                ctx.shadowBlur = Math.min(18, h * 0.08);
                ctx.shadowOffsetY = Math.min(12, h * 0.05);
            }
            ctx.drawImage(image, inset, 0, sourceWidth, image.height, -w / 2, -h / 2, w, h);
            ctx.restore();
        }

        // All of them stand there like in the arena, up to thirty (lib/crowd.mjs). The Human is a drawn figure, so there
        // is one of it, and the number beside it.
        const [wide, high] = [496, 354];
        const large = slug === 'human' && amount > 1;
        if (large) fighter(0, 277, wide, 274);
        else if (amount === 1) fighter(0, 316, wide, high);
        else {
            const shape = sourceWidth / image.height;
            const spots = crowd(amount);
            const [{ room: [cw, ch, deep], span }] = spots;
            const all = spots.sort((one, other) => one.z - other.z).map(({ x: along, y: back, size }) => {
                const w = size * Math.min((cw / 100) * wide, (ch / 100) * high * shape);
                const h = w / shape;
                const up = back * Math.min(0.94 * (high - h), deep * h);
                return { offset: (along - 0.5) * Math.min(wide - w, span * w), up, w, h, back };
            });
            // The middle of the crowd is as high as a single one's.
            const ground = 316 + Math.max(...all.map(({ up, h }) => up + h)) / 2;
            for (const { offset, up, w, h, back } of all) fighter(offset, ground - up - h / 2, w, h, back);
        }
        const name = slug === 'hippopotamus' ? 'Hippo' : animal.name;
        const label = (amount === 1 ? name : plural(name)).toUpperCase();
        const count = amount.toLocaleString('en-US');
        if (large) text('×' + count, x, 486, 62, 464);
        const caption = amount === 1 || large ? label : count + ' ' + label;
        // Avoid squeezing long species names into one unreadable line.
        ctx.font = '900 76px ABS';
        if (ctx.measureText(caption).width > 700 && caption.includes(' ')) {
            const words = caption.split(' ');
            let split = 1, best = Infinity;
            for (let i = 1; i < words.length; i++) {
                const width = Math.max(ctx.measureText(words.slice(0, i).join(' ')).width,
                    ctx.measureText(words.slice(i).join(' ')).width);
                if (width < best) { best = width; split = i; }
            }
            text(words.slice(0, split).join(' '), x, 544, 54, 464, color);
            text(words.slice(split).join(' '), x, 601, 54, 464, color);
        } else text(caption, x, 578, 76, 464, color);
    }

    side(a, left, -1, na, gold, '#eaaa44');
    side(b, right, 1, nb, blue, '#47acd9');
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
