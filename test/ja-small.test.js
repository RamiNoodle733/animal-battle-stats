'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { say, speak, named } = require('../astro/src/lib/tongue.mjs');
const { makeTongue } = require('../astro/src/lib/tongue-finder.mjs');
const { countedAs } = require('../astro/src/lib/counted.mjs');
const { unhide } = require('../astro/src/lib/again.mjs');
const size = require('../astro/src/lib/wrong-size.mjs');
const zoom = require('../astro/src/lib/zoom.mjs');
const file = require('../data/tongues/ja.json');
const lines = require('../data/tongues/small/ja.json');
const photos = require('../data/zoom.json');
const slugs = require('../data/wrong-size.json').slice(0, size.DEALT);
const read = path => fs.readFileSync(path, 'utf8');
const out = process.env.JA_SMALL_DIST || 'dist';
const paths = { size: 'wrong-size', zoom: 'guess-the-animal' };
const games = ['extreme-diff', 'most-mid', 'could-you-beat-it', 'how-many-men', 'wrong-size', 'rare-spawn', 'guess-the-animal'];
const gaps = s => (s.match(/\{\w+\}/g) || []).sort();

test('every small game line and all measurements have Japanese text with matching gaps', () => {
    const keys = new Set(['Person', 'Tennis ball', 'Paper clip', 'tall', 'tall standing up', 'long', 'wide', 'body length', 'wingspan', 'leg span', 'shell length', 'with tentacles', 'Photo credits']);
    for (const name of ['components/WrongSize.astro', 'components/ZoomGame.astro', 'scripts/zoom.js', 'scripts/wrong-size.js', 'scripts/wrong-size-picture.js', 'lib/zoom.mjs']) {
        const source = read('astro/src/' + name);
        for (const [, args] of source.matchAll(/\b(?:t|translate|count)\(((?:'[^'\n]*'|"[^"\n]*"|[^)'"\n])*)/g)) {
            for (const [, , key] of args.split(', { ')[0].matchAll(/(?:^|[?:] )(['"])(.*?)\1/g)) if (key !== 'tall') keys.add(key);
        }
    }
    const verdicts = new Set();
    for (let n = 0; n <= 500; n++) {
        verdicts.add(lines[size.verdict(n)]);
        keys.add(size.verdict(n));
        keys.add(zoom.verdict(n));
    }
    assert.equal(verdicts.size, 10);
    assert.ok(keys.size > 75);
    for (const key of keys) assert.ok(lines[key], key);
    for (const [key, local] of Object.entries(lines)) {
        assert.deepEqual(gaps(local), gaps(key), key);
        assert.doesNotMatch(local.replace(/\{\w+\}|ABS/g, ''), /[a-z]{3}|—/i, key);
    }
    for (const slug of [...slugs, ...photos.map(p => unhide(p.id))]) {
        assert.ok(file.names[slug]?.name, slug);
        assert.ok(!require('../astro/src/lib/extreme-diff.mjs').NEVER_OURS.includes(slug));
    }
});

test('kana, kanji, nicknames and near misses use the same Japanese roster as the daily game', t => {
    speak('ja', { ...file, lines });
    t.after(() => speak());
    const list = named(['bullfrog', 'polar-bear', 'grizzly-bear', 'giraffe'].map((s, r) => ({ s, n: s.replace('-', ' '), r })));
    const { lookUp } = makeTongue(list, file, 'ja');
    for (const word of ['ウシガエル', 'うしがえる', '牛蛙', '食用ガエル']) assert.equal(lookUp(word).found[0].s, 'bullfrog');
    const [, bear, other, giraffe] = list;
    assert.equal(zoom.closeGuess(bear, other, file.general, say), '惜しい。クマだけど別のクマ。');
    assert.equal(zoom.closeGuess(bear, other, {}, say), '惜しい！かなり近い。');
    assert.equal(zoom.closeGuess(bear, giraffe, file.general, say), '');
    assert.equal(zoom.closeGuess(bear, other), 'So close. It’s another bear.');
});

test('X fits even with two links, and the photo result can never include a supplied name', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost/ja/wrong-size');
    t.after(() => { speak(); delete global.document; delete global.location; });
    const { smallPostFor, intentFor } = await import('../astro/src/scripts/post-on-x.js');
    speak('ja', { ...file, lines });
    const longest = slugs.map(s => file.names[s].name).sort((a, b) => b.length - a.length)[0];
    const miss = say('I made {animal} as big as {other}.', { animal: longest, other: longest });
    for (const game of ['zoom', 'size']) {
        for (const n of [0, 25, 50, 70, 90, 100]) {
            const scores = Array(5).fill(n);
            const words = smallPostFor(game, scores, miss);
            const [title, marks, line] = words.split('\n');
            assert.equal(title, lines[game === 'size' ? 'Wrong Size' : 'Way Too Close'] + ' ' + (n * 5) + '点（500点満点）');
            assert.equal([...marks].length, 5);
            assert.equal(line, game === 'zoom' ? lines[zoom.verdict(n * 5)] : miss);
            if (game === 'zoom') for (const { id } of photos) assert.ok(!words.includes(file.names[unhide(id)].name));
            for (const quote of ['', 'https://x.com/example/status/123']) {
                const params = new URL(intentFor(game, words, quote)).searchParams;
                const url = 'https://animalbattlestats.com/ja/' + paths[game];
                assert.equal(params.get('url'), quote || url);
                assert.equal(params.get('text'), words + '\n' + (quote ? url.slice(8) + '\n' : ''));
                const weight = [...words].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
                assert.ok(weight + (quote ? 48 : 24) < 280);
            }
        }
    }
    assert.match(smallPostFor('zoom', [100, 60, 0, 20, 100]), /🟩🟨⬛🟧🟩/);
});

test('each arrival counts once per day from outside, only Japanese starts and finishes get their own totals', () => {
    const script = read('astro/src/scripts/analytics.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const storage = () => {
        const data = new Map();
        return { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
    };
    const localStorage = storage(), sent = [];
    for (const [game, path] of Object.entries(paths)) {
        for (const referrer of ['https://animalbattlestats.com/ja', 'https://x.com/', 'https://x.com/']) {
            const n = sent.length;
            require('node:vm').runInNewContext(script, {
                ...require('../astro/src/lib/counted.mjs'), URL, URLSearchParams, localStorage, sessionStorage: storage(),
                document: { referrer, querySelector: s => s === '[data-arrival]' ? { dataset: { arrival: 'ja_' + game } } : null, addEventListener() {} },
                location: new URL('https://animalbattlestats.com/ja/' + path), window: {}, navigator: { sendBeacon: (_, name) => sent.push(name) }
            });
            if (referrer.endsWith('/ja')) assert.equal(sent.length, n);
        }
        for (const action of ['start', 'finish']) {
            const event = game + '_' + action;
            assert.equal(countedAs(event), event);
            assert.equal(countedAs(event, { tongue: 'ja' }), event + '_ja');
        }
    }
    assert.deepEqual(sent, ['came_ja_size', 'came_ja_zoom']);
    for (const event of ['ja_shelf', 'share']) assert.equal(countedAs(event, { tongue: 'ja' }), event);
});

test('two Japanese pages with wordless previews, no English controls and no discovery links', { skip: !fs.existsSync(out + '/ja/wrong-size.html') }, async () => {
    for (const [game, slug] of Object.entries(paths)) {
        const page = read(out + '/ja/' + slug + '.html');
        assert.match(page, /<html lang="ja"/);
        assert.match(page, /<meta name="googlebot" content="noindex, follow"/);
        assert.ok(page.includes('data-arrival="ja_' + game + '"'));
        assert.doesNotMatch(page.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, ''), /Wrong Size|Way Too Close|hreflang=|data-three|data-score-offer|data-roblox-place/);
        const body = page.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
        assert.doesNotMatch(body.replace(/<[^>]*>/g, ''), /[a-z]{3}|\{\w+\}/i);
        for (const [, attr] of body.matchAll(/(?:placeholder|aria-label|alt)="([^"]*)"/g)) if (attr !== 'EXTREME DIFF') assert.doesNotMatch(attr, /[a-z]{3}/i);
        const image = new URL(page.match(/property="og:image" content="([^"]+)"/)[1]).pathname;
        const { width, height } = await require('sharp')(image.slice(1)).metadata();
        assert.deepEqual([width, height], [1200, 630]);
        if (game === 'size') {
            const deck = JSON.parse(bodyOfDeck(page));
            for (const item of deck) {
                assert.equal(item.name, file.names[item.s].name);
                assert.ok(lines[item.up ? 'tall standing up' : item.label]);
            }
            assert.match(body, /175cm/);
            assert.doesNotMatch(body, /\bft\b|\bin\b/);
        }
    }
    for (const path of ['dist/sitemap.xml', 'dist/sitemap-lists.xml', 'dist/llms.txt', 'data/page-updates.json']) {
        if (fs.existsSync(path)) assert.doesNotMatch(read(path), /\/ja\/(?:wrong-size|guess-the-animal)/);
    }
});
function bodyOfDeck(page) {
    return page.match(/<script[^>]+data-deck[^>]*>([\s\S]*?)<\/script>/)[1];
}

test('each shelf contains the other games, and the photo is outside the opening round', { skip: !fs.existsSync(out + '/ja/wrong-size.html') }, () => {
    const opening = zoom.roundOf(zoom.FIRST, photos).map(p => p.id);
    for (const here of process.env.JA_SMALL_DIST ? Object.values(paths) : ['', ...games, 'one-ton', 'rare-spawn/unlimited']) {
        const html = read(out + '/ja' + (here ? '/' + here : '') + '.html');
        const shelf = html.match(/<nav[^>]*data-ja-shelf[^>]*>([\s\S]*?)<\/nav>/)[1];
        const expected = games.filter(slug => slug !== here.split('/')[0]);
        if (here !== 'one-ton') expected.splice(2, 0, 'one-ton');
        assert.deepEqual([...shelf.matchAll(/href="\/ja\/([\w-]+)"/g)].map(match => match[1]), expected);
        if (here !== paths.zoom) assert.ok(!opening.includes(shelf.match(/images\/zoom\/([^/]+)\//)[1]));
    }
});
