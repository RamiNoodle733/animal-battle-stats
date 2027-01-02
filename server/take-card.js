'use strict';

const { card, GOLD, LEFT, WIDE } = require('./player-card');

// What a chat app shows for /take/ostrich (server/player-links.js): the animal somebody holds this month, and words that can
// still be read in a small bubble. Without the name of who holds it: that changes while the link lies in a chat.
async function drawTake(root, slug, { name, image, sea, facing }) {
    const { ctx, logo, text, jpeg } = await card(root, { image, sea, facing }, slug);
    const wide = (line) => { ctx.font = '900 100px ABS'; return ctx.measureText(line).width; };
    const words = name.toUpperCase().split(' ');
    // A name of several words takes the two lines that come out largest.
    const splits = words.map((_, at) => [words.slice(0, at).join(' '), words.slice(at).join(' ')].filter(Boolean));
    const sizeOf = (lines) => Math.min(lines.length > 1 ? 132 : 200, Math.floor(100 * WIDE / Math.max(...lines.map(wide))));
    const lines = splits.sort((a, b) => sizeOf(b) * b.length - sizeOf(a) * a.length)[0];
    const size = sizeOf(lines);
    const rows = [['TAKE THE', 104, '#fff'], ...lines.map((line) => [line, size, GOLD]), ['FROM ME', 104, '#fff']];
    const LINE = 0.84; // capitals only, so lines can stand closer than the font's own height
    const GAP = 10;
    const LOGO = 112;
    let y = (630 - LOGO - 20 - rows.reduce((sum, [, tall]) => sum + tall * LINE + GAP, 0)) / 2;
    for (const [line, tall, color] of rows) {
        y += tall * LINE;
        text(line, LEFT, y - tall * 0.05, tall, { color });
        y += GAP;
    }
    ctx.drawImage(logo, LEFT, y + 20, LOGO * logo.width / logo.height, LOGO);
    return jpeg();
}

module.exports = { drawTake };
