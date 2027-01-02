'use strict';

const { LEVEL_FIELDS, levelBadge } = require('../lib/xpSystem');

// The pictures a chat app shows for a link with a player's name in it (server/player-links.js): their animal in
// the arena, name, title and level. Then best score, streak and the week they are on, or one day's score to beat.
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { BARS, weeksOf } = require('../astro/src/lib/extreme-diff-calendar.mjs');
const { MAX_SCORE } = require('../astro/src/lib/extreme-diff.mjs');
const { mirrorArt } = require('../lib/challenge.mjs');
const { nameQuery } = require('../lib/names');
const { isNameHidden, publicName, publicUsername } = require('../lib/moderation');
const { unpackGrades } = require('../lib/extreme-pay.mjs');
const { publicLooks, showcase } = require('../lib/player-profile');
const User = require('../lib/models/User');
require('./card-font');

const LAND = '/images/games/extreme-diff/land.webp';
const WATER = '/images/games/extreme-diff/water.webp';
const LOGO = '/images/games/extreme-diff/logo.webp';
const LEVEL = require('../astro/src/lib/prize.mjs').PRIZE.level.full;
const SHIELD = '/images/ui/icons/shield.svg';
const badges = [LEVEL, ...[1, 2, 3, 4, 5].map(n => `/images/ui/prize/prestige-${n}.webp`)];
const artwork = [LAND, WATER, LOGO, SHIELD, ...badges];

const GOLD = '#ffc933';
const SOFT = '#cbc4ba';
// As in astro/src/styles/abs.css (.g-extreme and so on).
const COLORS = { extreme: GOLD, high: '#45d86a', mid: '#4aa8ff', low: '#ab8dff', no: '#dfe3ea', loss: '#ff4150', draw: '#ff8a3d', none: '#8b8f99' };
// The right-hand column.
const LEFT = 628;
const WIDE = 524;

// The arena, dark behind the words on the right, with an animal on the sand or in the water.
function arena(ctx, scene, fighter, sea, slug, facing) {
    ctx.drawImage(scene, 0, 630 - 1200 * scene.height / scene.width, 1200, 1200 * scene.height / scene.width);
    const shade = ctx.createLinearGradient(380, 0, 700, 0);
    shade.addColorStop(0, 'rgba(15,12,10,0)');
    shade.addColorStop(1, 'rgba(15,12,10,.93)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1200, 630);
    if (!fighter) return;
    const scale = Math.min(540 / fighter.width, 440 / fighter.height);
    const width = fighter.width * scale;
    const height = fighter.height * scale;
    const top = sea ? 330 - height / 2 : 566 - height;
    if (!sea) {
        ctx.save();
        ctx.translate(312, 560);
        ctx.scale(1, 0.13);
        const under = ctx.createRadialGradient(0, 0, 10, 0, 0, width * 0.52);
        under.addColorStop(0, 'rgba(0,0,0,.8)');
        under.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = under;
        ctx.fillRect(-400, -400, 800, 800);
        ctx.restore();
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.75)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 14;
    if (facing ? facing === 'left' : mirrorArt(slug, 'a')) {
        ctx.translate(624, 0);
        ctx.scale(-1, 1);
    }
    ctx.drawImage(fighter, 312 - width / 2, top, width, height);
    ctx.restore();
}

async function loadSvg(file) {
    const svg = await readFile(file, 'utf8');
    return loadImage(Buffer.from(svg.replace(/width="\d+" height="\d+"/, 'width="400" height="400"')));
}

// Only what their public profile shows. Null for nobody, or a name that may not show.
// The username has already been checked: letters, numbers and underscores (server/player-links.js).
async function findPlayer(username) {
    // Loaded here: scripts/render/package-render.js reads this file's artwork, and has no database.
    await require('../lib/mongodb').connectToDatabase();
    const user = await User.findOne(nameQuery(username)).select(`username displayName ${LEVEL_FIELDS} profileAnimal economy requiresUsernameChange`).lean();
    if (!user || isNameHidden(user)) return null;
    // The font has Western letters only, and a username is always made of those.
    const name = /^[\x20-\x7e\xa1-\xff]+$/.test(publicName(user)) ? publicName(user) : publicUsername(user);
    return { name, ...levelBadge(user), title: publicLooks(user).title, animal: user.profileAnimal, extreme: showcase(user.economy).extreme };
}

async function card(root, animal, slug) {
    const file = (asset) => path.join(root, asset);
    const [scene, logo, fighter] = await Promise.all([
        loadImage(file(animal?.sea ? WATER : LAND)), loadImage(file(LOGO)),
        animal ? loadImage(file(animal.image)) : null
    ]);
    const canvas = createCanvas(1200, 630);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const font = (size) => { ctx.font = `900 ${size}px ABS`; };
    function text(value, x, y, size, { color = '#fff', align = 'left', most = WIDE } = {}) {
        font(size);
        ctx.textAlign = align;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y, most);
    }
    function box(x, y, width, height, radius, fill) {
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, radius);
        ctx.fillStyle = fill;
        ctx.fill();
    }

    arena(ctx, scene, fighter, animal?.sea, slug, animal?.facing);

    function heading(name, center, x = LEFT, room = WIDE, title) {
        font(100);
        const words = name.split(/\s+/);
        // A long name of several words takes two lines, split where they come out most even.
        let lines = [name];
        if (ctx.measureText(name).width > room * 1.5 && words.length > 1) {
            const across = (split) => Math.max(...[words.slice(0, split), words.slice(split)].map((part) => ctx.measureText(part.join(' ')).width));
            const at = words.slice(1).map((_, index) => index + 1).sort((a, b) => across(a) - across(b))[0];
            lines = [words.slice(0, at).join(' '), words.slice(at).join(' ')];
        }
        const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
        const size = Math.min(lines.length > 1 ? 68 : 100, Math.floor(100 * room / widest));
        const tall = size * 0.86 * lines.length + (title ? 56 : 0);
        let y = center - tall / 2;
        for (const line of lines) {
            y += size * 0.86;
            text(line, x, y - size * 0.06, size, { most: room });
        }
        if (title) text(title, x + 2, y + 45, 40, { color: GOLD, most: room });
    }

    function result(score, day, letters) {
        text(String(score), LEFT, 412, 236, { color: GOLD });
        const right = LEFT + ctx.measureText(String(score)).width + 26;
        ctx.drawImage(logo, right, 232, 166, 110);
        text(`of ${MAX_SCORE}`, right + 4, 410, 62, { color: SOFT });
        if (letters) {
            const gap = 8;
            const cell = (WIDE - gap * 6) / 7;
            unpackGrades(letters).forEach((grade, index) => box(LEFT + index * (cell + gap), 440, cell, 52, 7, COLORS[grade]));
        }
        text(day == null ? 'Same 7 fights. Your turn.' : `Day ${day + 1}. Your turn.`, LEFT, letters ? 562 : 522, 52);
    }

    async function jpeg() {
        try {
            return await canvas.encode('jpeg', 90);
        } finally {
            canvas.width = canvas.height = 1;
        }
    }
    return { ctx, logo, text, box, heading, result, jpeg };
}

const GUESTS = ['gray-wolf', 'bengal-tiger', 'african-lion', 'grizzly-bear', 'polar-bear', 'saltwater-crocodile', 'hippopotamus', 'african-elephant'];

async function drawScore(root, score, day, roster) {
    const slug = GUESTS[score % GUESTS.length];
    const animal = roster.get(slug);
    if (!animal) return null;
    const view = await card(root, animal, slug);
    view.heading('Can you beat this?', 143);
    view.result(score, day);
    return view.jpeg();
}

// player: from findPlayer. animal: { image, sea }, or undefined. day: the one whose score is there to beat.
async function drawPlayer(root, player, animal, day = null, slug) {
    const tier = Math.min(5, player.prestige || 0);
    const [{ ctx, logo, text, box, heading, result, jpeg }, badge, shield] = await Promise.all([
        card(root, animal, slug), loadImage(path.join(root, badges[tier])), loadSvg(path.join(root, SHIELD))
    ]);
    const { name, level, title, extreme } = player;
    heading(name, 128, LEFT + 132, WIDE - 132, title);
    const width = 114 * badge.width / badge.height;
    ctx.drawImage(badge, LEFT + 57 - width / 2, 71, width, 114);
    text(String(level), LEFT + 57, level > 99 ? 143 : 146, level > 99 ? 44 : 54, { align: 'center', color: tier === 5 ? '#15120c' : '#fff' });

    /* ---- all of it: best score and streak, then the week they are on, one bar for each fight */
    function theirWeek({ played, top, streak, best, calendar, days, day: today }) {
        ctx.drawImage(logo, LEFT, 240, 190, 126);
        if (played || streak) {
            const first = LEFT + 216;
            text(String(top), first, 326, 108, { color: GOLD });
            const second = first + Math.max(ctx.measureText(String(top)).width, 112) + 32;
            text(`Best of ${MAX_SCORE}`, first, 366, 30, { color: SOFT });
            text(String(streak || best), second, 326, 108);
            text(streak ? 'Days in a row' : 'Best streak', second, 366, 30, { color: SOFT });
        } else {
            text('Seven new fights', LEFT + 216, 298, 48, { most: WIDE - 216 });
            text('every day', LEFT + 216, 352, 48, { color: GOLD });
        }
        const gap = 9;
        const cell = (WIDE - gap * 6) / 7;
        const from = 424;
        for (const [index, one] of weeksOf(days, today, streak, calendar).at(-1).entries()) {
            const x = LEFT + index * (cell + gap);
            if (one.daily) {
                text(String(one.day + 1), x + cell / 2, from + 72, 38, { align: 'center', color: GOLD });
            } else if (one.state === 'played') {
                box(x, from, cell, 118, 9, '#2c241c');
                text(String(one.score), x + cell / 2, from + 45, 41, { align: 'center', most: cell - 6 });
                const bar = (cell - 12 - 2 * 6) / 7;
                for (const [at, grade] of one.grades.entries()) {
                    const height = Math.max(5, 52 * BARS[grade]);
                    box(x + 6 + at * (bar + 2), from + 110 - height, bar, height, 1, COLORS[grade]);
                }
            } else {
                ctx.beginPath();
                ctx.roundRect(x + 1.5, from + 1.5, cell - 3, 115, 9);
                ctx.lineWidth = 3;
                ctx.strokeStyle = one.state === 'today' ? GOLD : '#3a322a';
                ctx.stroke();
                if (one.state === 'saved') ctx.drawImage(shield, x + cell / 2 - 19, from + 26, 38, 38);
                text(String(one.day + 1), x + cell / 2, from + (one.state === 'saved' ? 100 : 74), one.state === 'saved' ? 30 : 38, { align: 'center', color: one.state === 'today' ? GOLD : '#8a8278' });
            }
            if (one.run) box(x, from + 127, cell + (one.link && index < 6 ? gap : 0), 6, 0, GOLD);
        }
    }

    const sent = day === null ? null : extreme.days.find(([played]) => played === day);
    if (sent) result(sent[1], day, sent[2]); else theirWeek(extreme);
    return jpeg();
}

module.exports = { arena, artwork, card, GOLD, LEFT, WIDE, COLORS, drawPlayer, drawScore, findPlayer, LAND, LOGO, WATER };
