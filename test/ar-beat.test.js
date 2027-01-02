'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { registerHooks } = require('node:module');
const { FIRST, beatGame, rounds, comparisonSource, comparison, fill } = require('../astro/src/lib/ja-beat.mjs');
const copy = require('../data/tongues/small/ar-beat.json');
const japan = require('../data/ja-beat.json');
const { greeting, score, post } = beatGame(copy);
const path = '/ar/could-you-beat-it';
let pool, original;

before(async () => {
    // As in the Japanese test, use a placeholder size only before photo variants are generated.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json') && !fs.existsSync('.cache/image-variants/manifest.json')) {
                const source = 'export default new Proxy({}, { get: (_, s) => ({ width: 512, height: 512, variants: [{ src: "/images/animals/v/" + s + "-0123456789-512.webp", width: 512 }] }) })';
                return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
            }
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        const { beatPool } = await import('../astro/src/lib/ja-beat-pool.js');
        original = beatPool();
        pool = beatPool(copy);
    } finally { hooks.deregister(); }
});

function arabic(line) {
    assert.ok(line.trim());
    assert.doesNotMatch(line.replaceAll('X', ''), /[{}]|\p{Script=Latin}|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|[٠-٩۰-۹]/u);
}

test('every Arabic line fills completely and uses Western digits, including the two comparison templates', () => {
    const values = { hard: 9, over: 4, n: 360, percent: 43, wins: 45, losses: 55, name: copy.names.goose, names: Object.values(copy.names).slice(0, 3).join(copy.share.separator) };
    function check(item) {
        if (typeof item === 'string') arabic(fill(item, values));
        else if (typeof item === 'object') Object.values(item).forEach(check);
    }
    const { leave_out, ...lines } = copy;
    check(lines);
    assert.equal(leave_out.length, 12);
    assert.deepEqual(Object.keys(copy.greetings), FIRST);
    for (const s of FIRST) assert.equal(greeting(s), copy.greetings[s]);
    assert.equal(fill(copy.kg, values), '360 كيلو');
    assert.equal(copy.compare, 'في هاللعبة {n}% من النتائج فيها ثقة زايدة أكثر منك.');
});

test('exactly six hands from the same model, art and exclusions, with no repeats across the shuffle', () => {
    assert.equal(pool.length, 72);
    assert.deepEqual(pool, original.filter(a => !copy.leave_out.includes(a.s)).map(a => ({ ...a, n: copy.names[a.s] })));
    assert.deepEqual(pool.map(a => a.s).sort(), Object.keys(copy.names).sort());
    const deck = rounds(pool);
    let last = [];
    for (let lap = 0; lap < 20; lap++) {
        const seen = new Set();
        for (let i = 0; i < 6; i++) {
            const hand = deck.next().value;
            assert.equal(hand.length, 12);
            if (!lap && !i) assert.deepEqual(hand.map(a => a.s), FIRST);
            assert.ok(!hand.some(a => last.includes(a)));
            hand.forEach(a => seen.add(a.s));
            last = hand;
        }
        assert.equal(seen.size, 72);
    }
});

test('only completed Arabic buckets can switch the comparison, at 1,000', () => {
    const local = { days: { all: { ar_beat_p0: 599, ar_beat_p50: 400, ar_beat_finish: 4000, ja_beat_p10: 700 } } };
    for (const data of [undefined, local]) assert.deepEqual(comparisonSource('ar', data, japan), { lang: 'ja', days: japan.days });
    local.days.all.ar_beat_p0++;
    const source = comparisonSource('ar', local, japan);
    assert.equal(source.lang, 'ar');
    assert.equal(comparison(source.days, 43, source.lang), 40);
    assert.equal(comparison(source.days, 50, source.lang), 0);
});

test('every answer pattern in all six hands fits X, also with the three longest names and two shortened links', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost' + path);
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    const deck = rounds(pool);
    const stamps = new Set();
    function check(played) {
        const result = score(played);
        stamps.add(result.stamp);
        for (const above of [null, 100]) {
            const words = post(played, above);
            arabic(words);
            assert.equal(words.includes(fill(copy.share.compare, { n: 100 })), !!above);
            const weight = [...words].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
            assert.ok(weight + 2 * (23 + 1) < 280);
        }
    }
    for (let i = 0; i < 6; i++) {
        const hand = deck.next().value;
        for (let mask = 0; mask < 4096; mask++) check(hand.map((animal, j) => ({ animal, yes: !!(mask & (1 << j)) })));
    }
    assert.equal(stamps.size, copy.levels.length);
    const longest = [...pool].sort((a, b) => b.n.length - a.n.length).slice(0, 3).map(animal => ({ animal, yes: true }));
    check(longest);
    const words = post(longest, null);
    const params = new URL(intentFor('beat', words, undefined, undefined, 'ar')).searchParams;
    assert.equal(params.get('url'), 'https://animalbattlestats.com' + path);
    assert.equal(params.get('text'), words + '\n');
});

test('all Arabic events accept a ten-person sample and only the allowed buckets reach the counter', async () => {
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    const { spoken } = require('../astro/src/lib/quiet-guest.mjs');
    const { SPEAKS_FOR } = require('../data/quiet-guests.mjs');
    const { tally } = await import('../edge/tally.mjs');
    assert.equal(SPEAKS_FOR[path], 10);
    const sent = [];
    const env = { TALLY: { idFromName: s => s, get: () => ({ fetch: (_, { body }) => { sent.push(...JSON.parse(body)); return new Response(null, { status: 204 }); } }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const names = ['came_ar_beat', 'ar_beat_start', 'ar_beat_finish', ...Array.from({ length: 11 }, (_, i) => 'ar_beat_p' + i * 10)];
    for (const name of names) {
        assert.equal(countedAs(name, { tongue: 'ar' }), name);
        assert.deepEqual(spoken(name + '*10'), [name, 10]);
        assert.equal((await send(name + '*10')).status, 204);
    }
    assert.deepEqual(sent, names.map(name => [name, 10, true]));
    for (const name of ['came_ar_beat_play', 'ar_beat_p01', 'ar_beat_p5', 'ar_beat_p110', 'ar_beat_p00']) assert.equal((await send(name)).status, 400);
});

test('Arabic preview, fonts and sitemap exclusion', async () => {
    const { width, height } = await require('sharp')('images/ar-beat/preview-ar.jpg').metadata();
    assert.deepEqual([width, height], [1200, 630]);
    for (const file of ['changa-600.woff2', 'changa-800.woff2', 'OFL.txt']) assert.ok(fs.existsSync('astro/public/changa/' + file));
    assert.match(fs.readFileSync('scripts/generate-sitemap.mjs', 'utf8'), /\/ar\/could-you-beat-it.*continue;/);
    for (const file of ['dist/sitemap.xml', 'dist/sitemap-lists.xml', 'dist/llms.txt', 'data/page-updates.json']) {
        if (fs.existsSync(file)) assert.ok(!fs.readFileSync(file, 'utf8').includes(path));
    }
});

test('built Arabic page has just its own game, controls and comparison', { skip: !fs.existsSync('dist' + path + '.html') }, () => {
    const html = fs.readFileSync('dist' + path + '.html', 'utf8');
    assert.match(html, /<html lang="ar" dir="rtl"/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /property="og:image" content="[^"]+\/ar-beat\/preview-ar.jpg/);
    assert.deepEqual(html.match(/data-arrival="[^"]*"/g), ['data-arrival="ar_beat"']);
    const body = html.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    assert.doesNotMatch(body, /data-player-chip|data-ja-shelf|data-sheet-toggle|<footer|\/signup|\/login/);
    assert.match(body, /data-sound-toggle/);
    assert.ok(body.includes(copy.names.goose) && body.includes(copy.news));
    arabic(body.replace(/<[^>]*>/g, ''));
    const data = name => JSON.parse(body.match(new RegExp('data-' + name + '="([^"]+)"'))[1].replaceAll('&quot;', '"'));
    const local = fs.existsSync('data/ar-beat.json') ? require('../data/ar-beat.json') : undefined;
    const source = comparisonSource('ar', local, japan);
    assert.deepEqual(data('counts'), source);
    assert.equal(data('words').compare, source.lang === 'ja' ? copy.compare : copy.compare_later);
});
