'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-pack-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    function write(name, data) {
        const file = path.join(dir, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, data);
    }
    const script = 'scripts/render/package-render.js';
    const source = fs.readFileSync(path.join(__dirname, '..', script), 'utf8');
    write(script, source);
    write('scripts/render/server-part.js', fs.readFileSync(path.join(__dirname, '../scripts/render/server-part.js')));
    // Supply empty runtime files so this exercises the CLI without copying the site.
    for (const list of ['RUNTIME_DIRS', 'RUNTIME_FILES']) {
        const entries = source.split('const ' + list + ' = [')[1].split('];')[0].replace(/\/\/.*$/gm, '');
        for (const [, name] of entries.matchAll(/'([^']+)'/g)) write(list === 'RUNTIME_DIRS' ? name + '/empty' : name, '{}');
    }
    write('server/render.yaml', '');
    write('dist/version.json', '{"version":"fixture","commit":"test"}');
    write('dist/stats/page.html', 'x'.repeat(1023));
    write('dist/index.html', 'y'.repeat(1024));
    return {
        write,
        run: () => spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' }),
        output: name => path.join(dir, 'render-bundle', name)
    };
}

test('the finished bundle matches synchronous compression byte for byte', t => {
    const { write, run, output } = fixture(t);
    const bodies = { 'index.html': Buffer.alloc(1024, 'y'), 'noise.txt': randomBytes(4096), 'stats/app.js': Buffer.alloc(64000, 'a') };
    for (const [name, body] of Object.entries(bodies)) write('dist/' + name, body);
    write('dist/photo.webp', bodies['noise.txt']);
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Server fingerprint: [a-f0-9]+\s+Bundle fixture \(test\): 6 site files, .*3 precompressed, 1 profiles/);
    for (const [name, body] of Object.entries(bodies)) {
        const file = output('dist/' + name);
        assert.deepEqual(fs.readFileSync(file), body);
        assert.deepEqual(fs.readFileSync(file + '.br'), zlib.brotliCompressSync(body, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length }
        }));
        assert.deepEqual(fs.readFileSync(file + '.gz'), zlib.gzipSync(body, { level: 9 }));
    }
    for (const name of ['stats/page.html', 'photo.webp']) {
        const file = output('dist/' + name);
        assert.ok(fs.existsSync(file));
        for (const ext of ['.br', '.gz']) assert.equal(fs.existsSync(file + ext), false);
    }
});

test('a failed compression write prevents the server stamp and fails the command', t => {
    const { write, run, output } = fixture(t);
    write('dist/index.html.br/child', 'a directory cannot be overwritten with a file');
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /index\.html\.br/);
    assert.equal(fs.existsSync(output('server-part.json')), false);
    assert.doesNotMatch(result.stdout, /Server fingerprint/);
});
