'use strict';

// 初耳アニマル offers the nearest animal for a name it doesn't know (astro/src/lib/ja-offer.mjs, scripts/rare-abroad/tails.mjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');

const folder = path.join(__dirname, '..', 'data', 'rare', 'abroad', 'ja');
const read = (file) => JSON.parse(fs.readFileSync(path.join(folder, file + '.json'), 'utf8'));

test('a name the Japanese game doesn’t know gets the nearest animal it does know', async () => {
    const { makeTongue } = await import('../astro/src/lib/rare-abroad.mjs');
    const { offersFor } = await import('../astro/src/lib/ja-offer.mjs');
    const game = read('game'), rules = makeTongue('ja', game, game.count), files = new Map(), lists = read('tails'), never = new RegExp(lists.never);
    const names = (start) => { if (!files.has(start)) files.set(start, fs.existsSync(path.join(folder, 'names', start + '.json')) ? read('names/' + start) : { animals: [], names: [] }); return files.get(start); };
    const bookFor = (typed) => rules.bookOf(...rules.filesFor(typed, 'four').map(names));
    const tails = new Map(lists.names.map((name) => [rules.keyOf(name), name]));
    const offers = (typed) => offersFor(typed, rules, bookFor(typed), tails, never).map(([name]) => name);
    assert.equal(offers('シロガネオオカミ')[0], 'オオカミ');
    assert.equal(offers('ナゾノアマガエル')[0], 'アマガエル');
    assert.equal(offers('ラティメリア・ナンデモナイ').at(-1), 'ラティメリア');
    // Two letters forgotten, two too many, one wrong near the front, the right ones in another order.
    for (const [typed, meant] of [['エダハラヤモリ', 'エダハヘラオヤモリ'], ['セイヨウマルハナバチ', 'セイヨウオオマルハナバチ'], ['ヒョウモンアザラシ', 'ヒョウアザラシ'],
        ['エリマキオオトカゲ', 'エリマキトカゲ'], ['チキノサウルス', 'チラノサウルス'], ['カケタカフウチョウ', 'カタカケフウチョウ'], ['パキケロファサウルス', 'パキケファロサウルス']]) {
        const [first] = offersFor(typed, rules, bookFor(typed), tails, never);
        assert.deepEqual(first, [meant, true], typed);
    }
    // Another animal with the same front is no slip. The longest name it ends with comes first then.
    for (const [typed, end] of [['ミナミハクチョウ', 'ハクチョウ'], ['アフリカドクガエル', 'ドクガエル'], ['フクロオオトカゲ', 'オオトカゲ']]) assert.equal(offers(typed)[0], end, typed);
    for (const nothing of ['ナイハズノドウブツ', 'ナゾナゾモドキ', 'アアア']) assert.deepEqual(offers(nothing), [], nothing);
    assert.ok(tails.size > 12000 && tails.size === lists.names.length);
    for (const name of lists.names) {
        assert.ok(!never.test(name) && !rules.isQuiet(name) && !rules.isPig(name), name);
        assert.ok(bookFor(name).get(rules.keyOf(name)), name);
    }
    assert.ok(gzipSync(JSON.stringify(lists)).length < 80 * 1024);
});
