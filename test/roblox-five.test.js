'use strict';

// Our Roblox games on the site (docs/roblox-games.md): the list, its files, how they leave the site, and what is counted.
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

test('open games, in one order, each with its number on Roblox', async () => {
    const { DUEL, ROBLOX_GAMES, playUrl } = await list();
    assert.deepEqual(ROBLOX_GAMES.map(({ name, place }) => [name, place]), [
        ...(DUEL ? [['Extreme Diff', 120502113093969]] : []),
        ['Dig Out', 115411470750854], ['Launch an AI', 122227857461367], ['Filthy', 133772144387693], ['Big Swing', 88827613177957], ['Bubble Brawl', 89857797324924]
    ]);
    assert.equal(playUrl(ROBLOX_GAMES.at(-5)), 'https://www.roblox.com/games/115411470750854');
    for (const { does, dare, shows } of ROBLOX_GAMES) for (const words of [does, dare, shows]) assert.doesNotMatch(words, /[–—!]|\b(epic|insane|ultimate|best|amazing|awesome)\b/i, words);
});

test('each has a picture in two sizes, an icon and a short silent film that starts at once', async () => {
    const { ROBLOX_GAMES, LOGO, SHARE, TILE, pictures } = await list();
    const size = (address) => fs.statSync(path.join(root, address)).size;
    for (const address of [LOGO, TILE]) assert.ok(size(address) < 60000, address);
    assert.ok(size(SHARE) < 260 * 1024);
    for (const game of ROBLOX_GAMES) {
        const { small, big, icon, film } = pictures(game);
        assert.ok(size(small) < 45000 && size(big) < 110000 && size(icon) < 15000, game.name);
        if (game.film === false) {
            assert.equal(film, undefined);
            continue;
        }
        const bytes = fs.readFileSync(path.join(root, film));
        assert.ok(bytes.length < 650000, `${film}: ${bytes.length}`);
        assert.equal(bytes.includes('soun'), false, `${film} has sound`);
        assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), `${film}: its index comes first`);
    }
});

test('a game that opens with another picture on Roblox gets that one here; without a clear answer our copy stays', async (t) => {
    const { ROBLOX_GAMES, pictures } = await list();
    const { others } = await import('../scripts/images/build-roblox-pictures.mjs');
    const from = 'https://tr.rbxcdn.com/180DAY-1/768/432/Image/Png/noFilter';
    const answer = (last = {}) => ({ data: ROBLOX_GAMES.map(({ universe, picture }, at) => ({ universeId: universe, thumbnails: [{ targetId: picture, state: 'Completed', imageUrl: from, ...(at === ROBLOX_GAMES.length - 1 && last) }] })) });
    assert.deepEqual(others(answer()), []);
    assert.deepEqual(others(answer({ targetId: 7 })), [{ file: 'bubble-brawl', number: 7, from }]);
    for (const unclear of [{ state: 'Pending' }, { state: 'Blocked' }, { imageUrl: null }, { imageUrl: 'https://example.com/a.png' }]) assert.deepEqual(others(answer({ targetId: 7, ...unclear })), []);
    for (const nothing of [{}, { data: [] }, { data: [{ universeId: ROBLOX_GAMES[0].universe, thumbnails: [] }] }]) assert.deepEqual(others(nothing), []);

    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'roblox-pictures-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const shown = () => {
        const [lib, five] = ['first-pictures.js', 'five.mjs'].map((name) => JSON.stringify(pathToFileURL(path.join(root, 'astro/src/lib', name)).href));
        const code = `const { firstPicture } = await import(${lib}); const { ROBLOX_GAMES } = await import(${five}); console.log(JSON.stringify(ROBLOX_GAMES.map(firstPicture)));`;
        return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: folder, encoding: 'utf8' }));
    };
    assert.deepEqual(shown().map(({ big, wide, shows }) => [big, wide, shows]), ROBLOX_GAMES.map((game) => [pictures(game).big, 960, game.shows]));
    fs.mkdirSync(path.join(folder, '.cache/roblox-pictures'), { recursive: true });
    fs.writeFileSync(path.join(folder, '.cache/roblox-pictures/list.json'), '{"filthy":7}');
    assert.deepEqual(shown()[ROBLOX_GAMES.findIndex(game => game.id === 'filthy')], { small: '/images/roblox-games/now/filthy-7-480.webp', big: '/images/roblox-games/now/filthy-7-768.webp', wide: 768, shows: 'Filthy on Roblox' });
    assert.equal(shown().at(-1).big, pictures(ROBLOX_GAMES.at(-1)).big);
});

test('a film or a sound either leaves with the site or is on the other host already', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'images'], { cwd: root, encoding: 'utf8' }).split('\n').filter((file) => /\.(mp4|webm|mp3|m4a|ogg|wav)$/i.test(file)).map((file) => `/${file}`);
    assert.ok(files.length >= 8, files.join(' '));
    assert.equal(isStreamed('/images/lion/roar.mp3'), false);
    // Nothing brings a file to that host by itself (edge/media.cjs): these two were put there by hand.
    assert.deepEqual(files.filter(isStreamed).sort(), ['/images/games/animal-battle-stats/trailer.mp4', '/images/games/who-would-win-animal-quiz/trailer.mp4']);
});

test('our counter knows each game at each place, the ways to their page, and how often a card was seen', async () => {
    const { ROBLOX_GAMES } = await list();
    const { COUNTED, PLACES, ROBLOX, countedAs } = await import('../astro/src/lib/counted.mjs');
    assert.deepEqual(ROBLOX, ROBLOX_GAMES.map(({ id }) => id));
    for (const game of [...ROBLOX, 'extreme_diff']) {
        for (const place of PLACES) assert.equal(countedAs('roblox_play_click', { entry_point: place, game }), ROBLOX.includes(game) ? `roblox_${place}_${game}` : '');
        assert.equal(countedAs('roblox_card', { game }), ROBLOX.includes(game) ? `roblox_seen_${game}` : '');
    }
    assert.equal(countedAs('roblox_card', { game: 'big_swing' }), 'roblox_seen_big_swing');
    for (const way of ['top', 'menu', 'home']) assert.equal(countedAs('roblox_interest', { entry_point: way }), `roblox_${way}`);
    assert.equal(countedAs('roblox_play_click', { entry_point: 'matchup' }), 'roblox_animals'); // the two older games
    for (const not of [['roblox_interest', { entry_point: 'other' }], ['roblox_card', { game: 'x' }], ['roblox_play_click', { entry_point: 'round', game: 'x' }]]) assert.equal(countedAs(...not), '');
    for (const name of ['today_waiting', 'today_thing', 'friend_open', 'friend_finish']) assert.equal(countedAs(name), name);
    for (const name of COUNTED) assert.match(name, /^[a-z_\d]{1,40}$/);
});

const dist = process.env.ABS_TEST_BUILD || path.join(root, 'dist');
test('the built page has all open games, says who can open them, and other pages lead there', { skip: !fs.existsSync(path.join(dist, 'roblox-games.html')) && 'dist/ not built' }, async () => {
    const { AGES, DUEL, ROBLOX_GAMES, playUrl } = await list();
    const page = fs.readFileSync(path.join(dist, 'roblox-games.html'), 'utf8');
    for (const game of ROBLOX_GAMES) assert.ok(page.split(`href="${playUrl(game)}"`).length === 3 && page.includes(game.does), game.name);
    assert.equal(page.split(`Ages ${AGES} and older for now`).length - 1, ROBLOX_GAMES.length);
    for (const name of ['index.html', 'roblox.html']) {
        const html = fs.readFileSync(path.join(dist, name), 'utf8');
        assert.equal(html.split(` · Ages ${AGES}+`).length - 1, 1, name);
    }
    assert.doesNotMatch(page, /<video/, 'no film before somebody sees it');
    for (const name of ['roblox-games.html', 'index.html', 'games.html', ...(DUEL ? ['extreme-diff.html'] : [])]) {
        const addresses = new Set(fs.readFileSync(path.join(dist, name), 'utf8').match(/\/images\/roblox-games\/[\w/-]+\.(?:webp|jpg|mp4)/g));
        assert.ok(addresses.size >= (name === 'extreme-diff.html' ? 2 : 10), name);
        for (const address of addresses) assert.ok(fs.existsSync(path.join(dist, address)), `${name}: ${address}`);
    }
    for (const name of ['index.html', 'games.html', 'compare.html', 'stats/african-lion.html', 'extreme-diff.html', 'roblox.html']) assert.match(fs.readFileSync(path.join(dist, name), 'utf8'), /class="btn btn-play btn-sm play-btn" href="\/roblox-games"/, name);
    for (const name of ['index.html', 'games.html']) for (const game of ROBLOX_GAMES) assert.ok(fs.readFileSync(path.join(dist, name), 'utf8').includes(playUrl(game)), `${name}: ${game.name}`);
    assert.ok(fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').includes('<loc>https://animalbattlestats.com/roblox-games</loc>'));
    assert.ok(fs.readFileSync(path.join(dist, 'llms.txt'), 'utf8').includes('https://animalbattlestats.com/roblox-games'));
});

test('the opening line belongs to the same release as the first tile', async () => {
    const { DUEL } = await list();
    const news = require('../lib/news').LINES.filter(line => line.href === '/roblox-games');
    assert.deepEqual(news, DUEL?.newsAt ? [{ words: 'Extreme Diff is on Roblox now. Win the five bears there too.', href: '/roblox-games', at: new Date(DUEL.newsAt) }] : []);
});

test('the built site offers only open games, with the duel first and only on finished Extreme Diff rounds', { skip: !fs.existsSync(path.join(dist, 'roblox-games.html')) }, async () => {
    const { DUEL, ROBLOX_GAMES, playUrl } = await list();
    const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
    const page = name => read(name + '.html');
    const duel = 'https://www.roblox.com/games/120502113093969';
    const open = Boolean(DUEL);
    for (const name of ['index', 'games', 'tier-list/feral-animal-survival', 'tier-list/savannah-life', 'tier-list/pixel-savannah']) {
        const html = page(name);
        const tiles = [...html.matchAll(/class="five-tile" href="([^"]+)"/g)].map(m => m[1]);
        assert.deepEqual(tiles, ROBLOX_GAMES.map(playUrl), name);
        if (name.startsWith('tier-list')) assert.ok(html.includes(open ? 'We make an animal game on Roblox too' : 'We make Roblox games too'));
    }
    const directory = page('roblox-games');
    for (const text of [directory, read('llms.txt')]) {
        assert.equal(text.includes(duel), open);
        assert.equal(text.includes('Five free Roblox games'), !open);
        if (open) assert.ok(text.includes(DUEL.full) && text.includes(DUEL.does));
    }
    for (const name of ['extreme-diff', 'round']) {
        const html = page(name);
        const card = html.match(/<section class="orx"[^>]*>[\s\S]*?<\/section>/)?.[0] || '';
        assert.equal(card.includes(duel), open);
        assert.equal(card.includes('Now challenge a friend on Roblox.'), open);
        if (open) {
            assert.doesNotMatch(card, /Done for today|Enough animals|dig-out/);
            assert.equal(card.includes('data-film='), DUEL.film !== false);
        } else assert.equal(card, '', name + ' has no other game under its score');
    }
    // /live redirects to a round or the daily game. It has no HTML page.
    const { liveLocation } = require('../server/player-links');
    assert.equal(liveLocation(), '/extreme-diff?utm_source=live&utm_medium=short-address&utm_campaign=live');
    for (const name of ['games-like-krillion', 'games-like-krillion/animals', 'games-like-krillion/unlimited', 'games-like-krillion/opposite']) {
        assert.equal(page(name).includes(duel), open && !name.endsWith('opposite'), name);
    }
    const files = fs.readdirSync(path.join(dist, 'images/roblox-games/1'));
    assert.equal(files.some(name => name.startsWith('extreme-diff')), open);
    for (const file of fs.readdirSync(path.join(dist, '_astro')).filter(file => /^(analytics|OnRoblox).*js$/.test(file))) {
        const js = read('_astro/' + file);
        if (!open || file.startsWith('analytics')) assert.doesNotMatch(js, /86119770199849|challenge a friend on Roblox|extreme-diff-icon|capybara has beaten/);
    }
});

test('a saved turn rotates only after a view and the duel leaves it alone', async () => {
    const { DUEL, ROBLOX_GAMES, pictures } = await list();
    const source = file => fs.readFileSync(path.join(root, 'astro/src/scripts', file), 'utf8');
    const script = source('on-roblox.js').replace(/^import .*$/gm, '');
    const loops = source('loops.js').replace('export function', 'function').replaceAll('import.meta.env.ROBLOX_DUEL', String(Boolean(DUEL)));
    for (const fixed of [false, ...(DUEL ? [true] : [])]) {
        const observers = [], seen = [], requests = [];
        const film = { dataset: {}, classList: { remove() {} }, querySelector() {}, closest() {}, addEventListener() {} };
        const link = { dataset: {} };
        const card = {
            dataset: { pictures: JSON.stringify((fixed ? [DUEL] : ROBLOX_GAMES).map(pictures)) },
            hasAttribute: name => fixed && name === 'data-fixed',
            querySelector: name => name === 'a' ? link : name === '.film' ? film : {},
            getClientRects: () => []
        };
        let kept = '4';
        require('node:vm').runInNewContext(loops + '\n' + script, {
            ...await list(),
            document: { querySelector: () => card, addEventListener() {}, createElement: () => ({ setAttribute() {}, addEventListener() {} }) },
            navigator: {}, matchMedia: () => ({ matches: false }),
            localStorage: { getItem: () => kept, setItem: (_, value) => { kept = String(value); } },
            IntersectionObserver: class { constructor(fn) { observers.push(fn); } observe() {} },
            measure: (_, data) => seen.push(data.game),
            fetch: url => { requests.push(url); return new Promise(() => {}); },
            setTimeout() {}, clearTimeout() {}
        });
        const [watchFilm, watchCard] = observers;
        for (let index = 0; index < ROBLOX_GAMES.length; index++) {
            const game = fixed ? DUEL : ROBLOX_GAMES[(4 + index) % ROBLOX_GAMES.length];
            assert.equal(link.dataset.robloxGame, game.id);
            assert.equal(kept, fixed ? '4' : String((4 + index) % ROBLOX_GAMES.length));
            watchFilm([{ target: film, intersectionRatio: 1 }]);
            // The fixed card keeps its film once it is there.
            assert.deepEqual(requests.splice(0), game.film === false || (fixed && index) ? [] : [pictures(game).film]);
            watchCard([{ isIntersecting: true }]);
            watchCard([{ isIntersecting: true }]);
            assert.deepEqual(seen.splice(0), [game.id]);
            watchFilm([{ target: film, intersectionRatio: 0 }]);
            watchCard([{ isIntersecting: false }]);
        }
        assert.equal(kept, '4');
    }
});
