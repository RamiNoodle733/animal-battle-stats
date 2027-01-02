'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { preparePictures, SITE } = require('../scripts/edge/prepare-pictures');
const { checkPictures } = require('../scripts/edge/check-pictures');
const { writeSiteConfig } = require('../scripts/edge/site-config');
const { prepare, headersFile, FREE_PLAN, RELEASE_LIMIT } = require('../scripts/edge/prepare-assets');
const { keepPieces } = require('../scripts/edge/keep-pieces');
const config = require('../vercel.json');
const root = path.resolve(__dirname, '..');
const today = Date.parse('2026-12-27T18:00:00Z');
const ago = days => new Date(today - days * 86400000).toISOString();
const log = () => {};
const marker = { 'x-abs-pictures': '1' };
const cache = 'public, max-age=31536000, immutable';
const missing = () => new Response('<html>missing</html>', { status: 404, headers: {
    'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=0, must-revalidate'
} });

function build(t, images = { 'one.webp': 'a' }) {
    const dir = fs.mkdtempSync(path.join(root, '.pictures-test-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const distDir = path.join(dir, 'dist');
    const outDir = path.join(dir, 'dist-pictures');
    fs.mkdirSync(path.join(distDir, '_astro'), { recursive: true });
    for (const name of ['index.html', '404.html', '_astro/app.js']) fs.writeFileSync(path.join(distDir, name), 'page');
    for (const [name, contents] of Object.entries(images)) {
        const file = path.join(distDir, 'images', name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
    }
    return { distDir, outDir, log, from: SITE, now: today, get: async () => missing() };
}

function previous(list, files = {}) {
    return async (address, init) => {
        assert.equal(init.redirect, 'manual');
        if (address === SITE + '/images/pictures.json') {
            assert.equal(init.headers['x-abs-picture'], 'miss');
            return Response.json(list, { headers: marker });
        }
        const body = files[address.slice((SITE + '/images/').length)];
        return body ? new Response(body, { headers: marker }) : missing();
    };
}

test('trial links files, split copies across disks and removes only served pictures before counting pieces', async t => {
    for (const take of [false, true]) {
        const options = build(t, {
            'logo.png': 'logo', 'film.mp4': 'stream', 'sound.ogg': 'sound', 'lion/clip.mp4': 'whole',
            'roblox-games/hit.mp3': 'whole', 'old.webp': 'redirected', 'ui/.gitkeep': ''
        });
        const { distDir, outDir } = options;
        const src = path.join(distDir, 'images/logo.png');
        const inode = fs.statSync(src, { bigint: true }).ino;
        const vercelConfig = { ...config, redirects: [{ source: '/images/old.webp' }] };
        const link = take ? () => { throw new Error('EXDEV'); } : fs.linkSync;
        const result = await preparePictures({ ...options, vercelConfig, take, link });
        assert.equal(result.count, 3);
        assert.deepEqual(result.now, ['lion/clip.mp4', 'logo.png', 'roblox-games/hit.mp3']);
        const dest = path.join(outDir, 'images/logo.png');
        assert.equal(fs.readFileSync(dest, 'utf8'), 'logo');
        assert.equal(fs.statSync(dest, { bigint: true }).ino === inode, !take);
        assert.equal(fs.existsSync(src), !take);
        for (const name of ['film.mp4', 'sound.ogg', 'old.webp', 'ui/.gitkeep']) {
            assert.ok(fs.existsSync(path.join(distDir, 'images', name)));
            assert.ok(!fs.existsSync(path.join(outDir, 'images', name)));
        }
        const headers = fs.readFileSync(path.join(outDir, '_headers'), 'utf8');
        assert.ok(headers.includes(`/images/*\n  Cache-Control: ${cache}\n  x-abs-pictures: 1`));
        assert.equal(headers.replace('  x-abs-pictures: 1\n', ''), headersFile(config));
        // keepPieces uses the real redirects, so old.webp counts there.
        await keepPieces({ ...options, limit: take ? 5 : 8 });
        assert.equal(prepare({ distDir, vercelConfig, log }).files, take ? 4 : 7);
    }
});

test('the free limit includes the list, and failures leave the site intact', async t => {
    assert.equal(RELEASE_LIMIT, 19800);
    const options = build(t, { 'a.png': 'a', 'b.png': 'b' });
    await assert.rejects(preparePictures({ ...options, take: true, limit: 2 }), /exceed 2/);
    assert.equal((await preparePictures({ ...options, limit: 3 })).count, 2);
    const big = build(t);
    const file = path.join(big.distDir, 'images/one.webp');
    fs.truncateSync(file, FREE_PLAN.fileBytes + 1);
    await assert.rejects(preparePictures({ ...big, take: true }), /file size/);
    assert.ok(fs.existsSync(file));
    await assert.rejects(preparePictures(build(t, { 'pictures.json': '{}' })), /reserved/);
});

test('a marked, identical release skips upload, but renamed files or changed bytes do not', async t => {
    const first = await preparePictures(build(t));
    const same = await preparePictures({ ...build(t), now: today + 86400000, get: previous(first) });
    assert.equal(first.same, false);
    assert.equal(same.same, true);
    assert.equal(first.fingerprint, same.fingerprint);
    for (const images of [{ 'two.webp': 'a' }, { 'one.webp': 'b' }]) {
        const changed = await preparePictures(build(t, images));
        assert.notEqual(first.fingerprint, changed.fingerprint);
    }
    for (const get of [async () => Response.json(first), async () => { throw new Error('offline'); },
        async () => new Response('{', { headers: marker }), previous({ now: 'invalid', before: {} })]) {
        const result = await preparePictures({ ...build(t), get });
        assert.equal(result.same, false);
        assert.equal(result.fingerprint, first.fingerprint);
    }
});

test('retired files keep their dates, fit newest first, and leave after 30 days', async t => {
    const live = { now: ['one.webp', 'gone.webp', 'lost.png', '../escape.png', 'stream.mp4'],
        before: { 'recent.png': ago(1), 'older.png': ago(29), 'expired.png': ago(30) } };
    const files = { 'one.webp': 'stale', 'gone.webp': 'gone', 'recent.png': 'recent', 'older.png': 'older',
        'expired.png': 'old', '../escape.png': 'unsafe', 'stream.mp4': 'stream' };
    const options = build(t);
    const result = await preparePictures({ ...options, get: previous(live, files) });
    assert.deepEqual(result.before, { 'gone.webp': ago(0), 'recent.png': ago(1), 'older.png': ago(29) });
    assert.equal(fs.readFileSync(path.join(options.outDir, 'images/gone.webp'), 'utf8'), 'gone');
    assert.equal(fs.readFileSync(path.join(options.outDir, 'images/one.webp'), 'utf8'), 'a');
    const tight = await preparePictures({ ...build(t), limit: 4, get: previous(live, files) });
    assert.deepEqual(tight.before, { 'gone.webp': ago(0), 'recent.png': ago(1) });
    const later = await preparePictures({ ...build(t), now: today + 86400000, get: previous(result, files) });
    assert.deepEqual(later.before, tight.before);
    const expired = await preparePictures({ ...build(t), now: today + 30 * 86400000, get: previous(later, files) });
    assert.deepEqual(expired.before, {});
});

test('retiring a file changes the fingerprint once even though the bytes stay identical', async t => {
    const first = await preparePictures(build(t, { 'one.webp': 'a', 'lion/hit.wav': 'whole' }));
    const files = { 'lion/hit.wav': 'whole' };
    const retired = await preparePictures({ ...build(t), get: previous(first, files) });
    assert.equal(retired.count, first.count);
    assert.equal(retired.same, false);
    const again = await preparePictures({ ...build(t), now: today + 86400000, get: previous(retired, files) });
    assert.equal(again.same, true);
    assert.deepEqual(again.before, { 'lion/hit.wav': ago(0) });
});

test('the public check retries stale files, verifies ten distinct types of picture and the real miss', async t => {
    const names = ['animals/v', 'rare/s', 'rare', 'zoom/one', 'cards', 'grounds', 'ui', 'roblox-games/now', 'icons', 'og'];
    const files = Object.fromEntries(names.map(name => [name + '/test.webp', name]));
    const options = build(t, files);
    const list = await preparePictures(options);
    const visited = new Set();
    let now = 0, wrong = 'bytes';
    const get = async (address, init) => {
        const name = address.slice((SITE + '/images/').length);
        if (name === 'pictures.json') return previous(list)(address, init);
        visited.add(name);
        if (!files[name]) return wrong === '404' ? new Response(null, { status: 404 }) : wrong === 'used up' ? new Response('<html>Error 1027</html>', { status: 429, headers: { 'Content-Type': 'text/html' } }) : missing();
        assert.equal(init.headers['x-abs-picture'], 'miss');
        return new Response(wrong === 'bytes' ? 'changed' : files[name], { status: wrong === 'status' ? 206 : 200, headers: {
            ...wrong === 'marker' ? {} : marker, 'Content-Type': wrong === 'mime' ? 'image/png' : 'image/webp',
            'Cache-Control': wrong === 'cache' ? 'no-store' : cache
        } });
    };
    const run = wait => checkPictures({ outDir: options.outDir, get, clock: () => now, wait });
    await run(async ms => { now += ms; wrong = ''; });
    assert.equal(now, 5000);
    assert.equal(visited.size, 11);
    // The day's free requests are used up: Cloudflare answers in place of the Workers, and the pictures are there all the same.
    wrong = 'used up';
    now = 0;
    assert.match(await run(async ms => { now += ms; }), /used up/);
    assert.equal(now, 0);
    for (wrong of ['mime', 'marker', 'cache', 'status', '404']) {
        now = 0;
        await assert.rejects(run(async ms => { now += ms; }), /failed|Missing/);
        assert.equal(now, 120000);
    }
});

test('only upload settings can bind pictures and only the pictures Worker has a Route', t => {
    const dir = build(t).distDir;
    const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const settings = JSON.parse(fs.readFileSync(path.join(root, 'edge/pictures.wrangler.jsonc'), 'utf8'));
    assert.equal(settings.name, 'abs-pictures');
    assert.deepEqual(settings.routes, [{ pattern: 'animalbattlestats.com/images/*', zone_name: 'animalbattlestats.com' }]);
    assert.deepEqual(settings.assets, { directory: '../dist-pictures', html_handling: 'none', not_found_handling: 'none' });
    assert.equal(settings.workers_dev, false);
    assert.equal(settings.preview_urls, false);
    assert.throws(() => writeSiteConfig(dir, false, true), /without/);
    for (const ready of [false, true]) {
        writeSiteConfig(dir, ready, false);
        const site = read('site.json');
        assert.equal(site.main, path.join(root, 'edge/worker.mjs'));
        assert.equal(site.assets.directory, path.join(root, 'dist'));
        assert.equal(site.routes, undefined);
        assert.equal(site.services.some(s => s.binding === 'PICTURES' && s.service === settings.name), ready);
        assert.ok(site.services.some(s => s.binding === 'BACKUP'));
    }
});

test('the release packages Render, uploads changed pictures, proves the Route, then moves the site', () => {
    const workflow = fs.readFileSync(path.join(root, '.github/workflows/abs-render-deploy.yml'), 'utf8').replace(/\r/g, '');
    let last = -1;
    for (const part of ['scripts/render/package-render.js', 'scripts/edge/prepare-pictures.js', 'deploy --config edge/pictures.wrangler.jsonc',
        'scripts/edge/check-pictures.js', 'scripts/edge/site-config.js --ready', 'delete abs-pictures --force', 'rollback --name abs-pictures',
        'Publish render-deploy branch',
        'scripts/edge/keep-pieces.js', 'scripts/edge/prepare-assets.js', 'deploy --config "$settings"', '$address/images/pictures.json']) {
        const at = workflow.indexOf(part);
        assert.ok(at > last, part);
        last = at;
    }
    assert.match(workflow, /picture_build\.outputs\.same != 'true'/);
    assert.match(workflow, /picture_upload\.outcome == 'success' \|\| steps\.picture_build\.outputs\.same == 'true'/);
    assert.match(workflow, /pictures\.outputs\.alone == 'true' && '--take'/);
    assert.equal(workflow.match(/continue-on-error: .*pictures\.outputs\.alone == 'false'/g)?.length, 3);
    assert.match(workflow, /picture_check\.outcome .* = success .*RUNNER_TEMP\/site\.json/);
    // With no copies left in the site the Worker is never removed, only its new version is taken back.
    const back = workflow.slice(workflow.indexOf('Take a failed pictures Worker back'), workflow.indexOf('Publish render-deploy branch'));
    assert.match(back, /alone \}\}" = false \]; then\n[^]*delete abs-pictures[^]*exit 0\n {10}fi\n[^]*rollback --name abs-pictures[^]*exit 1/);
});
