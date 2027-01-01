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

test('the line under the title has halves of its own, even within the halves of the titles', async () => {
    const { saysSimulator, asksHowMany, asksHowStrong } = await module_;
    const told = ['polar-bear-vs-siberian-tiger', 'siberian-tiger-vs-grizzly-bear', 'orangutan-vs-chimpanzee', 'saltwater-crocodile-vs-komodo-dragon', 'polar-bear-vs-grizzly-bear', 'musk-ox-vs-yak'].map(asksHowMany);
    assert.deepEqual(told, [true, false, true, true, false, true]);
    assert.deepEqual(['gorilla', 'polar-bear', 'goose', 'african-lion', 'megalodon', 'orca'].map(asksHowStrong), [true, false, true, true, true, false]);
    const slugs = pairs.map(([first, second]) => `${first}-vs-${second}`);
    for (const half of [slugs.filter(saysSimulator), slugs.filter((slug) => !saysSimulator(slug))]) {
        const share = half.filter(asksHowMany).length / half.length;
        assert.ok(share > 0.44 && share < 0.56, `${Math.round(share * 100)}% of ${half.length} pages`);
    }
});

test('every built page has the line of its half, short enough for Google, and the page answers it', { skip: !fs.existsSync(folder) && 'dist/ isn’t built' }, async () => {
    const { asksHowMany, asksHowStrong } = await module_;
    const read = (file) => {
        const page = fs.readFileSync(file, 'utf8');
        const line = page.match(/<meta name="description" content="([^"]*)"/)[1].replaceAll('&#39;', '’');
        assert.ok(line.length <= 158, `${file}: ${line.length} letters`);
        return { page, line };
    };
    const count = { asks: 0, tells: 0, draws: 0, own: 0 };
    for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.html') && !name.startsWith('human-vs-'))) {
        const { page, line } = read(path.join(folder, file));
        // A page with a longer heading of its own tells who wins in both halves, so it's in neither.
        if (!/: Who Would Win(?:\? Fight Simulator| in a Fight\?)(?: \| Animal Battle Stats)?<\/title>/.test(page)) { count.own += 1; continue; }
        const asks = /^How many .+ does it take to beat one .+\? Pick a side/.test(line);
        const draw = /is a draw in our model\. Watch them fight/.test(line);
        if (asks || draw) assert.ok(asksHowMany(file.slice(0, -5)), `${file}: ${line}`);
        else if (/ wins (?:more than )?\d+% of fights in our model|dead even, a 50-50 fight/.test(line)) assert.ok(!asksHowMany(file.slice(0, -5)), `${file}: ${line}`);
        else { count.own += 1; continue; }
        count[asks ? 'asks' : draw ? 'draws' : 'tells'] += 1;
        // The question and its number stand on every page with a winner, whatever Google's line says.
        if (asks) assert.match(page, /How many [^<]+ does it take to beat one [^<]+\?<\/summary><p[^>]*>[\d,]+\. One /, file);
        assert.match(page, /data-in-short[^>]*>[^<]{20,}<\/p>/, file);
    }
    assert.ok(count.asks > 700 && count.tells > 700 && count.draws > 3 && count.own < 60, JSON.stringify(count));
    for (const file of fs.readdirSync(folder).filter((name) => name.startsWith('human-vs-'))) {
        const { page, line } = read(path.join(folder, file));
        if (file === 'human-vs-gorilla.html') {
            assert.ok(page.includes('<title>100 Men vs 1 Gorilla Simulator: Who Wins? Pick a Number</title>'));
            assert.equal(line, 'Would 100 unarmed men beat one gorilla, and how few would do? Pick a number and watch the fight. A free browser game, no sign-up.');
        } else assert.match(line, /^Could an unarmed man beat an? .+ Watch the fight, then /, file);
    }
    const animals = path.join(folder, '..', 'stats');
    for (const file of fs.readdirSync(animals).filter((name) => name.endsWith('.html'))) assert.equal(/^How strong is an? .+\? Put it up against any of \d+ animals and watch the fight\. See .*what beats it\.$/.test(read(path.join(animals, file)).line), asksHowStrong(file.slice(0, -5)), file);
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
