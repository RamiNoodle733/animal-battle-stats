'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { shardAnimals, client, languages } = require('../scripts/more-animals/cloud-common.mjs');
const { sentences, facts, collectFacts } = require('../scripts/more-animals/cloud-facts.mjs');
const { licenseAddress, allowedSubject, candidate, collectPhotos } = require('../scripts/more-animals/cloud-photos.mjs');

const root = path.join(__dirname, '..');
const sample = path.join(root, '.cache/more-animals-sample');
const roster = require('../scripts/more-animals/list.json');

test('13 one-based shards cover all 650 distinct slugs exactly once in list order', () => {
    const parts = Array.from({ length: 13 }, (_, i) => shardAnimals(i + 1));
    assert.ok(parts.every(part => part.length === 50));
    assert.deepEqual(parts.flat(), roster);
    assert.equal(new Set(parts.flat().map(a => a.slug)).size, 650);
    for (const bad of [0, 1.5, 14, NaN]) assert.throws(() => shardAnimals(bad));
});

test('the only triggers are three exact push branches, with read-only, bounded jobs and durable uploads', () => {
    const yaml = fs.readFileSync(path.join(root, '.github/workflows/more-animals.yml'), 'utf8').replaceAll('\r', '');
    assert.equal(yaml.match(/^on:.*(?:\n .*)*/m)[0], [
        'on:', '  push:', '    branches:', ...['facts', 'photos', 'final'].map(s => '      - claude/more-animals-run-' + s)
    ].join('\n'));
    assert.equal(yaml.match(/^on:/gm).length, 1);
    assert.match(yaml, /^permissions:\n  contents: read\n\njobs:/m);
    assert.doesNotMatch(yaml, /: write|secrets\.|workflow_dispatch|pull_request|deploy/i);
    assert.match(yaml, /timeout-minutes: 50/);
    assert.match(yaml, /max-parallel: 5/);
    assert.deepEqual(JSON.parse(yaml.match(/shard: (\[.+\])/)[1]), Array.from({ length: 13 }, (_, i) => i + 1));
    assert.match(yaml, /actions\/upload-artifact@v4\n +if: always\(\)[\s\S]+retention-days: 30/);
});

test('measurements preserve headings, decimal ranges, initials, units and sentence boundaries', () => {
    const text = 'A. ocellaris is 11 cm long. There are 21 species.\n== Size ==\nThe bill is 4.4 to 6.1 cm (1.7–2.4 in). It swims at 8 km/h. It is red.\n' +
        '=== Breeding ===\nThe litter size ranges from two to seven. It lives 15 years. It was first seen 80 years ago. Its bite is 300 N.';
    assert.deepEqual(sentences(text).map(s => [s.heading, s.text]), [
        ['Lead', 'A. ocellaris is 11 cm long.'], ['Size', 'The bill is 4.4 to 6.1 cm (1.7–2.4 in).'],
        ['Size', 'It swims at 8 km/h.'], ['Breeding', 'The litter size ranges from two to seven.'],
        ['Breeding', 'It lives 15 years.'], ['Breeding', 'Its bite is 300 N.']
    ]);
    assert.equal(sentences('It weighs 50 kg. '.repeat(55)).length, 40);
    assert.deepEqual(sentences('The harvest was 7,000 tonnes. The plane flew at an altitude of 6,400 m.'), []);
    assert.deepEqual(sentences('It weighs 14 kg (30 lb).The next part is unrelated.'), [
        { heading: 'Lead', text: 'It weighs 14 kg (30 lb).' }
    ]);
});

test('species and everyday articles share one cap, no article is recoverable', async () => {
    const animal = roster[1];
    const row = await collectFacts(animal, async url => {
        const title = new URL(url).searchParams.get('titles');
        const duck = title === 'Duck';
        return { query: { pages: [{ title: duck ? 'Duck' : 'Mallard', pageid: duck ? 2 : 1,
            extract: 'It weighs 2 kg. '.repeat(25), revisions: [{ revid: 123 }] }] } };
    });
    assert.deepEqual(row.articles.map(p => [p.title, p.sentences.length]), [['Mallard', 25], ['Duck', 15]]);
    assert.match(row.articles[0].permalink, /oldid=123/);
    const missing = await collectFacts(animal, async () => ({ query: { pages: [{ missing: true }] } }));
    assert.deepEqual(missing.articles, []);
});

test('sex qualifiers, original units and requested languages survive extraction', () => {
    const claim = { mainsnak: { datavalue: { value: { amount: '+1.25', unit: 'http://www.wikidata.org/entity/Q11570' } } },
        qualifiers: { P21: [{ datavalue: { value: { id: 'Q6581072' } } }] } };
    const data = facts({ claims: { P2067: [claim, { ...claim, rank: 'deprecated' }] } });
    assert.equal(data.measurements.length, 1);
    assert.deepEqual(data.measurements[0].sex, ['female']);
    assert.equal(data.measurements[0].unitLabel, 'kg');
    assert.equal(data.measurements[0].amount, '+1.25');
    assert.deepEqual(Object.keys(data.aliases), languages);
    assert.equal(languages.length, 14);
});

test('licenses must match both the terms and the Commons address', () => {
    for (const good of ['CC0', 'Public domain', 'CC BY 4.0', 'CC BY-SA 2.5', 'CC BY-SA 3.0 de']) {
        assert.match(licenseAddress(good), /^https:\/\/creativecommons\.org\//);
    }
    for (const bad of ['CC BY-NC 4.0', 'CC BY-ND 3.0', 'No restrictions', 'GFDL', 'CC BY-SA 4.0 or fair use']) {
        assert.equal(licenseAddress(bad), null);
    }
    assert.equal(licenseAddress('CC BY 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/'), null);
    assert.equal(licenseAddress('CC BY 4.0', '', 'No derivatives'), null);
    assert.ok(licenseAddress('CC BY-SA 3.0 de', 'http://creativecommons.org/licenses/by-sa/3.0/de/deed.en'));
});

test('subject exclusions apply to filename, category and description, with size and MIME gates', () => {
    const url = 'https://upload.wikimedia.org/wikipedia/commons/a/a2/example.jpg';
    const info = { url, thumburl: url, width: 1200, height: 900, mime: 'image/jpeg',
        extmetadata: { Artist: { value: 'Example' }, LicenseShortName: { value: 'CC0' } } };
    const page = { title: 'File:Female_mallard.jpg', imageinfo: [info] };
    assert.ok(candidate(page, 'article'));
    for (const text of ['toy', 'Maps', 'museum', 'skeleton', 'stuffed', 'taxidermy', 'skulls', 'statue', 'drawings',
        'postage stamps', 'fried fish', 'eggs', 'people', 'men', 'women', 'child', 'human hand', 'portrait', 'fisherman']) {
        assert.equal(allowedSubject('File:Animal_' + text + '.jpg'), false, text);
        for (const key of ['Categories', 'ImageDescription']) {
            info.extmetadata[key] = { value: text };
            assert.equal(candidate(page, 'search'), null, text);
            delete info.extmetadata[key];
        }
    }
    for (const bad of [{ width: 1199 }, { mime: 'image/svg+xml' }, { thumburl: undefined }, { extmetadata: {} }]) {
        assert.equal(candidate({ ...page, imageinfo: [{ ...info, ...bad }] }, 'article'), null);
    }
});

test('three serial attempts respect Retry-After, API busy and connection failures', async () => {
    const waits = [];
    let calls = 0;
    const get = client(async (url, options) => {
        assert.match(options.headers['User-Agent'], /^AnimalBattleStatsAssetReview/);
        calls++;
        if (calls === 1) return new Response('', { status: 429, headers: { 'Retry-After': '8' } });
        if (calls === 2) return Response.json({ error: { code: 'cirrussearch-too-busy-error' } });
        return Response.json({ ok: true });
    }, async n => waits.push(n));
    assert.ok((await get('sample')).ok);
    assert.equal(calls, 3);
    assert.ok(waits[1] >= 7900 && waits[2] >= 3900);
    calls = 0;
    const broken = client(async () => { calls++; throw Error(); }, async () => {});
    await assert.rejects(broken('sample'), /connection/);
    assert.equal(calls, 3);
});

test('five real offline responses resolve species, record busy searches and produce credited thumbnails',
    { skip: !fs.existsSync(sample) }, async t => {
        const out = fs.mkdtempSync(path.join(root, '.cache/more-animals-test-'));
        t.after(() => fs.rmSync(out, { recursive: true, force: true }));
        const samples = { duck: 'mallard', cow: 'cattle', mole: 'european-mole', clownfish: 'common-clownfish',
            'chinook-salmon': 'chinook-salmon' };
        for (const [slug, file] of Object.entries(samples)) {
            const animal = roster.find(a => a.slug === slug);
            const read = kind => JSON.parse(fs.readFileSync(path.join(sample, file + '.' + kind + '.json'), 'utf8'));
            const category = read('category').query.pages;
            const get = async (url, binary) => {
                const { hostname, searchParams: params } = new URL(url);
                if (binary) {
                    const i = category.findIndex(p => p.imageinfo[0].thumburl === url);
                    if (i < 0 || i >= 5) throw Error('thumbnail not in fixture');
                    return fs.readFileSync(path.join(sample, 'thumbs', file + '-' + i + '.jpg'));
                }
                if (hostname === 'en.wikipedia.org') return read('article');
                if (hostname === 'www.wikidata.org') return read('item');
                if (params.get('generator') === 'categorymembers') return read('category');
                if (params.get('generator') === 'search') {
                    const data = read('search');
                    if (data.error) throw Error(data.error.code);
                    return data;
                }
                return { query: { pages: [] } };
            };
            const row = await collectFacts(animal, get);
            assert.equal(row.articles.length, 1);
            assert.ok(row.articles[0].sentences.length && row.articles[0].revision);
            assert.equal(row.items[0].id, row.articles[0].item);
            if (slug === 'duck') assert.equal(row.items[0].measurements[0].measure, 'wingspan');
            if (slug === 'chinook-salmon') {
                assert.deepEqual(row.items[0].measurements.map(m => m.unitLabel), ['kg', 'cm', 'cm', 'year']);
                assert.equal(candidate(category[5], 'category'), null);
            }
            const photos = await collectPhotos(animal, get, out);
            assert.ok(photos.candidates.length <= 14);
            if (read('search').error) assert.ok(photos.errors.some(e => e.source === 'search'));
            for (const p of photos.candidates) {
                assert.ok(p.author && p.licenseUrl && p.pageUrl);
                assert.equal((await sharp(path.join(out, p.thumbnail)).metadata()).width, 640);
            }
            if (slug === 'mole') assert.ok(photos.candidates.length);
        }
    });
