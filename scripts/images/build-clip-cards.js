'use strict';

// Eight static JPEGs, built from the same photos, illustration, font and VS
// graphic as the guest quiz. No request-time rendering or outside image fetch.
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const { clips, pack, images } = require('../../astro/src/scripts/clip-quiz/questions.json');
const { cardPath } = require('../../server/clip-preview');
const { mark } = require('../../data/brand.json');
const root = path.resolve(__dirname, '../..');
const art = path.join(root, 'astro/public/clip-quiz');
const gold = '#ffdb60';
const ink = '#06142d';

// Labels describe the starting question, never the result or initial slider value.
// In particular, the suggested answer at pack[id][5] must stay off the two search cards.
const panels = {
    squid: ['Giant squid', 'Colossal squid', 'vs'],
    gators: ['1 giraffe', '? alligators', '='],
    tuna: ['6 geese', '1 tuna', 'vs'],
    capybara: ['Capybara', 'Pick a reptile', 'vs', 'mystery'],
    octopus: ['? octopuses', '1 bison', 'vs'],
    camel: ['? meters', '1.05 m red fox', 'scale'],
    seal: ['Seal', 'Pick a rival', 'vs', 'mystery'],
    python: ['1 python', '? house cats', '=']
};

function rect(c, x, y, width, height, radius, fill) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, radius);
    c.fill();
}

// Center the prompt as one unit, highlighting the same phrase as the game.
function label(c, x, y, size, width, text, accent = '') {
    const line = text + (accent ? ' ' + accent : '');
    c.font = size + 'px Luck';
    size = Math.min(size, Math.floor(size * width / c.measureText(line).width));
    c.font = size + 'px Luck';
    const metrics = c.measureText(line);
    const left = x - metrics.width / 2;
    const baseline = y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    c.lineJoin = 'round';
    c.lineWidth = size * 0.09;
    c.strokeStyle = ink;
    c.strokeText(line, left, baseline + size * 0.045);
    c.fillStyle = '#fff';
    c.fillText(text, left, baseline);
    c.fillStyle = gold;
    if (accent) c.fillText(accent, left + metrics.width - c.measureText(accent).width, baseline);
}

function tile(c, x, red, text) {
    const fill = c.createRadialGradient(x, 357, 35, x, 357, 320);
    fill.addColorStop(0, red ? '#fff5ce' : '#f5ffff');
    fill.addColorStop(1, red ? '#f35e4f' : '#2098fc');
    rect(c, x - 273, 197, 546, 404, 36, red ? '#dd4047' : '#0669cd');
    rect(c, x - 267, 203, 534, 308, 31, fill);
    c.save();
    c.clip();
    c.fillStyle = '#ffffff30';
    for (let i = 0; i < 24; i++) {
        c.beginPath();
        c.moveTo(x, 357);
        c.arc(x, 357, 350, Math.PI * i / 12, Math.PI * (i + 0.5) / 12);
        c.fill();
    }
    c.restore();
    label(c, x, 556, 58, 476, text);
}

async function draw({ id, n }, logo, vs) {
    const [mode, title, accent, , a, b] = pack[id];
    const [left, right, operator, mystery] = panels[id];
    const canvas = createCanvas(1200, 630);
    const c = canvas.getContext('2d');
    const bg = c.createRadialGradient(600, 320, 90, 600, 320, 720);
    bg.addColorStop(0, '#214877');
    bg.addColorStop(1, '#061329');
    c.fillStyle = bg;
    c.fillRect(0, 0, 1200, 630);
    c.fillStyle = '#ffffff0c';
    for (let i = 0; i < 1200; i += 15) {
        for (let j = 0; j < 630; j += 15) c.fillRect(i, j, 3, 3);
    }
    c.drawImage(logo, 42, 16, 66, 66);
    label(c, 290, 51, 36, 338, 'Animal', 'Battle Stats');
    label(c, 961, 51, 36, 395, mode, '· Clip ' + n);
    label(c, 600, 135, 88, 1110, title, accent);

    tile(c, 313, false, left);
    tile(c, 887, true, right);
    async function photo(key, x) {
        const img = await loadImage(path.join(art, images[key]));
        const flock = key === 'goose';
        const tilt = { 'giant-squid': -0.37, 'colossal-squid': -0.2 }[key] || 0;
        const scale = Math.min((flock ? 140 : 433) / img.width, (flock ? 137 : 277) / img.height);
        const w = img.width * scale, h = img.height * scale;
        for (let i = 0; i < (flock ? 6 : 1); i++) {
            c.save();
            c.translate(x + (x < 600 ? -8 : 8) + (flock ? (i % 3 - 1) * 151 : 0), 357 + (flock ? (i < 3 ? -71 : 71) : 0));
            if (['colossal-squid', 'capybara', 'bison', 'alligator', 'house-cat'].includes(key)) c.scale(-1, 1);
            c.rotate(tilt);
            c.shadowColor = '#091d4870';
            c.shadowBlur = 11;
            c.shadowOffsetY = 7;
            c.drawImage(img, -w / 2, -h / 2, w, h);
            c.restore();
        }
    }
    await photo(a, 313);
    if (mystery) label(c, 887, 351, 303, 300, '?');
    else await photo(b, 887);
    if (operator === 'vs') c.drawImage(vs, 520, 298, 160, 118);
    if (operator === '=') {
        for (const y of [316, 366]) rect(c, 534, y, 132, 35, 9, ink);
        for (const y of [322, 372]) rect(c, 540, y, 120, 21, 5, gold);
    }
    const file = path.join(root, 'dist', cardPath(n));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, await canvas.encode('jpeg', 90));
}

async function build() {
    if (!GlobalFonts.registerFromPath(path.join(art, 'lucky-0c9f24dd69.woff2'), 'Luck')) throw new Error('Missing quiz font');
    const logo = await loadImage(path.join(root, mark));
    const vs = await loadImage(path.join(art, images.vs));
    for (const clip of clips) await draw(clip, logo, vs);
    console.log('Built ' + clips.length + ' clip quiz cards.');
}

build().catch(error => { console.error(error); process.exitCode = 1; });
