'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { gzipSync } = require('node:zlib');
const words = require('../data/ranking-answers.json');
const measures = require('../data/animal-measures.json').animals;
const award = require('../data/most-mid.json');
const credits = require('../data/rare/credits.json');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const pages = Object.keys(words).filter((key) => words[key].answers);
const slugs = (list) => list.map((animal) => animal.slug);
const question = (slug, id) => words[slug].sections.find((one) => one.id === id);
const gambling = /(?<![\p{L}\p{N}_])(odds|bets?|betting|wagers?|wagering|gambl\w*)(?![\p{L}\p{N}_])/iu;

let animals, getAnimal, humanPercent, matchup, barely, categories, leaderboard, rankingPage, rankingPhoto, extinct, excluded, kinds;
test.before(async () => {
    // Use the real ranking and game modules even on a checkout without resized images.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        ({ animals, getAnimal, matchup } = await import('../astro/src/lib/catalog.js'));
        ({ barely } = await import('../astro/src/lib/barely.js'));
        ({ humanPercent } = await import('../astro/src/lib/human.js'));
        ({ CATEGORIES: categories, leaderboard } = await import('../astro/src/lib/categories.js'));
        ({ rankingPage, rankingPhoto, extinct } = await import('../astro/src/lib/ranking-meta.js'));
        ({ NEVER_OURS: excluded } = await import('../astro/src/lib/extreme-diff.mjs'));
        ({ KINDS: kinds } = await import('../astro/src/lib/random-animals.js'));
    } finally {
        hooks.deregister();
    }
});
const category = (slug) => categories.find((item) => item.slug === slug);
const atSea = (animal) => kinds.find((kind) => kind.key === 'sea').holds(animal);
const alive = (animal) => !extinct(animal);

test('ranking weights use the same pounds and kilograms in prose, lists and FAQs', () => {
    const { fmtRankingWeight } = require('../astro/src/lib/measurements.mjs');
    const { answer, jsonLd } = rankingPage(category('strongest'));
    const elephant = fmtRankingWeight(getAnimal('african-elephant').weight_kg);
    assert.deepEqual(elephant, { metric: '5,500 kg', imperial: '12,125 lb' });
    assert.ok(answer.answers[0].says.includes(elephant.metric));
    assert.ok(answer.answers[0].us.includes(elephant.imperial));
    const whale = answer.sections.find(({ id }) => id === 'ocean');
    assert.ok(whale.a.includes('46,000 kg') && whale.us.includes(fmtRankingWeight(46000).imperial));
    assert.ok(answer.top.us['black-rhinoceros'].includes('2,205 lb'));
    assert.equal(fmtRankingWeight(0.001).imperial, '0.04 oz');
    const heaviest = rankingPage(category('heaviest'));
    assert.match(heaviest.about.faq[0].a, /264,554 lb, 120,000 kg/);
    assert.doesNotMatch(JSON.stringify([answer, jsonLd, heaviest.jsonLd]), /\{kg:|\b(?:tonnes?|tons?)\b|\d t\b/i);
});

test('no ranking ships a mixture of tons and pounds', { skip: !fs.existsSync(path.join(dist, 'rankings.html')) }, () => {
    for (const file of ['rankings.html', ...categories.map(({ slug }) => 'rankings/' + slug + '.html')]) {
        const html = fs.readFileSync(path.join(dist, file), 'utf8');
        assert.doesNotMatch(html, /\b(?:US tons?|tonnes?)\b|\d t\b|\{kg:/i, file);
        if (html.includes('data-ranking=')) assert.match(html, /data-col="weight" data-us="[\d,]+ lb">[\d,]+ kg</, file);
    }
});

test('the living leaders are the ones described, in the order the numbers give', () => {
    const board = leaderboard(category('strongest'));
    const living = board.filter(alive);
    const ten = slugs(living.slice(0, 10));
    const written = Object.keys(words.strongest.top.says);
    assert.deepEqual(written.sort(), [...ten].sort(),
        'Update strongest.top.says. Write a sentence for ' + ten.filter((key) => !written.includes(key)).join(', ') +
        ' and remove the one for ' + written.filter((key) => !ten.includes(key)).join(', ') + '.');
    assert.deepEqual([board[0].slug, board[0].attack, extinct(board[0])], ['megalodon', 100, true]);
    assert.equal(getAnimal('african-elephant').weight_kg, 5500);
    for (const [id, list, expected] of [
        ['ocean', living.filter(atSea), ['orca', 'sperm-whale', 'great-white-shark']],
        ['land', living.filter((animal) => !atSea(animal)), ['african-elephant', 'hippopotamus', 'asian-elephant', 'rhinoceros']],
        ['powerful', animals.filter(alive), ['orca', 'african-elephant', 'sperm-whale']]
    ]) {
        assert.deepEqual(slugs(list.slice(0, expected.length)), expected, id);
        assert.deepEqual(question('strongest', id).animals.slice(0, expected.length), expected, id);
    }
    assert.ok(getAnimal('black-caiman').attack > getAnimal('jaguar').attack);
});

test('the fight answer agrees with the dated tournament and the animals that beat the elephant', () => {
    const { table, fights, animals: total } = award;
    assert.deepEqual([total, table.length, fights], [345, 345, 59340]);
    assert.deepEqual(table.find(([key]) => key === 'sperm-whale'), ['sperm-whale', 343, 1, 0]);
    const elephant = getAnimal('african-elephant');
    assert.deepEqual(table.find(([key]) => key === elephant.slug), [elephant.slug, 338, 6, 0]);
    const winners = table.map(([key]) => getAnimal(key)).filter((animal) => {
        if (animal === elephant) return false;
        const result = matchup(animal, elephant);
        return !result.draw && result.winner === animal;
    });
    assert.equal(winners.length, 6);
    for (const winner of winners) assert.ok(winner.slug === 'megalodon' || atSea(winner), winner.slug);
    // "Only the megalodon": nothing beat it.
    assert.deepEqual(table[0], ['megalodon', total - 1, 0, 0]);
    const answer = question('strongest', 'fight').a;
    for (const fact of ['345 animals', '59,340 fights', '343 wins and one loss', '338 wins']) assert.ok(answer.includes(fact), fact);
});

test('the strongest animal a human could beat is the one /animals-i-could-beat-in-a-fight names', () => {
    const wins = (slug) => humanPercent(getAnimal(slug));
    assert.ok(Math.abs(wins('wolverine') - 50) < 3, 'a wolverine is even: ' + wins('wolverine'));
    assert.ok(wins('honey-badger') > 50 && wins('baboon') > 50 && wins('cheetah') < 50);
    const stronger = animals.filter((animal) => animal.powerIndex > getAnimal('wolverine').powerIndex && humanPercent(animal) >= 50);
    assert.ok(stronger.length && stronger.every(({ name }) => /snake|cobra|mamba|taipan|viper/i.test(name)), slugs(stronger).join(', '));
});

test('canine bites in the text and the table match the measurements file', () => {
    for (const [slug, value] of Object.entries({ 'siberian-tiger': 1234, 'bengal-tiger': 1234, 'african-lion': 1199, jaguar: 880, hyena: 773 })) {
        const bite = measures[slug].bite;
        assert.deepEqual([bite.newtons, bite.position, bite.basis], [value, 'canine teeth', 'estimated'], slug);
        assert.ok(question('strongest-bite', slug === 'hyena' ? 'hyena' : 'cats').a.includes(value.toLocaleString('en-US')));
    }
    const page = rankingPage(category('strongest-bite'));
    const records = Object.entries(measures).filter(([, record]) => record.bite);
    for (const [slug] of records) assert.ok(getAnimal(slug), slug);
    assert.deepEqual(slugs(page.list).sort(), records.map(([slug]) => slug).filter((slug) => !excluded.includes(slug)).sort());
    for (const [i, animal] of page.list.entries()) {
        const { bite } = animal;
        if (i) assert.ok(page.list[i - 1].bite.newtons >= bite.newtons);
        assert.ok(bite.position && bite.method && ['measured', 'estimated'].includes(bite.basis), animal.slug);
        assert.match(bite.source.url, /^https:\/\//);
    }
    assert.equal(page.answer.table.heading, page.list.length + ' animals by bite force');
});

test('the ten fastest stand in order, in both units, and agree with the speeds of our own animals', () => {
    const { rows } = words.fastest.top;
    const speed = (text) => Number(text.match(/^(\d+) (?:km\/h|mph)$/)[1]);
    assert.equal(rows.length, 10);
    for (const [i, { name, value, also, says, sources }] of rows.entries()) {
        if (i) assert.ok(speed(rows[i - 1].value) >= speed(value), name);
        assert.ok(Math.abs(speed(value) / 1.609344 - speed(also)) < 1.5, `${name}: ${value} is not ${also}`);
        assert.ok(says && sources.length, name);
    }
    const ours = (slug) => Math.round(getAnimal(slug).speed_mps * 3.6);
    for (const slug of ['gyrfalcon', 'northern-goshawk']) assert.equal(speed(rows.find(({ animal }) => animal === slug).value), ours(slug), slug);
    // Sourced corrections of December 28: one number everywhere, and no number without a source.
    const corrected = { 'peregrine-falcon': 320, cheetah: 104, greyhound: 72, coyote: 65, hyena: 60, 'blue-whale': 48, 'humpback-whale': 27, 'bowhead-whale': 21, raven: 0 };
    for (const [slug, kmh] of Object.entries(corrected)) assert.equal(ours(slug), kmh, slug);
    assert.ok(question('fastest', 'bird').a.includes('184 km/h'));
});

test('each reference is linked, each animal and game card exists, and every list photo has a credit', () => {
    const used = new Set();
    const photos = new Set();
    for (const slug of pages) {
        const data = words[slug];
        assert.ok(category(slug), slug);
        assert.ok(barely(data.ask), data.ask);
        const names = new Set([data.ask, ...Object.keys(data.top?.says || {})]);
        for (const tile of data.answers) {
            if (tile.animal) names.add(tile.animal);
            else photos.add(tile.photo);
            if (tile.href?.startsWith('#')) assert.ok(question(slug, tile.href.slice(1)), tile.href);
        }
        for (const row of data.top?.rows || []) {
            if (row.animal) names.add(row.animal);
            else photos.add(row.photo);
            for (const key of row.sources) used.add(key);
        }
        for (const item of data.sections) {
            for (const name of item.animals || []) names.add(name);
            for (const [id] of item.photos || []) photos.add(id);
            for (const key of item.sources) used.add(key);
        }
        for (const [, , key] of data.claims?.list || []) if (key) used.add(key);
        for (const name of names) {
            assert.ok(getAnimal(name), name);
            assert.ok(!excluded.includes(name), name);
            if (rankingPhoto(name)) photos.add(rankingPhoto(name));
        }
    }
    assert.deepEqual([...used].sort(), Object.keys(words.sources).sort());
    for (const [title, url] of Object.values(words.sources)) {
        assert.ok(title.split(/[:,]/)[0]);
        assert.equal(new URL(url).protocol, 'https:');
    }
    for (const id of photos) {
        assert.match(id, /^Q\d+$/);
        assert.ok(fs.existsSync(path.join(root, 'images', 'rare', id + '.webp')), id);
        assert.ok(credits[id]?.length === 3 && credits[id].every(Boolean), id);
    }
    assert.doesNotMatch(JSON.stringify(words), /\bpigs?\b|—/i);
    assert.doesNotMatch(JSON.stringify(words), gambling);
});

for (const slug of pages) {
    test(slug + ' shows the full search copy and only the animals in the list', () => {
        const page = rankingPage(category(slug));
        const { title, description, answer, list, jsonLd } = page;
        assert.doesNotMatch(JSON.stringify(answer), /\{(?:all|bites)\}/);
        assert.ok(title.length <= 60 && title.startsWith(answer.title), title);
        assert.equal(description, answer.description.join(' '));
        assert.ok(description.length <= 158, description);
        assert.ok(list.every((animal) => !excluded.includes(animal.slug)));
        if (answer.all) {
            assert.equal(list.length, 100);
            assert.ok(answer.all.more[1].includes(String(animals.length)));
        }
        const { numberOfItems, itemListElement } = jsonLd[0].mainEntity;
        const rows = answer.top?.rows; // ten written by hand stand first on the page, so they are the list
        assert.equal(numberOfItems, (rows || list).length);
        if (rows) assert.deepEqual(itemListElement.map((entry) => entry.name), rows.map(({ name, value }) => `${name} (${value})`));
        else assert.deepEqual(itemListElement.map((entry) => entry.url.split('/').at(-1)), slugs(list));
    });

    test(slug + ' has one headline, readable questions matching the FAQ, and a light page', { skip: !fs.existsSync(path.join(dist, 'rankings', slug + '.html')) && 'dist/ not built' }, () => {
        const html = fs.readFileSync(path.join(dist, 'rankings', slug + '.html'), 'utf8');
        assert.ok(gzipSync(html).length < 45 * 1024);
        assert.equal(html.match(/<h1\b/g)?.length, 1);
        assert.match(html, /<nav[^>]*aria-label="All rankings"[^>]*>[^]*?href="\/most-mid"[^]*?<\/nav>/);
        const graph = JSON.parse(html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([^]*?)<\/script>/)[1])['@graph'];
        const faq = graph.find((item) => item['@type'] === 'FAQPage').mainEntity;
        const clean = (s) => s.replace(/<!--[^]*?-->/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
        const expected = rankingPage(category(slug)).answer.sections;
        const visible = [...html.matchAll(/<h2\b[^>]*id="([^"]+)"[^>]*>([^]*?)<\/h2>\s*<p[^>]*>([^]*?)<\/p>/g)]
            .filter(([, id]) => expected.some(section => section.id === id)).map(([, id, q, a]) => ({ id, q: clean(q), a: clean(a) }));
        assert.deepEqual(visible, expected.map(({ id, q, a }) => ({ id, q, a })));
        assert.deepEqual(faq.map((item) => [item.name, item.acceptedAnswer.text]), visible.map(({ q, a }) => [q, a]));
    });
}
