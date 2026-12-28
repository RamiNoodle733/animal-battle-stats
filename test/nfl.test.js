'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics.js');
const { traitsFor } = engine.traitIndex(require('../data/battle-traits.json'));
const models = new Map(rankAnimals(require('../animal_stats.json')).map(one => [one.slug, { ...one, traits: traitsFor(one.name), img: {} }]));
const { bracketData, teams, seeds, season, record, recap } = require('../astro/src/lib/nfl.mjs');
const { encode } = require('../astro/src/lib/bracket.mjs');
const { bracketResult } = require('../lib/game-replay.mjs');
const { finished } = require('../lib/bracket.js');
const { countedAs, COUNTED } = require('../astro/src/lib/counted.mjs');
const { closest, canFight } = require('../astro/src/lib/extreme-diff.mjs');
const { setFrom } = require('../astro/src/lib/extreme-sets.mjs');
const rows = season(engine, models);
const row = key => rows.find(one => one.key === key);
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('all 120 games on land and the two shared places', () => {
    assert.deepEqual(rows.map(one => one.team + ' ' + one.record), [
        'Bills 15-0', 'Texans 14-1', 'Bengals 13-2', 'Bears 12-3', 'Lions 11-4', 'Jaguars 10-5',
        'Broncos 8-6-1', 'Colts 8-6-1', 'Panthers 7-8', 'Rams 6-9', 'Eagles 5-10',
        'Seahawks 3-11-1', 'Falcons 3-11-1', 'Ravens 2-13', 'Cardinals 1-14', 'Dolphins 0-15'
    ]);
    assert.deepEqual(rows.map(one => one.place), [1, 2, 3, 4, 5, 6, 7, 7, 9, 10, 11, 12, 12, 14, 15, 16]);
    assert.equal(recap(row('lions')), 'The Bears beat them with 1 HP left.');
    assert.equal(row('bears').close.hp, 1);
    assert.equal(record(row('dolphins').ocean), '2-0');
    assert.deepEqual(row('dolphins').ocean.map(game => game.team).sort(), ['Bengals', 'Jaguars']);
    for (const one of rows) {
        assert.equal(new Set(one.games.map(game => game.key)).size, 15);
        let prior = 16;
        for (const game of one.games) {
            assert.notEqual(game.key, one.key);
            assert.ok(row(game.key).place <= prior);
            prior = row(game.key).place;
            const other = row(game.key).games.find(g => g.key === one.key);
            assert.equal(other.hp, game.hp);
            assert.equal(other.end, { win: 'loss', loss: 'win', draw: 'draw' }[game.end]);
            assert.equal(game.hp === null, Boolean(one.special || row(game.key).special));
        }
    }
});

test('two conferences, two horses, no cardinal model and two games without a fight', () => {
    assert.deepEqual(seeds, 'bills dolphins jaguars broncos bengals colts texans ravens bears cardinals rams eagles panthers seahawks lions falcons'.split(' '));
    assert.ok(teams.every((team, i) => team.conference === (i < 8 ? 'AFC' : 'NFC')));
    assert.ok(!models.has(row('cardinals').animal));
    const { fights, cards } = bracketData(engine, models);
    assert.equal(cards[3].s, cards[5].s);
    assert.notEqual(cards[3].key, cards[5].key);
    assert.equal(cards[9].size, '1.5 to 1.7 oz');
    assert.equal(cards[9].m, '/images/nfl/cardinal.webp');
    assert.equal(cards[14].label, 'African lion');
    assert.equal(cards[14].size, '419 lb');
    assert.deepEqual(fights.filter(game => game.hp === null).map(game => [game.winner, game.sentence]), [
        ['bills', row('dolphins').special.sentence], ['bears', row('cardinals').special.sentence]
    ]);
    assert.deepEqual(fights.slice(12).map(game => game.pair), [['bills', 'texans'], ['bears', 'lions'], ['bills', 'bears']]);
    assert.equal(fights[13].hp, 1);
    assert.equal(fights[14].winner, 'bills');
});

test('server accepts only complete answers and replays the football bracket by team', () => {
    const { fights } = bracketData(engine, models);
    assert.ok(read('scripts/render/package-render.js').includes('astro/src/lib/nfl.mjs'));
    const perfect = { id: 'nfl', picks: encode(fights.map(game => game.pair.indexOf(game.winner))) };
    assert.deepEqual(finished([perfect, perfect, { id: 1, picks: '0000' }]), ['nfl', 1]);
    assert.deepEqual(bracketResult(perfect, models), { right: 15, champion: true });
    assert.equal(bracketResult({ id: 'nfl', picks: '7fff' }, models).champion, false);
    for (const bad of [{ id: 'nfl', picks: '8000' }, { id: 'nfl', picks: '000' }, { id: 'NFL', picks: '0000' }, { id: 'nfl', picks: 1234 }]) {
        assert.deepEqual(finished([bad]), []);
        assert.equal(bracketResult(bad, models), null);
    }
});

test('each team has exactly one counter name', () => {
    assert.deepEqual([...COUNTED].filter(name => name.startsWith('nfl_')).sort(), seeds.map(key => 'nfl_' + key).sort());
    for (const key of seeds) assert.equal(countedAs('nfl_' + key), 'nfl_' + key);
    assert.equal(countedAs('nfl_other'), '');
});

test('the NFL round includes every distinct animal that can lose by 18 HP or less', () => {
    const { foes } = setFrom('#nfl');
    const eligible = new Set();
    for (const { animal, special } of teams) {
        if (special?.rule === 'small') continue;
        const arena = special ? 'water' : 'land';
        const pool = new Map([...models].filter(([s, { traits, type }]) =>
            canFight({ s, g: type === 'Bird' ? 'birds' : '', gr: traits.land * 10 + traits.water }, arena)));
        const wins = closest(engine, pool, animal, arena, [], 400);
        if (wins.length >= 8 && wins[0].hp <= 18) eligible.add(animal + ':' + arena);
    }
    assert.deepEqual(foes.map(foe => foe.slug + ':' + foe.arena).sort(), [...eligible].sort());
});

test('the season has both entry links, a news item and the credited photo', () => {
    for (const page of ['animal-bracket', 'games']) assert.ok(read('astro/src/pages/' + page + '.astro').includes('href="/nfl-mascots"'));
    assert.equal(require('../data/news-lines.json').filter(news => news.href === '/nfl-mascots').length, 1);
    assert.ok(read('astro/src/pages/credits.astro').includes('Northern_Cardinal_Male-27527.jpg'));
    const html = read('astro/src/pages/nfl-mascots.astro');
    for (const word of ['FAQPage', 'BreadcrumbList', '/images/nfl/preview.jpg', 'Which NFL Mascot Would Win a Real Fight? All 16 Animals', 'Not connected with the NFL or its teams.']) assert.ok(html.includes(word));
});

test('the built page carries all results without script and appears in the sitemap', { skip: !fs.existsSync(path.join(__dirname, '../dist/nfl-mascots.html')) && 'dist/ not built' }, () => {
    const html = read('dist/nfl-mascots.html');
    assert.deepEqual([...html.matchAll(/data-team="([a-z]+)"/g)].map(m => m[1]), [...seeds].sort());
    assert.equal((html.match(/data-opponent=/g) || []).length, 240);
    assert.ok(html.includes('/compare/'));
    assert.ok(read('dist/sitemap.xml').includes('/nfl-mascots</loc>'));
});
