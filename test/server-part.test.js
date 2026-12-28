'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serverPart, writePart, stamp } = require('../scripts/render/server-part');
const { decide, readBundle, selectServer } = require('../scripts/render/select-server');

function scratch(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-server-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function bundle(dir, n, eol = '\n') {
    const version = '1.0.' + n;
    const commit = String(n).repeat(40);
    const builtAt = new Date(n * 1000).toISOString();
    const files = {
        'dist/version.json': { version, commit, builtAt },
        'deploy-info.json': { version, sourceCommit: commit, builtAt, mediaOrigin: 'https://example.test', profiles: n },
        'README.md': commit,
        'package.json': { version, dependencies: { runtime: '1' }, engines: { node: '24' } },
        'package-lock.json': { version, packages: { '': { version }, 'node_modules/runtime': { version: '1.0.0' } } },
        'dist/404.html': `<meta name="abs-version" content="${version}">Missing · v${version} · <a href="/privacy">Privacy</a>`,
        'dist/404.html.br': 'compressed ' + n,
        'dist/404.html.gz': 'compressed ' + n,
        'dist/index.html': 'home ' + n,
        'dist/stats/animal.html': 'profile ' + n,
        [`dist/_astro/app.${n}.js`]: 'pages ' + n,
        'dist/data/animals-lite.json': '[]', 'dist/data/matchup-pages.json': '[]',
        'dist/images/card.webp': Buffer.from([0, 13, 10, 255]),
        'render.yaml': 'runtime: node', 'vercel.json': '{}', 'animal_stats.json': '[]',
        'astro/src/lib/shared.mjs': 'export default 1;',
        'api/search.js': 'search', 'server/standalone.js': 'server', 'lib/fight.js': 'one' + eol + 'two',
        'config/host.json': '{}', 'js/game.js': 'game', 'data/game.json': '[]'
    };
    const entries = Object.entries(files);
    for (const [name, value] of n === 1 ? entries : entries.reverse()) {
        const file = path.join(dir, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
    }
    writePart(dir);
    return readBundle(dir);
}

test('release labels, compression, line endings, creation order and edge pages do not move Render', t => {
    const first = bundle(scratch(t), 1);
    const dir = scratch(t);
    const next = bundle(dir, 2, '\r\n');
    assert.match(first.fingerprint, /^[a-f0-9]{64}$/);
    assert.equal(first.fingerprint, next.fingerprint);
    assert.equal(writePart(dir), first.fingerprint);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, stamp))), { fingerprint: first.fingerprint, commit: next.commit });
});

test('a byte in any runtime tree, a shared rule, input, image, config or served page counts', t => {
    const dir = scratch(t);
    const { fingerprint } = bundle(dir, 1);
    for (const name of ['lib/fight.js', 'api/search.js', 'server/standalone.js', 'js/game.js', 'data/game.json',
        'config/host.json', 'astro/src/lib/shared.mjs', 'render.yaml', 'animal_stats.json', 'vercel.json',
        'dist/404.html', 'dist/data/animals-lite.json', 'dist/data/matchup-pages.json', 'dist/images/card.webp']) {
        const file = path.join(dir, name);
        const saved = fs.readFileSync(file);
        fs.appendFileSync(file, 'x');
        assert.notEqual(serverPart(dir).fingerprint, fingerprint, name);
        fs.writeFileSync(file, saved);
    }
    for (const [name, change] of [
        ['package.json', o => o.engines.node = '25'],
        ['package.json', o => o.dependencies.runtime = '2'],
        ['package-lock.json', o => o.packages['node_modules/runtime'].version = '1.0.1'],
        ['deploy-info.json', o => o.mediaOrigin = null]
    ]) {
        const file = path.join(dir, name);
        const saved = fs.readFileSync(file);
        const obj = JSON.parse(saved);
        change(obj);
        fs.writeFileSync(file, JSON.stringify(obj));
        assert.notEqual(serverPart(dir).fingerprint, fingerprint, name);
        fs.writeFileSync(file, saved);
    }
    fs.unlinkSync(path.join(dir, 'data/game.json'));
    assert.notEqual(serverPart(dir).fingerprint, fingerprint);
    assert.throws(() => readBundle(dir), /Inconsistent/);
});

test('only the exact live matching server can stay', t => {
    const previous = bundle(scratch(t), 1);
    const current = bundle(scratch(t), 2);
    const choose = overrides => decide({ previous, current, live: previous, ...overrides });
    assert.equal(choose({}).move, false);
    for (const overrides of [{ forced: true }, { edge: false }, { previous: undefined }, { previous: null },
        { live: null }, { live: current }, { live: { ...previous, commit: previous.commit.slice(0, 12) } },
        { live: { ...previous, builtAt: current.builtAt } }, { live: { ...previous, fingerprint: 'other' } }]) {
        assert.equal(choose(overrides).move, true);
    }
    const changed = choose({ current: { ...current, fingerprint: 'different', files: new Map([...current.files, ['lib/added.js', 'new']]) } });
    assert.ok(changed.move);
    assert.match(changed.reason, /lib\/added.js/);
});

test('workflow outputs select the verified branch pieces or fall back to publishing', async t => {
    const root = scratch(t);
    const dir = path.join(root, 'new');
    const old = path.join(root, 'previous-render');
    const current = bundle(dir, 2);
    const env = { RUNNER_TEMP: root, GITHUB_OUTPUT: path.join(root, 'out'), GITHUB_STEP_SUMMARY: path.join(root, 'summary'),
        GITHUB_SHA: current.commit, EDGE_ENABLED: 'true', ABS_BACKEND_URL: 'https://backend.test' };
    async function run(get) {
        fs.writeFileSync(env.GITHUB_OUTPUT, '');
        fs.writeFileSync(env.GITHUB_STEP_SUMMARY, '');
        await selectServer(env, get, dir);
        assert.equal(fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8').trim().split('\n').length, 1);
        return Object.fromEntries(fs.readFileSync(env.GITHUB_OUTPUT, 'utf8').trim().split('\n').map(line => line.split('=')));
    }
    const down = async () => { throw new Error('offline'); };
    assert.equal((await run(down)).move, 'true');
    const previous = bundle(old, 1);
    const live = async () => Response.json(previous);
    const reused = await run(live);
    assert.equal(reused.move, 'false');
    assert.equal(reused.commit, previous.commit);
    assert.equal(reused.dist, path.join(old, 'dist'));
    for (const get of [down, async () => new Response('not json'), async () => new Response('', { status: 503 }), async () => Response.json(current)]) {
        const fallback = await run(get);
        assert.equal(fallback.move, 'true');
        assert.equal(fallback.commit, current.commit);
        assert.equal(fallback.dist, path.join(dir, 'dist'));
    }
    fs.writeFileSync(path.join(old, stamp), '{');
    assert.equal((await run(live)).move, 'true');
});
