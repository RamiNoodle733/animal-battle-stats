'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { animals, more, month, rows } = require('../data/clicks.json');
const dist = path.join(__dirname, '..', 'dist');
const read = name => fs.readFileSync(path.join(dist, name), 'utf8');

test('the chart, table and CSV use the same count and stay out of Google', {
    skip: !fs.existsSync(path.join(dist, 'sitemap.xml')) && 'dist/ not built'
}, () => {
    const html = read('clicks.html');
    assert.equal(rows.length, animals);
    assert.equal(rows.filter(row => row.clicks > row.left).length, more);
    assert.ok(html.includes('<title>More Clicks Than Animals Left: ' + animals + ' Wild Mammals</title>'));
    assert.ok(html.includes('<strong>' + more + ' of ' + animals + ' wild mammals</strong> had their Wikipedia page opened more times in ' + month + ' than there are animals left in the wild.'));
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /<meta name="robots" content="index, follow/);
    for (const file of fs.readdirSync(dist).filter(name => /^sitemap.*\.xml$/.test(name))) {
        assert.doesNotMatch(read(file), /\/clicks\/?<\/loc>/);
    }
    const body = html.match(/<tbody id="clicks-rows">([\s\S]*?)<\/tbody>/)[1];
    const tags = body.match(/<tr\b[^>]*>/g);
    assert.equal(tags.length, rows.length);
    assert.deepEqual(tags.map(tag => !/\bhidden\b/.test(tag)), rows.map((_, index) => index < 40));
    const csv = read('data/clicks.csv').trimEnd().split(/\r?\n/);
    assert.equal(csv.length, rows.length + 1);
    assert.equal(csv[0], 'animal,left,clicks,per_animal,wikipedia');
    assert.ok(read('rare-animals.html').includes('href="/clicks"'));
});
