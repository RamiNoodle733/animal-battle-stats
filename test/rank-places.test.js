'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { gzipSync } = require('node:zlib');
const places = require('../data/places.json');
const rare = require('../data/rare-lists.json');
const pools = require('../data/extreme-diff-fighters.json');
const root = path.resolve(__dirname, '..');
const dist = path.resolve(root, process.env.ABS_RANK_DIST || 'dist');
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
const built = fs.existsSync(path.join(dist, 'sitemap.xml'));
const keys = { fastest: 'speed_mps', biggest: 'weight_kg', tallest: 'height_cm', smartest: 'intelligence', strongest: 'attack' };
const retired = /\/rankings\/(?:slowest|heaviest-in-|heaviest-on-)/;

let pages, extra, reverse, challenge, getAnimal, matchup, model, findPair, barely, game, roster, models;
test.before(async () => {
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        const { RANK_PLACES, RANK_FIGHTS, reverseFoes, placePage, placeChallenge } = await import('../astro/src/lib/rank-places.js');
        pages = RANK_PLACES.map(placePage);
        extra = RANK_FIGHTS;
        reverse = reverseFoes;
        challenge = placeChallenge;
        ({ getAnimal, matchup, MODEL: model } = await import('../astro/src/lib/catalog.js'));
        ({ findPair } = await import('../astro/src/lib/matchups.js'));
        ({ barely } = await import('../astro/src/lib/barely.js'));
        game = await import('../astro/src/lib/extreme-diff.mjs');
        const { GET } = await import('../astro/src/pages/data/animals-lite.json.js');
        const { toModel } = await import('../astro/src/scripts/fighter.js');
        const lite = await GET().json();
        roster = new Map(lite.map((a) => [a.s, a]));
        models = new Map(lite.map((a) => [a.s, toModel(a)]));
    } finally {
        hooks.deregister();
    }
});

test('each place records a profile field, a matching rare-list entry or an editorial review', () => {
    assert.deepEqual(places.rainforest, Object.fromEntries(Object.entries(places.jungle).filter(([s]) => s !== 'sloth-bear')));
    for (const slug of Object.keys(places['amazon-rainforest'])) assert.ok(places['south-america'][slug], slug);
    assert.ok(places.land['water-buffalo'] && !places.land.yak && !places.world);
    for (const [place, group] of Object.entries(places)) {
        const list = rare[place.replaceAll('-', '')];
        for (const [slug, source] of Object.entries(group)) {
            const a = getAnimal(slug);
            assert.ok(a && !a.profile.extinct && a.profile.conservationStatus !== 'Extinct', slug);
            assert.ok(!game.NEVER_OURS.includes(slug) && !/domestic breed|domestic yak|domestic bactrian/i.test(a.profile.sections.habitat), slug);
            assert.ok(!['black-panther', 'arctic-wolf', 'python', 'anaconda'].includes(slug));
            if (source === 'reviewed') continue;
            if (/^Q\d+$/.test(source)) {
                const hit = [...list.known, ...list.uncommon, ...list.rare].find(([, , q]) => q === source);
                assert.equal(hit?.[0].toLowerCase(), slug === 'bison' ? 'american bison' : a.name.toLowerCase(), slug);
            } else {
                const text = source.split('.').reduce((o, key) => o?.[key], a);
                assert.ok(typeof text === 'string' && text.trim() && text !== 'Varied', slug);
                if (place === 'amazon-rainforest') assert.match(text, /amazon/i, slug);
            }
        }
    }
});

test('all eligible animals down to and including the full tie at 15 appear in catalogue order', () => {
    const noSpeed = new Set(['nautilus', 'great-white-shark', 'sperm-whale', 'sea-otter', 'basking-shark', 'otter', 'beaver', 'gibbon', 'galapagos-tortoise']);
    const noAttack = new Set(['stonefish', 'lionfish', 'stingray', 'blue-ringed-octopus', 'box-jellyfish', 'portuguese-man-o-war',
        'goliath-birdeater', 'black-mamba', 'king-cobra', 'gaboon-viper', 'bushmaster', 'boa-constrictor', 'ball-python',
        'black-necked-spitting-cobra', 'boomslang', 'rattlesnake', 'eastern-brown-snake', 'inland-taipan', 'common-death-adder',
        'russell-s-viper', 'indian-cobra', 'saw-scaled-viper']);
    for (const p of pages) {
        const key = keys[p.word];
        const all = Object.keys(places[p.place]).map(getAnimal).filter((a) => {
            if (!(a[key] > 0) || a.profile.unverifiedFacts.includes(key)) return false;
            if (key === 'attack') return !noAttack.has(a.slug);
            if (key === 'height_cm') return !['gorilla', 'chimpanzee', 'bonobo', 'kangaroo'].includes(a.slug);
            if (key !== 'speed_mps') return true;
            if (a.type === 'Bird' && !['ostrich', 'emu', 'cassowary', 'emperor-penguin', 'kiwi'].includes(a.slug)) return false;
            return !noSpeed.has(a.slug) && !a.labels?.speed;
        }).sort((a, b) => b[key] - a[key] || a.rank - b.rank);
        const expected = all.filter((a) => a[key] >= all[14][key]).map((a) => a.slug);
        assert.deepEqual(p.rows.map((r) => r.animal.slug), expected, p.path);
        if (p.word === 'fastest' && p.place === 'ocean') assert.ok(p.lead.includes('Of the ' + all.length + ' ocean animals we list with speeds'));
    }
});

test('all 22 searches, signature animals and filtered answers are present', () => {
    const searches = {
        fastest: { ocean: 'sailfish', land: 'ostrich', 'north-america': 'cougar coyote' },
        strongest: { jungle: 'bengal-tiger jaguar', ocean: 'great-white-shark tiger-shark', savanna: 'african-lion leopard',
            land: 'polar-bear siberian-tiger bengal-tiger', 'amazon-rainforest': 'green-anaconda boa-constrictor' },
        smartest: { ocean: 'octopus cuttlefish', jungle: 'african-grey-parrot cockatoo', africa: 'leopard african-lion' },
        biggest: { ocean: 'whale-shark basking-shark', land: 'polar-bear kodiak-bear', africa: 'ostrich', australia: 'cassowary emu',
            'north-america': 'polar-bear kodiak-bear', rainforest: 'bengal-tiger jaguar', 'amazon-rainforest': 'jaguar cougar', 'south-america': 'capybara' },
        tallest: { africa: 'ostrich', 'north-america': 'polar-bear kodiak-bear gray-wolf', land: 'african-elephant asian-elephant' }
    };
    assert.equal(pages.length, 22);
    assert.equal(new Set(pages.map((p) => p.path)).size, pages.length);
    for (const p of pages) {
        assert.doesNotMatch(p.path, retired);
        const first = p.faq[0];
        const names = searches[p.word][p.place].split(' ');
        if (names[0] === 'sailfish') {
            assert.equal(first.q, 'How fast is a sailfish really?');
            assert.match(p.description, /sailfish/);
            assert.match(p.lead, /wahoo at 48 mph \(77 km\/h\)/);
            const { sources } = require('../data/ranking-answers.json');
            assert.deepEqual(first.sources.map((s) => s.href), ['walters', 'marras', 'svendsen'].map((id) => sources[id][1]));
        } else {
            for (const slug of names) assert.ok(first.a.includes(getAnimal(slug).name), p.path + ' ' + slug);
            assert.doesNotMatch(first.q, /who ranks/i);
            // The rhea, the kori bustard, the paca and the wattled crane aren't ours: a runner-up from our list would be untrue.
            if (names.length === 1) assert.doesNotMatch(first.a, /followed by/, p.path);
        }
        const top = p.rows.slice(0, 15).map((row) => row.animal.slug);
        if (p.place === 'land' && p.word === 'strongest') {
            for (const s of ['siberian-tiger', 'bengal-tiger', 'polar-bear', 'kodiak-bear', 'hippopotamus']) assert.ok(top.includes(s), s);
        }
        if (p.place === 'jungle') assert.ok(top.includes('gorilla'));
        if (p.place === 'amazon-rainforest') assert.ok(top.includes('jaguar'));
        if (p.place === 'north-america') assert.equal(p.rows.find((r) => r.animal.slug === 'reindeer').animal.name, 'Reindeer (Caribou)');
        if (p.word === 'biggest') assert.ok(p.title.endsWith(', Ranked by Weight'));
    }
});

test('ranked photos, order, ties, first answer, FAQ and comparisons agree', () => {
    const seen = new Set();
    for (const p of pages) {
        const key = keys[p.word];
        const [a, b] = p.rows;
        assert.ok(p.rows.length >= 15 && p.rows.length <= 18, p.path);
        assert.equal(new Set(p.rows.map((r) => r.animal.slug)).size, p.rows.length);
        for (const [index, row] of p.rows.entries()) {
            const animal = row.animal;
            assert.ok(places[p.place][animal.slug] && animal.image, animal.slug);
            assert.ok(!animal.profile.unverifiedFacts.includes(key) && row.value > 0);
            assert.equal(row.value, animal[key]);
            if (key === 'speed_mps') assert.ok(!animal.labels?.speed && !['bald-eagle', 'northern-goshawk', 'nautilus', 'basking-shark'].includes(animal.slug));
            if (index) assert.ok(row.value <= p.rows[index - 1].value, p.path);
            assert.equal(row.position, p.rows.findIndex((r) => r.value === row.value) + 1);
            assert.ok(p.jsonLd[0].mainEntity.itemListElement[index].name.includes(row.text));
        }
        for (const row of [a, b]) assert.ok(p.lead.includes(row.animal.name) && p.lead.includes(row.text), p.path);
        if (a.value === b.value) assert.match(p.lead, /tie for/);
        if (['attack', 'intelligence'].includes(key)) assert.ok(p.lead.includes('our ' + key + ' rating'));
        assert.ok(p.title.startsWith(p.heading) && p.title.length <= 60 && p.description.length <= 158, p.description);
        assert.ok(p.description.startsWith('What is the ' + p.word) && p.description.toLowerCase().includes(p.where.toLowerCase()));
        if (p.word !== 'fastest') assert.doesNotMatch(p.lead, /Of the \d+/);
        assert.equal(p.faq.length, 2);
        assert.deepEqual(p.jsonLd[1].mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), p.faq.map(({ q, a }) => [q, a]));
        for (const text of [p.lead, p.note, p.description, ...p.faq.flatMap(({ q, a }) => [q, a])]) {
            assert.doesNotMatch(text, /—|undefined|NaN/);
            assert.ok(!seen.has(text), text);
            seen.add(text);
        }
        const slug = p.href.slice('/compare/'.length);
        const pair = findPair(slug) || extra.find((item) => item.slug === slug);
        assert.deepEqual([pair.a.slug, pair.b.slug].sort(), [a.animal.slug, b.animal.slug].sort());
        const result = matchup(pair.a, pair.b);
        const odds = result.odds === 100 ? 'more than 99' : result.odds;
        const winner = [a, b].find((row) => row.animal.slug === result.winner.slug);
        assert.equal(p.fight, `${a.animal.name} vs ${b.animal.name}: the ${winner.animal.name} wins ${odds} of 100 fights.`);
    }
});

test('the leader plays in all three real warm-ups, with a narrow win or a unique closest challenger', () => {
    for (const p of pages) {
        const leader = p.rows[0].animal.slug;
        const card = challenge(barely(leader));
        if (card) assert.equal(card.ask, barely(leader).ask);
        if (!card) assert.ok(['african-elephant', 'asian-elephant'].includes(leader));
        const picks = card ? card.picks.map((p) => p.slug) : reverse;
        assert.equal(new Set(picks).size, 3);
        const results = picks.map((pick) => {
            const [foe, mine] = card ? [leader, pick] : [pick, leader];
            const arena = barely(foe).arena;
            if (!card) assert.ok(!pools.land.includes(foe) && !pools.water.includes(foe));
            assert.ok(game.canFight(roster.get(mine), arena) && game.canFight(roster.get(foe), arena));
            assert.ok(pick !== 'llama' && !game.NEVER_OURS.includes(pick) && !getAnimal(pick).profile.extinct);
            return game.fight(model, models.get(mine), models.get(foe), arena);
        });
        if (card) assert.ok(results.some((r) => r.grade === 'extreme'), leader);
        else assert.equal(results.filter((r) => r.percent === Math.min(...results.map((x) => x.percent))).length, 1);
    }
});

test('only the new ranking branch opts out of Google, with canonical links for the other engines', () => {
    const route = fs.readFileSync(path.join(root, 'astro/src/pages/rankings/[category].astro'), 'utf8');
    assert.match(route, /entry \? \(\s*<Base google=\{false\}[^>]*path=\{page.path\}/);
    assert.equal(route.match(/google=/g).length, 1);
    assert.doesNotMatch(route, /hreflang/);
});

test('rendered answers, one-tap links, navigation, sitemap split and compressed sizes', { skip: !built && 'dist/ not built' }, () => {
    const main = read('sitemap.xml'), other = read('sitemap-lists.xml');
    const home = read('rankings.html');
    assert.doesNotMatch(main + other + home, retired);
    assert.doesNotMatch(fs.readdirSync(path.join(dist, 'rankings')).map((name) => '/rankings/' + name).join(' '), retired);
    const sizes = { html: 0, css: 0, js: 0 };
    for (const p of pages) {
        const html = read(p.path + '.html');
        assert.doesNotMatch(html.match(/<article class="ranking-answer place-ranking"[^]*?<\/article>/)[0], /wild-boar|warthog|giant-forest-hog|megalodon|llama|—/i);
        assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
        assert.match(html, /<meta name="robots" content="index, follow/);
        assert.doesNotMatch(html, /hreflang=/i);
        assert.ok(other.includes(p.path + '</loc>') && !main.includes(p.path + '</loc>'), p.path);
        assert.ok(home.includes('href="' + p.path + '"'));
        const parent = p.word === 'biggest' ? 'heaviest' : p.word;
        if (parent !== 'tallest') {
            const overall = read('rankings/' + parent + '.html');
            assert.ok(overall.includes('href="' + p.path + '"'));
            assert.ok(html.includes('href="/rankings/' + parent + '"'));
            assert.doesNotMatch(overall, retired);
        }
        assert.doesNotMatch(html, retired);
        for (const { href } of p.faq[0].sources || []) assert.ok(html.includes('href="' + href + '"'));
        for (const peer of pages.filter((item) => item.word === p.word && item !== p)) assert.ok(html.includes('href="' + peer.path + '"'));
        const article = html.match(/<article class="ranking-answer place-ranking"[^]*?<\/article>/)[0].replaceAll('&#39;', "'").replaceAll('&#x27;', "'");
        assert.ok(article.includes(p.lead) && article.includes('href="' + p.href + '"') && article.includes(p.fight), p.path);
        for (const { q, a } of p.faq) assert.ok(article.includes(q) && article.includes(a), q);
        const list = html.match(/<ol class="finish"[^]*?<\/ol>/)[0];
        assert.deepEqual([...list.matchAll(/href="\/stats\/([^"]+)"/g)].map((m) => m[1]), p.rows.map((r) => r.animal.slug));
        for (const row of p.rows) assert.ok(list.includes(row.text) && list.includes('alt="' + row.animal.name + '"'));
        const leader = p.rows[0].animal.slug;
        const card = challenge(barely(leader));
        assert.ok(article.includes(card?.ask || 'Which of these comes closest to beating an ' + p.rows[0].animal.name + '?'));
        const picks = card?.picks.map((a) => leader + '/' + a.slug) || reverse.map((s) => s + '/' + leader);
        for (const pair of picks) assert.ok(html.includes('href="/extreme-diff#' + pair + '"'), pair);
        sizes.html = Math.max(sizes.html, gzipSync(html).length);
        for (const ext of ['css', 'js']) {
            const files = new Set();
            function take(file) {
                if (files.has(file)) return;
                files.add(file);
                if (ext === 'js') for (const [, dep] of read(file).matchAll(/(?:\bfrom|\bimport)\s*["'](\.\/[^"']+\.js)["']/g)) take(path.posix.join(path.posix.dirname(file), dep));
            }
            for (const [, file] of html.matchAll(/(?:href|src)="(\/_astro\/[^"]+)"/g)) if (file.endsWith('.' + ext)) take(file);
            const blocks = ext === 'js' ? /<script(?![^>]*application\/ld\+json)[^>]*>([^]*?)<\/script>/g : /<style[^>]*>([^]*?)<\/style>/g;
            const inline = [...html.matchAll(blocks)].map((m) => m[1]).join('\n');
            sizes[ext] = Math.max(sizes[ext], [...files].reduce((sum, f) => sum + gzipSync(read(f)).length, inline ? gzipSync(inline).length : 0));
        }
    }
    for (const pair of extra) {
        assert.ok(other.includes('/compare/' + pair.slug + '</loc>') && !main.includes('/compare/' + pair.slug + '</loc>'));
        const html = read('compare/' + pair.slug + '.html');
        assert.doesNotMatch(html, /href="\/compare\/[^"]*(?:wild-boar|warthog|giant-forest-hog|megalodon|human-vs-|llama)/i);
    }
    console.log('Maximum gzip bytes', sizes);
    assert.ok(sizes.html < 70 * 1024 && sizes.css < 45 * 1024 && sizes.js < 70 * 1024, JSON.stringify(sizes));
});
