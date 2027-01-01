// Builds the Discord game from the site's own files, so its animals, fights and looks can't drift from
// the site's: the animal list, the stage animation, the jokes and the styles are all read from ../astro.
//
//   dist/                 what Cloudflare serves: the page, its script and styles, the pictures
//   .build/fighters.json  every animal's numbers, for the Worker only
//   .build/fights.json    the site's game cards, photos and published comparison paths
//   .build/icon.png       the app's picture in Discord, which shows it as a small circle
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';
// Keep the site's counters out of the catalogue bundle.
import { NEVER_OURS } from '../astro/src/lib/extreme-diff.mjs';

const here = import.meta.dirname;
const site = path.join(here, '..');
const dist = path.join(here, 'dist');
const work = path.join(here, '.build');
for (const folder of [dist, work]) {
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
}

// The pictures, cut and sized by the site's own script, which finds sharp in this folder's packages.
if (!process.argv.includes('--reuse-variants')) execFileSync(process.execPath, [path.join(site, 'scripts/images/build-variants.js')], {
    stdio: 'inherit', env: { ...process.env, NODE_PATH: path.join(here, 'node_modules') }
});

// The animals exactly as the site's own game gets them (/data/animals-lite.json).
await build({
    entryPoints: [path.join(here, 'fight-data.mjs')],
    outfile: path.join(work, 'animals.mjs'), bundle: true, format: 'esm', platform: 'node', logLevel: 'warning'
});
const data = await import(pathToFileURL(path.join(work, 'animals.mjs')));
const animals = await data.GET().json();
writeFileSync(path.join(work, 'fights.json'), JSON.stringify(data.fightData(NEVER_OURS)));
writeFileSync(path.join(work, 'fighters.json'), JSON.stringify(
    animals.map(({ n, s, g, w, atk, def, agi, sta, int, spl, gr, tm, cw, cm, kd, ed }) => ({ n, s, g, w, atk, def, agi, sta, int, spl, gr, tm, cw, cm, kd, ed }))
));
// The browser gets names and pictures. It never gets the numbers a fight is worked out from.
writeFileSync(path.join(dist, 'animals.json'), JSON.stringify(animals.map(({ n, s, g, w, gr, i, m, ar, k }) => ({ n, s, g, w, gr, i, m, ar, k }))));

for (const file of animals.flatMap(({ i, m }) => [i, m])) {
    const name = path.basename(file);
    cpSync(path.join(site, '.cache/image-variants', name), path.join(dist, 'images/animals/v', name));
}
for (const file of ['games/extreme-diff/land-800.webp', 'games/extreme-diff/land.webp', 'games/extreme-diff/water-800.webp', 'games/extreme-diff/water.webp', 'games/extreme-diff/logo-400.webp', 'ui/btn-gold.png', 'ui/btn-steel.png', 'ui/btn-red.png']) {
    cpSync(path.join(site, 'images', file), path.join(dist, 'images', file));
}

const art = path.join(site, 'images/games/extreme-diff');
await sharp(await sharp(path.join(art, 'land.webp')).resize(512, 512).modulate({ brightness: 0.62 }).toBuffer())
    .composite([{ input: await sharp(path.join(art, 'logo.webp')).resize({ width: 424 }).toBuffer() }])
    .png({ palette: true }).toFile(path.join(work, 'icon.png'));

// The site's design tokens and buttons, the game's own styles, then what only this page needs.
const game = readFileSync(path.join(site, 'astro/src/components/ExtremeDiff.astro'), 'utf8').match(/<style is:global>([\s\S]*?)<\/style>/)?.[1];
if (!game) throw new Error('ExtremeDiff.astro has no <style is:global> block any more');
writeFileSync(path.join(work, 'site.css'), `${readFileSync(path.join(site, 'astro/src/styles/abs.css'), 'utf8')}\n${game}`);
await build({
    entryPoints: { main: path.join(here, 'page/main.js') },
    outdir: dist, bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022',
    external: ['/images/*'], loader: { '.woff': 'file', '.woff2': 'file' }, assetNames: 'fonts/[name]-[hash]', logLevel: 'warning'
});
cpSync(path.join(here, 'page/index.html'), path.join(dist, 'index.html'));
writeFileSync(path.join(dist, '_headers'), `/*
  X-Robots-Tag: noindex
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
/images/*
  Cache-Control: public, max-age=86400
`);
console.log(`Discord game built: ${animals.length} animals.`);
