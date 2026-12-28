'use strict';

const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
require('./card-font');

async function drawRound(root, { maker }, animal) {
    const image = await loadImage(path.join(root, animal.image));
    const canvas = createCanvas(1200, 630);
    try {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#151517';
        ctx.fillRect(0, 0, 1200, 630);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffc933';
        ctx.font = '900 74px ABS';
        ctx.fillText(maker + ' made 7 fights', 600, 146, 1080);
        const size = 144;
        for (let i = 0; i < 7; i++) {
            const x = 48 + i * 160;
            ctx.fillStyle = '#28282b';
            ctx.fillRect(x, 231, size, size);
            if (i) {
                ctx.fillStyle = '#ffc933';
                ctx.fillText('?', x + size / 2, 330);
            } else {
                const scale = size / Math.max(image.width, image.height);
                const w = image.width * scale;
                const h = image.height * scale;
                ctx.drawImage(image, x + (size - w) / 2, 231 + (size - h) / 2, w, h);
            }
        }
        ctx.fillStyle = '#fff';
        ctx.font = '900 62px ABS';
        ctx.fillText('Win, but only barely', 600, 526);
        return await canvas.encode('jpeg', 90);
    } finally {
        canvas.width = canvas.height = 1;
    }
}

module.exports = { drawRound };
