'use strict';

// node scripts/edge/prepare-pictures.js --dist dist --out dist-pictures [--take]
// Run after packaging Render, before counting the site's remaining files.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { FREE_PLAN, RELEASE_LIMIT, assetsIgnoreFile, excluded, headersFile, walk } = require('./prepare-assets');
const { onMediaHost, STREAMED } = require('../../edge/media.cjs');
const { mediaOrigin } = require('./site-config');
const config = require('../../vercel.json');

const SITE = 'https://animalbattlestats.com';
const LIST = 'pictures.json';
const MONTH = 30 * 86400000;
const SAFE_NAME = /^(?:[\w-][\w.~@-]*\/)*[\w-][\w.~@-]*$/;
const IMAGE = /\.(?:webp|avif|png|jpe?g|svg|gif|json)$/i;

// A missing Route must not pass the check through the site's service binding.
function direct(signal) {
    return { signal, redirect: 'manual', cache: 'no-store', headers: { 'x-abs-picture': 'miss' } };
}

async function liveList(get, from, signal) {
    const response = await get(`${from}/images/${LIST}`, direct(signal));
    if (response.status !== 200 || response.headers.get('x-abs-pictures') !== '1') throw new Error('No marked picture list');
    const list = await response.json();
    if (!Array.isArray(list?.now) || !list.before || typeof list.before !== 'object' || Array.isArray(list.before)) {
        throw new Error('Unreadable picture list');
    }
    return list;
}

async function keepOld({ live, current, ignored, folder, now, room, get, from }) {
    const since = new Map(Object.entries(live.before));
    const today = new Date(now).toISOString();
    for (const name of live.now) {
        if (typeof name === 'string') since.set(name, today);
    }
    const wanted = [...since].filter(([name, date]) => {
        if (typeof date !== 'string') return false;
        const age = now - Date.parse(date);
        const file = `/images/${name}`;
        return age >= 0 && age < MONTH && SAFE_NAME.test(name) && (IMAGE.test(name) || STREAMED.test(name)) && name !== LIST
            && !current.has(name) && !excluded(file, ignored) && !onMediaHost(file);
    }).sort(([, a], [, b]) => Date.parse(b) - Date.parse(a));

    const kept = [];
    // Fetch in order, newest first. A missing file leaves its slot for the next one.
    for (let i = 0; i < wanted.length && room > 0;) {
        const batch = wanted.slice(i, i + Math.min(12, room));
        i += batch.length;
        await Promise.all(batch.map(async ([name, date]) => {
            let bytes;
            try {
                const res = await get(`${from}/images/${name}`, direct(AbortSignal.timeout(15000)));
                if (res.status !== 200 || res.headers.get('x-abs-pictures') !== '1'
                    || /text\/html/i.test(res.headers.get('content-type')) || Number(res.headers.get('content-length')) > FREE_PLAN.fileBytes) return;
                bytes = Buffer.from(await res.arrayBuffer());
            } catch { return; }
            if (bytes.length > FREE_PLAN.fileBytes) return;
            const target = path.join(folder, name);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, bytes, { flag: 'wx' });
            kept.push([name, date]);
            room -= 1;
        }));
    }
    return Object.fromEntries(kept.sort(([a], [b]) => a.localeCompare(b, 'en')));
}

// Include the retirement dates and serving rules too. Moving an unchanged
// file from current to retired must publish the start of its 30 days.
function fingerprint(folder, list, headers) {
    const hash = createHash('sha256').update(JSON.stringify(list)).update(headers).update(mediaOrigin);
    for (const file of ['edge/pictures.mjs', 'edge/pictures.wrangler.jsonc', 'edge/responses.mjs', 'edge/media.cjs',
        'edge/routing.cjs', 'server/routes.js', 'vercel.json']) {
        hash.update(fs.readFileSync(path.resolve(__dirname, '../..', file)));
    }
    for (const name of [...list.now, ...Object.keys(list.before)]) {
        hash.update(name).update('\0').update(createHash('sha256').update(fs.readFileSync(path.join(folder, name))).digest());
    }
    return hash.digest('hex');
}

async function preparePictures({ distDir, outDir, take = false, from = SITE, get = fetch, now = Date.now(),
    limit = RELEASE_LIMIT, link = fs.linkSync, vercelConfig = config, log = console.log }) {
    const source = path.join(distDir, 'images');
    const folder = path.join(outDir, 'images');
    const { ignored } = assetsIgnoreFile(vercelConfig, distDir);
    const current = new Set();
    walk(source, (file, size) => {
        if (excluded(file, ignored)) return;
        if (file === `/images/${LIST}`) throw new Error(`${file} is reserved`);
        if (size > FREE_PLAN.fileBytes) throw new Error(`${file} exceeds Cloudflare's file size limit`);
        current.add(file.slice('/images/'.length));
    }, '/images');
    if (!current.size) throw new Error('No pictures in this build');
    const room = limit - current.size - 1; // pictures.json also counts
    if (room < 0) throw new Error(`Pictures and list exceed ${limit} files`);
    fs.mkdirSync(outDir, { recursive: true });
    if (fs.readdirSync(outDir).length) throw new Error(`Expected an empty output directory: ${outDir}`);
    for (const name of current) {
        const src = path.join(source, name);
        const dest = path.join(folder, name);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try { link(src, dest); }
        catch { fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL); }
    }

    let live;
    try { live = await liveList(get, from, AbortSignal.timeout(20000)); }
    catch { log('Previous picture list unavailable. Using this build alone.'); }
    const before = live ? await keepOld({ live, current, ignored, folder, now, room, get, from }) : {};
    const headers = headersFile(vercelConfig, true);
    const count = current.size + Object.keys(before).length;
    const list = { count, now: [...current].sort(), before };
    list.fingerprint = fingerprint(folder, list, headers);
    const json = JSON.stringify(list);
    if (Buffer.byteLength(json) > FREE_PLAN.fileBytes) throw new Error('Picture list exceeds Cloudflare’s file size limit');
    fs.writeFileSync(path.join(folder, LIST), json);
    fs.writeFileSync(path.join(outDir, '_headers'), headers);
    if (take) for (const name of current) fs.unlinkSync(path.join(source, name));
    log(`${current.size} current pictures, ${count - current.size} kept, ${count + 1} files of ${limit} with the list.`);
    return { ...list, same: live?.fingerprint === list.fingerprint };
}

module.exports = { preparePictures, liveList, direct, SITE };

if (require.main === module) {
    const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; };
    preparePictures({ distDir: path.resolve(option('--dist', 'dist')), outDir: path.resolve(option('--out', 'dist-pictures')),
        take: process.argv.includes('--take'), from: option('--from', SITE).replace(/\/$/, '') })
        .then(({ same }) => {
            if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `same=${same}\n`);
        })
        .catch(error => { console.error(error.message); process.exitCode = 1; });
}
