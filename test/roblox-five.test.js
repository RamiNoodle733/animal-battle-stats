'use strict';

// Our five Roblox games on the site (docs/roblox-games.md): the list, its files, how they leave the site, and what is counted.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { isStreamed } = require('../edge/media.cjs');

const root = path.join(__dirname, '..');
const list = () => import('../astro/src/lib/five.mjs');

test('five games, in one order, each with its number on Roblox', async () => {
    const { FIVE, playUrl } = await list();
    assert.deepEqual(FIVE.map(({ name, place }) => [name, place]), [
        ['Dig Out', 115411470750854], ['Launch an AI', 122227857461367], ['Filthy', 133772144387693], ['Big Swing', 88827613177957], ['Bubble Brawl', 89857797324924]
    ]);
    assert.equal(playUrl(FIVE[0]), 'https://www.roblox.com/games/115411470750854');
    for (const { does, dare, shows } of FIVE) for (const words of [does, dare, shows]) assert.doesNotMatch(words, /[–—!]|\b(epic|insane|ultimate|best|amazing|awesome)\b/i, words);
});

test('each has a picture in two sizes, an icon and a short silent film that starts at once', async () => {
    const { FIVE, LOGO, SHARE, TILE, pictures } = await list();
    const size = (address) => fs.statSync(path.join(root, address)).size;
    for (const address of [LOGO, TILE]) assert.ok(size(address) < 60000, address);
    assert.ok(size(SHARE) < 260 * 1024);
    for (const game of FIVE) {
        const { small, big, icon, film } = pictures(game);
        assert.ok(size(small) < 45000 && size(big) < 110000 && size(icon) < 15000, game.name);
        const bytes = fs.readFileSync(path.join(root, film));
        assert.ok(bytes.length < 650000, `${film}: ${bytes.length}`);
        assert.equal(bytes.includes('soun'), false, `${film} has sound`);
        assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), `${film}: its index comes first`);
    }
});

test('a game that opens with another picture on Roblox gets that one here; without a clear answer our copy stays', async (t) => {
    const { FIVE, pictures } = await list();
    const { others } = await import('../scripts/images/build-roblox-pictures.mjs');
    const from = 'https://tr.rbxcdn.com/180DAY-1/768/432/Image/Png/noFilter';
    const answer = (last = {}) => ({ data: FIVE.map(({ universe, picture }, at) => ({ universeId: universe, thumbnails: [{ targetId: picture, state: 'Completed', imageUrl: from, ...(at === 4 && last) }] })) });
    assert.deepEqual(others(answer()), []);
    assert.deepEqual(others(answer({ targetId: 7 })), [{ file: 'bubble-brawl', number: 7, from }]);
    for (const unclear of [{ state: 'Pending' }, { state: 'Blocked' }, { imageUrl: null }, { imageUrl: 'https://example.com/a.png' }]) assert.deepEqual(others(answer({ targetId: 7, ...unclear })), []);
    for (const nothing of [{}, { data: [] }, { data: [{ universeId: FIVE[0].universe, thumbnails: [] }] }]) assert.deepEqual(others(nothing), []);

    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'roblox-pictures-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const shown = () => {
        const [lib, five] = ['first-pictures.js', 'five.mjs'].map((name) => JSON.stringify(pathToFileURL(path.join(root, 'astro/src/lib', name)).href));
        const code = `const { firstPicture } = await import(${lib}); const { FIVE } = await import(${five}); console.log(JSON.stringify(FIVE.map(firstPicture)));`;
        return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: folder, encoding: 'utf8' }));
    };
    assert.deepEqual(shown().map(({ big, wide, shows }) => [big, wide, shows]), FIVE.map((game) => [pictures(game).big, 960, game.shows]));
    fs.mkdirSync(path.join(folder, '.cache/roblox-pictures'), { recursive: true });
    fs.writeFileSync(path.join(folder, '.cache/roblox-pictures/list.json'), '{"filthy":7}');
    assert.deepEqual(shown()[2], { small: '/images/roblox-games/now/filthy-7-480.webp', big: '/images/roblox-games/now/filthy-7-768.webp', wide: 768, shows: 'Filthy on Roblox' });
    assert.equal(shown()[4].big, pictures(FIVE[4]).big);
});

test('a film or a sound either leaves with the site or is on the other host already', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'images'], { cwd: root, encoding: 'utf8' }).split('\n').filter((file) => /\.(mp4|webm|mp3|m4a|ogg|wav)$/i.test(file)).map((file) => `/${file}`);
    assert.ok(files.length >= 8, files.join(' '));
    assert.equal(isStreamed('/images/lion/roar.mp3'), false);
    // Nothing brings a file to that host by itself (edge/media.cjs): these two were put there by hand.
    assert.deepEqual(files.filter(isStreamed).sort(), ['/images/games/animal-battle-stats/trailer.mp4', '/images/games/who-would-win-animal-quiz/trailer.mp4']);
});

test('our counter knows each game at each place, the ways to their page, and how often a card was seen', async () => {
    const { FIVE } = await list();
    const { COUNTED, PLACES, ROBLOX, countedAs } = await import('../astro/src/lib/counted.mjs');
    assert.deepEqual(ROBLOX, FIVE.map(({ id }) => id));
    for (const place of PLACES) assert.equal(countedAs('roblox_play_click', { entry_point: place, game: 'filthy' }), `roblox_${place}_filthy`);
    assert.equal(countedAs('roblox_card', { game: 'big_swing' }), 'roblox_seen_big_swing');
    for (const way of ['top', 'menu', 'home']) assert.equal(countedAs('roblox_interest', { entry_point: way }), `roblox_${way}`);
    assert.equal(countedAs('roblox_play_click', { entry_point: 'matchup' }), 'roblox_animals'); // the two older games
    for (const not of [['roblox_interest', { entry_point: 'other' }], ['roblox_card', { game: 'x' }], ['roblox_play_click', { entry_point: 'round', game: 'x' }]]) assert.equal(countedAs(...not), '');
    for (const name of ['today_waiting', 'today_thing', 'friend_open', 'friend_finish']) assert.equal(countedAs(name), name);
    for (const name of COUNTED) assert.match(name, /^[a-z_\d]{1,40}$/);
});

const dist = path.join(root, 'dist');
test('the built page has all five, says who can open them, and other pages lead there', { skip: !fs.existsSync(path.join(dist, 'roblox-games.html')) && 'dist/ not built' }, async () => {
    const { AGES, FIVE, playUrl } = await list();
    const page = fs.readFileSync(path.join(dist, 'roblox-games.html'), 'utf8');
    for (const game of FIVE) assert.ok(page.split(`href="${playUrl(game)}"`).length === 3 && page.includes(game.does), game.name);
    assert.equal(page.split(`Ages ${AGES} and older for now`).length - 1, FIVE.length);
    assert.doesNotMatch(page, /<video/, 'no film before somebody sees it');
    for (const name of ['roblox-games.html', 'index.html', 'games.html', 'extreme-diff.html']) {
        const addresses = new Set(fs.readFileSync(path.join(dist, name), 'utf8').match(/\/images\/roblox-games\/[\w/-]+\.(?:webp|jpg|mp4)/g));
        assert.ok(addresses.size >= 10, name);
        for (const address of addresses) assert.ok(fs.existsSync(path.join(dist, address)), `${name}: ${address}`);
    }
    for (const name of ['index.html', 'games.html', 'compare.html', 'stats/african-lion.html', 'extreme-diff.html', 'roblox.html']) assert.match(fs.readFileSync(path.join(dist, name), 'utf8'), /class="btn btn-play btn-sm play-btn" href="\/roblox-games"/, name);
    for (const name of ['index.html', 'games.html']) for (const game of FIVE) assert.ok(fs.readFileSync(path.join(dist, name), 'utf8').includes(playUrl(game)), `${name}: ${game.name}`);
    assert.ok(fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').includes('<loc>https://animalbattlestats.com/roblox-games</loc>'));
    assert.ok(fs.readFileSync(path.join(dist, 'llms.txt'), 'utf8').includes('https://animalbattlestats.com/roblox-games'));
});
