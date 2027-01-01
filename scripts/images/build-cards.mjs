#!/usr/bin/env node
// The battle cards as image files, drawn at build time by the site's own card
// renderer (astro/src/scripts/abs-card.js and card-scenes.js, the code the 3D
// viewer and the share sheet run) on a Node canvas, so a card file is the same
// card a visitor sees:
//
//   .cache/cards/cards/<slug>.webp, <slug>-back.webp  each animal's card (750x1050)
//   .cache/cards/cards/<slug>-base.webp, <slug>-top.webp  the front in two layers,
//                                                     for the 3D card's live foil
//   .cache/cards/cards/<slug>-thumb.webp              the front, small (360 wide): the collection binder
//   .cache/cards/og/<slug>.jpg                        animal page preview: the card and its stats
//   .cache/cards/og/vs/<a>-vs-<b>.jpg                 matchup page preview: the two cards squared up
//   .cache/cards/og/vs/human-vs-<animal>.jpg          a Human page: a hundred men against the animal, or the two cards
//   .cache/cards/og/compare.jpg                       the Versus screen's preview
//   .cache/cards/og/section/<id>.jpg                  section pages: a hand of cards and the title
//
// These are what link previews, search results and AI answers show for each
// animal and matchup page. Input: .cache/astro-dist/data/card-jobs.json (from
// the Astro build). Unchanged cards are reused (manifest.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCanvas, loadImage, GlobalFonts, DOMMatrix, Path2D } from '@napi-rs/canvas';
import recipes from './recipe.js';
import { readArt } from './read-art.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const brand = JSON.parse(fs.readFileSync(path.join(root, 'data', 'brand.json'), 'utf8'));
const jobsFile = path.join(root, '.cache', 'astro-dist', 'data', 'card-jobs.json');
const out = path.join(root, '.cache', 'cards');
const manifestFile = path.join(out, 'manifest.json');
const DESIGN = 1; // bump after a visual change that the hashed inputs do not cover
const CARD_WIDTH = 750;
const FACE_WIDTH = 300; // the card fronts as the matchup previews show them
const THUMB_WIDTH = 360; // the collection binder's cards

// Drawing is quick; encoding is the slow part, and runs on libuv's thread pool.
// Size the pool to the machine and keep that many images encoding at once.
const THREADS = Math.max(2, Math.min(16, os.availableParallelism?.() || os.cpus().length || 4));
process.env.UV_THREADPOOL_SIZE ||= String(THREADS);
const inflight = new Set();
async function later(task) {
    const running = task().catch((error) => {
        console.warn(`Battle card failed: ${error.message}`);
        process.exitCode = 1;
    });
    inflight.add(running);
    running.finally(() => inflight.delete(running));
    while (inflight.size >= THREADS * 2) await Promise.race(inflight);
}
const drain = () => Promise.all(inflight);

if (!fs.existsSync(jobsFile)) {
    console.warn('Battle cards skipped: card-jobs.json was not built.');
    process.exit(0);
}
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));

// ---------------------------------------------------------------- the renderer

// The renderer is written for the browser as plain ES modules; a copy in a
// "type: module" folder lets Node load it as one.
const lib = path.join(root, '.cache', 'card-render');
fs.mkdirSync(lib, { recursive: true });
fs.writeFileSync(path.join(lib, 'package.json'), '{ "type": "module" }\n');
const sources = ['abs-card.js', 'card-scenes.js'].map((name) => {
    const source = fs.readFileSync(path.join(root, 'astro', 'src', 'scripts', name), 'utf8');
    fs.writeFileSync(path.join(lib, name), source);
    return source;
});
// Not among the sources above: a new look for the crowd must not redraw every card.
fs.copyFileSync(path.join(root, 'astro', 'src', 'scripts', 'crowd-scene.js'), path.join(lib, 'crowd-scene.js'));

// The few browser pieces it touches.
globalThis.DOMMatrix = DOMMatrix;
globalThis.Path2D = Path2D;
globalThis.document = { createElement: () => createCanvas(1, 1), fonts: { load: async () => [] } };

const FONTS = [
    ['big-shoulders-display', 'Big Shoulders Display', ['700-normal', '800-normal', '900-normal']],
    ['inter', 'Inter', ['400-normal', '600-normal', '700-normal', '800-normal', '600-italic']]
];
for (const [pkg, family, faces] of FONTS) {
    for (const face of faces) GlobalFonts.registerFromPath(path.join(root, 'node_modules', '@fontsource', pkg, 'files', `${pkg}-latin-${face}.woff2`), family);
}

const { setImageLoader, cardAssets, renderSide, frontLayers, release } = await import(pathToFileURL(path.join(lib, 'abs-card.js')).href);
const scenes = await import(pathToFileURL(path.join(lib, 'card-scenes.js')).href);
const { drawCrowdPreview } = await import(pathToFileURL(path.join(lib, 'crowd-scene.js')).href);

// Site paths to files: the repository's images, and the encoded animal photos.
function fileFor(src) {
    const clean = String(src).split(/[?#]/)[0];
    const variant = clean.startsWith('/images/animals/v/');
    const file = variant
        ? path.join(root, '.cache', 'image-variants', clean.slice('/images/animals/v/'.length))
        : path.join(root, clean);
    if (!file.startsWith(root + path.sep)) return null;
    if (!variant) inputs.remember(file);
    return file;
}
const load = async (src) => {
    const file = fileFor(src);
    if (!file || !fs.existsSync(file)) return null;
    try {
        return await loadImage(await readArt(file));
    } catch {
        return null;
    }
};
setImageLoader(load);

// ---------------------------------------------------------------- what changed

const digest = (value) => crypto.createHash('sha1').update(value).digest('hex');
// Anything the drawing depends on besides the card data: the renderer and the art.
const uiDir = path.join(root, 'images', 'ui');
const artFiles = [
    ...fs.readdirSync(uiDir).filter((name) => /\.(png|webp|svg)$/.test(name)).map((name) => path.join(uiDir, name)),
    ...fs.readdirSync(path.join(uiDir, 'icons')).map((name) => path.join(uiDir, 'icons', name)),
    path.join(root, brand.mark.slice(1))
];
const base = digest(JSON.stringify([DESIGN, sources.map(digest), artFiles.map((file) => digest(fs.readFileSync(file)))]));
const hash = (value) => digest(base + JSON.stringify(value)).slice(0, 16);

const madeWith = path.join(out, 'made-with.json');
const recipe = digest(base + recipes.recipe([fileURLToPath(import.meta.url)], recipes.canvasPackages) + recipes.photoRecipe());
const inputs = recipes.cardInputs(root, madeWith, recipe);
let previous = {};
try { previous = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) || {}; } catch { previous = {}; }
const manifest = inputs.reusable ? previous : {};
// An interrupted run can leave a mix of old and new files.
fs.rmSync(madeWith, { force: true });
const nextManifest = {};
const fresh = (name, key) => manifest[name] === key && fs.existsSync(path.join(out, name));
const write = (name, buffer) => {
    const file = path.join(out, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buffer);
};

// ---------------------------------------------------------------- draw

const started = Date.now();
const S = await scenes.sceneArt();
const bySlug = new Map([...jobs.animals, ...jobs.fighters].map((card) => [card.slug, card]));
// Each card front, small and encoded, for the matchup previews.
const faceFiles = new Map();
const shrink = (image) => {
    const small = createCanvas(FACE_WIDTH, Math.round((FACE_WIDTH * image.height) / image.width));
    small.getContext('2d').drawImage(image, 0, 0, small.width, small.height);
    return small;
};
let drawn = 0;

for (const card of jobs.animals) {
    const key = hash(card);
    const names = [`cards/${card.slug}.webp`, `cards/${card.slug}-back.webp`, `og/${card.slug}.jpg`, `cards/${card.slug}-base.webp`, `cards/${card.slug}-top.webp`, `cards/${card.slug}-thumb.webp`];
    names.forEach((name) => { nextManifest[name] = key; });
    if (names.every((name) => fresh(name, key))) continue;
    const A = await cardAssets(card);
    if (!A.art) console.warn(`Battle card for ${card.slug}: no art at ${card.art?.src}`);
    // Drawing snapshots its sources, so each canvas can be freed once drawn from.
    const front = renderSide(card, A, 'front', CARD_WIDTH, { sheen: 0.32 });
    const back = renderSide(card, A, 'back', CARD_WIDTH);
    const layers = frontLayers(card, A, CARD_WIDTH);
    const preview = createCanvas(scenes.PREVIEW.w, scenes.PREVIEW.h);
    scenes.drawAnimalPreview(preview.getContext('2d'), card, front, S);
    const small = shrink(front);
    const thumb = createCanvas(THUMB_WIDTH, Math.round((THUMB_WIDTH * front.height) / front.width));
    const thumbCtx = thumb.getContext('2d');
    thumbCtx.imageSmoothingQuality = 'high';
    thumbCtx.drawImage(front, 0, 0, thumb.width, thumb.height);
    drawn += 1;
    await later(async () => {
        const [frontFile, backFile, previewFile, baseFile, topFile, thumbFile, faceFile] = await Promise.all([
            front.encode('webp', 90), back.encode('webp', 90), preview.encode('jpeg', 88),
            layers.under.encode('webp', 88), layers.over.encode('webp', 90), thumb.encode('webp', 84), small.encode('png')
        ]);
        [frontFile, backFile, previewFile, baseFile, topFile, thumbFile].forEach((file, index) => write(names[index], file));
        faceFiles.set(card.slug, faceFile);
        release(front, back, preview, layers.under, layers.over, thumb, small);
    });
}
// Fighters that only appear in matchups (the Human): their fronts, small.
for (const card of jobs.fighters) {
    const front = renderSide(card, await cardAssets(card), 'front', CARD_WIDTH, { sheen: 0.32 });
    const small = shrink(front);
    faceFiles.set(card.slug, await small.encode('png'));
    release(front, small);
}
await drain();
const animalsDone = Date.now();

// The matchup previews: both card fronts squared up, or a hundred men in the arena.
const [man, wall] = await Promise.all([load('/images/human/human.svg'), load('/images/games/extreme-diff/land.webp')]);
const faces = new Map();
function face(slug) {
    if (!faces.has(slug)) {
        if (faces.size > 80) faces.delete(faces.keys().next().value);
        faces.set(slug, (async () => {
            if (faceFiles.has(slug)) return loadImage(faceFiles.get(slug));
            // Match a fresh build even when only the opponent changed. WebP is lossy.
            const card = bySlug.get(slug);
            const front = renderSide(card, await cardAssets(card), 'front', CARD_WIDTH, { sheen: 0.32 });
            const small = shrink(front);
            const file = await small.encode('png');
            release(front, small);
            faceFiles.set(slug, file);
            return loadImage(file);
        })());
    }
    return faces.get(slug);
}
let pairs = 0;
for (const job of jobs.matchups) {
    const a = bySlug.get(job.a);
    const b = bySlug.get(job.b);
    if (!a || !b) continue;
    const pair = { ...job, name: `og/${job.file}.jpg` };
    const key = hash([pair, a, b]);
    nextManifest[pair.name] = key;
    if (fresh(pair.name, key)) continue;
    const canvas = createCanvas(scenes.PREVIEW.w, scenes.PREVIEW.h);
    if (pair.crowd) drawCrowdPreview(canvas.getContext('2d'), pair.crowd, { man, wall, animal: (await cardAssets(b)).art }, S);
    else scenes.drawMatchupPreview(canvas.getContext('2d'), a, b, { a: await face(a.slug), b: await face(b.slug) }, S, { odds: pair.oddsA, draw: pair.draw });
    pairs += 1;
    await later(async () => {
        write(pair.name, await canvas.encode('jpeg', 88));
        release(canvas);
    });
}
await drain();

// The field guide uses the real cutouts directly, with the same frame and badges as the page.
async function drawGuide(ctx, job) {
    GlobalFonts.registerFromPath(fileFor('/astro/public/field-guide/bold.woff2'), 'Field Guide');
    const [mountains, paper, ...photos] = await Promise.all([
        '/images/grounds/mountains-1600.webp', '/images/games/feral-paper.webp', ...job.cards.map(card => card.art.src)
    ].map(src => loadImage(fs.readFileSync(fileFor(src)))));
    const facing = JSON.parse(fs.readFileSync(fileFor('/data/art-facing.json'), 'utf8')).left;
    const mark = fs.readFileSync(fileFor('/astro/src/components/RobloxMark.astro'), 'utf8').match(/<path d="([^"]+)"/)[1];
    const box = (x, y, w, h, r, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    };
    const text = (words, x, y, size, color = 'white') => {
        ctx.font = `700 ${size}px "Field Guide"`;
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(words, x, y);
    };
    const height = 1200 * mountains.height / mountains.width;
    ctx.drawImage(mountains, 0, (630 - height) / 2, 1200, height);
    const shade = ctx.createLinearGradient(0, 0, 0, 630);
    shade.addColorStop(0, '#06101a88');
    shade.addColorStop(.5, '#15130f22');
    shade.addColorStop(1, '#15130ff5');
    box(0, 0, 1200, 630, 0, shade);
    box(305, 23, 108, 108, 24, '#111214');
    ctx.save();
    ctx.translate(326, 44);
    ctx.scale(2.75, 2.75);
    ctx.fillStyle = 'white';
    ctx.fill(new Path2D(mark));
    ctx.restore();
    text(job.title, 675, 134, 146);
    photos.forEach((photo, i) => {
        ctx.save();
        ctx.translate(i ? 852 : 348, 359);
        ctx.rotate(i ? .022 : -.022);
        box(-234, -198, 468, 396, 15, '#dcc9a0');
        ctx.clip();
        ctx.drawImage(paper, -234, -198, 468, 396);
        box(-216, -181, 432, 257, 0, '#2b2824');
        box(-206, -171, 412, 237, 0, '#e9dcb8');
        const ground = ctx.createLinearGradient(0, -167, 0, 62);
        ground.addColorStop(0, '#9d8357');
        ground.addColorStop(.62, '#83693f');
        ground.addColorStop(.63, '#6c5431');
        ground.addColorStop(1, '#59431f');
        box(-202, -167, 404, 229, 0, ground);
        const scale = Math.min(390 / photo.width, 218 / photo.height);
        ctx.save();
        ctx.translate(0, -52);
        ctx.scale(facing.includes(job.cards[i].slug) !== Boolean(i) ? -scale : scale, scale);
        ctx.drawImage(photo, -photo.width / 2, -photo.height / 2);
        ctx.restore();
        text(job.cards[i].name.toUpperCase(), 0, 126, 44, '#231a12');
        box(-168, 140, 336, 43, 22, '#2d649b');
        box(0, 140, 168, 43, [0, 22, 22, 0], i ? '#ae2f2b' : '#4b596d');
        job.badges[i].forEach((word, j) => text(word.toUpperCase(), j ? 84 : -84, 172, 25));
        ctx.restore();
    });
    box(533, 284, 134, 134, 67, '#e6d5ae');
    box(540, 291, 120, 120, 60, '#221a12');
    text('VS', 600, 375, 56, '#f6b400');
    ctx.font = '700 36px "Inter"';
    ctx.fillStyle = 'white';
    ctx.fillText('animalbattlestats.com', 600, 611);
}

// The section pages: their title beside a fan of cards (full-size fronts).
let sections = 0;
const fullCard = (slug, side = '') => loadImage(fs.readFileSync(path.join(out, 'cards', `${slug}${side}.webp`)));
for (const job of jobs.sections || []) {
    const name = `og/${job.file}.jpg`;
    const key = hash(['section', job]);
    nextManifest[name] = key;
    if (fresh(name, key)) continue;
    const canvas = createCanvas(scenes.PREVIEW.w, scenes.PREVIEW.h);
    if (job.layout === 'field-guide') await drawGuide(canvas.getContext('2d'), job);
    else {
        const faces = await Promise.all(job.cards.map((card) => fullCard(card.slug)));
        const back = job.layout === 'pair' && job.cards[0] ? await fullCard(job.cards[0].slug, '-back') : null;
        scenes.drawSectionPreview(canvas.getContext('2d'), job, faces, S, { back });
    }
    sections += 1;
    await later(async () => {
        write(name, await canvas.encode('jpeg', 88));
        release(canvas);
    });
}
await drain();

// Drop files for animals and pages that no longer exist.
for (const name of Object.keys(previous)) {
    if (!nextManifest[name]) fs.rmSync(path.join(out, name), { force: true });
}
// Sorted, so that two builds of the same pictures leave the same files behind: GitHub's store goes by their hash.
const sorted = (record) => Object.fromEntries(Object.keys(record).sort().map((name) => [name, record[name]]));
fs.writeFileSync(manifestFile, JSON.stringify(sorted(nextManifest)));
if (!process.exitCode) fs.writeFileSync(madeWith, JSON.stringify({ recipe, files: sorted(inputs.files) }) + '\n');
const total = Object.keys(nextManifest).length;
const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
console.log(`Battle cards: ${drawn} animals (${seconds(animalsDone - started)}), ${pairs} matchups and ${sections} section previews (${seconds(Date.now() - animalsDone)}) drawn, ${total - drawn * 6 - pairs - sections} files reused, ${THREADS} threads.`);
