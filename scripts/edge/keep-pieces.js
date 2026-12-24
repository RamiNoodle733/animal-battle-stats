'use strict';

// Hands the pieces of the builds before on to the new one. A page somebody still has open asks for the later pieces of the
// build it came from (/_astro/share-card.<hash>.js), and those used to be gone the moment the next release was live.
//
//   node scripts/edge/keep-pieces.js [--dist dist] [--from https://animalbattlestats.com]
//
// The live site is the store. Its /pieces.json says which pieces its newest build has, and since when each older one is out of
// use; whatever went out of use less than three days ago is fetched from there. A site that doesn't answer, or a piece that is
// missing, never stops a release.

const fs = require('node:fs');
const path = require('node:path');

const DAY = 24 * 60 * 60 * 1000;
const PIECE = /^[\w-][\w.~@-]*\.(?:js|css|woff2?|webp|avif|png|jpe?g|svg|json|wasm)$/;

async function keepPieces({ distDir, from, now = Date.now(), days = 3, most = 4000, get = fetch, log = console.log }) {
    const folder = path.join(distDir, '_astro');
    const current = new Set(fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name));
    const ask = async (address) => {
        const response = await get(`${from}${address}`, { signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`${address} answered ${response.status}`);
        return response;
    };
    let live = {};
    try { live = await (await ask('/pieces.json')).json(); } catch (error) { log(`No pieces from before: ${error.message}`); }

    const since = new Map(Object.entries(live.before || {}));
    for (const name of live.now || []) since.set(name, new Date(now).toISOString());
    const wanted = [...since]
        .filter(([name, when]) => PIECE.test(name) && !current.has(name) && now - Date.parse(when) < days * DAY)
        .sort(([, a], [, b]) => Date.parse(b) - Date.parse(a))
        .slice(0, most);

    const before = {};
    const missing = [];
    const line = wanted.values();
    await Promise.all(Array.from({ length: 16 }, async () => {
        for (const [name, when] of line) {
            try {
                const response = await ask(`/_astro/${name}`);
                if (/text\/html/.test(response.headers.get('content-type') || '')) throw new Error('a page instead of a piece');
                fs.writeFileSync(path.join(folder, name), Buffer.from(await response.arrayBuffer()));
                before[name] = when;
            } catch { missing.push(name); }
        }
    }));
    fs.writeFileSync(path.join(distDir, 'pieces.json'), JSON.stringify({ now: [...current].sort(), before }));
    log(`${current.size} pieces in this build, ${Object.keys(before).length} kept from before${missing.length ? `, ${missing.length} could not be fetched (${missing.slice(0, 5).join(', ')})` : ''}`);
    return { kept: Object.keys(before).length, missing };
}

module.exports = { keepPieces };

if (require.main === module) {
    const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; };
    keepPieces({ distDir: path.resolve(option('--dist', 'dist')), from: option('--from', 'https://animalbattlestats.com').replace(/\/$/, '') })
        .catch((error) => { console.log(`Kept nothing from before: ${error.message}`); });
}
