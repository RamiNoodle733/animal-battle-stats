'use strict';

// The picture of a shared "human vs" link. Until January 1, 2027 the man's card on it was empty on all 41 pages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { readArt } = require('../scripts/images/read-art');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'compare', 'human-vs-gorilla.html'));

test('the canvas paints the man', async () => {
    const man = await loadImage(await readArt(path.join(root, 'images', 'human', 'human.svg')));
    const canvas = createCanvas(200, 480);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(man, 0, 0, 200, 480);
    const { data } = ctx.getImageData(0, 0, 200, 480);
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) painted += 1;
    assert.ok(painted > 20000, painted + ' of 96,000 pixels');
});

test('a hundred men are a hundred', () => {
    const rows = fs.readFileSync(path.join(root, 'astro/src/scripts/crowd-scene.js'), 'utf8').match(/CROWD = \[([\d, ]+)\]/)[1];
    assert.equal(rows.split(',').reduce((sum, men) => sum + Number(men), 0), 100);
});

test('a shared link shows the crowd where the page asks how many men it takes', { skip: !built && 'dist/ not built' }, async () => {
    const pages = fs.readdirSync(path.join(dist, 'compare')).filter((name) => /^human-vs-.+\.html$/.test(name));
    assert.ok(pages.length > 35);
    for (const name of pages) {
        const html = fs.readFileSync(path.join(dist, 'compare', name), 'utf8');
        const alt = html.match(/<meta property="og:image:alt" content="([^"]+)"/)[1];
        assert.equal(/^A hundred men in an arena against one /.test(alt), html.includes('<div class="men" data-men'), name + ': ' + alt);
    }
    // No answer on it, and both halves of the arena are filled: the men on the left, the gorilla on the right.
    const picture = await loadImage(fs.readFileSync(path.join(dist, 'images/og/vs/human-vs-gorilla.jpg')));
    const other = await loadImage(fs.readFileSync(path.join(dist, 'images/og/vs/human-vs-polar-bear.jpg')));
    const pixels = (image, x, y, w, h) => { const c = createCanvas(w, h).getContext('2d'); c.drawImage(image, -x, -y); return c.getImageData(0, 0, w, h).data; };
    const apart = (x, y, w, h) => { const a = pixels(picture, x, y, w, h), b = pixels(other, x, y, w, h); let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i] - b[i]); return sum / (a.length / 4); };
    assert.ok(apart(40, 230, 560, 280) < 3, 'the same crowd on both');
    assert.ok(apart(760, 150, 320, 380) > 20, 'another animal on each');
});
