'use strict';

// Half of the matchup pages carry "Fight Simulator" in their title (astro/src/lib/title-try.mjs).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pairs } = require('../data/matchup-pages-frozen.json');

const folder = path.join(__dirname, '..', 'dist', 'compare');
const module_ = import('../astro/src/lib/title-try.mjs');

test('the half a matchup page is in hangs on its address alone, and the halves are even', async () => {
    const { saysSimulator } = await module_;
    // If one of these changes, the comparison that is running is worth nothing.
    const told = ['polar-bear-vs-siberian-tiger', 'siberian-tiger-vs-grizzly-bear', 'orangutan-vs-chimpanzee', 'saltwater-crocodile-vs-komodo-dragon', 'polar-bear-vs-grizzly-bear', 'musk-ox-vs-yak'].map(saysSimulator);
    assert.deepEqual(told, [false, true, true, true, true, true]);
    const share = pairs.filter(([first, second]) => saysSimulator(`${first}-vs-${second}`)).length / pairs.length;
    assert.ok(share > 0.45 && share < 0.55, `${Math.round(share * 100)}% of the pages`);
});

test('every built matchup page has the title of its half', { skip: !fs.existsSync(folder) && 'dist/ isn’t built' }, async () => {
    const { saysSimulator } = await module_;
    const count = { with: 0, without: 0, own: 0 };
    for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.html') && !name.startsWith('human-vs-'))) {
        const slug = file.slice(0, -5);
        const title = fs.readFileSync(path.join(folder, file), 'utf8').match(/<title>([^<]*)<\/title>/)[1].replace(' | Animal Battle Stats', '');
        if (/ vs .+: Who Would Win\? Fight Simulator$/.test(title)) { count.with += 1; assert.ok(saysSimulator(slug), `${slug}: ${title}`); }
        else if (/ vs .+: Who Would Win in a Fight\?$/.test(title)) { count.without += 1; assert.ok(!saysSimulator(slug), `${slug}: ${title}`); }
        else count.own += 1;
    }
    assert.ok(count.with > 400 && count.without > 400 && count.own < 60, JSON.stringify(count));
});
