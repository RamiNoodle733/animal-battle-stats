'use strict';

// The picture a chat app shows for a league's link (server/player-links.js): its name and today's table, with the animal
// of whoever leads in the arena.
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { inView, scoreIn } = require('../astro/src/lib/league.mjs');
const { arena, LAND, LOGO, WATER } = require('./player-card');
require('./card-font');

const GOLD = '#ffc933';
const SOFT = '#cbc4ba';
const LEFT = 610;
const WIDE = 550;
const LINES = 4;

// The font has Western letters only.
const western = (text, other) => text.replace(/[‘’]/g, '\'').replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa1-\xff]/g, '').replace(/\s+/g, ' ').trim() || other;

// league: from lib/leagues.js. animalOf(slug): { image, sea }, or undefined.
async function drawLeague(root, league, animalOf) {
    const file = (asset) => path.join(root, asset);
    const view = league.rows.some(({ today }) => today) ? 'today' : 'week';
    const rows = inView(league.rows, view).slice(0, LINES);
    const animal = rows[0] && animalOf(rows[0].animal);
    const [scene, logo, fighter] = await Promise.all([loadImage(file(animal?.sea ? WATER : LAND)), loadImage(file(LOGO)), animal ? loadImage(file(animal.image)) : null]);
    const canvas = createCanvas(1200, 630);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    arena(ctx, scene, fighter, animal?.sea);

    function text(value, x, y, size, { color = '#fff', align = 'left', most = WIDE } = {}) {
        ctx.font = `900 ${size}px ABS`;
        ctx.textAlign = align;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y, most);
        return ctx.measureText(value).width;
    }
    ctx.drawImage(logo, LEFT, 44, 150, 99);
    const name = western(league.name, 'Our league');
    ctx.font = '900 100px ABS';
    text(name, LEFT, 226, Math.min(84, Math.floor(100 * WIDE / ctx.measureText(name).width)));
    rows.forEach((row, index) => {
        const y = 262 + index * 70;
        const score = scoreIn(row, view);
        ctx.beginPath();
        ctx.roundRect(LEFT, y, WIDE, 62, 8);
        ctx.fillStyle = score && !index ? '#5a420c' : 'rgba(44,36,28,.94)';
        ctx.fill();
        text(row.place[view] ? String(row.place[view]) : '', LEFT + 34, y + 45, 38, { color: SOFT, align: 'center' });
        text(western(row.name, 'Player'), LEFT + 66, y + 45, 40, { most: WIDE - 66 - 130 });
        text(score === null ? '...' : String(score), LEFT + WIDE - 18, y + 46, 44, { color: score === null ? SOFT : GOLD, align: 'right', most: 110 });
    });
    text(league.count > LINES ? `${league.count} people. Your turn.` : 'Seven fights a day. Your turn.', LEFT, 592, 40);
    try {
        return await canvas.encode('jpeg', 90);
    } finally {
        canvas.width = canvas.height = 1;
    }
}

module.exports = { drawLeague };
