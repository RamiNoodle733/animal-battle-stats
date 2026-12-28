'use strict';

// The home page keeps the game's daily pair. Matchups lead to Extreme Diff.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const data = require('../data/roblox-matchups.json');
const place = require('../data/roblox-game.json').placeId;
// (an ES module with no imports, loaded as the other browser modules' tests load theirs)
const linkSource = fs.readFileSync(path.join(root, 'astro/src/lib/matchup-link.js'), 'utf8');
const loadLink = () => import(`data:text/javascript;base64,${Buffer.from(linkSource).toString('base64')}`);
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'compare', 'siberian-tiger-vs-african-lion.html'));
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
const pools = require('../data/extreme-diff-fighters.json');
const tiger = { s: 'siberian-tiger', n: 'Siberian Tiger' };
const lion = { s: 'african-lion', n: 'African Lion' };
const human = { s: 'human', n: 'Human' };
const elephant = { s: 'african-elephant', n: 'African Elephant' };
const daily = { ask: 'Name an animal that barely wins', href: '/extreme-diff' };

test('the matchup data is the game\'s: its place, site animals only, each famous pair two of them', () => {
    assert.equal(data.place, place, 'the same place as data/roblox-game.json');
    assert.ok(Number.isInteger(data.step) && data.step > 0);
    const slugs = new Set(require('../lib/canonical-animals').listAnimals().map((animal) => animal.slug));
    const ids = new Set(data.ids);
    assert.equal(ids.size, data.ids.length, 'no id twice');
    for (const id of data.ids) assert.ok(slugs.has(id), `${id} is a site animal`);
    assert.ok(data.pairs.length > 0);
    for (const [a, b] of data.pairs) assert.ok(ids.has(a) && ids.has(b) && a !== b, `${a} ~ ${b}`);
    // The animals taken out of the game (pig-like ones, the aardvark) never get a link.
    for (const gone of ['warthog', 'wild-boar', 'giant-forest-hog', 'aardvark']) assert.ok(!ids.has(gone), gone);
});

test('the band asks about the first daily fighter, with the exact game link and arena', async () => {
    const { bandFor } = await import('../astro/src/lib/barely.mjs');
    assert.deepEqual(bandFor([tiger, lion], pools), { slug: tiger.s, ask: 'Who barely beats a Siberian Tiger?', href: '/extreme-diff#siberian-tiger' });
    for (const first of [human, elephant]) {
        assert.deepEqual(bandFor([first, lion], pools), { slug: lion.s, ask: 'Who barely beats an African Lion?', href: '/extreme-diff#african-lion' });
    }
    const eel = { n: 'Electric Eel', s: 'electric-eel' };
    assert.deepEqual(bandFor([eel, tiger], pools), { slug: eel.s, ask: 'Who barely beats an Electric Eel underwater?', href: '/extreme-diff#electric-eel' });
    assert.deepEqual(bandFor([human, elephant], pools), daily);
    assert.deepEqual(bandFor([elephant, { s: 'saltwater-crocodile' }], pools), daily);
});

test('a secret fighter leads to the daily round even when the other fighter could be named', async () => {
    const { bandFor } = await import('../astro/src/lib/barely.mjs');
    const { deal, secretOn, warmUp } = await import('../astro/src/lib/extreme-diff.mjs');
    const day = 42;
    const safe = [tiger, lion].find(({ s }) => !secretOn(day, pools).has(s));
    assert.ok(safe);
    for (const when of [day, day + 1]) {
        for (const { slug } of deal(when, pools)) {
            assert.deepEqual(bandFor([{ s: slug }, safe], pools, day), daily);
            assert.deepEqual(bandFor([human, { s: slug }], pools, day), daily);
        }
    }
    for (const s of new Set([...pools.land, ...pools.water])) {
        const foe = warmUp(s, day, pools);
        const result = bandFor([{ s, n: 'Example' }, human], pools, day);
        if (!foe) assert.deepEqual(result, daily);
        else {
            assert.equal(result.href, '/extreme-diff#' + foe.slug);
            assert.equal(result.ask.endsWith(' underwater?'), foe.arena === 'water');
        }
    }
});

test('TODAY\'S MATCHUP counts the days as the game does', async () => {
    const { pairForDay, pairHref, utcDay } = await loadLink();
    // The game's export (tools/export-site-data.luau) on 2026-11-14: day 20771, the peregrine falcon and the golden eagle.
    assert.equal(utcDay(Date.UTC(2026, 10, 14, 23, 59)), 20771);
    assert.deepEqual(pairForDay(data.pairs, data.step, 20771), ['peregrine-falcon', 'golden-eagle']);
    // pairs[(day * step) % #pairs], counted from 0 here and from 1 in the game
    for (const day of [0, 1, 20771, 20772, 30000]) assert.deepEqual(pairForDay(data.pairs, data.step, day), data.pairs[(day * data.step) % data.pairs.length]);
    assert.equal(pairHref(['siberian-tiger', 'african-lion', 1]), '/compare/siberian-tiger-vs-african-lion');
    assert.equal(pairHref(['african-lion', 'siberian-tiger', 2]), '/compare/siberian-tiger-vs-african-lion');
    assert.equal(pairHref(['peregrine-falcon', 'golden-eagle', 0]), '/compare?a=peregrine-falcon&b=golden-eagle');
});

test('built matchups have a same-tab question beside the live alternative, with no Roblox quiz', { skip: !built && 'dist/ not built' }, () => {
    for (const [file, ask, slug] of [
        ['siberian-tiger-vs-african-lion', 'Who barely beats a Siberian Tiger?', 'siberian-tiger'],
        ['aardvark-vs-capybara', 'Who barely beats an Aardvark?', 'aardvark'],
        ['human-vs-gorilla', 'Who barely beats a Gorilla?', 'gorilla'],
        ['human-vs-african-elephant', daily.ask, '']
    ]) {
        const html = read('compare/' + file + '.html');
        const band = html.match(/<a [^>]*data-vs-band[^>]*>.*?<\/a>/s)?.[0];
        assert.ok(band && band.includes(ask) && band.includes('Play Extreme Diff'), file);
        assert.equal(band.match(/href="([^"]+)"/)[1], '/extreme-diff' + (slug ? '#' + slug : ''));
        assert.doesNotMatch(band, /target=/);
        assert.match(html, /class="live-now is-button btn"[^>]*data-live-now/);
        assert.doesNotMatch(html, /data-rbx-play|launchData=m%3D|result-quiz|Play Animal Quiz/);
    }
});

test('Compare results offer today\'s Extreme Diff too', { skip: !built && 'dist/ not built' }, () => {
    for (const file of ['compare.html', 'compare/siberian-tiger-vs-african-lion.html', 'compare/human-vs-gorilla.html']) {
        const links = read(file).match(/<a [^>]*class="[^"]*\bresult-daily\b[^"]*"[^>]*>.*?<\/a>/gs) || [];
        assert.equal(links.length, 1, file);
        assert.match(links[0], /href="\/extreme-diff"/);
        assert.match(links[0], /Your turn.*Name an animal that barely wins/s);
    }
});

test('the home shows TODAY\'S MATCHUP with the game\'s pairs and just the two votes under them', { skip: !built && 'dist/ not built' }, () => {
    const home = read('index.html');
    assert.match(home, /Today's matchup/);
    assert.match(home, /data-daily data-pair="[a-z0-9-]+~[a-z0-9-]+"/);
    const tile = home.slice(home.indexOf('data-daily data-pair='), home.indexOf('class="tile panel hot mid"'));
    assert.deepEqual([...tile.matchAll(/data-daily-side="(.)"/g)].map(match => match[1]), ['a', 'b']);
    assert.doesNotMatch(tile, /roblox|data-rbx-play|launchData/i);
    const json = home.match(/<script type="application\/json" id="home-data">(.*?)<\/script>/s);
    assert.ok(json, 'home-data');
    const today = JSON.parse(json[1]).today;
    assert.equal(today.step, data.step);
    assert.ok(!Object.hasOwn(today, 'place'));
    assert.deepEqual(today.pairs.map(([a, b]) => [a, b]), data.pairs, 'every famous pair, in the game\'s order');
});

test('the daily votes and individual animal pages have no old game button', () => {
    const source = file => fs.readFileSync(path.join(root, 'astro/src/pages', file), 'utf8');
    const home = source('index.astro');
    const dailyBox = home.slice(home.indexOf('data-daily data-pair='), home.indexOf('class="tile panel hot mid"'));
    assert.match(dailyBox, /data-daily-side="a".*data-daily-side="b"/s);
    assert.doesNotMatch(dailyBox, /roblox|data-rbx-play|launchData/i);
    assert.doesNotMatch(source('stats/[slug].astro'), /data-in-game|Collect it free|roblox-game-data/);
});
