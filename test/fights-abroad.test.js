'use strict';

// /es/leon-vs-tigre, /de/loewe-gegen-tiger and so on, and the front pages /es, /de …: every language says everything, and
// every page still says what the model says today, so a changed animal can't leave an old answer behind
// (lib/fights-abroad.mjs, pages/[tongue]/[...fight].astro).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics.js');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = !fs.existsSync(path.join(dist, 'es', 'leon-vs-tigre.html')) && 'dist/ isn’t built';
const words = import('../astro/src/lib/fights-abroad.mjs');
const traits = engine.traitIndex(require('../data/battle-traits.json'));
const profiles = require('../data/animal-profiles.json').animals;
const animals = new Map(rankAnimals(require('../animal_stats.json')).map((animal) => [animal.slug, { ...animal, special: animal.special ?? animal.special_attack, traits: traits.traitsFor(animal.name), profile: profiles[animal.slug] }]));
const shape = (value) => (Array.isArray(value) ? value.map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inside]) => [key, shape(inside)])) : typeof value);
const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&#39;|&#x27;/g, "'").replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replace(/[\u00A0\u202F]/g, ' ').trim();
const inside = (html, pattern) => plain(html.match(pattern)?.[1] ?? '');
const titleOf = (html) => inside(html, /<title>([^<]*)<\/title>/);
const descriptionOf = (html) => inside(html, /<meta name="description" content="([^"]*)"/);

// A fight the way the model sees it today.
function today([left, right]) {
    const [a, b] = [animals.get(left), animals.get(right)];
    const { probability, margin, factors } = engine.compare(a, b);
    const [winner, loser] = probability >= 0.5 ? [a, b] : [b, a];
    return { a, b, winner, loser, factors, draw: engine.outcome(probability) === 'draw', won: engine.percent(Math.abs(margin)) };
}

test('only the lion and elephant fight needs one more animal to break a displayed tie', async () => {
    const { FIGHTS } = await words;
    const { howMany } = await import('../astro/src/lib/how-many.mjs');
    assert.equal(FIGHTS.length, 18);
    const changed = [];
    for (const pair of FIGHTS) {
        const { a, b, loser, winner } = today(pair);
        const chance = n => engine.compareGroups(loser, winner, n, 1).probability;
        const counts = Array.from({ length: 500 }, (_, i) => i + 1);
        const majority = counts.find(n => chance(n) > 0.5);
        const win = counts.find(n => engine.outcome(chance(n)) === 'left');
        assert.equal(howMany(a, b).need, win, pair.join('/'));
        if (majority !== win) changed.push([loser.slug, winner.slug, majority, win]);
    }
    assert.deepEqual(changed, [['african-lion', 'african-elephant', 45, 46]]);
});

test('every language says everything, and knows every form of every animal', async () => {
    const { ABROAD, FIGHTS, LENGTHS } = await words;
    const { TONGUES } = await import('../astro/src/lib/tongue.mjs');
    assert.deepEqual(Object.keys(ABROAD).sort(), Object.keys(TONGUES).filter((code) => code !== 'en').sort());
    const cast = [...new Set(FIGHTS.flat())].sort();
    for (const slug of [...cast, ...Object.keys(LENGTHS)]) assert.ok(animals.has(slug), slug);
    for (const [code, { animals: names, exact, ...said }] of Object.entries(ABROAD)) {
        const { animals: _, exact: __, ...first } = ABROAD.es;
        assert.deepEqual(shape(said), shape(first), code);
        assert.deepEqual(Object.keys(names).sort(), cast, `${code}: the animals`);
        const columns = Object.keys(Object.values(names)[0]);
        for (const [slug, forms] of Object.entries(names)) {
            assert.deepEqual(Object.keys(forms), columns, `${code}: ${slug}`);
            for (const [column, form] of Object.entries(forms)) assert.ok(form && !/[|_]|undefined/.test(form), `${code}: ${slug} has no "${column}"`);
        }
        for (const slug of Object.keys(exact)) assert.ok(cast.includes(slug), `${code}: ${slug}`);
        assert.ok(said.honest.includes('{animals}'), code);
        for (const line of [said.all, said.front.title, said.front.heading]) assert.ok(line.includes(String(FIGHTS.length)), `${code}: ${line}`);
    }
});

test('the addresses are plain, no two are the same, and nothing else is built next to them', { skip }, async () => {
    const { ABROAD, FIGHTS, pathOf } = await words;
    const letters = await import('../astro/src/lib/letters-abroad.js');
    const { CODES } = await import('../astro/src/lib/daily-abroad.mjs');
    const seen = new Set();
    for (const code of new Set([...Object.keys(ABROAD), ...letters.TONGUES_OF_LETTERS])) {
        const fights = ABROAD[code] ? FIGHTS : [];
        for (const at of (ABROAD[code] ? [undefined, ...fights] : []).map((fight) => pathOf(code, fight))) {
            assert.match(at, /^\/[a-z]{2}(\/[a-z]+(-[a-z]+)+)?$/);
            assert.ok(!seen.has(at), `${at} twice`);
            seen.add(at);
        }
        // beside them stand the tier list and, where Rare Spawn speaks the language, the game and its animals by letter
        const game = code === 'ja' ? ['could-you-beat-it.html', 'guess-the-animal.html', 'how-many-men.html', 'most-mid.html', 'one-ton.html', 'rare-spawn', 'rare-spawn.html', 'vip.html', 'wrong-size.html'] : letters.TONGUES_OF_LETTERS.includes(code) ? ['rare-spawn', 'rare-spawn.html', ...[letters.allPath(code), ...letters.lettersOf(code).map((letter) => letters.pathOf(code, letter))].map((at) => `${at.split('/')[2]}.html`)] : [];
        assert.deepEqual(fs.readdirSync(path.join(dist, code)).sort(), [...fights.map((fight) => `${pathOf(code, fight).split('/')[2]}.html`), ...(ABROAD[code] ? ['tier-list.html'] : []), ...(CODES.includes(code) ? ['extreme-diff.html'] : []), ...game].sort(), code);
    }
    assert.equal(seen.size, Object.keys(ABROAD).length * (FIGHTS.length + 1));
});

test('every page says who wins today, how often, and how many it would take', { skip }, async () => {
    const { ABROAD, FIGHTS, pathOf, sentence } = await words;
    for (const fight of FIGHTS) {
        const { a, b, winner, loser, draw, won } = today(fight);
        for (const [code, said] of Object.entries(ABROAD)) {
            const at = pathOf(code, fight);
            const html = read(`${at.slice(1)}.html`);
            const [first, second, strong, weak] = [a, b, winner, loser].map(({ slug }) => said.animals[slug]);
            const written = (text) => sentence(code, text).replaceAll('\u00A0', ' ');
            const answer = written(draw ? said.even : said.answer(strong, weak, won));
            assert.equal(inside(html, /<h1[^>]*>(.*?)<\/h1>/), written(said.question(first, second)), at);
            assert.equal(inside(html, /<p class="fq-lead"[^>]*>(.*?)<\/p>/), answer, at);
            // Both numbers under the photos, and the gold one is the winner's.
            const sides = [...html.match(/<ul class="fq-two"[^>]*>(.*?)<\/ul>/s)[1].matchAll(/<li( class="won")?[^>]*>.*?<b[^>]*>(.*?)<\/b>\s*<strong[^>]*>(\d+)<\/strong>/gs)].map(([, gold, name, number]) => [Boolean(gold), plain(name), Number(number)]);
            assert.deepEqual(sides, [a, b].map((animal) => [!draw && animal === winner, written(said.animals[animal.slug].name), animal === winner ? won : 100 - won]), at);
            // The folded answer uses the actual fight, where a rounded 50-50 is a draw.
            const block = html.match(/<section [^>]*data-many=.*?<\/section>/s)?.[0];
            assert.ok(block, at);
            assert.equal([...block.matchAll(/<img /g)].length, 2, at);
            const takes = inside(block, /<details[^>]*>.*?<p [^>]*data-answer[^>]*>(.*?)<\/p>/s);
            const chance = n => engine.compareGroups(loser, winner, n, 1).probability;
            const need = Number(takes.match(/\d+/g).at(-1));
            assert.equal(takes, written(said.takes(weak, strong, need)), at);
            assert.equal(engine.outcome(chance(need)), 'left', at);
            assert.notEqual(engine.outcome(chance(need - 1)), 'left', at);
            const told = [answer, !draw && takes].filter(Boolean).join(code === 'ja' ? '' : ' ');
            assert.ok(descriptionOf(html).startsWith(told), at);
            const asked = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1].replaceAll('\u00A0', ' '));
            const { mainEntity: [question] } = (asked['@graph'] || asked).find((item) => item['@type'] === 'FAQPage');
            assert.deepEqual([question.name, question.acceptedAnswer.text], [written(said.question(first, second)), told], at);
        }
    }
});

test('the table and what speaks for each animal are what our data says', { skip }, async () => {
    const { ABROAD, FIGHTS, LENGTHS, known, pathOf, sentence, strengths } = await words;
    for (const fight of FIGHTS) {
        const { a, b, factors } = today(fight);
        for (const [code, said] of Object.entries(ABROAD)) {
            const at = pathOf(code, fight);
            const html = read(`${at.slice(1)}.html`);
            const rows = Object.fromEntries([...html.matchAll(/<th scope="row"[^>]*>(.*?)<\/th>\s*<td[^>]*>(.*?)<\/td>\s*<td[^>]*>(.*?)<\/td>/gs)].map(([, row, ...cells]) => [plain(row), cells.map(plain)]));
            const measured = [['weight', 'weight_kg'], ['length', 'length_cm'], ['speed', 'speed_mps']].filter(([, key]) => known(a, key) && known(b, key));
            const ratings = ['attack', 'defense', 'agility', 'stamina', 'intelligence', 'special'];
            assert.deepEqual(Object.keys(rows), [...measured.map(([row]) => row), ...ratings].map((row) => said.rows[row]), at);
            for (const key of ratings) assert.deepEqual(rows[said.rows[key]], [a, b].map((animal) => animal[key].toLocaleString(code)), `${at}: ${key}`);
            assert.deepEqual(rows[said.rows.weight].map((cell) => Number(cell.replace(/\D/g, ''))), [a.weight_kg, b.weight_kg], at);
            // A length says what it measures, so nobody compares a tail with no tail.
            assert.deepEqual((rows[said.rows.length] || []).map((cell) => cell.replace(/^[\d.,]+ (m|м) ?/, '')), rows[said.rows.length] ? [a, b].map(({ slug }) => said.measured[LENGTHS[slug]] || '') : [], at);
            const lists = [...html.match(/class="fq-why"(.*?)<\/section>/s)[1].matchAll(/<ul[^>]*>(.*?)<\/ul>/gs)].map(([, list]) => [...list.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map(([, reason]) => plain(reason)));
            assert.deepEqual(lists, [strengths(code, a, b, factors), strengths(code, b, a, factors)], at);
            for (const [reasons, me, other] of [[lists[0], a, b], [lists[1], b, a]]) {
                assert.ok(reasons.length > 0 && reasons.length <= 5, at);
                for (const key of ratings) if (said.because[key].some((reason) => reasons.includes(sentence(code, reason)))) assert.ok(me[key] > other[key], `${at}: ${me.name}, ${key}`);
            }
        }
    }
});

test('the pages know each other, fit into a search result, and their buttons keep the language', { skip }, async () => {
    const { ABROAD, FIGHTS, pathOf } = await words;
    const codes = Object.keys(ABROAD);
    const url = (at) => `https://animalbattlestats.com${at}`;
    const titles = new Set();
    for (const code of codes) {
        for (const fight of [undefined, ...FIGHTS]) {
            const at = pathOf(code, fight);
            const html = read(`${at.slice(1)}.html`);
            assert.ok(html.includes(`<html lang="${code}"`), at);
            assert.ok(html.includes(`<link rel="canonical" href="${url(at)}"`), at);
            const others = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => [lang, href]));
            assert.deepEqual(others, Object.fromEntries(codes.map((other) => [other, url(pathOf(other, fight))])), at);
            const [title, description] = [titleOf(html), descriptionOf(html)];
            assert.ok(title.length <= 60, `${at}: the title has ${title.length} letters`);
            assert.ok(description.length > 50 && description.length <= 160, `${at}: the description has ${description.length} letters`);
            assert.ok(!titles.has(title), `${at}: ${title} twice`);
            titles.add(title);
            const page = html.match(/<article class="fq".*?<\/article>/s)[0];
            assert.doesNotMatch(plain(`${title} ${description} ${page}`), /[—–]|\{\w+\}|undefined|NaN/, at);
            const links = [...page.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));
            assert.ok(links.includes(`/vs-chat?solo&go&lang=${code}`), at);
            for (const other of codes) assert.ok(links.includes(pathOf(other, fight)), `${at}: in ${other} too`);
            const near = fight ? FIGHTS.filter((other) => other !== fight && other.some((slug) => fight.includes(slug))) : FIGHTS;
            for (const other of near) assert.ok(links.includes(pathOf(code, other)), `${at}: ${other}`);
            if (fight) assert.ok(links.includes(pathOf(code)), `${at}: its front page`);
            else for (const game of [`/vs-chat?lang=${code}`, `/fight?lang=${code}`]) assert.ok(links.includes(game), `${at}: ${game}`);
            const daily = fs.existsSync(path.join(__dirname, '..', 'data', 'tongues', 'daily', `${code}.json`));
            assert.equal(links.includes(`/${code}/extreme-diff`), daily, `${at}: the fights of the day, once they speak the language`);
            assert.ok(!links.some((link) => /^\/(stats|tier-list|strongest-animals)\b/.test(link)), `${at}: stays out of the search test`);
        }
    }
});

test('people can find the pages', { skip }, async () => {
    const { ABROAD, FIGHTS, pathOf } = await words;
    const { fightOnGoogle } = await import('../astro/src/lib/google.mjs');
    for (const code of Object.keys(ABROAD)) {
        for (const fight of [undefined, ...FIGHTS]) {
            const at = pathOf(code, fight);
            assert.ok(read(!fight || fightOnGoogle(at) ? 'sitemap.xml' : 'sitemap-lists.xml').includes(`https://animalbattlestats.com${at}<`), at);
        }
        assert.ok(read('llms.txt').includes(`https://animalbattlestats.com${pathOf(code)})`), code);
    }
});
