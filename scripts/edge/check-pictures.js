'use strict';

// Probe the public Route before the site can depend on it.
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { headerRules } = require('./prepare-assets');
const { liveList, direct, SITE } = require('./prepare-pictures');
const cache = headerRules(require('../../vercel.json')).get('/images/*').get('cache-control').value;
const types = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    svg: 'image/svg+xml', avif: 'image/avif', gif: 'image/gif' };
const groups = ['animals/v', 'rare', 'rare/s', 'zoom', 'cards', 'grounds', 'ui', 'roblox-games', 'icons', 'og'];

async function checkPictures({ outDir, get = fetch, wait = pause, clock = Date.now }) {
    const folder = path.join(outDir, 'images');
    const list = JSON.parse(fs.readFileSync(path.join(folder, 'pictures.json'), 'utf8'));
    const typeOf = name => types[path.extname(name).slice(1).toLowerCase()];
    const samples = groups.map(group => {
        const file = list.now.find(name => name.startsWith(`${group}/`) && typeOf(name)
            && (group !== 'rare' || !name.startsWith('rare/s/')));
        if (!file) throw new Error(`No current picture under ${group}`);
        return { file, bytes: fs.readFileSync(path.join(folder, file)) };
    });
    const deadline = clock() + 120000;
    let failure;
    while (clock() < deadline) {
        const signal = AbortSignal.timeout(Math.max(1, Math.min(15000, deadline - clock())));
        try {
            const live = await liveList(get, SITE, signal);
            if (live.fingerprint !== list.fingerprint) throw new Error('Different live picture fingerprint');
            for (const { file, bytes } of samples) {
                const res = await get(`${SITE}/images/${file}`, direct(signal));
                const mime = res.headers.get('content-type')?.split(';')[0].trim();
                if (res.status !== 200 || res.headers.get('x-abs-pictures') !== '1' || mime !== typeOf(file)
                    || res.headers.get('cache-control') !== cache || !bytes.equals(Buffer.from(await res.arrayBuffer()))) {
                    throw new Error(`Picture check failed for ${file} (${res.status}, ${mime})`);
                }
            }
            // No marker on this request: exercise the real miss path through both Workers.
            const missing = await get(`${SITE}/images/animals/no-such-picture-for-the-check.webp`, { signal, redirect: 'manual' });
            const page = await missing.text();
            // Once the day's free requests are used up, Cloudflare answers in place of every Worker (its error 1027). That says nothing about
            // the pictures, which were all there, and a release that saves requests must still get out.
            if (missing.status === 429 && /\b1027\b/.test(page)) return 'The day’s requests are used up, so the way to a missing picture could not be tried.';
            if (missing.status !== 404 || missing.headers.get('cache-control') !== 'public, max-age=0, must-revalidate'
                || !/^text\/html/i.test(missing.headers.get('content-type')) || !/<html/i.test(page)) {
                throw new Error('Missing picture did not return the site’s revalidated 404 page');
            }
            return;
        } catch (error) { failure = error; }
        await wait(Math.max(0, Math.min(5000, deadline - clock())));
    }
    throw failure;
}

module.exports = { checkPictures };
if (require.main === module) {
    checkPictures({ outDir: 'dist-pictures' }).then(note => { if (note) console.log(note); }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
