'use strict';

const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { registerHooks } = require('node:module');
const { FIRST, rounds, score, bucket, comparison, post, greeting, tooBrave } = require('../astro/src/lib/ja-beat.mjs');
const { LISTS } = require('../astro/src/lib/beat.mjs');
const { NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { names } = require('../data/tongues/ja.json');
const { animals: credits } = require('../data/image-credits.json');
const read = file => fs.readFileSync(file, 'utf8');
const path = '/ja/could-you-beat-it';
const out = process.env.JA_BEAT_DIST || 'dist';
let pool, first, winsAgainst, beatAnimal, getAnimal;

before(async () => {
    const hooks = registerHooks({
        resolve(name, context, next) {
            // Before image generation, sizes.figure still expects variant filenames.
            // Use a test width for that lookup only. Check the real master on disk below.
            if (name.endsWith('.cache/image-variants/manifest.json') && !fs.existsSync('.cache/image-variants/manifest.json')) {
                const source = 'export default new Proxy({}, { get: (_, s) => ({ width: 512, height: 512, variants: [{ src: "/images/animals/v/" + s + "-0123456789-512.webp", width: 512 }] }) })';
                return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
            }
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        ({ getAnimal } = await import('../astro/src/lib/catalog.js'));
        ({ winsAgainst, beatAnimal } = await import('../astro/src/lib/beat-animals.js'));
        pool = (await import('../astro/src/lib/ja-beat-pool.js')).beatPool();
        first = rounds(pool).next().value;
    } finally { hooks.deregister(); }
});

test('Japanese animals use the English numbers, dimensions, poll and credited photos', () => {
    const banned = new Set([...NEVER_OURS, 'house-cat', 'maine-coon', 'german-shepherd', 'american-pit-bull-terrier',
        'rottweiler', 'belgian-malinois', 'tibetan-mastiff', 'dingo', 'african-wild-dog', 'kangal',
        'king-cobra', 'rattlesnake', 'monitor-lizard', 'komodo-dragon', 'tasmanian-devil']);
    assert.ok(pool.length >= 72 && pool.length % 12 === 0);
    for (const a of pool) {
        const s = a.s;
        assert.ok(LISTS.flat().includes(s) && !banned.has(s), s);
        assert.equal(names[s].name, a.n);
        assert.match(a.n, /[ァ-ヺ一-龯]/);
        const original = beatAnimal(s);
        assert.equal(a.wins, winsAgainst(s));
        assert.deepEqual([a.w, a.h, a.left], [original.w, original.h, original.left]);
        assert.equal(a.kg, getAnimal(s).weight_kg);
        const img = getAnimal(s).img;
        assert.ok(credits[s] && fs.existsSync('.' + img.master), s);
        assert.equal(a.i, img.thumb);
        assert.ok(img.variants.some(v => v.src === a.m));
        if (fs.existsSync('dist/sitemap.xml')) for (const photo of [a.i, a.m]) assert.ok(fs.existsSync('dist' + photo), photo);
    }
});

test('twelve openers and full shuffled laps, no repeats even between consecutive hands', () => {
    const deck = rounds(pool);
    assert.deepEqual(FIRST, ['goose', 'raccoon', 'koala', 'capybara', 'red-panda', 'kangaroo', 'chimpanzee', 'gray-wolf', 'giant-panda', 'gorilla', 'grizzly-bear', 'african-elephant']);
    assert.deepEqual(first.map(a => a.s), FIRST);
    assert.equal(new Set(FIRST.map(greeting)).size, 12);
    let previous = [];
    for (let lap = 0; lap < 30; lap++) {
        const seen = [];
        while (seen.length < pool.length) {
            const hand = deck.next().value;
            assert.equal(hand.length, 12);
            assert.ok(!hand.some(a => previous.includes(a)));
            const easy = hand.filter(a => a.wins > 50).length;
            assert.ok(easy >= 3 && easy <= 6);
            if (lap || seen.length) assert.deepEqual(hand, [...hand].sort((a, b) => b.wins - a.wins));
            assert.equal(hand.at(-1).wins, 0);
            seen.push(...hand.map(a => a.s));
            previous = hand;
        }
        assert.deepEqual(seen.sort(), pool.map(a => a.s).sort());
    }
});

const answers = yes => first.map(animal => ({ animal, yes: yes(animal) }));
test('only a majority against the person counts, including all and none, with seven verdicts', () => {
    const hard = first.filter(a => a.wins < 50);
    const stamps = new Set();
    for (let n = 0; n <= hard.length; n++) {
        const results = answers(a => a.wins > 50 || hard.slice(0, n).includes(a));
        const result = score(results);
        assert.equal(result.over, n);
        assert.equal(result.hard, hard.length);
        assert.equal(result.percent, Math.round(100 * n / hard.length));
        assert.equal(results.filter(tooBrave).length, n);
        stamps.add(result.stamp);
    }
    assert.equal(stamps.size, 7);
    assert.equal(score(answers(() => false)).percent, 0);
    assert.equal(score(answers(() => true)).percent, 100);
    assert.equal(score([{ animal: { wins: 50 }, yes: true }]).hard, 0);
});

test('count only higher tens across days from round 50 on, never starts or finishes', () => {
    assert.deepEqual([0, 9, 10, 44, 99, 100].map(bucket), [0, 0, 10, 40, 90, 100]);
    const days = { a: { ja_beat_p0: 32, ja_beat_p40: 11, ja_beat_finish: 90, ja_beat_p45: 100 }, b: { ja_beat_p100: 6 } };
    assert.equal(comparison({}, 0), null);
    assert.equal(comparison(days, 44), null);
    days.b.ja_beat_p40 = 1;
    assert.equal(comparison(days, 44), 12);
    assert.equal(comparison(days, 100), 0);
    assert.equal(comparison(days, 0), 36);
    assert.throws(() => comparison({ a: { ja_beat_p0: -1 } }, 0));
});

test('the page has everybody’s rounds with it and asks our server for nothing', () => {
    const { days } = require('../data/ja-beat.json');
    const counts = Array.from({ length: 11 }, (_, i) => days.all['ja_beat_p' + i * 10]);
    assert.ok(counts.every(n => Number.isSafeInteger(n) && n >= 0) && Object.keys(days.all).length === 11);
    assert.ok(counts.reduce((a, b) => a + b) >= 1000);
    const above = Array.from({ length: 101 }, (_, percent) => comparison(days, percent));
    assert.ok(above.every((n, i) => n >= 0 && n < 100 && (!i || n <= above[i - 1])));
    assert.equal(above[100], 0);
    assert.doesNotMatch(read('astro/src/scripts/ja-beat.js'), /fetch\(|\/api\//);
});

test('X totals belong only to the named picks and fit with the three longest names and two links', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost' + path);
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    assert.match(post(answers(() => false)), /過信度0%\n全員に「無理」と答えました。$/);
    assert.match(post(answers(a => a.s === 'goose')), /過信度0%\n素手で勝てる気がした動物：ガチョウだけ。\n100回ずつ戦った結果：97勝3敗$/);
    const longest = [...pool].sort((a, b) => b.n.length - a.n.length).slice(0, 3);
    const two = answers(a => a.s === 'goose');
    assert.equal(post(two, 46), post(two).replace('過信度0%\n', '過信度0%\n自分より過信している人は、100人中46人。\n'));
    for (const nobody of [0, null, undefined]) assert.equal(post(two, nobody), post(two));
    for (const picks of [longest, first, first.slice(0, 8), ...pool.map(a => [a])]) {
        const played = picks.map(animal => ({ animal, yes: true }));
        const words = post(played);
        const long = [...post(played, 99)].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
        assert.ok(long + 48 < 280);
        const top = [...picks].sort((a, b) => a.wins - b.wins || b.kg - a.kg).slice(0, 3);
        const wins = top.reduce((sum, a) => sum + winsAgainst(a.s), 0);
        assert.equal(words.split('\n')[1], '素手で勝てる気がした動物：' + top.map(a => a.n).join('、') + (top.length === 1 ? 'だけ。' : ''));
        assert.equal(words.split('\n')[2], '100回ずつ戦った結果：' + wins + '勝' + (100 * top.length - wins) + '敗');
        for (const film of ['', 'https://x.com/example/status/123']) {
            const params = new URL(intentFor('beat', words, film)).searchParams;
            assert.equal(params.get('url'), film || 'https://animalbattlestats.com' + path);
            assert.ok(params.get('text').startsWith(words + '\n'));
            const weight = [...words].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
            assert.ok(weight + (film ? 48 : 24) < 280);
        }
    }
});

test('both artwork sizes, the Google hold and the sitemap exclusion are in source', async () => {
    for (const [file, w, h] of [['preview-ja.jpg', 1200, 630], ['tile.webp', 640, 336]]) {
        const { width, height } = await require('sharp')('images/ja-beat/' + file).metadata();
        assert.deepEqual([width, height], [w, h]);
    }
    const source = read('astro/src/components/CouldYouBeatIt.astro');
    assert.match(source, /lang = 'ja'/);
    assert.match(source, /lang=\{lang\} google=\{false\}/);
    assert.match(source, /data-arrival=\{lang \+ '_beat'\}/);
    assert.match(read('scripts/generate-sitemap.mjs'), /could-you-beat-it.*continue;/);
    assert.ok(!read('data/page-updates.json').includes(path));
});

test('built Japanese page, no English controls or alternate search links', { skip: !process.env.JA_BEAT_DIST && !fs.existsSync('dist/sitemap.xml') }, () => {
    const html = read(out + path + '.html');
    assert.match(html, /<html lang="ja"/);
    assert.deepEqual(html.match(/data-arrival="[^"]*"/g), ['data-arrival="ja_beat"']);
    assert.match(html, /<title>勝てる気がする。<\/title>/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /<meta property="og:image" content="[^"]+\/ja-beat\/preview-ja.jpg/);
    assert.doesNotMatch(html, /hreflang=/);
    const body = html.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    assert.match(body, /新しいゲームはXでお知らせ/);
    for (const text of [body.replace(/<[^>]*>/g, ''), ...Array.from(body.matchAll(/(?:aria-label|alt|placeholder)="([^"]*)"/g), m => m[1])]) {
        assert.doesNotMatch(text.replace(/EXTREME DIFF|HP|kg|Animal Battle Stats|新しいゲームはXでお知らせ/g, ''), /[a-z]/i);
    }
    assert.match(body, /素手で、勝てる？/);
    assert.match(body, /ガチョウ/);
    if (!process.env.JA_BEAT_DIST) {
        for (const file of [...fs.readdirSync(out).filter(name => /^sitemap.*\.xml$/.test(name)), 'llms.txt']) assert.ok(!read(out + '/' + file).includes(path));
        for (const file of ['preview-ja.jpg', 'tile.webp']) assert.ok(fs.existsSync(out + '/images/ja-beat/' + file));
    }
});

test('the first hand counts as twelve bits, the goose first, and every other hand not at all', async () => {
    const { FIRST, handOf, trustIn } = await import('../astro/src/lib/ja-beat.mjs');
    const hand = (...yes) => FIRST.map((s) => ({ animal: { s }, yes: yes.includes(s) }));
    assert.equal(handOf(hand()), '000');
    assert.equal(handOf(hand('goose')), '800');
    assert.equal(handOf(hand('african-elephant')), '001');
    assert.equal(handOf(hand(...FIRST)), 'fff');
    assert.equal(handOf(hand('goose').slice(1)), '');
    assert.equal(handOf([...hand()].reverse()), '');
    for (const s of FIRST) assert.deepEqual(Object.entries(trustIn({ [handOf(hand(s))]: 7 }).yes).filter(([, n]) => n), [[s, 100]]);
    assert.deepEqual(trustIn({ '800': 30, '001': 10, '000': 60 }).people, 100);
    assert.equal(trustIn({ '800': 30, '001': 10, '000': 60 }).yes.goose, 30);
    for (const broken of [{ b7: 1 }, { b7c: -1 }, { b7c: 1.5 }, { xyz: 1 }]) assert.throws(() => trustIn(broken));
});
