'use strict';

// scripts/edge/keep-pieces.js: a page that is open while a release goes out still finds the pieces of its own build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { keepPieces } = require('../scripts/edge/keep-pieces');

const NOW = Date.parse('2026-12-28T18:00:00Z');
const ago = (days) => new Date(NOW - days * 86_400_000).toISOString();
function build(t, names) {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pieces-'));
    t.after(() => fs.rmSync(distDir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(distDir, '_astro'));
    for (const name of names) fs.writeFileSync(path.join(distDir, '_astro', name), `new ${name}`);
    return distDir;
}
const has = (distDir) => fs.readdirSync(path.join(distDir, '_astro')).sort();
const list = (distDir) => JSON.parse(fs.readFileSync(path.join(distDir, 'pieces.json'), 'utf8'));
const site = (files) => async (address) => {
    const name = address.replace('https://live.test', '');
    if (files[name] === undefined) return new Response('<h1>Not found</h1>', { status: 404, headers: { 'Content-Type': 'text/html' } });
    return new Response(files[name], { headers: { 'Content-Type': name.endsWith('.json') ? 'application/json' : 'text/javascript' } });
};

test('the pieces of the build before, and of the last three days, come along', async (t) => {
    const distDir = build(t, ['site.AAA.js', 'share.NEW.js']);
    const live = { now: ['site.AAA.js', 'share.OLD.js'], before: { 'fight.OLDER.js': ago(2), 'ancient.X.js': ago(4), '../../escape.js': ago(1), 'lost.Y.js': ago(1), 'share.NEW.js': ago(1) } };
    const said = [];
    const get = site({ '/pieces.json': JSON.stringify(live), '/_astro/share.OLD.js': 'old share', '/_astro/fight.OLDER.js': 'older fight', '/_astro/ancient.X.js': 'ancient', '/_astro/../../escape.js': 'no', '/_astro/share.NEW.js': 'not this one' });
    const { kept, missing } = await keepPieces({ distDir, from: 'https://live.test', now: NOW, get, log: (line) => said.push(line) });
    assert.equal(kept, 2);
    assert.deepEqual(missing, ['lost.Y.js']);
    assert.deepEqual(has(distDir), ['fight.OLDER.js', 'share.NEW.js', 'share.OLD.js', 'site.AAA.js']);
    assert.equal(fs.readFileSync(path.join(distDir, '_astro', 'share.OLD.js'), 'utf8'), 'old share');
    assert.equal(fs.readFileSync(path.join(distDir, '_astro', 'share.NEW.js'), 'utf8'), 'new share.NEW.js', 'a piece of the new build is never written over');
    assert.deepEqual(list(distDir), { now: ['share.NEW.js', 'site.AAA.js'], before: { 'share.OLD.js': ago(0), 'fight.OLDER.js': ago(2) } });
    assert.match(said.join(), /2 pieces in this build, 2 kept from before, 1 could not be fetched/);
});

test('a site that doesn’t answer never stops a release, and the newest come first when there are too many', async (t) => {
    const alone = build(t, ['a.1.js']);
    for (const get of [site({}), async () => { throw new Error('no connection'); }, site({ '/pieces.json': 'not json' })]) {
        await keepPieces({ distDir: alone, from: 'https://live.test', now: NOW, get, log: () => {} });
        assert.deepEqual(list(alone), { now: ['a.1.js'], before: {} });
    }
    const many = build(t, ['a.1.js']);
    const live = { now: ['b.1.js'], before: { 'c.1.js': ago(1), 'd.1.js': ago(2) } };
    await keepPieces({ distDir: many, from: 'https://live.test', now: NOW, most: 2, log: () => {}, get: site({ '/pieces.json': JSON.stringify(live), '/_astro/b.1.js': 'b', '/_astro/c.1.js': 'c', '/_astro/d.1.js': 'd' }) });
    assert.deepEqual(has(many), ['a.1.js', 'b.1.js', 'c.1.js']);
});

test('the release keeps them before it hands the files to Cloudflare', () => {
    const steps = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'abs-render-deploy.yml'), 'utf8');
    const at = steps.indexOf('node scripts/edge/keep-pieces.js --dist dist');
    assert.ok(at > steps.indexOf('npm run build') && at < steps.indexOf('node scripts/edge/prepare-assets.js --dist dist'));
});

test('Render pieces stay current offline, then get three days from the move', async (t) => {
    const backendDir = build(t, ['share.A.js', 'share.A.js.gz', 'share.A.js.br']);
    const old = build(t, ['app.B.js']);
    const options = { from: 'https://live.test', now: NOW, log: () => {} };
    await keepPieces({ ...options, distDir: old, backendDir, get: site({}) });
    assert.deepEqual(list(old).now, ['app.B.js', 'share.A.js']);
    assert.deepEqual(has(old), list(old).now);
    const week = 7 * 86400000;
    const later = build(t, ['app.B.js']);
    await keepPieces({ ...options, distDir: later, backendDir, now: NOW + week, most: 0,
        get: site({ '/pieces.json': JSON.stringify({ before: { 'share.A.js': ago(9) } }) }) });
    assert.equal(fs.readFileSync(path.join(later, '_astro/share.A.js'), 'utf8'), 'new share.A.js');
    const moved = build(t, ['app.B.js']);
    const serve = dir => site({ '/pieces.json': JSON.stringify(list(dir)), '/_astro/share.A.js': 'old share' });
    await keepPieces({ ...options, distDir: moved, backendDir: moved, now: NOW + week, get: serve(later) });
    assert.equal(list(moved).before['share.A.js'], new Date(NOW + week).toISOString());
    const expired = build(t, ['app.B.js']);
    await keepPieces({ ...options, distDir: expired, backendDir: expired,
        now: NOW + week + 3 * 86400000, get: serve(moved) });
    assert.deepEqual(has(expired), ['app.B.js']);
});

test('budget reserves current files, Render and pieces.json before optional history', async (t) => {
    const backendDir = build(t, ['pin.js']);
    const options = { backendDir, from: 'https://live.test', now: NOW, log: () => {}, get: site({
        '/pieces.json': JSON.stringify({ now: ['last.js'], before: { 'older.js': ago(1) } }),
        '/_astro/last.js': 'last', '/_astro/older.js': 'older'
    }) };
    const distDir = build(t, ['app.js']);
    fs.writeFileSync(path.join(distDir, 'index.html'), 'home');
    await keepPieces({ ...options, distDir, limit: 5 });
    assert.deepEqual(has(distDir), ['app.js', 'last.js', 'pin.js']);
    await assert.rejects(keepPieces({ ...options, distDir: build(t, ['app.js']), limit: 2 }), /exceed/);
});
