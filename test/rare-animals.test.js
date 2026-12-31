'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { gzipSync } = require('node:zlib');
const { OPEN, TITLE } = require('../astro/src/lib/heard.mjs');
const { milesOf } = require('../astro/src/lib/rare-scale.mjs');
const worth = got => OPEN ? milesOf(got.looks) : got.points;
const words = require('../data/rare-animals.json');
const credits = require('../data/rare/credits.json');
const endangered = require('../data/rare/traits/endangered.json').names;
const dist = path.join(__dirname, '..', 'dist');
const built = { skip: !fs.existsSync(path.join(dist, 'index.html')) };
const html = (page) => fs.readFileSync(path.join(dist, page + '.html'), 'utf8');

let page, lists, letters, rules, rows, answers;
test.before(async () => {
    // Load the site's build-time modules even before the image variants are built.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        page = await import('../astro/src/lib/rare-animals.js');
        letters = await import('../astro/src/lib/letters.js');
        lists = await import('../astro/src/lib/rare-lists.mjs');
        rules = await import('../astro/src/lib/rare.mjs');
        answers = await import('../astro/src/lib/rare-answer.mjs');
        rows = await import('../scripts/rare-rows.mjs');
    } finally {
        hooks.deregister();
    }
});

function checkPhoto({ name, id, photo, credit }) {
    assert.equal(photo, '/images/rare/' + id + '.webp', name);
    assert.equal(credits[id]?.length, 3, name);
    assert.ok(credit.by && credit.license && credit.href.startsWith('https://'), name);
    for (const folder of ['', 's']) assert.ok(fs.existsSync(path.join(__dirname, '..', 'images/rare', folder, id + '.webp')), name);
}

test('48 different answers with exact names, photos, credits and the scores on their letter pages', () => {
    assert.equal(page.animals.length, 48);
    assert.equal(new Set(page.animals.map((one) => one.name)).size, 48);
    assert.equal(new Set(page.animals.map((one) => one.id)).size, 48);
    assert.equal(page.animals[0].name, 'Kowari');
    let last = 0;
    for (const animal of page.animals) {
        const { name, looks, id, points, says, hints } = animal;
        const entry = rows.animals.get(name);
        assert.equal(entry?.[0], name);
        assert.ok(rows.printable(entry), name);
        assert.ok(looks >= last && looks <= 12000, name);
        last = looks;
        const got = rows.judged(rules.ASKS[rules.flat(name)[0]][2], name);
        assert.deepEqual([got.is, got.name, got.looks, worth(got), got.photo], ['yes', name, looks, points, id], name);
        assert.ok(says && says.length <= 70, name);
        assert.doesNotMatch(says, /—/);
        assert.ok(hints && hints.split(', ').length <= 3, name);
        checkPhoto(animal);
    }
    assert.ok(endangered.includes('Tiger'));
    assert.ok(!endangered.includes('Oribi'));
    assert.equal(letters.animalOf('Lion').looks, 91102);
});

test('each population has a photo, a recent year and a source, smallest first', () => {
    assert.equal(page.left.length, 10);
    let last = 0;
    for (const animal of page.left) {
        checkPhoto(animal);
        const { left, name, sources, year } = animal;
        const n = Number(left.replaceAll(',', '').match(/\d+/)[0]);
        assert.ok(n > last, name);
        last = n;
        assert.ok(Number.isInteger(year) && year >= 2023, name);
        assert.ok(sources.length && sources.every(([title, url]) => title && new URL(url).protocol === 'https:'), name);
    }
});

test('the 26 letters and 12 questions use the five answers under each list heading', () => {
    assert.equal(page.letters.length, 26);
    assert.equal(page.questions.length, 12);
    const check = (row, list) => {
        assert.equal(row.names.length, 5, row.href);
        assert.deepEqual(row.names, letters.bestOf(list).slice(0, 5), row.href);
    };
    for (const row of page.letters) check(row, letters.letterPage(row.label.toLowerCase()));
    for (const [index, id] of words.questions.ids.entries()) {
        const list = lists.LISTS.find((one) => one.id === id);
        assert.ok(list, id);
        assert.equal(page.questions[index].href, list.path);
        check(page.questions[index], lists.examples(id, letters.listPage(list)));
    }
});

test('the open question takes known animals and compares strictly by look-ups, including ties', () => {
    const judge = (typed) => answers.anyAnimal(typed, rules.bookOf(...rules.filesFor(typed).map((start) => {
        const file = path.join(rows.data, 'rare/names', start + '.json');
        return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] };
    })));
    for (const [typed, result] of Object.entries({
        numbat: 'yes', mustang: 'yes', lion: 'yes', numbatt: 'yes', jirafe: 'yes', hippopotomus: 'yes', 'pelican bird': 'yes',
        table: 'unknown', house: 'unknown', banana: 'unknown', 'football team': 'unknown', pig: 'pig', human: 'human'
    })) {
        assert.equal(judge(typed).is, result, typed);
    }
    for (const { name, points, looks } of page.animals) {
        const got = judge(name);
        assert.deepEqual([got.name, worth(got), got.looks], [name, points, looks], name);
    }
    const line = (n) => answers.comparison(n, page.compare);
    assert.equal(line(849), 'Rarer than all 48 here.');
    assert.equal(line(850), 'Rarer than 47 of the 48 here.');
    assert.equal(line(3000), 'Rarer than 31 of the 48 here.');
    assert.equal(line(page.animals.at(-1).looks), 'Rarer than 0 of the 48 here.');
    assert.equal(line(91102), 'All 48 here are rarer.');
});

test('built Rare animals has one play button, visible answers in schema order, links and credits', built, () => {
    const body = html('rare-animals');
    assert.ok(body.includes((OPEN ? 'miles' : 'points') + ' the animal gives you in our game <a href="/rare-spawn">' + TITLE + '</a>. It doesn’t mean nearly gone.'));
    assert.ok(gzipSync(body).length < 70 * 1024);
    assert.equal((body.match(/data-letter-play/g) || []).length, 1);
    assert.match(body, /850 look-ups in a month\. The lion had 91,102\./);
    assert.match(body, /href="\/rare-animals">Rare animals<\/a>\s*<a href="\/animals-a-to-z"/);
    const graph = JSON.parse(body.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1])['@graph'];
    const find = (type) => graph.find((entry) => entry['@type'] === type);
    const items = find('CollectionPage').mainEntity;
    assert.equal(items['@type'], 'ItemList');
    assert.deepEqual(items.itemListElement.map(({ name }) => name), page.animals.map(({ name }) => name));
    assert.deepEqual(find('BreadcrumbList').itemListElement.map(({ name }) => name), ['Home', 'Animals A to Z', 'Rare animals']);
    assert.equal(find('FAQPage').mainEntity.length, words.faq.length);
    let position = -1;
    for (const { id, href, credit } of [...page.animals, ...page.left]) {
        const photo = body.indexOf('/' + id + '.webp');
        assert.ok(photo > position, id);
        position = photo;
        if (href) assert.ok(body.includes('href="' + href + '"'), href);
        assert.equal(body.split(credit.href).length, 2, id);
    }
    for (const list of lists.LISTS) assert.ok(body.includes('href="' + list.path + '"'), list.path);
    for (const path of ['animals-a-to-z', 'baby-animal-names', 'animals-that-start-with-n', 'animals-with-stripes', 'games-like-krillion/animals', 'games-like-krillion/unlimited', 'compare/siberian-tiger-vs-african-lion', 'rare-spawn', 'rare-spawn/unlimited']) {
        const main = html(path).split('<main')[1].split('</main>')[0];
        assert.equal(main.split('href="/rare-animals"').length - 1, path.startsWith('rare-spawn') ? 2 : 1, path);
    }
    assert.ok(!html('de/rare-spawn').includes(words.resultLink.replace('{count}', 48)));
});
