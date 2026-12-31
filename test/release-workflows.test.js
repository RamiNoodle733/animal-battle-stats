'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = name => fs.readFileSync(path.join(__dirname, '../.github/workflows', name + '.yml'), 'utf8').replaceAll('\r', '');
const folders = ['.cache/image-variants', '.cache/cards', '.cache/sizes'];
function checkCache(step) {
    assert.match(step, /continue-on-error: true/);
    assert.deepEqual(step.match(/path: \|\n((?: +\.cache\/[^\n]+\n)+)/)[1].trim().split(/\s+/), folders);
}

test('all three builds restore pictures and only the security workflow saves them', () => {
    for (const name of ['browser-checks', 'security', 'abs-render-deploy']) {
        const source = workflow(name);
        const steps = source.split(/^      - /m);
        const build = steps.findIndex(step => step.includes('npm run build'));
        assert.ok(build > 0);
        const restore = steps[build - 1];
        checkCache(restore);
        assert.ok(restore.includes('uses: actions/cache/restore@v4'));
        assert.ok(restore.includes('key: drawn-${{ github.sha }}'));
        assert.match(restore, /restore-keys: drawn-/);
        const saves = steps.filter(step => step.includes('uses: actions/cache/save@'));
        assert.equal(saves.length, name === 'security' ? 1 : 0);
        if (!saves.length) continue;
        const [save] = saves;
        assert.ok(steps.indexOf(save) > build);
        checkCache(save);
        assert.match(save, /uses: actions\/cache\/save@v4/);
        assert.match(save, /github.event_name == 'push' && steps.drawn.outputs.hash != ''/);
        assert.ok(save.includes("format('drawn-{0}', steps.drawn.outputs.hash) != steps.pictures.outputs.cache-matched-key"));
        // A branch looks into its own store first, so an old one there would hide the one of main.
        assert.match(save, /&&\s+github\.ref == 'refs\/heads\/main'\n/);
        assert.ok(save.includes('key: drawn-${{ steps.drawn.outputs.hash }}'));
        const inputs = steps[build + 1].match(/hashFiles\(([^)]+)\)/)[1];
        assert.deepEqual(inputs.split(',').map(name => name.trim().slice(1, -1)).sort(), [
            ...folders.map(folder => folder + '/manifest.json'),
            '.cache/image-variants/made-with.json', '.cache/cards/made-with.json'
        ].sort());
    }
});

test('preparation overlaps the backend build and the edge deploy waits for success', () => {
    const source = workflow('abs-render-deploy');
    let last = -1;
    for (const name of ['Publish render-deploy branch', 'Keep the backend pieces and the last three days',
        'Prepare edge assets', 'Wait for the published backend', 'Deploy to Cloudflare']) {
        const at = source.indexOf('- name: ' + name);
        assert.ok(at > last, name);
        last = at;
    }
    const wait = source.slice(source.indexOf('- name: Wait for the published backend'), last);
    assert.match(wait, /if: env.EDGE_ENABLED == 'true' && steps.backend.outputs.move == 'true'/);
    assert.match(wait, /node scripts\/edge\/wait-for-backend.js/);
    assert.doesNotMatch(wait, /continue-on-error/);
});
