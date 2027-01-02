'use strict';
// A style rule a browser can't read is dropped without a word, and nobody sees that something is missing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const source = path.join(__dirname, '..', 'astro', 'src');
const pages = fs.readdirSync(source, { recursive: true }).filter((file) => String(file).endsWith('.astro')).map(String);

// Astro only takes :global() away where it stands by itself. Inside :not() it reaches the browser as it is, and the whole rule is gone:
// that way the sign-up button stayed in sight while a question of the Japanese game was running.
const INSIDE = /:(?:not|is|where|has)\((?:[^(){}]|\((?:[^(){}]|\([^(){}]*\))*\))*:global\(/;

test('no :global() inside :not(), :is(), :where() or :has()', () => {
    assert.ok(pages.length > 100, String(pages.length));
    assert.match('.chip:not(:global(.signed-in)) {', INSIDE);
    assert.match('.a:has(.b:not(.c), :global(.d)) {', INSIDE);
    assert.doesNotMatch(':global(.road:has([data-phase]:not([data-phase="start"]))) .chip:not(.signed-in) {', INSIDE);
    const wrong = pages.flatMap((file) => fs.readFileSync(path.join(source, file), 'utf8').split(/\r?\n/).filter((line) => INSIDE.test(line)).map((line) => `${file}: ${line.trim()}`));
    assert.deepEqual(wrong, []);
});
