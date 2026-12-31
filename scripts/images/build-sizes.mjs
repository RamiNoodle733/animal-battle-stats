#!/usr/bin/env node
// The pictures of /animal-size-comparison as files, drawn at build time from the same places the page uses
// (astro/src/lib/line-up.mjs): .cache/sizes/<set>-size-comparison.jpg for each page and <animal>-size.jpg, the animal next to
// a person, for each animal page. They are for saving and printing, for link previews and for Google's pictures.
// Input: .cache/astro-dist/data/size-jobs.json (from the Astro build). Unchanged pictures are reused (manifest.json).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { lineUp, THINGS } from '../../astro/src/lib/line-up.mjs';
import recipes from './recipe.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const jobsFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, '.cache', 'astro-dist', 'data', 'size-jobs.json');
const out = path.join(root, '.cache', 'sizes');
const manifestFile = path.join(out, 'manifest.json');
const W = 1200, H = 675;

if (!fs.existsSync(jobsFile)) {
    console.warn('Size pictures skipped: size-jobs.json was not built.');
    process.exit(0);
}
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));

for (const [pkg, family, faces] of [['big-shoulders-display', 'Big Shoulders Display', ['800-normal', '900-normal']], ['inter', 'Inter', ['600-normal', '700-normal']]]) {
    for (const face of faces) GlobalFonts.registerFromPath(path.join(root, 'node_modules', '@fontsource', pkg, 'files', `${pkg}-latin-${face}.woff2`), family);
}

// A line-up with its title, or one animal in letters that can be read on a phone.
const LINE = { w: W, h: H - 10, name: 30, size: 21, tag: 94, gap: 26, side: 34, top: 96, row: 12 };
const ONE = { w: W, h: H - 44, name: 62, size: 42, tag: 132, gap: 60, side: 44, top: 34, row: 6, rows: 0.3 };

const pictures = new Map();
// The person's drawing takes its colours through <use>, which the canvas doesn't know: put the shapes where they are used.
function person(file) {
    const svg = fs.readFileSync(file, 'utf8'), [all, shapes] = /<g id="man"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
    return Buffer.from(svg.replace(all, '').replace(/<use [^>]*\/>/, `<g fill="url(#skin)" stroke="url(#skin)" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`));
}
const picture = (file) => { if (!pictures.has(file)) pictures.set(file, loadImage(file.endsWith('.svg') ? person(file) : fs.readFileSync(file))); return pictures.get(file); };
const fileOf = (one) => (one.thing ? path.join(root, THINGS[one.thing].slice(1)) : one.person ? path.join(root, 'images', 'human', 'human.svg') : path.join(root, '.cache', 'image-variants', `${one.s}-${one.hash}-${one.width}.webp`));

function backdrop(ctx, sea) {
    const [middle, half, edge, high] = sea ? ['#5b93a5', '#2f6376', '#123240', 0.2] : ['#8d8475', '#6a6154', '#3a342c', 0.4];
    ctx.save();
    ctx.translate(W / 2, H * high);
    ctx.scale(W * 1.2, H * (sea ? 0.95 : 0.9));
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, middle); light.addColorStop(0.45, half); light.addColorStop(1, edge);
    ctx.fillStyle = light;
    ctx.fillRect(-1, -1, 2, 2.5);
    ctx.restore();
}
function shade(ctx, x, y, w, h) {
    ctx.save();
    ctx.translate(x + w / 2, y);
    ctx.scale(w * 0.48, h);
    const dark = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    dark.addColorStop(0, 'rgba(0,0,0,.5)'); dark.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dark;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
}
function words(ctx, text, x, y, font, colour, align = 'center') {
    ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = align;
    ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    ctx.fillText(text, x, y);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}

async function draw(job) {
    const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
    const box = job.title ? LINE : ONE, { places } = lineUp(job.figures, box);
    ctx.imageSmoothingQuality = 'high';
    backdrop(ctx, job.sea);
    for (const [i, one] of job.figures.entries()) {
        const at = places[i], top = at.y - at.ph, image = await picture(fileOf(one));
        if (one.ground && !job.sea) shade(ctx, at.px, at.y, at.pw, Math.max(5, at.ph * 0.05));
        if (at.line) { ctx.fillStyle = '#ffd34d'; ctx.fillRect(at.x + (at.w - at.line) / 2, at.y, at.line, 5); }
        ctx.save();
        ctx.translate(at.px + at.pw / 2, top + at.ph / 2);
        if (!one.person && !one.left) ctx.scale(-1, 1);
        const [left, high, wide, tall] = one.img || [0, 0, 1, 1];
        ctx.translate((left + wide / 2 - 0.5) * at.pw, (high + tall / 2 - 0.5) * at.ph);
        ctx.rotate(((one.turn || 0) * Math.PI) / 180);
        ctx.drawImage(image, (-wide * at.pw) / 2, (-tall * at.ph) / 2, wide * at.pw, tall * at.ph);
        ctx.restore();
    }
    for (const [i, one] of job.figures.entries()) {
        const at = places[i], middle = at.x + at.w / 2;
        words(ctx, one.name, middle, at.y + box.name * 1.12, `800 ${box.name}px "Big Shoulders Display"`, '#fff');
        one.sizes.forEach((text, line) => words(ctx, text, middle, at.y + box.name * 1.12 + box.size * 1.25 * (line + 1), `600 ${box.size}px Inter`, '#ffe08a'));
    }
    if (job.title) words(ctx, job.title.toUpperCase(), 34, 70, '900 58px "Big Shoulders Display"', '#fff', 'left');
    words(ctx, 'animalbattlestats.com', W - 34, job.title ? 66 : H - 18, '700 22px Inter', 'rgba(255,255,255,.85)', 'right');
    return canvas.encode('jpeg', 86);
}

const digest = (value) => crypto.createHash('sha1').update(value).digest('hex').slice(0, 16);
const self = digest(recipes.photoRecipe() + recipes.recipe([
    fileURLToPath(import.meta.url), path.join(root, 'astro', 'src', 'lib', 'line-up.mjs'),
    path.join(root, 'images', 'human', 'human.svg'), ...Object.values(THINGS).map(file => path.join(root, file.slice(1)))
], recipes.canvasPackages));
let manifest = {};
try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { manifest = {}; }
fs.mkdirSync(out, { recursive: true });
const started = Date.now(), next = {};
let drawn = 0;
for (const job of jobs) {
    const key = digest(self + JSON.stringify(job)), file = path.join(out, `${job.file}.jpg`);
    next[job.file] = key;
    if (manifest[job.file] === key && fs.existsSync(file)) continue;
    fs.writeFileSync(file, await draw(job));
    drawn += 1;
    if (pictures.size > 60) pictures.clear();
}
for (const name of fs.readdirSync(out)) if (name.endsWith('.jpg') && !next[name.slice(0, -4)]) fs.rmSync(path.join(out, name));
fs.writeFileSync(manifestFile, `${JSON.stringify(next)}\n`);
console.log(`Size pictures: ${drawn} drawn, ${jobs.length - drawn} reused (${Math.round((Date.now() - started) / 1000)} s)`);
