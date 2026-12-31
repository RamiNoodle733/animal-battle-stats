'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sharp = require('sharp');
const { cardInputs } = require('../scripts/images/recipe');

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-pictures-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

test('variants keep source order, reuse photos and invalidate on encoder changes', async t => {
    const dir = fixture(t);
    const scripts = path.join(dir, 'scripts/images');
    fs.mkdirSync(scripts, { recursive: true });
    for (const name of ['build-variants.js', 'recipe.js']) {
        fs.copyFileSync(path.join(__dirname, '../scripts/images', name), path.join(scripts, name));
    }
    const pkg = path.join(dir, 'node_modules/sharp');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'index.js'), `module.exports = require(${JSON.stringify(require.resolve('sharp'))});`);
    const version = value => fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ version: value }));
    version('1');
    const animals = ['Zebra', 'Ant', 'Moth', 'Blue Jay', 'Bear'].map(name => ({ name, image: name + '.png' }));
    fs.writeFileSync(path.join(dir, 'animal_stats.json'), JSON.stringify(animals));
    const photo = (index, background) => sharp({ create: { width: index ? 12 : 300, height: 10, channels: 3, background } })
        .png().toFile(path.join(dir, animals[index].image));
    for (const index of animals.keys()) await photo(index, 'white');
    const out = path.join(dir, '.cache/image-variants');
    const run = count => {
        const log = execFileSync(process.execPath, [path.join(scripts, 'build-variants.js')], { cwd: dir, encoding: 'utf8' });
        assert.equal(log.trim(), `Image variants: 5 animals (${count} newly encoded).`);
        return JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
    };
    const first = run(5);
    assert.deepEqual(Object.keys(first), ['zebra', 'ant', 'moth', 'blue-jay', 'bear']);
    const { hash } = first.ant;
    assert.match(hash, /^[a-f0-9]{10}$/);
    assert.deepEqual(first.ant, {
        hash, width: 12, height: 10, transparent: false, fill: 1,
        variants: [{ src: `/images/animals/v/ant-${hash}-256.webp`, width: 12, height: 10 }],
        tiny: { src: `/images/animals/v/ant-${hash}-128.webp`, width: 12, height: 10 }
    });
    assert.deepEqual(run(0), first);
    version('2');
    assert.deepEqual(run(5), first);
    fs.appendFileSync(path.join(scripts, 'build-variants.js'), '\n');
    assert.deepEqual(run(5), first);
    fs.unlinkSync(path.join(out, 'made-with.json'));
    assert.deepEqual(run(5), first);
    await photo(1, 'black');
    const changed = run(1);
    assert.notEqual(changed.ant.hash, hash);
    assert.deepEqual(changed, { ...first, ant: changed.ant });
    assert.equal(fs.existsSync(path.join(out, path.basename(first.ant.tiny.src))), false);
});

test('cards remember reused, missing and new inputs across runs', t => {
    const dir = fixture(t);
    const metadata = path.join(dir, 'made-with.json');
    const read = (recipe = 'a') => cardInputs(dir, metadata, recipe);
    const save = state => fs.writeFileSync(metadata, JSON.stringify({ recipe: 'a', files: state.files }));
    const art = path.join(dir, 'art');
    const font = path.join(dir, 'font');
    fs.writeFileSync(art, 'one');
    assert.equal(read().reusable, false);
    fs.writeFileSync(metadata, '{');
    assert.equal(read().reusable, false);
    fs.writeFileSync(metadata, '{"recipe":"a"}');
    const initial = read();
    assert.equal(initial.reusable, false);
    initial.remember(art);
    save(initial);
    assert.equal(read('b').reusable, false);
    const partial = read();
    assert.equal(partial.reusable, true);
    partial.remember(font);
    assert.equal(partial.files.font, null);
    save(partial);
    assert.equal(read().reusable, true);
    fs.writeFileSync(art, 'two');
    assert.equal(read().reusable, false);
    fs.unlinkSync(art);
    assert.equal(read().reusable, false);
    fs.writeFileSync(art, 'one');
    assert.equal(read().reusable, true);
    fs.writeFileSync(font, 'new');
    assert.equal(read().reusable, false);
    save(read());
    assert.equal(read().reusable, true);
    fs.unlinkSync(font);
    fs.mkdirSync(font);
    assert.equal(read().reusable, false);
});
