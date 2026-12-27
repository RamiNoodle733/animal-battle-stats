'use strict';
// Everything the server loads has to be in the package that goes to the host (scripts/render/package-render.js).
// A file that's missing there stops the server at its start, and only the packed server would show it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'scripts/render/package-render.js'), 'utf8');
const list = name => [...source.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`))[1].replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map(m => m[1]);
const folders = list('RUNTIME_DIRS');
const files = new Set(list('RUNTIME_FILES'));

function resolved(from, wanted) {
    const base = path.resolve(path.dirname(from), wanted);
    return ['', '.js', '.cjs', '.mjs', '.json', '/index.js'].map(end => base + end).find(file => fs.existsSync(file) && fs.statSync(file).isFile());
}

test('the package holds every local file the server loads', () => {
    const seen = new Set();
    const waiting = [path.join(root, 'server/standalone.js'), ...fs.readdirSync(path.join(root, 'api')).filter(name => name.endsWith('.js')).map(name => path.join(root, 'api', name))];
    const missing = [];
    while (waiting.length) {
        const file = waiting.pop();
        if (seen.has(file)) continue;
        seen.add(file);
        const name = path.relative(root, file).split(path.sep).join('/');
        if (!folders.includes(name.split('/')[0]) && !files.has(name)) missing.push(name);
        if (name.endsWith('.json')) continue;
        for (const [, wanted] of fs.readFileSync(file, 'utf8').matchAll(/(?:require\(\s*|\bfrom\s+|\bimport\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
            const next = resolved(file, wanted);
            if (next) waiting.push(next);
        }
    }
    assert.ok(seen.size > 100, 'the walk found the server');
    assert.deepEqual(missing.sort(), [], 'add these to RUNTIME_FILES in scripts/render/package-render.js');
});
