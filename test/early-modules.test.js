'use strict';

// scripts/performance/early-modules.js: a game's page names the files its script asks for.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { GAMES, earlyModules, importsOf } = require('../scripts/performance/early-modules');

test('only what a file asks for at once, however tight it is written', () => {
    assert.deepEqual(importsOf('import{t as e}from"./site.9yN-W5pr.js";import"./sfx.A_1.js";import*as n from\'./engine.b.js\';export{a}from"./extra.c.js";const later=()=>import("./versus.d.js");const said="import it from ./nowhere.js";'), ['site.9yN-W5pr.js', 'sfx.A_1.js', 'engine.b.js', 'extra.c.js']);
    assert.deepEqual(importsOf('import {\n  a,\n  b\n} from "./two-lines.js"\nimport "./next.js"'), ['two-lines.js', 'next.js']);
    assert.deepEqual(importsOf('const nothing = 1;'), []);
});

test('files that others ask for are named too, each once, and a script of the page is not', () => {
    const files = { 'game.js': 'import"./site.js";import"./rules.js";', 'base.js': 'import"./site.js";', 'rules.js': 'import{a}from"./site.js";import"./deep.js";', 'deep.js': 'import"./rules.js";', 'site.js': '' };
    const page = '<html><head><title>x</title></head><body><script type="module" src="/_astro/game.js"></script><script type="module" src="/_astro/base.js"></script></body></html>';
    assert.equal(earlyModules(page, (file) => files[file]).match(/<title>.*<\/head>/)[0], `<title>x</title>${['site', 'rules', 'deep'].map((name) => `<link rel="modulepreload" href="/_astro/${name}.js">`).join('')}</head>`);
    const plain = '<html><head></head><body><script type="module" src="/_astro/site.js"></script></body></html>';
    assert.equal(earlyModules(plain, (file) => files[file]), plain);
});

test('only the games’ pages', () => {
    for (const page of ['extreme-diff.html', 'de/extreme-diff.html', 'mystery-fighter.html', 'rare-spawn.html', 'mystery-fighter/unlimited.html', 'rare-spawn/unlimited.html', 'guess-the-animal.html', 'guess-the-animal/parfo.html', 'dont-wake-the-lion.html']) assert.match(page, GAMES);
    for (const page of ['index.html', 'games-like-krillion/unlimited.html', 'extreme-diff-meaning.html', 'stats/african-lion.html', 'games/extreme-diff.html']) assert.doesNotMatch(page, GAMES);
});

const dist = path.join(__dirname, '..', 'dist');
test('the built game names its files, and they are there', { skip: !fs.existsSync(path.join(dist, 'extreme-diff.html')) || !fs.existsSync(path.join(dist, '_astro')) }, () => {
    for (const page of ['extreme-diff.html', 'mystery-fighter.html']) {
        const html = fs.readFileSync(path.join(dist, page), 'utf8');
        const named = [...html.matchAll(/<link rel="modulepreload" href="\/_astro\/([\w.-]+)">/g)].map(([, file]) => file);
        assert.ok(named.length >= 8, `${page}: ${named.length}`);
        for (const file of named) assert.ok(fs.existsSync(path.join(dist, '_astro', file)), file);
        assert.equal(html.split('href="/data/animals-lite.json"').length, 2, `${page}: the animals`);
        assert.ok(html.indexOf('href="/data/animals-lite.json"') < html.indexOf('</head>'), page);
    }
});
