'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { registerHooks } = require('node:module');
const { FIRST, beatGame, rounds, comparisonSource, comparisonWords, comparison, fill } = require('../astro/src/lib/ja-beat.mjs');
const copy = require('../data/tongues/small/ko-beat.json');
const japan = require('../data/ja-beat.json');
const { greeting, score } = beatGame(copy);
const path = '/ko/could-you-beat-it';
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

function korean(line) {
    assert.ok(line.trim());
    assert.doesNotMatch(line.replaceAll('kg', '').replaceAll('X', ''), /[{}]|\p{Script=Latin}|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Arabic}/u);
}

test('every Korean line fills, including both comparisons and all replies', () => {
    const values = { hard: 9, over: 4, n: 360, percent: 43, wins: 45, losses: 55, name: copy.names.goose, names: Object.values(copy.names).slice(0, 3).join(copy.share.separator) };
    function check(item) {
        if (typeof item === 'string') korean(fill(item, values));
        else if (typeof item === 'object') Object.values(item).forEach(check);
    }
    const required = require('../data/tongues/small/ar-beat.json');
    for (const key of Object.keys(required)) if (key !== 'leave_out') assert.ok(copy[key], key);
    assert.deepEqual(Object.keys(copy.share).sort(), Object.keys(required.share).sort());
    assert.deepEqual(Object.keys(copy.replies).sort(), Object.keys(required.replies).sort());
    assert.ok(copy.others.length && Object.values(copy.replies).every(list => list.length));
    check(copy);
    assert.deepEqual(Object.keys(copy.greetings), FIRST);
    for (const s of FIRST) assert.equal(greeting(s), copy.greetings[s]);
    assert.equal(fill(copy.kg, values), '360kg');
    assert.ok(Object.values(copy.names).every(name => /\p{Script=Hangul}/u.test(name)));
});

test('exactly seven hands from the same model, art and exclusions, with no repeats across the shuffle', () => {
    assert.equal(pool.length, 84);
    assert.deepEqual(pool, original.map(a => ({ ...a, n: copy.names[a.s] })));
    assert.deepEqual(pool.map(a => a.s).sort(), Object.keys(copy.names).sort());
    const deck = rounds(pool);
    let last = [];
    for (let lap = 0; lap < 20; lap++) {
        const seen = new Set();
        for (let i = 0; i < 7; i++) {
            const hand = deck.next().value;
            assert.equal(hand.length, 12);
            if (!lap && !i) assert.deepEqual(hand.map(a => a.s), FIRST);
            assert.ok(!hand.some(a => last.includes(a)));
            hand.forEach(a => seen.add(a.s));
            last = hand;
        }
        assert.equal(seen.size, 84);
    }
});

test('only completed Korean buckets can switch the comparison, at 1,000', () => {
    const local = { days: { all: { ko_beat_p0: 599, ko_beat_p50: 400, ko_beat_finish: 4000, ja_beat_p10: 700 } } };
    for (const data of [undefined, local]) assert.deepEqual(comparisonSource('ko', data, japan), { lang: 'ja', days: japan.days });
    local.days.all.ko_beat_p0++;
    const source = comparisonSource('ko', local, japan);
    assert.equal(source.lang, 'ko');
    assert.equal(comparison(source.days, 43, source.lang), 40);
    assert.equal(comparison(source.days, 50, source.lang), 0);
});

test('every answer pattern in all seven hands fits X, also with the three longest names and two shortened links', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost' + path);
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    const deck = rounds(pool);
    const stamps = new Set();
    const borrowed = comparisonWords(copy, 'ko', 'ja');
    const local = comparisonWords(copy, 'ko', 'ko');
    assert.equal(borrowed.compare, copy.compare);
    assert.equal(local.compare, copy.compare_later);
    const post = beatGame({ ...copy, ...borrowed }).post;
    const later = beatGame({ ...copy, ...local }).post;
    const weight = text => [...text].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
    function check(played) {
        const result = score(played);
        stamps.add(result.stamp);
        for (const fn of [post, later]) {
            const words = fn(played, 100);
            korean(words);
            assert.ok(!words.includes(fill(copy.share.compare, { n: 100 })));
            assert.equal(words.includes(fill(copy.share.compare_later, { n: 100 })), fn === later);
            assert.ok(weight(words) + 2 * (23 + 1) < 280);
        }
    }
    for (let i = 0; i < 7; i++) {
        const hand = deck.next().value;
        for (let mask = 0; mask < 4096; mask++) check(hand.map((animal, j) => ({ animal, yes: !!(mask & (1 << j)) })));
    }
    assert.equal(stamps.size, copy.levels.length);
    // Bound any shuffle, including three-digit percentages and three-digit win and loss totals.
    const longest = [...pool].sort((a, b) => weight(b.n) - weight(a.n)).slice(0, 3).map(a => ({ animal: { ...a, wins: 34 }, yes: true }));
    check(longest);
    const words = post(longest, null);
    const params = new URL(intentFor('beat', words, undefined, undefined, 'ko')).searchParams;
    // With our film on X the post quotes it, and the game's address stands in the words.
    const film = require('../data/films-on-x.mjs').FILMS.ko.beat;
    assert.equal(params.get('url'), film || 'https://animalbattlestats.com' + path);
    assert.equal(params.get('text'), words + '\n' + (film ? 'animalbattlestats.com' + path + '\n' : ''));
});

test('all Korean events accept a ten-person sample and only the allowed buckets reach the counter', async () => {
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    const { spoken } = require('../astro/src/lib/quiet-guest.mjs');
    const { SPEAKS_FOR } = require('../data/quiet-guests.mjs');
    const { tally } = await import('../edge/tally.mjs');
    assert.equal(SPEAKS_FOR[path], 10);
    const sent = [];
    const env = { TALLY: { idFromName: s => s, get: () => ({ fetch: (_, { body }) => { sent.push(...JSON.parse(body)); return new Response(null, { status: 204 }); } }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const names = ['came_ko_beat', 'ko_beat_start', 'ko_beat_finish', ...Array.from({ length: 11 }, (_, i) => 'ko_beat_p' + i * 10)];
    for (const name of names) {
        assert.equal(countedAs(name, { tongue: 'ko' }), name);
        assert.deepEqual(spoken(name + '*10'), [name, 10]);
        assert.equal((await send(name + '*10')).status, 204);
    }
    assert.equal((await send('ko_hand_fff*10')).status, 204);
    names.push('ko_hand_fff');
    assert.deepEqual(sent, names.map(name => [name, 10, true]));
    for (const name of ['came_ko_beat_play', 'ko_beat_p01', 'ko_beat_p5', 'ko_beat_p110', 'ko_beat_p00', 'ko_hand_0', 'ko_hand_ggg', 'ko_hand_abcd', 'xx_hand_fff', 'xx_beat_start']) assert.equal((await send(name)).status, 400);
});

test('Korean preview, page and sitemap exclusion', async () => {
    const { width, height } = await require('sharp')('images/ko-beat/preview-ko.jpg').metadata();
    assert.deepEqual([width, height], [1200, 630]);
    const { BEAT_PATHS } = require('../astro/src/lib/beat-editions.mjs');
    assert.ok(BEAT_PATHS.includes(path));
    assert.match(fs.readFileSync('scripts/generate-sitemap.mjs', 'utf8'), /BEAT_PATHS\.includes\(pathname\).*continue;/);
    assert.match(fs.readFileSync('astro/src/pages/ko/could-you-beat-it.astro', 'utf8'), /<CouldYouBeatIt lang="ko" copy=\{copy\}/);
    for (const file of ['dist/sitemap.xml', 'dist/sitemap-lists.xml', 'dist/llms.txt', 'data/page-updates.json']) {
        if (fs.existsSync(file)) assert.ok(!fs.readFileSync(file, 'utf8').includes(path));
    }
});

test('built Korean page has just its own game, controls and comparison', { skip: !fs.existsSync('dist' + path + '.html') }, () => {
    const html = fs.readFileSync('dist' + path + '.html', 'utf8');
    assert.match(html, /<html lang="ko"/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /property="og:image" content="[^"]+\/ko-beat\/preview-ko.jpg/);
    assert.deepEqual(html.match(/data-arrival="[^"]*"/g), ['data-arrival="ko_beat"']);
    const body = html.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    assert.doesNotMatch(body, /data-player-chip|data-ja-shelf|data-sheet-toggle|<footer|\/signup|\/login/);
    assert.match(body, /data-sound-toggle/);
    assert.ok(body.includes(copy.names.goose) && body.includes(copy.news));
    korean(body.replace(/<[^>]*>/g, ''));
    const data = name => JSON.parse(body.match(new RegExp('data-' + name + '="([^"]+)"'))[1].replaceAll('&quot;', '"'));
    const local = fs.existsSync('data/ko-beat.json') ? require('../data/ko-beat.json') : undefined;
    const source = comparisonSource('ko', local, japan);
    assert.deepEqual(data('counts'), source);
    assert.equal(data('words').share.compare, source.lang === 'ja' ? undefined : copy.share.compare_later);
    assert.equal(data('words').compare, source.lang === 'ja' ? copy.compare : copy.compare_later);
});
