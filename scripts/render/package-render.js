#!/usr/bin/env node
'use strict';

// Assemble the deploy bundle for the standalone Node host (Render):
// the built site, the API handlers and the runtime files they require, and
// precompressed .br/.gz copies of text assets. With --media-origin, dist/images
// is left out except for the matchup renderer inputs, and the server redirects /images/* there instead.
//
//   node scripts/render/package-render.js --dist dist --out render-bundle \
//        [--media-origin https://example.github.io/animal-battle-stats]
//        [--canonical-host animalbattlestats.com] [--client-ip-header cf-connecting-ip]

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const os = require('node:os');
const { promisify } = require('node:util');
const { execFileSync } = require('node:child_process');

const threads = Math.min(16, os.availableParallelism?.() || os.cpus().length || 4);
process.env.UV_THREADPOOL_SIZE ||= String(threads);
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const repoRoot = path.resolve(__dirname, '..', '..');

function argument(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

const distDir = path.resolve(argument('dist', path.join(repoRoot, 'dist')));
const outDir = path.resolve(argument('out', path.join(repoRoot, 'render-bundle')));
const mediaOrigin = String(argument('media-origin', '') || '').replace(/\/+$/, '');
const canonicalHost = String(argument('canonical-host', '') || '').toLowerCase();
const clientIpHeader = String(argument('client-ip-header', '') || '').toLowerCase();

// What the server and the API handlers load at runtime (see require() calls in api/, lib/, js/).
const RUNTIME_DIRS = ['api', 'lib', 'js', 'config', 'data', 'server'];
const RUNTIME_FILES = [
    'config/backup-keys.json',
    'astro/src/scripts/clip-quiz/questions.json',
    // Extreme Diff's rules: the server fights every game again before it pays (lib/extreme.js).
    'astro/src/lib/extreme-diff.mjs',
    'astro/src/lib/win-keep.mjs',
    'lib/win-sets.js',
    'astro/src/lib/held.mjs',
    'lib/held.js',
    'lib/models/HeldMonth.js',
    'data/first-fights.json',
    'lib/dare.js',
    'lib/indexes.js',
    'astro/src/lib/extreme-sets.mjs',
    'astro/src/lib/game-fight.mjs',
    'astro/src/lib/game-codes.mjs',
    'astro/src/lib/game-day.mjs',
    'astro/src/lib/game-plan.mjs',
    'astro/src/lib/one-ton.mjs',
    'astro/src/lib/one-ton-names.mjs',
    'astro/src/scripts/one-ton-save.js',
    'astro/src/lib/extreme-diff-calendar.mjs',
    'astro/src/lib/extreme-diff-day.mjs',
    'astro/src/lib/next-pay.mjs',
    'astro/src/lib/week.mjs',
    'astro/src/lib/prize.mjs',
    // The same for Mystery Fighter (lib/mystery.js).
    'astro/src/lib/mystery.mjs',
    // And for Rare Spawn (lib/rare.js).
    'astro/src/lib/heard.mjs',
    'astro/src/lib/rare-scale.mjs',
    'astro/src/lib/rare.mjs',
    'astro/src/lib/rare-daily.mjs',
    'astro/src/lib/rare-day.mjs',
    'astro/src/lib/rare-abroad.mjs',
    'astro/src/lib/ja-sound.mjs',
    'astro/src/lib/rare-editions.mjs',
    // Shared daily saves and the games the lifetime record replays.
    'astro/src/lib/device-run.mjs',
    'astro/src/lib/mystery-code.mjs',
    'astro/src/lib/contact.mjs',
    'astro/src/lib/counted.mjs',
    'astro/src/lib/beat-editions.mjs',
    'astro/src/lib/five.mjs',
    'astro/src/lib/common-spawn.mjs',
    'astro/src/lib/trait-word.mjs',
    'astro/src/lib/wrong-size.mjs',
    'astro/src/lib/again.mjs',
    // And for the animal bracket (lib/bracket.js).
    'astro/src/lib/bracket.mjs',
    'astro/src/lib/measurements.mjs',
    // The tables of friends who play Extreme Diff together (lib/leagues.js).
    'astro/src/lib/league.mjs',
    'astro/src/lib/own-round.mjs',
    // And for the animals somebody could beat (lib/beat.js).
    'astro/src/lib/beat.mjs',
    'astro/src/scripts/fighter.js',
    'astro/src/scripts/human.js',
    'animal_stats.json',
    'package.json',
    'package-lock.json',
    'vercel.json',
    'images/animals/optimized/manifest.json'
];
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml', '.webmanifest', '.map']);
const MEDIA_EXTENSIONS = new Set(['.mp4', '.webm']);

function copyFile(source, destination) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
}

function walk(directory, visit, relative = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const absolute = path.join(directory, entry.name);
        const rel = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(absolute, visit, rel);
        else if (entry.isFile()) visit(absolute, rel);
    }
}

function gitCommit() {
    try {
        return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
    } catch (_error) {
        return process.env.GITHUB_SHA || 'unknown';
    }
}

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`No built site at ${distDir}; run npm run build first`);
}
if (path.relative(repoRoot, outDir).startsWith('..') && !process.argv.includes('--allow-outside')) {
    throw new Error(`Refusing to write outside the repository: ${outDir}`);
}
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const directory of RUNTIME_DIRS) {
    walk(path.join(repoRoot, directory), (file, rel) => copyFile(file, path.join(outDir, directory, rel)));
}
for (const file of RUNTIME_FILES) copyFile(path.join(repoRoot, file), path.join(outDir, file));
// The server reads routing from vercel.json; the bundle branch itself must never
// become a Vercel deployment (it would rebuild 600 MB of site for nothing).
const bundleVercel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
bundleVercel.git = { ...(bundleVercel.git || {}), deploymentEnabled: false };
fs.writeFileSync(path.join(outDir, 'vercel.json'), `${JSON.stringify(bundleVercel, null, 2)}
`);
copyFile(path.join(repoRoot, 'server', 'render.yaml'), path.join(outDir, 'render.yaml'));

// Public /images still redirect. The renderer needs the actual cutouts
// offline so one card never depends on a second host or a visitor's URL.
const cardAssets = new Set();
if (mediaOrigin) {
    const { previewRoster } = require('../../server/challenge-preview');
    const artwork = ['matchup-card', 'player-card'].flatMap((name) => require(`../../server/${name}`).artwork);
    const roster = previewRoster(JSON.parse(fs.readFileSync(path.join(distDir, 'data/animals-lite.json'), 'utf8')));
    // Extra picks have no Versus card. Their /take/ links still show a photo.
    const more = require('../../data/more-animals.json').map(row => row.m);
    for (const asset of [...artwork, ...more, ...Array.from(roster.values(), animal => animal.image)]) {
        if (!asset || !fs.existsSync(path.join(distDir, asset))) throw new Error(`Missing matchup artwork: ${asset}`);
        cardAssets.add(asset.slice(1));
    }
}

let files = 0;
let bytes = 0;
let skippedMedia = 0;
const pending = [];
walk(distDir, (file, rel) => {
    const extension = path.extname(rel).toLowerCase();
    if (mediaOrigin && !cardAssets.has(rel) && (rel.startsWith('images/') || MEDIA_EXTENSIONS.has(extension))) {
        skippedMedia += 1;
        return;
    }
    const destination = path.join(outDir, 'dist', rel);
    copyFile(file, destination);
    const size = fs.statSync(file).size;
    files += 1;
    bytes += size;
    if (COMPRESSIBLE.has(extension) && size >= 1024) pending.push(destination);
});

// Only paths wait in the queue. Each worker reads one body at a time.
const queue = pending.values();
async function compress() {
    for (const destination of queue) {
        const body = fs.readFileSync(destination);
        fs.writeFileSync(`${destination}.br`, await brotli(body, {
            params: {
                // 11 takes ten times as long for a tenth less, and people get their pages from Cloudflare.
                [zlib.constants.BROTLI_PARAM_QUALITY]: 9,
                [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length
            }
        }));
        fs.writeFileSync(`${destination}.gz`, await gzip(body, { level: 9 }));
    }
}

async function finish() {
    const compressed = pending.length;
    await Promise.all(Array.from({ length: threads }, compress));
    const release = JSON.parse(fs.readFileSync(path.join(distDir, 'version.json'), 'utf8'));
    const profiles = fs.readdirSync(path.join(outDir, 'dist', 'stats')).filter((name) => name.endsWith('.html')).length;
    const info = {
        version: release.version,
        sourceCommit: release.commit || release.sha || gitCommit(),
        builtAt: new Date().toISOString(),
        mediaOrigin: mediaOrigin || null,
        canonicalHost: canonicalHost || null,
        clientIpHeader: clientIpHeader || null,
        profiles
    };
    fs.writeFileSync(path.join(outDir, 'deploy-info.json'), `${JSON.stringify(info, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'README.md'), [
        '# Animal Battle Stats: standalone deploy bundle',
        '',
        'Generated by `scripts/render/package-render.js`. Do not edit this branch by hand;',
        'it is replaced on a backend release. Start command: `node server/standalone.js`.',
        '',
        `Source commit: ${info.sourceCommit}  `,
        `Release: ${info.version}`,
        ''
    ].join('\n'));

    console.log('Server fingerprint: ' + require('./server-part').writePart(outDir));
    console.log(`Bundle ${info.version} (${String(info.sourceCommit).slice(0, 12)}): ${files} site files, `
        + `${(bytes / 1048576).toFixed(1)} MiB, ${compressed} precompressed, ${profiles} profiles, `
        + `${skippedMedia} media files ${mediaOrigin ? `left on ${mediaOrigin}` : 'kept'}`);
}

finish().catch(error => {
    console.error(error);
    process.exit(1);
});
