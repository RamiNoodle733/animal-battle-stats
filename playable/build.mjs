// Packs the game into dist/: one page, its script and style, the pictures and the words. Nothing in there asks another
// address for anything, apart from YouTube's own script (src/host.js). Run: node playable/build.mjs
//   dist/   what goes into YouTube's upload
//   site/   the same with Cloudflare's rules for our own address (wrangler.jsonc)
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const at = (...parts) => path.join(here, ...parts);
const from = (...parts) => path.join(repo, ...parts);
const text = async (file) => (await readFile(file, 'utf8')).replaceAll('\r\n', '\n'); // Git on Windows
const json = async (file) => JSON.parse(await text(file));
const fonts = (name) => from('node_modules/@fontsource', name);

/* ---------------------------------------------------------------- the site's own code, without what only the site needs */

const swap = (source, pairs, file) => pairs.reduce((all, [old, now]) => {
    if (all.split(old).length !== 2) throw new Error(`${file}: this has moved: ${old.slice(0, 60)}`);
    return all.replace(old, () => now);
}, source);
const trims = {
    name: 'trims',
    setup(run) {
        // Three small helpers out of a file that also signs people in.
        run.onLoad({ filter: /astro[\\/]src[\\/]scripts[\\/]site\.js$/ }, async ({ path: file }) => {
            const all = await text(file);
            const part = (name) => {
                const found = all.match(new RegExp(`(?:export )?function ${name}\\([\\s\\S]*?\\n}\\n`));
                if (!found) throw new Error(`site.js: ${name}() has moved`);
                return found[0];
            };
            return { contents: ['normalize', 'searchAnimals', 'artVars', 'escapeHtml'].map(part).join('\n') };
        });
        // The sounds without a switch of their own: the place the game runs in says when it may be heard. No vibration.
        run.onLoad({ filter: /scripts[\\/]sfx\.js$/ }, async ({ path: file }) => {
            const all = await text(file);
            const buzz = all.match(/function buzz\(pattern\) \{.*\}\n/);
            const setSound = all.match(/export function setSound\(on\) \{[\s\S]*?\n}\n/);
            if (!buzz || !setSound) throw new Error('sfx.js: buzz() or setSound() has moved');
            return { contents: swap(all, [
                ["try { enabled = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { enabled = true; }\n", ''],
                ["const STORAGE_KEY = 'abs-sfx';\n", ''],
                [buzz[0], 'function buzz() {}\n'],
                [setSound[0], `let held = false;
const settle = () => { if (context) (enabled && !held ? context.resume() : context.suspend()); };
export function silence(on) { enabled = !on; settle(); }
export function hush(on) { held = on; settle(); }
`]
            ], 'sfx.js') };
        });
        // The list of every joke is for a test.
        run.onLoad({ filter: /extreme-diff-comments\.mjs$/ }, async ({ path: file }) => {
            const [kept, rest] = (await text(file)).split('// Everything above, for the test.');
            if (!rest) throw new Error('extreme-diff-comments.mjs: the list for the test has moved');
            return { contents: kept };
        });
        // The site's list of picture sizes. This game has its own pictures.
        run.onResolve({ filter: /image-variants\/manifest\.json$/ }, () => ({ path: 'none', namespace: 'empty' }));
        run.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '{}', loader: 'json' }));
    }
};

/* ---------------------------------------------------------------- the animals */

// The ratings and the rules as the site's build makes them.
async function site() {
    const file = path.join(os.tmpdir(), `playable-roster-${process.pid}.mjs`);
    await build({
        stdin: { resolveDir: repo, contents: `
            export { GET } from './astro/src/pages/data/animals-lite.json.js';
            export { sizeFactor } from './astro/src/lib/catalog.js';
            export { fight } from './astro/src/lib/extreme-diff.mjs';
            export { toModel } from './astro/src/scripts/fighter.js';
            import engine from './js/battle-engine.js'; export { engine };` },
        outfile: file, bundle: true, platform: 'node', format: 'esm', target: 'node22', plugins: [trims], logLevel: 'error'
    });
    try { return await import(pathToFileURL(file).href); } finally { await rm(file, { force: true }); }
}
// A photographer's name as text. No addresses: nothing in the game leads anywhere else.
export function credit(artist) {
    const name = artist
        .replace(/^Inconnu\(e\)$/, 'Unknown photographer').replace(/;?\s*"creator" given as/i, ',')
        .replace(/\([^()]*(?:https?:|www\.|\.com|\.org|@|UTC)[^()]*(?:\([^()]*\)[^()]*)?\)/gi, '')
        .replace(/,?\s*(?:https?:\/\/|www\.)\S+/gi, '').replace(/^The original uploader was /, '')
        .replace(/\(\s*\)/g, '').replace(/\s+([,).])/g, '$1').replace(/\s+/g, ' ').replace(/[\s,.;]+$/, '').trim();
    if (!name || /https?:|www\.|\.com\b/i.test(name)) throw new Error(`No clean name in "${artist}"`);
    return name;
}
const LAND_FIRST = ['african-lion', 'polar-bear', 'gorilla', 'african-elephant', 'grizzly-bear', 'cougar', 'leopard', 'lynx', 'red-fox', 'house-cat', 'llama', 'elk', 'kangaroo', 'beaver', 'goose', 'hedgehog', 'walrus', 'spectacled-bear', 'jaguarundi', 'fisher'];

async function animals() {
    const { GET, sizeFactor, fight, toModel, engine } = await site();
    const all = await GET().json();
    const [own, shapes, pools] = [await json(at('photos.json')), await json(at('photos/shapes.json')), await json(from('data/extreme-diff-fighters.json'))];
    const roster = [];
    const photos = [];
    for (const animal of all.sort((a, b) => a.n.localeCompare(b.n, 'en'))) {
        const entry = own[animal.s];
        if (!entry) continue;
        if (!/^(CC0|Public domain)$/.test(entry.license)) throw new Error(`${animal.s}: ${entry.license} is not free enough`);
        const { n, s, sci, t, c, r, g, gr, w, atk, def, agi, sta, int, spl, tm, cw, cm, kd, ed } = animal;
        roster.push({ n, s, sci, t, c, r, g, gr, w, atk, def, agi, sta, int, spl, tm, cw, cm, kd, ed, ar: shapes[s][0], k: sizeFactor(...shapes[s]), ...(entry.left && { left: 1 }), i: `small/${s}.webp`, m: `big/${s}.webp` });
        photos.push({ s, by: credit(entry.by), license: entry.license });
    }
    for (const slug of Object.keys(own)) if (!roster.some(({ s }) => s === slug)) throw new Error(`photos.json: no animal called ${slug}`);
    const has = new Set(roster.map(({ s }) => s));
    // Four answers to one fight: far too much, fine, close, and too little.
    const wolf = toModel(all.find(({ s }) => s === 'gray-wolf'));
    const famous = (slug) => { const place = LAND_FIRST.indexOf(slug); return place < 0 ? 99 : place; };
    const tried = roster.filter(({ s, gr }) => (gr ?? 31) >= 20 && s !== 'gray-wolf').map((animal) => {
        const { end, hp, points, grade, percent } = fight(engine, toModel(animal), wolf, 'land');
        return { slug: animal.s, end, hp, points, grade, percent };
    }).sort((a, b) => famous(a.slug) - famous(b.slug));
    const example = [
        tried.find(({ end, hp }) => end === 'win' && hp > 85),
        tried.find(({ end, hp }) => end === 'win' && hp > 35 && hp <= 70) || tried.find(({ end, hp }) => end === 'win' && hp > 20 && hp <= 80),
        tried.filter(({ end }) => end === 'win').sort((a, b) => a.hp - b.hp)[0],
        tried.find(({ end, percent }) => end === 'loss' && percent < 35)
    ].map(({ percent, ...one }) => one);
    return { roster, photos, example, pools: { land: pools.land.filter((s) => has.has(s)), water: pools.water.filter((s) => has.has(s)) } };
}

/* ---------------------------------------------------------------- the words */

// Every line of the page and of the script that another language needs. The build stops when one is missing.
const SPOKEN = ['Extreme diff', 'High diff', 'Mid diff', 'Low diff', 'No diff']; // fight words, the same in every language
async function words(roster) {
    const source = (await Promise.all(['src/index.html', 'src/game.js', 'src/stage.js', 'src/run.mjs'].map((file) => text(at(file))))).join('\n').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    const said = [...source.matchAll(/data-say="([^"]+)"/g)].map(([, line]) => line);
    const html = await text(at('src/index.html'));
    for (const [, line] of html.matchAll(/data-say="([^"]+)"/g)) said.push(line.replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
    const out = {};
    for (const file of (await readdir(at('words'))).filter((name) => name.endsWith('.json'))) {
        const code = file.slice(0, 2);
        const [own, general, daily] = [await json(at('words', file)), await json(from(`data/tongues/${code}.json`)), await json(from(`data/tongues/daily/${code}.json`))];
        const lines = { ...general.lines, ...daily.lines, ...own };
        const wanted = new Set([...said, ...Object.keys(lines).filter((line) => source.includes(`'${line}'`)), ...Object.keys(own), ...['', '. Perfect'].map((end) => `{animal} won with {n} HP left${end}. <em>{row} in a row</em>`)]);
        const missing = [...wanted].filter((line) => !Object.hasOwn(lines, line) && !SPOKEN.includes(line));
        if (missing.length) throw new Error(`${file}: no words for ${missing.join(' / ')}`);
        const letters = { pl: ['big-shoulders-display/files/big-shoulders-display-latin-ext', 'U+100-24F', [800, 900]], ru: ['inter/files/inter-cyrillic', 'U+400-4FF', [800, 800]] }[code];
        out[code] = {
            names: Object.fromEntries(roster.map(({ s }) => [s, general.names[s]]).filter(([, name]) => name)),
            general: general.general, kinds: general.kinds, never: general.never,
            lines: Object.fromEntries([...wanted].filter((line) => Object.hasOwn(lines, line)).map((line) => [line, lines[line]])), jokes: daily.jokes,
            ...(letters && { fonts: { 800: `${code}-800.woff2`, 900: `${code}-900.woff2` }, range: letters[1] })
        };
        if (letters) for (const [i, weight] of [800, 900].entries()) await cp(fonts(`${letters[0]}-${letters[2][i]}-normal.woff2`), at('dist', `${code}-${weight}.woff2`));
    }
    return out;
}

/* ---------------------------------------------------------------- packing */

for (const dir of ['dist', 'site', 'made']) await rm(at(dir), { recursive: true, force: true });
for (const dir of ['dist/words', 'dist/big', 'dist/small', 'made']) await mkdir(at(dir), { recursive: true });
const made = await animals();
await writeFile(at('made/data.js'), `// Written by build.mjs.\n${Object.entries(made).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`).join('\n')}\n`);
for (const [code, file] of Object.entries(await words(made.roster))) await writeFile(at('dist/words', `${code}.json`), JSON.stringify(file));
await Promise.all([
    build({ entryPoints: [at('src/game.js')], outfile: at('dist/game.js'), bundle: true, format: 'iife', target: ['chrome110', 'safari16'], minify: true, charset: 'utf8', legalComments: 'none', inject: [at('src/steady.js')], plugins: [trims], define: { 'module.exports': 'undefined' }, logLevel: 'warning' }),
    build({ entryPoints: [at('src/game.css')], outfile: at('dist/game.css'), bundle: true, minify: true, target: ['chrome110', 'safari16'], external: ['*.webp', '*.woff2'], logLevel: 'warning' }),
    cp(at('src/index.html'), at('dist/index.html')),
    ...['land', 'water', 'land-800', 'water-800', 'logo-400'].map((name) => cp(from(`images/games/extreme-diff/${name}.webp`), at(`dist/${name}.webp`))),
    ...[800, 900].map((weight) => cp(fonts(`big-shoulders-display/files/big-shoulders-display-latin-${weight}-normal.woff2`), at(`dist/display-${weight}.woff2`))),
    ...made.roster.flatMap(({ s }) => ['big', 'small'].map((size) => cp(at(`photos/${size}/${s}.webp`), at(`dist/${size}/${s}.webp`))))
]);

/* ---------------------------------------------------------------- YouTube's limits, checked here so an upload isn't turned down */

let [bytes, files] = [0, 0];
for (const entry of await readdir(at('dist'), { recursive: true, withFileTypes: true })) {
    if (!/^[A-Za-z0-9_.-]+$/.test(entry.name)) throw new Error(`${entry.name}: only letters, digits, _ - and . in a name`);
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const { size } = await stat(file);
    files += 1; bytes += size;
    if (size > 512 * 1024) throw new Error(`${entry.name}: ${Math.round(size / 1024)} KB, and a file should stay under 512`);
    if (/\.(js|css|html|json)$/.test(entry.name)) {
        const all = await text(file);
        const out = [...all.matchAll(/https?:\/\/[^\s"'`)<]+/g)].map(([found]) => found).filter((found) => found !== 'https://www.youtube.com/game_api/v1');
        if (out.length) throw new Error(`${entry.name} names other addresses: ${out.join(' ')}`);
        if (/\b(localStorage|sessionStorage|indexedDB|visibilitychange|navigator\.(language|vibrate|share|clipboard))\b/.test(all)) throw new Error(`${entry.name}: YouTube doesn't allow ${all.match(/localStorage|sessionStorage|indexedDB|visibilitychange|navigator\.\w+/)[0]}`);
    }
}
if (bytes > 15 * 1048576) throw new Error(`${(bytes / 1048576).toFixed(1)} MB, and it should stay under 15`);
await cp(at('dist'), at('site'), { recursive: true });
await writeFile(at('site/_headers'), '/*\n  X-Robots-Tag: noindex\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n');
console.log(`${made.roster.length} animals (${made.pools.land.length} opponents on land, ${made.pools.water.length} in the water), ${files} files, ${(bytes / 1048576).toFixed(1)} MB`);
