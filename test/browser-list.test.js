'use strict';

// GitHub runs the browser tests by name (.github/workflows). A new one that nobody adds there would never run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const NOT_YET = ['preferred-units.test.js']; // older than this list and never run there

test('every browser test is on GitHub’s list, and every name on it exists', () => {
    const folder = path.join(root, '.github/workflows');
    const lists = fs.readdirSync(folder).map((name) => fs.readFileSync(path.join(folder, name), 'utf8')).join('\n');
    const files = fs.readdirSync(path.join(root, 'scripts')).filter((name) => name.endsWith('.test.js'));
    assert.deepEqual(files.filter((name) => !lists.includes(`scripts/${name}`)), NOT_YET);
    const named = [...lists.matchAll(/scripts\/([\w-]+\.test\.js)/g)].map(([, name]) => name);
    assert.deepEqual(named.filter((name) => !files.includes(name)), []);
});
