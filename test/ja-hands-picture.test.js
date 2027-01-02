'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const script = import('../scripts/ja-hands-picture.mjs');

const bits = {
    '800': 'goose', '400': 'raccoon', '200': 'koala', '100': 'capybara',
    '080': 'red-panda', '040': 'kangaroo', '020': 'chimpanzee', '010': 'gray-wolf',
    '008': 'giant-panda', '004': 'gorilla', '002': 'grizzly-bear', '001': 'african-elephant'
};

test('each single yes counts only for the correct animal, highest bit first', async () => {
    const { tally } = await script;
    for (const [key, slug] of Object.entries(bits)) {
        const { total, yes, all, none } = tally({ hands: { [key]: 1 } });
        assert.deepEqual([total, all, none], [1, 0, 0]);
        assert.deepEqual(yes, Object.fromEntries(Object.values(bits).map(s => [s, Number(s === slug)])));
    }
});

test('only the seven shared animals appear, ordered by Japanese votes before rounding', async () => {
    const { prepare } = await script;
    const { rows, text } = prepare({ hands: {
        '800': 1050, '040': 1000, '020': 2050, '010': 1010, '004': 610, '002': 1710, '001': 600, '400': 1970
    } });
    assert.deepEqual(rows.map(r => [r.name, r.japan, r.america]), [
        ['チンパンジー', 21, 17], ['ハイイログマ', 17, 6], ['ガチョウ', 11, 61],
        ['タイリクオオカミ', 10, 12], ['カンガルー', 10, 14], ['ゴリラ', 6, 8], ['アフリカゾウ', 6, 8]
    ]);
    for (const r of rows) assert.ok(text.includes(`${r.name} ${r.japan}%／${r.america}%`));
});

test('whole hands weight all twelve, none and each percentage, even at the extremes', async () => {
    const { prepare } = await script;
    const { total, rows, text } = prepare({ hands: { fff: 2000, FFF: 500, '000': 6500, '801': 1000 } });
    assert.equal(total, 10000);
    assert.deepEqual(rows.map(r => r.japan), [35, 35, 25, 25, 25, 25, 25]);
    assert.match(text, /日本の1,000人/);
    assert.match(text, /「勝てる気がする」：25人/);
    assert.match(text, /「無理」：65人/);
    for (const [key, value] of [['fff', 100], ['000', 0]]) {
        const result = prepare({ hands: { [key]: 10000 } });
        assert.equal(result.rows.length, 7);
        for (const r of result.rows) {
            assert.equal(r.japan, value);
            assert.ok(r.america >= 0 && r.america <= 100);
        }
        assert.ok(result.text.includes(`「勝てる気がする」：${value}人`));
        assert.ok(result.text.includes(`「無理」：${100 - value}人`));
    }
});

test('rejects malformed answers even below the cutoff, including unsafe sums', async () => {
    const { prepare } = await script;
    for (const data of [null, {}, { hands: null }, { hands: [] }, { hands: '000' }, { hands: 1 }]) {
        assert.throws(() => prepare(data), /Invalid hands tally/);
    }
    for (const key of ['', '00', '0000', 'g01', '12 ', '01\n', '0x1', '-01']) {
        assert.throws(() => prepare({ hands: { [key]: 0 } }), /Invalid hand/);
    }
    for (const count of [-1, 1.5, null, true, '20', [], {}, NaN, Infinity, 2 ** 53]) {
        assert.throws(() => prepare({ hands: { '000': count } }), /Invalid hand/);
    }
    assert.throws(() => prepare({ hands: { '001': Number.MAX_SAFE_INTEGER, '000': 1 } }), /Invalid hand/);
    assert.equal(prepare({ hands: { '000': 0 } }).total, 0);
});

test('both layouts keep the exact note, local photos and larger digits only for the higher percentage', async () => {
    const { prepare, picture } = await script;
    const result = prepare({ hands: { '800': 6100, '020': 2000, '000': 1900 } });
    const note = '<div>日本：このゲームで答えた人から無作為に選んだ1,000人。</div><div>代表的な調査ではありません。</div><div>アメリカ：YouGov、2021年4月、1,224人。</div>';
    for (const wide of [false, true]) {
        const html = picture(result, { wide });
        assert.ok(html.includes(wide ? 'width: 1200px; height: 675px' : 'width: 1080px; height: 1350px'));
        assert.ok(html.includes(`<footer>${note}</footer>`));
        assert.ok(html.includes('素手で勝てる気がする？'));
        assert.ok(html.includes('アメリカの調査と同じことを、日本でも聞いてみた。'));
        assert.doesNotMatch(html, /サンプル|https?:\/\//);
        const plates = html.split('<article>').slice(1);
        assert.equal(plates.length, 7);
        for (const [i, r] of result.rows.entries()) {
            const photo = fs.readFileSync(path.join(__dirname, '../images/animals', r.slug + '.png'));
            assert.ok(plates[i].includes(photo.toString('base64')));
            assert.ok(plates[i].includes(r.name));
        }
        assert.ok(!plates[0].includes('higher')); // goose, 61% each
        assert.ok(plates[1].includes('class="jp higher"'));
        assert.ok(plates[2].includes('class="us higher"'));
    }
});

test('local CLI writes nothing under 500 people, then separate real and marked sample outputs without Chrome', async t => {
    const { main } = await script;
    const { chromium } = await import('playwright');
    t.mock.method(chromium, 'launch', async () => { throw new Error('Offline HTML test'); });
    t.mock.method(globalThis, 'fetch', () => assert.fail('Offline runs must not fetch'));
    const dir = fs.mkdtempSync(path.join(__dirname, 'ja-hands-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'hands.json'), out = path.join(dir, 'out');
    const read = name => fs.readFileSync(path.join(out, name), 'utf8');
    const lines = [];
    const run = args => main([...args, '--out', out], line => lines.push(line));
    fs.writeFileSync(file, JSON.stringify({ hands: { '000': 4990 } }));
    await run(['--from', file]);
    assert.match(lines[0], /499 people counted, it takes 500/);
    assert.equal(fs.existsSync(out), false);
    fs.writeFileSync(file, JSON.stringify({ hands: { '000': 4990, fff: 10 } }));
    await run(['--from', file]);
    assert.match(lines[1], /1080×1350/);
    assert.equal(read('ja-hands.txt'), lines[2]);
    assert.ok(read('ja-hands.html').includes('無作為に選んだ500人'));
    await run(['--sample', '--wide']);
    assert.match(lines[3], /1200×675/);
    assert.match(lines[4], /^サンプル\n/);
    assert.equal(read('ja-hands-wide-sample.txt'), lines[4]);
    assert.ok(read('ja-hands-wide-sample.html').includes('<strong>サンプル</strong>'));
    await assert.rejects(run(['--from', file, '--sample']), /either/);
});
