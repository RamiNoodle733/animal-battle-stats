'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { speak } = require('../astro/src/lib/tongue.mjs');
const { destination, lands, milesOf, onward, stepOf } = require('../astro/src/lib/rare-road.mjs');
const { questionsOn, roundOf, finishedOn, keepGame, playIn } = require('../astro/src/lib/rare-day.mjs');
const { countedAs } = require('../astro/src/lib/counted.mjs');
const { replay } = require('../lib/rare');
const lines = require('../data/rare/abroad/road/ja.json');
const read = file => fs.readFileSync(file, 'utf8');
const built = fs.existsSync('dist/sitemap.xml');
const data = 'data/rare/abroad/ja/';
const game = fs.existsSync(data + 'game.json') && JSON.parse(read(data + 'game.json'));
const gaps = line => (line.match(/\{\w+\}/g) || []).sort();

test('every road line has the same gaps in Japanese, including the zones and both voices', t => {
    const keys = new Set([...lands, 'middle of nowhere', 'end of the road', 'Never Heard Of It', 'Skip', 'Your miles']);
    for (const file of ['components/RareSpawn.astro', 'scripts/rare-spawn.js', 'scripts/rare-road.js', 'lib/rare-road.mjs', 'components/RareAbroad.astro', 'scripts/post-on-x.js']) {
        const shared = /RareSpawn|rare-spawn/.test(file);
        const source = read('astro/src/' + file);
        for (const [, fn, args] of source.matchAll(/\b(say|roadSay)\(((?:'[^'\n]*'|[^')\n])*)/g)) {
            if (shared && fn === 'say') continue;
            for (const [, line] of args.matchAll(/(?:^|[?:] )'([^']+)'/g)) if (line !== 'past') keys.add(line);
        }
    }
    assert.ok(keys.size > 55);
    for (const key of keys) assert.ok(lines[key], key);
    for (const [key, text] of Object.entries(lines)) {
        assert.deepEqual(gaps(text), gaps(key), key);
        assert.doesNotMatch(text.replace(/\{\w+\}/g, ''), /[A-Za-z]{3}|—/);
    }
    speak('ja', { lines });
    t.after(() => speak());
    for (let km = 0; km <= 700; km++) {
        for (const line of [destination(km), destination(km, true), onward(km)]) assert.doesNotMatch(line, /[a-z]{3}|[{}]/i);
    }
    assert.equal(onward(699), 'ゴールまであと1km。');
    assert.equal(onward(700), '');
});

test('Japanese conversion consumes Enter through 49 ms, leaving the next Enter and other keys alone', () => {
    const source = read('astro/src/scripts/rare-spawn.js');
    const setup = source.match(/const editing = code === 'ja' && japaneseInput\(text, .+\);/)[0];
    const guard = read('astro/src/lib/japanese-input.mjs').replace('export ', '') + '\n' + setup;
    let now = 0;
    for (const code of ['ja', 'en']) {
        const text = Object.assign(new EventTarget(), { form: { querySelector: () => null } });
        require('node:vm').runInNewContext(guard, { code, text, performance: { now: () => now } });
        const accepted = (fields = {}) => text.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter', ...fields }));
        assert.equal(accepted({ isComposing: true }), code === 'en');
        assert.equal(accepted({ keyCode: 229 }), code === 'en');
        text.dispatchEvent(new Event('compositionstart'));
        assert.equal(accepted(), code === 'en');
        assert.equal(accepted({ key: 'ArrowLeft' }), true);
        text.dispatchEvent(new Event('compositionend'));
        now += 49;
        assert.equal(accepted(), code === 'en');
        now++;
        assert.equal(accepted(), true);
    }
});

test('a Japanese Go tap can finish conversion and submit once, unlike a confirming Enter', () => {
    const input = new EventTarget();
    let now = 0, click;
    const go = { addEventListener(type, fn) { if (type === 'click') click = fn; } };
    const source = read('astro/src/lib/japanese-input.mjs').replace('export ', '');
    const editing = require('node:vm').runInNewContext(source + '\njapaneseInput(input, go)', { input, go, performance: { now: () => now } });
    const blocked = (extra = {}) => editing({ type: 'submit', submitter: go, isTrusted: true, ...extra });
    const tap = (extra = {}) => click({ isTrusted: true, detail: 1, button: 0, eventPhase: 0, ...extra });
    input.dispatchEvent(new Event('compositionstart'));
    tap();
    assert.ok(blocked());
    input.value = 'カナ';
    input.dispatchEvent(new Event('compositionend'));
    for (const ms of [0, 2, 49]) {
        now = ms;
        assert.ok(blocked()); // requestSubmit(go)
        tap();
        assert.equal(blocked(), false);
        assert.ok(blocked());
    }
    for (const fields of [{ detail: 0 }, { isTrusted: false }, { defaultPrevented: true }, { eventPhase: 2 }]) {
        tap(fields);
        assert.ok(blocked());
    }
    tap();
    input.value = 'カ';
    assert.ok(blocked());
    tap();
    input.dispatchEvent(new Event('input'));
    assert.ok(blocked());
    tap();
    assert.ok(blocked({ keyCode: 229 }));
    tap();
    assert.ok(blocked({ isComposing: true }));
    now = 50;
    assert.equal(blocked(), false);
});

test('a small daily game, its challenge and the arrival counter use the Japanese edition', () => {
    const plan = { first: 1, repeatFrom: 1, days: ['a b c d e f g'] };
    assert.deepEqual(roundOf('mk7m2x', plan), questionsOn(1, plan));
    assert.equal(countedAs('came_ja_rare'), 'came_ja_rare');
    assert.equal(countedAs('came_ja_rare_play'), '');
    for (const action of ['rare_start', 'rare_finish']) assert.equal(countedAs(action, { tongue: 'ja' }), action + '_ja');
    assert.equal(countedAs('share', { method: 'x' }), 'share');
});

test('only an outside entry counts, once a day even across both roads', () => {
    const script = read('astro/src/scripts/analytics.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const sent = [];
    const storage = () => {
        const entries = new Map();
        return { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
    };
    const localStorage = storage();
    const open = (referrer, path) => require('node:vm').runInNewContext(script, {
        ...require('../astro/src/lib/counted.mjs'), URL, URLSearchParams, localStorage, sessionStorage: storage(),
        document: { referrer, querySelector: selector => selector === '[data-arrival]' ? { dataset: { arrival: 'ja_rare' } } : null, addEventListener() {} },
        location: { hostname: 'animalbattlestats.com', pathname: path, search: '', hash: '' },
        window: {}, navigator: { sendBeacon: (_, name) => sent.push(name) }
    });
    open('https://animalbattlestats.com/rare-spawn', '/ja/rare-spawn');
    assert.deepEqual(sent, []);
    open('https://x.com/', '/ja/rare-spawn/unlimited');
    open('https://x.com/', '/ja/rare-spawn');
    assert.deepEqual(sent, ['came_ja_rare']);
});

test('real kana answers pay exactly the distance on the road, including a shared deal', { skip: !game }, async () => {
    const { plan } = game;
    const ladders = JSON.parse(read(data + 'ladders.json'));
    const day = plan.first;
    for (const code of [null, 'mk7m2x']) {
        const ids = code ? roundOf(code, plan) : questionsOn(day, plan);
        const used = new Set();
        const picks = ids.map(id => {
            const [name, looks, photo] = ladders[id].find(row => !used.has(row[0]));
            used.add(name);
            return { name, looks, photo, points: milesOf(looks) };
        });
        const typed = picks.map(p => p.name);
        const result = replay({ day, typed, tongue: 'ja' }, code, true);
        const [saved] = await require('../lib/game-rounds').verify([{ game: 'rare', d: day, tongue: 'ja', typed, ...(code && { code }) }], day);
        assert.deepEqual(saved.v.picks, result.picks);
        assert.deepEqual(result.picks, picks.map(p => [p.name, p.points, p.photo]));
        assert.equal(result.kinds, picks.map(p => stepOf(p.points).id[0]).join(''));
        if (!code) {
            playIn('ja');
            keepGame(day, { typed, picks });
            assert.equal(finishedOn(day).kinds, result.kinds);
            playIn('en');
        }
    }
});

test('how far that is among all of them: the next bigger number, and nothing before a thousand rounds', async () => {
    const { STEPS, stepOfKm, topOf } = await import('../astro/src/lib/ja-km.mjs');
    assert.deepEqual([0, 49, 50, 436, 699, 700].map(stepOfKm), [0, 0, 1, 8, 13, 13]);
    const all = { rounds: 1400, steps: Array(STEPS).fill(100) };
    assert.equal(topOf(700, all), 1);
    assert.equal(topOf(650, all), 10); // 100 of 1,400 are 7.1 in a hundred
    assert.equal(topOf(600, all), 15);
    assert.equal(topOf(400, all), 50);
    assert.equal(topOf(300, all), 0);
    assert.equal(topOf(700, { rounds: 999, steps: all.steps }), 0);
    assert.equal(topOf(700), 0);
    const kept = require('../data/ja-km.json');
    assert.equal(kept.steps.length, STEPS);
    assert.equal(kept.steps.reduce((a, b) => a + b, 0), kept.rounds);
});

test('X gets only distance, seven squares, the best answer and the verdict, with room to quote our own post', async t => {
    global.document = { addEventListener() {} };
    global.location = { hostname: 'localhost', pathname: '/ja/rare-spawn' };
    t.after(() => { delete global.document; delete global.location; speak(); });
    const { intentFor, rarePostFor } = await import('../astro/src/scripts/post-on-x.js');
    speak('ja', { lines });
    const signs = '🟩🟩🟨⬛🟦🟪🟩';
    const url = 'https://animalbattlestats.com/ja/rare-spawn';
    // The day's round never names the animal. An extra round does: everybody gets other questions there.
    const long = 'フォーゲルコップカタカケフウチョウ';
    const named = points => `いちばん遠くまで行けたのは${long}（${points}km）\n`;
    const rarest = [
        [undefined, '', ''],
        [{ name: long, looks: 34000, points: 60 }, '', ''],
        [{ name: long, looks: 3400, points: 80 }, '', named(80)],
        [{ name: long, looks: 1234, points: 96 }, '11月にウィキペディアで1,234回しか読まれてない動物の名前、知ってた。\n', named(96)],
        [{ name: long, looks: 0, points: 100 }, '11月にウィキペディアで一度も読まれてない動物の名前、知ってた。\n', named(100)],
        [{ name: long, looks: null, points: 100 }, 'ウィキペディアに記事もない動物の名前、知ってた。\n', named(100)]
    ];
    for (const no of [9999, null]) for (const verdict of game?.verdicts || ['ここまで来た。']) for (const [best, day, more] of rarest) for (const top of [0, 10]) {
        const words = rarePostFor({ no, sum: 515, max: 700, signs, verdict, rarest: best, top, typed: ['キリン'], picks: [{ name: 'カメ' }] });
        assert.equal(words, '#初耳アニマル' + (no ? ' 9999日目' : '') + '：車が515km走った（最長700km）\n' + signs + '\n' + (top ? '今のところ上位10%\n' : '') + (no ? day : more) + verdict);
        assert.doesNotMatch(words, /キリン|カメ/);
        if (no) assert.ok(!words.includes(long), 'the day\u2019s round gives no answer away');
        for (const quote of ['', 'https://x.com/example/status/123']) {
            const params = new URL(intentFor('rare', words, quote)).searchParams;
            assert.equal(params.get('url'), quote || url);
            assert.equal(params.get('text'), words + '\n' + (quote ? url.slice(8) + '\n' : ''));
            const weight = [...words].reduce((sum, c) => sum + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
            assert.ok(weight + (quote ? 48 : 24) < 280);
        }
    }
    assert.equal(new URL(intentFor('daily', '結果', '')).searchParams.get('url'), 'https://animalbattlestats.com/ja/extreme-diff');
});

test('the Japanese road: Google finds the daily game and nothing else of it, with a wordless social image', { skip: !built }, async () => {
    const { versions, TONGUES_OF_RARE } = await import('../astro/src/lib/rare-tongues.js');
    const { width, height } = await require('sharp')('dist/images/road/preview-ja.jpg').metadata();
    assert.deepEqual([width, height], [1200, 630]);
    for (const file of ['dist/sitemap-lists.xml', 'dist/llms.txt']) assert.doesNotMatch(read(file), /\/ja\/rare-spawn/);
    assert.equal(read('dist/sitemap.xml').split('/ja/rare-spawn').length, 2);
    assert.ok(read('dist/sitemap.xml').includes('/ja/rare-spawn</loc>'));
    for (const more of [false, true]) {
        const path = '/rare-spawn' + (more ? '/unlimited' : '');
        assert.ok(!versions(more).some(([lang]) => lang === 'ja'));
        for (const code of ['en', ...TONGUES_OF_RARE]) {
            const html = read('dist' + (code === 'en' ? '' : '/' + code) + path + '.html');
            assert.doesNotMatch(html, /hreflang="ja"[^>]*rare-spawn|rare-spawn[^>]*hreflang="ja"/);
            assert.ok(html.includes('href="/ja' + path + '" lang="ja"'));
            if (code === 'en') assert.match(html, /日本語で遊ぶ/);
        }
        const page = read('dist/ja' + path + '.html');
        assert.match(page, /<html lang="ja"/);
        assert.equal(page.includes('<meta name="googlebot" content="noindex, follow"'), more);
        assert.match(page, /<meta property="og:image" content="[^"]+\/road\/preview-ja.jpg/);
        assert.match(page, /<title>初耳アニマル/);
        assert.match(page, /<h1>初耳アニマル/);
        assert.match(page, /data-text lang="ja" enterkeyhint="send"[^>]+spellcheck="false"/);
        assert.match(page, /data-arrival="ja_rare"/);
        assert.doesNotMatch(page, /Never Heard Of It|Rare Spawn/);
        const body = page.split('<body')[1].replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>|<nav id="languages"[\s\S]*?<\/nav>/g, '');
        assert.doesNotMatch(body, /data-league|data-live|data-tongue-ways|data-week-place/);
        assert.doesNotMatch(body.replace(/^[^>]*>|<[^>]*>/g, ''), /[a-z]{3}/i);
    }
});
