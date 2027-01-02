'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { registerHooks } = require('node:module');
const { FIRST, LIMIT, digits, rounds, score, post } = require('../astro/src/lib/ja-men.mjs');
const { NEVER_OURS, healthLeft, pointsFor, gradeFor } = require('../astro/src/lib/extreme-diff.mjs');
const { names } = require('../data/tongues/ja.json');
const { animals: credits } = require('../data/image-credits.json');
const read = file => fs.readFileSync(file, 'utf8');
const path = '/ja/how-many-men';
const built = fs.existsSync('dist/sitemap.xml');
let pool, getAnimal, menToWin, humanPercent, sea;

before(async () => {
    // Run Astro's real catalogue under Node even before the optional image sizes have been made.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json') && !fs.existsSync('.cache/image-variants/manifest.json')) {
                return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            }
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        ({ getAnimal } = await import('../astro/src/lib/catalog.js'));
        ({ menToWin, humanPercent } = await import('../astro/src/lib/human.js'));
        sea = (await import('../astro/src/lib/random-animals.js')).KINDS.find(k => k.key === 'sea');
        pool = (await import('../astro/src/lib/ja-men-pool.js')).menPool();
    } finally { hooks.deregister(); }
});

test('only named and credited opponents, with a winnable fight on land', () => {
    assert.ok(pool.length >= 30);
    for (const { s, n, need, m, i } of pool) {
        const animal = getAnimal(s);
        assert.ok(!NEVER_OURS.includes(s) && !sea.holds(animal), s);
        assert.doesNotMatch(s, /dog|shepherd|terrier|rottweiler|wolf|walrus|orca|saltwater|shark/);
        assert.equal(names[s].name, n);
        assert.match(n, /[ァ-ヺ]/);
        assert.ok(m && i && credits[s] && fs.existsSync('.' + (animal.img.master || animal.img.src)), s);
        assert.ok(need > 1 && need <= LIMIT);
    }
});

test('the English minimum always scores 100, one fewer loses, and every change in percent matches the model', () => {
    for (const a of pool) {
        const model = getAnimal(a.s);
        assert.equal(a.need, menToWin(model), a.s);
        assert.equal(score(a, a.need).points, 100, a.s);
        assert.equal(score(a, a.need - 1).end, 'loss', a.s);
        for (const pick of new Set([1, a.need, a.need - 1, LIMIT, ...a.starts.flatMap(n => [Math.max(1, n - 1), n])])) {
            const percent = humanPercent(model, pick);
            const hp = healthLeft(pick >= a.need ? percent : 100 - percent);
            const points = pick < a.need ? 0 : pick === a.need ? 100 : pointsFor(hp);
            const result = score(a, pick);
            assert.deepEqual([result.percent, result.hp, result.points, result.grade],
                [percent, hp, points, pick >= a.need ? gradeFor(hp) : 'loss'], a.s + ' ' + pick);
        }
    }
});

test('fixed opener, then a full shuffle without replacements, small first and huge last', () => {
    const deck = rounds(pool);
    const all = pool.map(a => a.s).sort();
    for (let lap = 0; lap < 30; lap++) {
        const used = [];
        while (used.length < pool.length) {
            const hand = deck.next().value;
            assert.equal(hand.length, 5);
            if (!lap && !used.length) {
                assert.deepEqual(hand.map(a => a.s), ['gorilla', 'african-lion', 'kangaroo', 'hippopotamus', 'african-elephant']);
            } else {
                assert.ok(hand[0].need < 20);
                assert.ok(hand[4].need >= 300);
                assert.equal(hand[4].need, Math.max(...hand.map(a => a.need)));
            }
            used.push(...hand.map(a => a.s));
        }
        assert.deepEqual(used.sort(), all);
    }
});

test('numeric entry handles a Japanese keyboard, pastes and invalid amounts', () => {
    assert.equal(digits('１００'), '100');
    assert.equal(digits('０1,２3４人'), '1234');
    assert.equal(digits('〇０0０'), '');
    assert.equal(digits('9999999'), '999999');
});

test('X gets the largest relative miss and never the answer, even with a perfect game or a quoted film', async t => {
    global.document = { addEventListener() {} };
    global.location = { hostname: 'localhost', pathname: path };
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    const perfect = FIRST.map(s => pool.find(a => a.s === s)).map(a => score(a, a.need));
    assert.equal(post(perfect), '何人必要？ 500点（500点満点）\n🟩🟩🟩🟩🟩\n5回とも、ぴったりでした。');
    const url = 'https://animalbattlestats.com' + path;
    for (const animal of pool) for (const pick of [1, LIMIT]) {
        const words = post([...perfect.slice(1), score(animal, pick)]);
        assert.equal(words.split('\n')[2], animal.n + (pick === 1 ? 'に1人で行きました。' : 'に999,999人呼びました。'));
        for (const quote of ['', 'https://x.com/example/status/123']) {
            const params = new URL(intentFor('men', words, quote)).searchParams;
            assert.equal(params.get('url'), quote || url);
            assert.equal(params.get('text'), words + '\n' + (quote ? url.slice(8) + '\n' : ''));
            const weight = [...words].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
            assert.ok(weight + (quote ? 48 : 24) < 280);
        }
    }
    assert.match(post([score(perfect[2].animal, 500), score(perfect[4].animal, 300)]), /カンガルーに500人呼びました。$/);
});

for (const [game, route] of [['ja_men', path], ['ja_ton', '/ja/one-ton']]) test(game + ' outside entries count once per day, and the server takes only the named counters', async () => {
    const sent = [];
    const storage = () => {
        const entries = new Map();
        return { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
    };
    const localStorage = storage();
    const counters = require('../astro/src/lib/counted.mjs');
    const script = read('astro/src/scripts/analytics.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const open = referrer => require('node:vm').runInNewContext(script, {
        ...counters, URL, URLSearchParams, localStorage, sessionStorage: storage(),
        document: { referrer, querySelector: selector => selector === '[data-arrival]' ? { dataset: { arrival: game } } : null, addEventListener() {} },
        location: { hostname: 'animalbattlestats.com', pathname: route, search: '', hash: '' },
        window: {}, navigator: { sendBeacon: (_, name) => sent.push(name) }
    });
    open('https://animalbattlestats.com/ja/rare-spawn');
    assert.deepEqual(sent, []);
    open('https://x.com/');
    open('');
    assert.deepEqual(sent, ['came_' + game]);
    const { tally } = await import('../edge/tally.mjs');
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: () => new Response() }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    for (const name of ['came_' + game, game + '_start', game + '_finish', 'share']) {
        assert.equal(counters.countedAs(name, { tongue: 'ja' }), name);
        assert.equal((await send(name)).status, 204);
    }
    assert.equal((await send('came_' + game + '_play')).status, 400);
});

test('as many people stand there as were typed, nobody outside the picture, and a huge number is a denser crowd', async () => {
    const { crowd, standing } = await import('../astro/src/lib/ja-men-crowd.mjs');
    assert.equal(standing(1), 1);
    for (const [n, men] of [[2, 2], [6, 6], [12, 12], [64, 64], [100, 100], [125, 150], [1709, 220], [999999, 220]]) {
        const svg = crowd(n);
        assert.equal(standing(n), men);
        assert.equal(svg.split('<use ').length - 1, men, String(n));
        const [width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).slice(1).map(Number);
        for (const [, x, y, size] of svg.matchAll(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)/g)) assert.ok(x >= 0 && y >= 0 && +x + 200 * size <= width + .1 && +y + 480 * size <= height + .1, n + ': ' + [x, y, size]);
    }
});

test('Japanese preview and Google hold are present at source', async () => {
    const { width, height } = await require('sharp')('images/men/preview-ja.jpg').metadata();
    assert.deepEqual([width, height], [1200, 630]);
    assert.match(read('astro/src/components/HowManyMen.astro'), /lang="ja" google=\{false\}/);
    assert.ok(!read('data/page-updates.json').includes(path));
});

test('the built page speaks only Japanese and stays out of both IndexNow sitemaps and search links', { skip: !built }, () => {
    for (const file of ['dist/sitemap.xml', 'dist/sitemap-lists.xml', 'dist/llms.txt']) assert.ok(!read(file).includes(path));
    const html = read('dist' + path + '.html');
    assert.match(html, /<html lang="ja"/);
    assert.match(html, /<title>何人必要？<\/title>/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /<meta property="og:image" content="[^"]+\/men\/preview-ja.jpg/);
    assert.ok(fs.existsSync('dist/images/men/preview-ja.jpg'));
    assert.doesNotMatch(html, /hreflang=/);
    const body = html.split('<body')[1].replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/^[^>]*>|<[^>]*>/g, '');
    assert.match(html, /href="\/ja\/most-mid"/);
    assert.match(body, /ゴリラに勝つには、人間が何人必要？/);
    assert.doesNotMatch(body.replace(/HP|kg|Animal Battle Stats|(?:EXTREME|HIGH|MID|LOW|NO) DIFF|COOKED/g, ''), /[a-z]/i);
});
