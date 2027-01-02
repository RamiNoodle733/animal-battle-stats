// The picture in the daily Extreme Diff post: one finished day, its seven opponents and the animal
// that beat each of them by the least. 1080 x 1350, so phones show it whole.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mirrorArt } from '../../lib/challenge.mjs';

const require = createRequire(import.meta.url);
const { GlobalFonts, createCanvas, loadImage } = require('@napi-rs/canvas');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const weight of [700, 900]) {
    GlobalFonts.registerFromPath(require.resolve(`@fontsource/big-shoulders-display/files/big-shoulders-display-latin-${weight}-normal.woff2`), `Diff${weight}`);
}

export const WIDTH = 1080;
export const HEIGHT = 1350;
const [GOLD, CREAM, WHITE, DARK] = ['#ffc933', '#d9cdbb', '#ffffff', '#0f0c0a'];
const EDGE = 44;
const ROW = { top: 262, height: 126, gap: 6 };
const ART = { width: 176, height: 108 };

// `fights` come from answers() in astro/src/lib/extreme-diff.mjs, with the two animals added:
// { arena, hp, winner: { slug, name, art }, loser: { slug, name, art } }. `load` reads an art path.
export async function drawCard({ title, line, footer, address, fights }, load) {
    const game = path.join(root, 'images', 'games', 'extreme-diff');
    const [arena, logo, ...art] = await Promise.all([
        loadImage(path.join(game, 'land.webp')), loadImage(path.join(game, 'logo.webp')),
        ...fights.flatMap(({ winner, loser }) => [winner, loser]).map(async (animal) => loadImage(await load(animal.art)))
    ]);
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';

    const fade = (x0, y0, x1, y1, stops) => {
        const wash = ctx.createLinearGradient(x0, y0, x1, y1);
        stops.forEach(([stop, color]) => wash.addColorStop(stop, color));
        return wash;
    };
    // Writes on the baseline, shrinking anything wider than its space, and returns the width used.
    const write = (words, x, y, size, color, { weight = 900, most = Infinity, align = 'left' } = {}) => {
        ctx.font = `${size}px Diff${weight}`;
        const wide = ctx.measureText(words).width;
        if (wide > most) ctx.font = `${size * most / wide}px Diff${weight}`;
        ctx.textAlign = align;
        ctx.fillStyle = color;
        ctx.fillText(words, x, y);
        return Math.min(wide, most);
    };

    // The arena behind the title, dark by the time the fights start.
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const tall = 640;
    const wide = arena.width * tall / arena.height;
    ctx.drawImage(arena, (WIDTH - wide) / 2, -70, wide, tall);
    ctx.fillStyle = fade(0, 0, 0, 570, [[0, 'rgba(15,12,10,.5)'], [0.5, 'rgba(15,12,10,.82)'], [1, DARK]]);
    ctx.fillRect(0, 0, WIDTH, 572);

    const logoHeight = 210;
    ctx.drawImage(logo, EDGE - 6, 30, logo.width * logoHeight / logo.height, logoHeight);
    write(title, 404, 142, 92, WHITE, { most: WIDTH - EDGE - 404 });
    write(line, 406, 200, 42, CREAM, { weight: 700, most: WIDTH - EDGE - 406 });

    // Draws an animal inside its box, standing or knocked onto its back.
    const animal = (image, { slug, facing }, x, y, side) => {
        const scale = Math.min(ART.width / image.width, ART.height / image.height);
        const [w, h] = [image.width * scale, image.height * scale];
        ctx.save();
        ctx.translate(x + ART.width / 2, y + ART.height / 2);
        const flip = facing ? facing === (side === 'a' ? 'left' : 'right') : mirrorArt(slug, side);
        ctx.scale(flip ? -1 : 1, side === 'b' ? -1 : 1);
        if (side === 'b') ctx.filter = 'grayscale(1) brightness(.78)';
        ctx.drawImage(image, -w / 2, -h / 2, w, h);
        ctx.restore();
    };

    fights.forEach(({ arena: place, hp, winner, loser }, index) => {
        const y = ROW.top + index * (ROW.height + ROW.gap);
        const wet = place === 'water';
        ctx.fillStyle = fade(EDGE, 0, WIDTH - EDGE, 0, wet ? [[0, '#17384a'], [1, '#11202a']] : [[0, '#3a2718'], [1, '#1f1712']]);
        ctx.beginPath();
        ctx.roundRect(EDGE - 14, y, WIDTH - 2 * EDGE + 28, ROW.height, 10);
        ctx.fill();
        const box = y + (ROW.height - ART.height) / 2;
        animal(art[index * 2], winner, EDGE, box, 'a');
        animal(art[index * 2 + 1], loser, WIDTH - EDGE - ART.width, box, 'b');

        // "Ibex beats Gray Wolf", shrunk as one line when the names are long.
        const left = EDGE + ART.width + 24;
        const room = WIDTH - 2 * left;
        const parts = [[winner.name, WHITE, 900], [' beats ', CREAM, 700], [loser.name, CREAM, 900]];
        const size = (at) => parts.reduce((sum, [words, , weight]) => { ctx.font = `${at}px Diff${weight}`; return sum + ctx.measureText(words).width; }, 0);
        const fit = Math.min(48, 48 * room / size(48));
        let x = left;
        for (const [words, color, weight] of parts) x += write(words, x, y + 56, fit, color, { weight });

        // The winner's health bar.
        const bar = { x: left, y: y + 77, w: room - 150, h: 26 };
        ctx.fillStyle = '#0a0706';
        ctx.fillRect(bar.x - 2, bar.y - 2, bar.w + 4, bar.h + 4);
        ctx.fillStyle = '#f4ecdc';
        ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
        ctx.fillStyle = '#2a1413';
        ctx.fillRect(bar.x + 3, bar.y + 3, bar.w - 6, bar.h - 6);
        ctx.fillStyle = fade(0, bar.y, 0, bar.y + bar.h, [[0, '#ffe597'], [0.45, GOLD], [1, '#c29522']]);
        ctx.fillRect(bar.x + 3, bar.y + 3, Math.max(5, (bar.w - 6) * hp / 100), bar.h - 6);
        write(`${hp} HP left`, left + room, y + 103, 38, GOLD, { align: 'right' });
    });

    const last = ROW.top + fights.length * (ROW.height + ROW.gap);
    write(footer, EDGE, last + 66, 54, WHITE, { most: WIDTH - 2 * EDGE });
    write(address, EDGE, last + 122, 46, GOLD, { most: WIDTH - 2 * EDGE });
    return canvas.encode('jpeg', 92);
}
