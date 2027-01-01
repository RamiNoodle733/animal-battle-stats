'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { games } = require('../data/roblox-animal-games.json');
const { feral: cards } = require('../data/game-numbers.json');
const { gameRanking, fight, shown, format } = require('../astro/src/lib/game-fight.mjs');
const { matchups, closest, record, valueFor, cardBars } = require('../astro/src/lib/game-animal.mjs');
const game = games.find(g => g.code === 'feral');
const { siteSlugs } = require('./helpers/game-cards.cjs');
const ranked = gameRanking(siteSlugs(game).map(slug => ({ slug })), cards);
const others = game.animals.length - 1; // the game gets new ones
const base = '/tier-list/' + game.key;
const read = path => fs.readFileSync('dist' + path + '.html', 'utf8');
const built = { skip: process.env.GAME_CARDS_ONLY || !fs.existsSync('dist/tier-list.html') && 'dist/ not built' };
const clean = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll('&amp;', '&').trim();
const rows = new Map(ranked.map(a => [a.slug, matchups(a, ranked)]));

// Health, damage, bite speed, speed and stamina as the game's own cards grade them.
const LETTERS = { 'gray-wolf': 'CCABA', 'king-cobra': 'CBCDB', 'asian-elephant': 'SSCDC', cheetah: 'CCBSD',
    'honey-badger': 'CCBCS', 'peregrine-falcon': 'DDSSA', 'alligator-snapping-turtle': 'BBDDC' };

test('the five grades from the original FERAL cards', () => {
    const { feral } = require('./fixtures/game-cards.json').numbers;
    const snapshot = Object.values(feral.animals);
    for (const [slug, letters] of Object.entries(LETTERS)) {
        const html = cardBars(feral.animals[slug], snapshot, feral.letters);
        assert.equal([...html.matchAll(/fg-grade fg-(\w)/g)].map(m => m[1]).join(''), letters, slug);
    }
});

test('a record says it in words, also when an animal beats all or none', () => {
    assert.equal(record({ wins: others, losses: 0, draws: 0 }, others), `Beats all ${others} other animals.`);
    assert.equal(record({ wins: 0, losses: others, draws: 0 }, others), `Loses to all ${others} other animals.`);
    assert.equal(record({ wins: 12, losses: others - 12, draws: 0 }, others), `Beats 12 of the other ${others} and loses to ${others - 12}.`);
    assert.equal(record({ wins: 12, losses: others - 13, draws: 1 }, others), `Beats 12 of the other ${others}, loses to ${others - 13} and draws with 1.`);
});

test('all records and both views of each close fight agree with the 1v1', () => {
    assert.equal(ranked.length, game.listed);
    for (const a of ranked) {
        const all = rows.get(a.slug);
        assert.equal(a.wins + a.losses + a.draws, game.listed - 1);
        assert.deepEqual(new Set(all.map(row => row.other.slug)), new Set(game.animals.filter(slug => slug !== a.slug)));
        for (const [result, count] of [['win', a.wins], ['loss', a.losses], ['draw', a.draws]]) {
            assert.equal(all.filter(row => row.result === result).length, count);
        }
        for (const [index, group] of closest(all).entries()) {
            const result = index ? 'loss' : 'win';
            const expected = all.filter(row => row.result === result).map(row => row.left).sort((x, y) => x - y).slice(0, 3);
            assert.deepEqual(group.map(row => row.left), expected);
            for (const { other, health } of group) {
                const reverse = rows.get(other.slug).find(row => row.other.slug === a.slug);
                assert.equal(reverse.result, index ? 'win' : 'loss');
                assert.equal(reverse.health, health);
                assert.equal(health, shown(fight(a, other).winner.left));
            }
        }
    }
});

test('prices count only strict differences, name the cheapest three, and explain the free start', () => {
    for (const a of ranked) {
        const { cost, lines } = valueFor(a, rows.get(a.slug), cards.currency);
        const price = slug => cards.animals[slug].price;
        const sorted = [...ranked].sort((x, y) => price(x.slug) - price(y.slug) || x.name.localeCompare(y.name, 'en'));
        const cheaper = sorted.filter(b => price(b.slug) < price(a.slug) && a.losesTo.some(x => x.slug === b.slug));
        const paid = sorted.filter(b => price(b.slug) > price(a.slug));
        const wins = paid.filter(b => a.beats.some(x => x.slug === b.slug));
        const checkNames = (line, animals) => {
            const expected = new Intl.ListFormat('en-US').format(animals.slice(0, 3).map(b => b.name));
            assert.ok(line.endsWith(expected + '.'), line);
        };
        assert.equal(cost, a.price ? format(price(a.slug)) + ' Amber' : 'free');
        if (!a.price) {
            for (const [i, b] of paid.slice(0, 3).entries()) {
                assert.ok(lines[i].includes(b.name + ' costs ' + format(price(b.slug)) + ' Amber.'));
                const verb = wins.includes(b) ? ' beats' : a.ties.some(t => t.slug === b.slug) ? ' draws with' : ' loses to';
                assert.ok(lines[i].includes(a.name + verb + ' it.'));
            }
        } else if (cheaper.length) {
            assert.ok(lines[0].startsWith(cheaper.length + ' cheaper '));
            checkNames(lines[0], cheaper);
        } else assert.equal(lines[0], 'No cheaper animal beats it.');
        if (wins.length) {
            assert.ok(lines.at(-1).startsWith('It beats ' + wins.length + ' more expensive '));
            if (a.price) checkNames(lines.at(-1), wins);
        } else assert.equal(lines.at(-1), paid.length ? 'It beats no more expensive animal.' : 'No animal costs more.');
    }
    assert.equal(valueFor({}, [], cards.currency), null);
});

test('only opted-in pages exist, with distinct search text, links, date, records and prices', built, () => {
    assert.deepEqual(games.filter(g => g.pages === true), [game]);
    for (const g of games.filter(g => !g.pages)) {
        assert.equal(fs.existsSync('dist/tier-list/' + g.key + '/' + g.animals[0] + '.html'), false);
    }
    assert.deepEqual(fs.readdirSync('dist' + base).sort(), game.animals.map(slug => slug + '.html').sort());
    const sitemaps = ['sitemap.xml', 'sitemap-lists.xml'].map(file => fs.readFileSync('dist/' + file, 'utf8'));
    const tier = read(base);
    const picture = html => html.match(/<meta property="og:image" content="([^"]+)"/)[1];
    const titles = new Set(), descriptions = new Set(), headings = new Set();
    const actual = new Map();
    for (const a of ranked) {
        const path = base + '/' + a.slug;
        const html = read(path);
        const url = 'https://animalbattlestats.com' + path;
        const title = clean(html.match(/<title>(.*?)<\/title>/)[1]);
        const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
        const [heading] = html.match(/<h1\b[^>]*>.*?<\/h1>/g);
        const body = html.match(/<article [^>]*data-game-animal[\s\S]*?<\/article>/)[0];
        const all = rows.get(a.slug);
        const value = valueFor(a, all, cards.currency);
        const near = closest(all).flat();
        assert.equal(clean(heading), a.name + ' in FERAL');
        assert.ok(title.startsWith(clean(heading) + ': ') && title.length <= 60, title);
        assert.ok(description.length <= 158, description);
        for (const text of [game.name, 'Roblox', a.name, a.health.toLocaleString('en-US') + ' health', a.damage + ' damage', value.cost]) {
            assert.ok(description.includes(text), description);
        }
        assert.ok(description.includes(a.wins + ' of ' + others) || description.includes(a.wins + '/' + others + ' wins'), description);
        assert.ok(near.some(r => description.includes(r.other.name + ' by ' + r.health + ' health')));
        titles.add(title);
        headings.add(heading);
        descriptions.add(description);
        assert.ok(html.includes('<link rel="canonical" href="' + url + '"'));
        assert.equal(picture(html), picture(tier));
        // A page Google leaves out stands in the other sitemap, and only there.
        const open = !game.added.includes(a.slug), listed = sitemaps.map(text => text.split('<loc>' + url + '</loc>')[1]);
        assert.equal(/<meta name="googlebot" content="noindex/.test(html), !open, path);
        assert.ok(listed[open ? 0 : 1]?.trimStart().startsWith('<lastmod>' + cards.read + '</lastmod>'), path);
        assert.equal(listed[open ? 1 : 0], undefined, path);
        assert.ok(tier.includes('href="' + path + '"'));
        assert.ok(read('/stats/' + a.slug).includes('href="' + path + '"'));
        assert.ok(body.includes('href="/stats/' + a.slug + '"'));
        assert.doesNotMatch(clean(body), /undefined|NaN|—|Robux|holiday/i);
        const intro = body.slice(body.indexOf('data-animal-card'), body.indexOf('data-hook'));
        assert.equal((intro.match(/class="fg-row"/g) || []).length, 5);
        assert.ok(clean(intro).includes(value.cost));
        assert.ok(clean(body).includes(a.ability));
        const faq = body.match(/<section class="gn faq"[\s\S]*?<\/section>/)[0];
        const expected = [`How much health and damage does the ${a.name} have in ${game.short}?`, `What beats the ${a.name} in ${game.short}?`];
        if (a.price != null) expected.push(`How much does the ${a.name} cost in ${game.short}?`);
        assert.deepEqual([...faq.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/g)].map(m => clean(m[1])), expected);
        assert.ok(clean(body).includes(record(a, others)));
        const letters = [...intro.matchAll(/fg-grade fg-(\w)/g)].map(m => m[1]).join('');
        const grades = ['health', 'damage', 'bites', 'speed', 'stamina'].map(key =>
            'SABCD'[Object.values(cards.letters[key]).filter(min => a[key] < min).length]);
        assert.equal(letters, grades.join(''), a.slug);
        assert.ok(clean(body).includes([value.title, ...value.lines].join(' ')));
        assert.deepEqual([...body.matchAll(/data-rival="([^"]+)"/g)].map(m => m[1]), near.map(row => row.other.slug));
        const roster = [...body.matchAll(/data-animal="([^"]+)"/g)].map(m => JSON.parse(m[1].replaceAll('&quot;', '"')));
        assert.deepEqual(roster.map(b => b.name), ranked.map(b => b.name));
        const results = [...body.matchAll(/data-result="(\w+)" data-left="(\d+)" href="([^"]+)"[^>]*>(.*?)<\/a>/g)];
        assert.equal(results.length, others);
        actual.set(a.slug, new Map(results.map(([, result, left, href, content], i) => {
            const { other, health } = all[i];
            assert.equal(href, base + '/' + other.slug);
            assert.equal(result, all[i].result);
            assert.equal(+left, health);
            const winner = result === 'draw' ? 'Draw' : (result === 'win' ? a.name : other.name) + ' wins';
            assert.equal(clean(content), other.name + ' ' + winner + ' ' + health + ' health left');
            return [other.slug, [result, +left]];
        })));
    }
    for (const [slug, records] of actual) for (const [other, [result, health]] of records) {
        assert.deepEqual(actual.get(other).get(slug), [{ win: 'loss', loss: 'win', draw: 'draw' }[result], health]);
    }
    for (const set of [titles, descriptions, headings]) assert.equal(set.size, ranked.length);
    const outside = games.flatMap(g => g.animals).find(slug => !game.animals.includes(slug));
    if (outside) assert.ok(!read('/stats/' + outside).includes('href="' + base + '/'));
});
