'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { registerHooks } = require('node:module');
const { NEVER_OURS, secretOn, dayNumber } = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const { buildPlayerPicks } = require('../scripts/build-player-picks.mjs');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const built = { skip: !fs.existsSync(path.join(root, 'dist/compare.html')) && 'dist/ not built' };
const page = slug => read('dist/' + slug + '.html');
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().replaceAll('&#39;', "'");
const sentences = entry => !entry ? '' : [entry.sent, entry.rivals.length && entry.rivals.map(r => r.before + r.label).join('') + '.'].filter(Boolean).join(' ');

let picks, playerPicks, readPicks, animals, matchup, matchupIndex;
test.before(async () => {
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        ({ picks, playerPicks, readPicks } = await import('../astro/src/lib/player-picks.js'));
        ({ animals, matchup } = await import('../astro/src/lib/catalog.js'));
        ({ matchupIndex } = await import('../astro/src/lib/matchup-index.js'));
    } finally {
        hooks.deregister();
    }
});

const dates = { from: '2026-12-23', to: '2026-12-31' };
const record = (sent, players, lost = 0) => ({ sent, players, won: sent - lost, lost, draw: 0, hp_left_when_won: 73.2 });
const opponent = (fights, beaten, most_sent = 'siberian-tiger') => ({ fights, beaten, most_sent, most_sent_times: 4, also_that_often: [] });
const pair = (a, b, visitors, fights) => ({ a, b, visitors, fights });
function fixture() {
    const animals = {
        'siberian-tiger': record(61, 31, 25), 'great-white-shark': { ...record(49, 27), hp_left_when_won: 85.5 },
        'elephant-seal': record(31, 5), hippopotamus: record(28, 9), leopard: record(20, 5, 7),
        'gray-wolf': record(19, 8), giraffe: record(20, 4), aardvark: record(5, 5)
    };
    const opponents = { giraffe: opponent(34, 9), zebra: opponent(19, 1), jaguar: opponent(180, 68, 'giraffe') };
    const send = { ...dates, players_with_account: 59, both: { picks: 233, animals, opponents } };
    const pairs = [
        pair('african-lion', 'siberian-tiger', 91, 108), pair('polar-bear', 'siberian-tiger', 15, 28),
        pair('grizzly-bear', 'siberian-tiger', 23, 27), pair('great-white-shark', 'saltwater-crocodile', 22, 25),
        pair('great-white-shark', 'orca', 19, 22), pair('great-white-shark', 'tiger-shark', 5, 5),
        pair('koala', 'giraffe', 4, 100), pair('camel', 'koala', 5, 12)
    ];
    const fight = { ...dates, from: '2025-12-04', fights: 6320, visitors: 546, pairs,
        animals: [...new Set(pairs.flatMap(p => [p.a, p.b]))].map(slug => ({ slug, visitors: slug === 'camel' ? 4 : slug === 'tiger-shark' ? 5 : 125 })) };
    return { send, fight };
}
// Fixed examples exercise the copy independently of the next data refresh.
function example() {
    const { send, fight } = fixture();
    return { ...buildPlayerPicks(send, fight), picks: 3716 };
}

test('the builder checks both totals and each result, limits records, opponents, pairs and animals independently', () => {
    const { send, fight } = fixture();
    const data = buildPlayerPicks(send, fight);
    assert.deepEqual(data.animals.map(a => a.slug), ['elephant-seal', 'great-white-shark', 'hippopotamus', 'leopard', 'siberian-tiger']);
    assert.deepEqual(data.opponents.map(o => o.slug), ['giraffe', 'jaguar']);
    assert.equal(data.opponents[1].top, undefined);
    assert.equal(data.compare.pairs.length, 6);
    assert.equal(data.compare.pairs.at(-1).b, 'tiger-shark');
    assert.equal(data.compare.pairs[1].a, 'grizzly-bear');
    assert.equal(data.compare.fights, 6320);
    fight.pairs.reverse();
    send.both.animals.leopard.name = 'ignored';
    send.both.animals.leopard.extra = 'ignored';
    assert.deepEqual(buildPlayerPicks(send, fight), data);
    send.both.picks++;
    assert.throws(() => buildPlayerPicks(send, fight), /totals/);
    send.both.picks--;
    send.both.opponents.giraffe.fights++;
    assert.throws(() => buildPlayerPicks(send, fight), /totals/);
    send.both.animals.leopard.won++;
    assert.throws(() => buildPlayerPicks(send, fight), /pick record/);
});

test('no excluded animal, Human, short alias or unknown slug can enter even as a top choice', () => {
    const { send, fight } = fixture();
    const banned = [...NEVER_OURS, 'human', 'python', 'anaconda', 'lion', 'unknown'];
    for (const slug of banned) {
        send.both.animals[slug] = record(61, 22);
        send.both.opponents[slug] = opponent(61, 1);
        send.both.picks += 61;
        send.both.opponents.giraffe.also_that_often.push(slug);
        fight.animals.push({ slug, visitors: 99 });
        fight.pairs.push(pair(slug, 'siberian-tiger', 99, 99));
    }
    const data = buildPlayerPicks(send, fight);
    for (const slug of banned) assert.ok(!JSON.stringify(data).includes(JSON.stringify(slug)), slug);
    assert.equal(data.most, null);
    assert.doesNotMatch(playerPicks({ ...data, picks: 2000 }).tier.intro, /more than any/);
});

test('the whole feature stays off below 2,000 picks and without the file', () => {
    assert.equal(readPicks(path.join(root, '.cache', 'does-not-exist-player-picks.json')), null);
    assert.equal(playerPicks(null), null);
    assert.equal(playerPicks({ picks: 1999 }), null);
    assert.equal(playerPicks({ ...example(), picks: 2000 }).popular.length, 5);
});

test('exact profile sentences, including all wins, articles, links, one opponent, draws and no sample', () => {
    const data = example();
    const { profiles } = playerPicks(data);
    assert.equal(sentences(profiles.get('siberian-tiger')), 'Players sent the Siberian Tiger into 61 fights of our daily game. It won 36 and lost 25, with 73 HP left on average when it won. In our simulator people check it most against the African Lion, the Grizzly Bear and the Polar Bear.');
    assert.equal(sentences(profiles.get('great-white-shark')), 'Players sent the Great White Shark into 49 fights of our daily game. It won all 49, with 86 HP left on average. In our simulator people check it most against the Saltwater Crocodile, the Orca and the Tiger Shark.');
    assert.equal(sentences(profiles.get('koala')), '');
    assert.equal(sentences(profiles.get('aardvark')), '');
    assert.equal(sentences(profiles.get('african-lion')), 'In our simulator people check it most against the Siberian Tiger.');
    assert.equal(profiles.get('siberian-tiger').rivals[0].href, '/compare/siberian-tiger-vs-african-lion');
    data.animals.push({ slug: 'polar-bear', sent: 34, won: 29, lost: 3, draw: 2, hp: 88 });
    assert.match(playerPicks(data).profiles.get('polar-bear').sent, /won 29, lost 3 and drew 2, with 88 HP/);
});

test('sample size, cutoff, win shares, game outcome and source dates are explicit', () => {
    const { tier, question, popular, intro } = playerPicks(example());
    assert.equal(tier.heading, 'The most overrated animal? The Siberian tiger');
    assert.match(tier.intro, /61 times, more than any other animal, and it lost 25/);
    assert.deepEqual(tier.trusted.map(a => a.slug), ['siberian-tiger', 'leopard']);
    assert.deepEqual(tier.best.map(a => a.sent), [49, 31, 28, 20, 61]);
    assert.equal(tier.hardest[0].most, 'Most sent: Siberian Tiger (4 of 34).');
    assert.equal(tier.note, '3,716 picks by 59 players with an account, December 23 to 31, 2026. Who wins comes from our own numbers.');
    assert.equal(question.note, tier.note);
    assert.equal(question.a, 'The Great White Shark won all 49 fights our players sent it into. The Elephant Seal won all 31, the Hippopotamus all 28.');
    assert.equal(intro, 'Out of 6,320 fights we counted on this page since December 2025.');
    assert.doesNotMatch(intro, /all fights/i);
    for (const row of popular) {
        assert.notEqual(row.href, '/compare/siberian-tiger-vs-african-lion');
        const { winner, odds } = matchup(row.a, row.b);
        assert.equal(row.result, 'The ' + winner.name + ' wins ' + odds + ' of 100.');
    }
});

test('the public file contains only aggregate counts and canonical, qualifying animals', () => {
    if (!picks) return;
    const data = JSON.parse(read('data/player-picks.json'));
    const slugs = new Set(animals.map(a => a.slug));
    for (const slug of [...NEVER_OURS, 'human', 'python', 'anaconda']) slugs.delete(slug);
    for (const row of data.animals) {
        assert.ok(slugs.has(row.slug) && row.sent >= 20);
        assert.equal(row.won + row.lost + row.draw, row.sent);
        assert.deepEqual(Object.keys(row).sort(), ['draw', 'hp', 'lost', 'sent', 'slug', 'won']);
    }
    const eligible = new Set(data.animals.map(a => a.slug));
    for (const [i, row] of data.opponents.entries()) {
        assert.ok(slugs.has(row.slug) && row.fights >= 20 && row.beaten <= row.fights);
        if (row.top) assert.ok(row.top.every(s => eligible.has(s)) && row.times <= row.fights);
        const prev = data.opponents[i - 1];
        if (prev) assert.ok(prev.beaten / prev.fights <= row.beaten / row.fights);
    }
    const pairs = new Set();
    for (const { a, b, fights } of data.compare.pairs) {
        assert.ok(slugs.has(a) && slugs.has(b) && a !== b && fights >= 5);
        pairs.add([a, b].sort().join('|'));
    }
    assert.equal(pairs.size, data.compare.pairs.length);
});

test('the current snapshot matches the exports when available, including every pick and the order by visitors', {
    skip: !['.cache/what-players-send.json', '.cache/what-people-fight.json', 'data/player-picks.json'].every(file => fs.existsSync(path.join(root, file))) && 'exports or snapshot absent'
}, () => {
    const send = JSON.parse(read('.cache/what-players-send.json'));
    const fight = JSON.parse(read('.cache/what-people-fight.json'));
    const data = JSON.parse(read('data/player-picks.json'));
    assert.deepEqual(buildPlayerPicks(send, fight), data);
    assert.equal(Object.values(send.both.animals).reduce((s, r) => s + r.won + r.lost + r.draw, 0), data.picks);
    assert.equal(Object.values(send.both.opponents).reduce((s, r) => s + r.fights, 0), data.picks);
    const ordered = data.compare.pairs.map(row => fight.pairs.find(p => p.a === row.a && p.b === row.b).visitors);
    assert.ok(ordered.every((n, i) => n >= 5 && (!i || ordered[i - 1] >= n)));
    if (picks && built.skip === false) {
        const pages = new Set(JSON.parse(read('dist/data/matchup-pages.json')));
        const first = data.compare.pairs.filter(({ a, b }) =>
            [a, b].sort().join('|') !== 'african-lion|siberian-tiger'
        ).slice(0, 12).sort((x, y) => y.fights - x.fights);
        assert.deepEqual(picks.popular.map(row => [row.a.slug, row.b.slug]), first.map(row => [row.a, row.b]));
        for (const { a, b, page } of picks.popular) assert.equal(page, pages.has(a.slug + '-vs-' + b.slug) || pages.has(b.slug + '-vs-' + a.slug));
    }
});

test('the A to Z directory links every built page exactly once, with a jump to each letter', built, () => {
    const all = page('compare/all');
    const expected = JSON.parse(read('dist/data/matchup-pages.json')).sort();
    assert.ok(expected.length >= 1699);
    assert.deepEqual(fs.readdirSync(path.join(root, 'dist/compare')).filter(file => file.endsWith('.html') && file !== 'all.html').map(file => file.slice(0, -5)).sort(), expected);
    assert.deepEqual([...all.matchAll(/<a\b[^>]*href="\/compare\/([a-z0-9-]+)"/g)].map(m => m[1]).sort(), expected);
    for (const { id } of matchupIndex().letters) assert.ok(all.includes('href="#' + id + '"') && all.includes('id="' + id + '"'));
    assert.ok(all.includes('<title>All ' + expected.length.toLocaleString('en-US') + ' Animal Matchups, A to Z</title>'));
    assert.ok(all.includes('href="/compare"') && all.includes('name="googlebot" content="noindex, follow"'));
    assert.ok(!all.includes('name="robots" content="noindex'));
    assert.doesNotMatch(text(all.match(/<section class="mu-index[^]*?<\/section>/)[0]), /wild boar|warthog|giant forest hog|undefined/i);
});

test('the visible fights match the twelve structured links and the profile sentences match every built page', built, () => {
    const compare = page('compare');
    if (!picks) {
        assert.ok(compare.includes('data-matchup-index') && !compare.includes('popular-title'));
        assert.ok(!page('tier-list').includes('pick-title') && !page('rankings/strongest').includes('id="player-picks"'));
    } else {
        assert.ok(!compare.includes('data-matchup-index'));
        assert.equal(compare.match(/href="\/compare\/all"/g)?.length, 1);
        const list = JSON.parse(compare.match(/<script[^>]*type="application\/ld\+json"[^>]*>([^]*?)<\/script>/)[1])['@graph'].find(item => item['@type'] === 'ItemList');
        const rows = compare.match(/<section class="popular panel"[^]*?<\/section>/)[0];
        const listed = picks.popular.filter(row => row.page);
        assert.equal(picks.popular.length, 12);
        assert.ok(listed.length >= 6);
        assert.deepEqual(list.itemListElement.map(item => [item.position, item.name, new URL(item.url).pathname]), listed.map((row, i) => [i + 1, row.name, row.href]));
        assert.deepEqual([...rows.matchAll(/href="(\/compare[/?][^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&')).filter(href => href !== '/compare/all'), picks.popular.map(row => row.href));
        for (const row of picks.popular) assert.ok(rows.includes(row.name) && rows.includes(row.result) && rows.includes(row.count));
        assert.ok(rows.includes(picks.intro) && rows.includes('Who wins comes from our simulator.'));
        assert.doesNotMatch(rows, /all fights|—|siberian-tiger-vs-african-lion/i);
        assert.equal(rows.match(/<img\b[^>]+width="\d+"[^>]+height="\d+"[^>]+loading="lazy"/g).length, 24);
        const ranking = page('rankings/strongest');
        assert.ok(ranking.indexOf('id="player-picks"') > ranking.indexOf('id="fight"') && ranking.indexOf('id="player-picks"') < ranking.indexOf('id="bite"'));
        assert.ok(ranking.includes(picks.question.note));
    }
    for (const { slug } of animals) {
        const html = page('stats/' + slug);
        const block = html.match(/<section class="played panel"[^]*?<\/section>/)?.[0];
        const expected = sentences(picks?.profiles.get(slug));
        if (!expected) { assert.ok(!block, slug); continue; }
        const ranks = html.indexOf(' ranks</h2>');
        assert.ok(ranks > 0 && html.indexOf(block) > ranks && html.indexOf(block) < html.indexOf('id="pane-battle-card"'), slug);
        assert.equal(text(block), 'What players do with it ' + expected, slug);
        assert.doesNotMatch(expected, /\b0\b|\b1 times\b|—|undefined/);
        assert.deepEqual([...block.matchAll(/href="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&')), picks.profiles.get(slug).rivals.map(r => r.href));
    }
});

test('only the general board shows picks and its script removes protected rows before displaying three', built, () => {
    if (!picks?.tier) return;
    const html = page('tier-list');
    const block = html.match(/<section class="tier-picks"[^]*?<\/section>/)[0];
    assert.ok(!page('tier-list/birds').includes('pick-title') && !page('tier-list/feral-animal-survival').includes('pick-title'));
    assert.ok(block.includes(picks.tier.note) && block.includes(picks.tier.intro));
    for (const [list, verb] of [[picks.tier.trusted, 'lost'], [picks.tier.best, 'won']]) {
        for (const row of list) assert.ok(block.includes('href="/stats/' + row.slug + '"') && block.includes(verb + ' ' + row[verb] + ' of ' + row.sent));
    }
    assert.match(block, /class="hardest" hidden/);
    const code = block.match(/<script>([^]*?)<\/script>/)[1];
    const start = Number(code.match(/const midnight = (\d+)/)[1]);
    const schedule = [...block.matchAll(/href="\/stats\/([a-z-]+)" data-hide="([^"]*)"/g)];
    const script = new vm.Script(code);
    for (let offset = -1; offset <= 101; offset++) {
        const rows = schedule.map(([, slug, hide]) => ({ slug, dataset: { hide }, remove() { this.gone = true; } }));
        const box = { hidden: true, querySelectorAll: () => rows };
        const zone = offset % 2 ? -720 : 480;
        class Clock extends Date {
            static now() { return start + offset * 86400000 + zone * 60000; }
            getTimezoneOffset() { return zone; }
        }
        script.runInNewContext({ Date: Clock, document: { currentScript: { previousElementSibling: box } } });
        const hidden = secretOn(dayNumber(start) + offset, pools);
        const expected = offset > 100 ? [] : picks.tier.hardest.filter(row => !hidden.has(row.slug)).slice(0, 3).map(row => row.slug);
        assert.deepEqual(rows.filter(r => !r.gone).map(r => r.slug), expected, 'local day ' + offset);
        assert.equal(box.hidden, expected.length === 0);
    }
});

test('a profile with player numbers carries the day they went up in the site map', built, () => {
    if (!picks) return;
    const map = read('dist/sitemap.xml');
    const up = new Date(Date.parse(JSON.parse(read('data/player-picks.json')).to) + 86400000).toISOString().slice(0, 10);
    for (const slug of picks.profiles.keys()) {
        const date = map.match(new RegExp('/stats/' + slug + '</loc>\\s*<lastmod>([^<]+)'))?.[1];
        assert.ok(date >= up, slug + ': ' + date);
    }
});
