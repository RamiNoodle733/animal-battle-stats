'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const game = require('../data/rare/abroad/ja/game.json');
const ladders = require('../data/rare/abroad/ja/ladders.json');
const { questionsOn } = require('../astro/src/lib/rare-day.mjs');

test('the post uses the daily questions, accepted answers and sample size, including a day too small to post', async t => {
    const { main } = await import('../scripts/ja-said.mjs');
    const cwd = fs.mkdtempSync(path.join(__dirname, 'ja-said-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    async function report(day, rounds, said) {
        const lines = [], file = path.join(cwd, 'sample.json');
        fs.writeFileSync(file, JSON.stringify({ day, rounds, said }));
        await main([String(day), '--from', file], path.join(cwd, '.cache'), line => lines.push(line));
        const text = lines.join('\n');
        const saved = JSON.parse(fs.readFileSync(path.join(cwd, '.cache', `ja-said-${day}.json`), 'utf8'));
        assert.equal(saved.rounds, rounds);
        assert.deepEqual(saved.questions.map(q => q.id), questionsOn(day, game.plan));
        for (const q of saved.questions) assert.ok(text.includes(q.question));
        assert.doesNotMatch(text + JSON.stringify(saved), /ブタ|イノシシ|ヒト|架空|一人|1人/);
        return { text, ...saved };
    }
    const ids = questionsOn(11, game.plan);
    const rows = ids.map(id => ({ [ladders[id][0][0]]: 50 }));
    rows[0] = { コアラ: 30, こあら: 1, コモドオオトカゲ: 25, コウモリ: 20, コブラ: 18,
        コガネムシ: 1, コツメカワウソ: 1, コイ: 1, コゲラ: 1, コンドル: 1, コオロギ: 1, キリン: 5, 架空: 3 };
    const result = await report(11, 108, rows);
    const first = result.questions[0];
    assert.deepEqual([first.answered, first.different], [100, 10]);
    assert.deepEqual(first.top.map(a => [a.name, a.percent]), [['コアラ', 31], ['コモドオオトカゲ', 25], ['コウモリ', 20]]);
    assert.deepEqual(first.once, ['コイ', 'コンドル', 'コオロギ', 'コガネムシ', 'コツメカワウソ']);
    assert.ok(result.text.includes(result.post));
    assert.match(result.post, /^昨日の7問、みんなの答え.*108ラウンド）\nコで始まる動物：コアラ 31%/);
    assert.equal(result.post.split('\n').length, 8);
    assert.match(result.post, /頭足類か甲殻類やカブトガニ：/);
    assert.ok(result.post.replace(/[^\x00-\x7f]/gu, 'xx').length <= 280);
    assert.ok(result.questions.slice(1).every(q => q.answered === 50 && q.top[0].percent === 100));
    const next = [{ ブタ: 20, イノシシ: 20, ヒト: 20, コアラ: 5 }, {}, {}, {}, {}, {}, {}];
    const small = await report(12, 99, next);
    assert.equal(small.questions[0].answered, 5);
    assert.equal(small.post, '');
    assert.match(small.text, /100ラウンド未満/);
    assert.doesNotMatch(small.text, /昨日の7問/);
    assert.match((await report(12, 100, next)).post, /回答なし/);
});

test('while the counter is closed for the day, the answers come from our own server', async t => {
    const { main } = await import('../scripts/ja-said.mjs');
    const { SERVER } = require('../data/quiet-guests.mjs');
    const game = require('../data/rare/abroad/ja/game.json');
    const fs = require('node:fs'), path = require('node:path');
    const day = game.plan.first, cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ja-said-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const asked = [], lines = [];
    let closed = true;
    t.mock.method(globalThis, 'fetch', async url => {
        asked.push(new URL(url).origin);
        if (closed && !url.startsWith(SERVER)) return new Response('Error 1027', { status: 429 });
        return Response.json({ day, rounds: 3, said: Array.from({ length: 7 }, () => ({})) });
    });
    await main([String(day)], path.join(cwd, '.cache'), line => lines.push(line));
    assert.deepEqual(asked, ['https://animalbattlestats.com', SERVER]);
    assert.match(lines[0], /3/);
    closed = false;
    await main([String(day)], path.join(cwd, '.cache'), () => {});
    assert.deepEqual(asked.slice(2), ['https://animalbattlestats.com'], 'and only then');
});
