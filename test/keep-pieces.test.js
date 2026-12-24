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
