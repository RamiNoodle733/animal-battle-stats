'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./fixtures/ja-said-400.json');
const source = require.resolve('./fixtures/ja-said-400.json');
const script = import('../scripts/ja-said-picture.mjs');

function scratch(t) {
    const folder = fs.mkdtempSync(path.join(__dirname, 'ja-picture-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    return folder;
}

test('the 400-round picture agrees with the daily report and uses only approved answers', async t => {
    const { prepare, picture } = await script;
    const result = prepare(11, fixture);
    const folder = scratch(t);
    const report = await import('../scripts/ja-said.mjs');
    await report.main(['11', '--from', source], folder, () => {});
    const { questions } = JSON.parse(fs.readFileSync(path.join(folder, 'ja-said-11.json'), 'utf8'));
    assert.equal(result.rows.length, 7);
    for (const [i, { answered, top, once, share }] of result.rows.entries()) {
        const q = questions[i];
        assert.deepEqual([answered, top.name, Math.round(share * 100), once?.name],
            [q.answered, q.top[0].name, q.top[0].percent, q.once[0]]);
    }
    const html = picture(result);
    assert.equal(html.match(/<article>/g).length, 7);
    assert.match(html, /初耳アニマル 1日目/);
    assert.match(html, /10回に1回を数えました（400回分）/);
    const plates = html.split('<article>').slice(1);
    assert.ok(plates[0].includes(fs.readFileSync(path.join(__dirname, '../images/rare/Q36101.webp')).toString('base64')));
    assert.doesNotMatch(plates[1], /1回だけ|<aside>/);
    assert.match(plates[5], /portrait paw/);
    assert.match(plates[5], /ミツクリエナガチョウチンアンコウ/);
    assert.doesNotMatch(html + result.text, /架空|キリン|ブタ|イノシシ|ヒト|一人|1人|コトクラゲ/);
});

test('the largest departure from the median leads, with a 23-character link and a 280-unit limit', async () => {
    const { prepare, weight } = await script;
    const sample = structuredClone(fixture);
    const common = prepare(11, sample).text;
    assert.equal(common.split('\n')[0], '「コ」で始まる動物、回答の80%がコアラでした。コイは1回だけ。');
    // Flatten the shares. The single アオリイカ now stands out more than any winner.
    sample.said[0] = { コアラ: 120, コウモリ: 100, コブラ: 78, コトクラゲ: 1, コイ: 1 };
    const rare = prepare(11, sample).text;
    assert.match(rare, /^頭足類か、甲殻類やカブトガニの仲間、アオリイカは1回だけ。回答の41%がタコでした。/);
    for (const text of [common, rare]) {
        const [fact, today, link, tag, ...extra] = text.split('\n');
        assert.deepEqual([today, link, tag, ...extra], ['今日の新しい7問が出ました。', 'animalbattlestats.com/ja/rare-spawn', '#初耳アニマル']);
        const expected = [...fact + today + tag].reduce((n, c) => n + (c.codePointAt(0) > 127 ? 2 : 1), 23 + 3);
        assert.equal(weight(text), expected);
        assert.ok(expected <= 280);
    }
});

test('at 100 rounds even a mammal question rejects the pig family and non-answers', async () => {
    const { prepare, picture } = await script;
    const sample = { day: 12, rounds: 100, said: [
        { ブタ: 20, イノシシ: 20, バビルサ: 1, ペッカリー: 1, ヒト: 20, 架空: 8, コアラ: 5, キリン: -1 },
        {}, {}, {}, {}, {}, {}
    ] };
    const result = prepare(12, sample);
    assert.equal(result.rows[0].answered, 5);
    assert.equal(result.rows[0].once, undefined);
    assert.match(result.text, /100%がコアラ/);
    assert.doesNotMatch(picture(result) + result.text, /ブタ|イノシシ|バビルサ|ペッカリー|ヒト|架空|キリン|1回だけ/);
    assert.throws(() => prepare(11, sample), /wrong day/);
    assert.throws(() => prepare(12, { ...sample, rounds: 100, said: [{ コアラ: 101 }, ...sample.said.slice(1)] }), /More answers/);
});

test('99 sampled rounds explain the refusal without creating anything', async t => {
    const { main } = await script;
    const dir = scratch(t), input = path.join(dir, 'input.json'), out = path.join(dir, 'output');
    fs.writeFileSync(input, JSON.stringify({ day: 11, rounds: 99, said: Array(7).fill({}) }));
    const lines = [];
    await main(['11', '--out', out, '--from', input], line => lines.push(line));
    assert.match(lines.join('\n'), /100ラウンド未満（99回）/);
    assert.equal(fs.existsSync(out), false);
});

test('local run writes the post and a 1080×1350 PNG or the standalone HTML when Chrome is unavailable', async t => {
    const { main, prepare, picture } = await script;
    const folder = scratch(t);
    const lines = [];
    await main(['11', '--from', source, '--out', folder], line => lines.push(line));
    const base = path.join(folder, 'ja-said-11');
    const result = prepare(11, fixture);
    assert.equal(fs.readFileSync(base + '.txt', 'utf8'), result.text);
    assert.equal(fs.readdirSync(folder).length, 2);
    if (fs.existsSync(base + '.html')) {
        assert.match(lines[0], /Chrome could not start/);
        assert.equal(fs.readFileSync(base + '.html', 'utf8'), picture(result));
        t.diagnostic(lines[0]);
    } else {
        const png = fs.readFileSync(base + '.png');
        assert.equal(png.toString('ascii', 1, 4), 'PNG');
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
    }
});
