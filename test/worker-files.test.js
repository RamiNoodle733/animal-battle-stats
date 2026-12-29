'use strict';

// GitHub sends each small Worker to Cloudflare only when a file in its list has changed (.github/workflows/abs-render-deploy.yml).
// A file missing there would leave the old one running, so every list is compared with what its Worker really loads.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r/g, '');

// A file, what it imports, and what those import.
function loaded(file, all = new Set()) {
    if (all.has(file)) return all;
    all.add(file);
    if (!/\.m?js$/.test(file)) return all;
    for (const [, from] of read(file).matchAll(/(?:^(?:import|export)\b[^;]*?\bfrom\s*|^import\s*|\bimport\()'(\.[^'?]+)/gm)) loaded(path.posix.join(path.posix.dirname(file), from), all);
    return all;
}

// "lib/{a,b}.mjs" and "names/*.json" the way the shell reads them
function listed(words) {
    return new Set(words.split(' ').flatMap((word) => {
        const [, before, inside, after] = word.match(/^(.*)\{(.+)\}(.*)$/) || [];
        return inside ? inside.split(',').map((each) => before + each + after) : [word];
    }).flatMap((word) => {
        if (!word.includes('*')) return [word];
        const [folder, end] = [path.posix.dirname(word), path.posix.basename(word).replace('*', '')];
        return fs.readdirSync(path.join(root, folder)).filter((name) => name.endsWith(end)).map((name) => `${folder}/${name}`);
    }));
}

test('each Worker goes out again when any file it loads has changed', () => {
    const workers = [...read('.github/workflows/abs-render-deploy.yml').matchAll(/build="\$\(cat (.+?) \| sha256sum(?:(?!build=")[\s\S])*?--config (edge\/[a-z]+\.wrangler\.jsonc)/g)];
    assert.deepEqual(workers.map(([, , config]) => config.slice(5, -15)), ['rooms', 'remind', 'live', 'backup', 'mail', 'party']);
    for (const [, words, config] of workers) {
        const list = listed(words);
        const [, main] = read(config).match(/"main":\s*"([^"]+)"/);
        const needs = [config, ...loaded(path.posix.join('edge', main))];
        assert.deepEqual(needs.filter((file) => !list.has(file)), [], `${config}: missing in its list`);
        for (const file of list) assert.ok(fs.existsSync(path.join(root, file)), `${config} names ${file}, which isn't there`);
    }
});
