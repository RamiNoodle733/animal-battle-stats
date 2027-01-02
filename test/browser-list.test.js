'use strict';

// GitHub runs the browser tests by name (.github/workflows). A new one that nobody adds there would never run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('every browser test is on GitHub’s list, and every name on it exists', () => {
    const folder = path.join(root, '.github/workflows');
    const lists = fs.readdirSync(folder).map((name) => fs.readFileSync(path.join(folder, name), 'utf8')).join('\n');
    const beat = lists.split('\n').filter(line => line.includes('scripts/ja-beat.test.js'));
    assert.ok(beat.some(line => !line.includes('BROWSER=webkit')) && beat.some(line => line.includes('BROWSER=webkit')));
    const mid = lists.split('\n').filter(line => line.includes('scripts/ja-mid.test.js'));
    assert.ok(mid.some(line => !line.includes('BROWSER=webkit')) && mid.some(line => line.includes('BROWSER=webkit')));
    const files = fs.readdirSync(path.join(root, 'scripts')).filter((name) => name.endsWith('.test.js'));
    assert.deepEqual(files.filter((name) => !lists.includes(`scripts/${name}`)), []);
    const named = [...lists.matchAll(/scripts\/([\w-]+\.test\.js)/g)].map(([, name]) => name);
    assert.deepEqual(named.filter((name) => !files.includes(name)), []);
});
