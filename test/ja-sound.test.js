'use strict';

// 初耳アニマル knows a name by its sound, too: サイドワインダー, ロクソドンタ, ウンボニア. The same look-up runs on the page and on the server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const folder = 'data/rare/abroad/ja/sound';
const words = read('test/ja-sound-words.json');
const game = read('data/rare/abroad/ja/game.json');
const all = import('../astro/src/lib/rare-abroad.mjs').then(async ({ makeTongue }) => ({
    rules: makeTongue('ja', game, game.count), ...await import('../astro/src/lib/ja-sound.mjs')
}));
const boxes = new Map();
const boxFor = (name) => { if (!boxes.has(name)) boxes.set(name, fs.existsSync(path.join(root, folder, name + '.json')) ? read(`${folder}/${name}.json`) : {}); return boxes.get(name); };
const starts = new Map();
const bookFor = (rules, name, id) => rules.bookOf(...rules.filesFor(name, id).map((start) => {
    const file = `data/rare/abroad/ja/names/${start}.json`;
    if (!starts.has(start)) starts.set(start, fs.existsSync(path.join(root, file)) ? read(file) : { animals: [], names: [] });
    return starts.get(start);
}));
// What the game says to a name: the book first, then its sound.
async function ask(id, typed) {
    const { rules, soundBox, soundOf, judgeSound } = await all;
    const got = rules.judge(id, typed, bookFor(rules, typed, id));
    if (got.is !== 'unknown' || !soundBox(typed)) return got;
    const found = soundOf(typed, boxFor(soundBox(typed)));
    return (found && judgeSound(id, typed, rules, found, found.name && bookFor(rules, found.name, id).get(rules.clean(found.name)))) || got;
}
// Under the first question it fits: no question takes every animal.
const ASKS = ['mammal', 'anybird', 'anyfish', 'reptile', 'amphibian', 'insect', 'spider', 'dino', 'squid', 'crab', 'shark', 'whale', 'four', 'five', 'six', 'long', 'endsn'];
async function askAny(typed) {
    let first;
    for (const id of ASKS) { const got = await ask(id, typed); if (got.is === 'yes') return { ...got, id }; first ||= got; }
    return first;
}

test('English, Latin and differently spelled names count as the animal they are', async () => {
    const { rules } = await all;
    for (const [typed, what] of words.found) {
        const got = await askAny(typed);
        assert.equal(got.is, 'yes', typed + ' ' + JSON.stringify(got));
        if (what.startsWith('= ')) {
            const own = bookFor(rules, what.slice(2)).get(rules.clean(what.slice(2)))[0].animal;
            assert.ok([own[0], what.slice(2)].includes(got.hiddenId || got.name), typed + ' ' + JSON.stringify(got));
            assert.ok((got.looks || 0) >= (own[1] || 0), typed + ' pays like the animal it is');
        } else if (!bookFor(rules, typed).get(rules.clean(typed))) { // (some of them stand in the book by now)
            const latin = what.split(' ')[1].replace(/_/g, ' ');
            assert.deepEqual([got.name, got.latin, got.hiddenId, got.looks], [typed, latin, latin, null]);
            assert.equal(rules.pointsOf(got.looks), 100);
        }
    }
});

test('words that are no animal stay unknown', async () => {
    const { rules } = await all;
    const mine = [...words.nothing, ...(game.words.nothing || []), ...game.words.human, ...Object.values(game.words.no_words || {}).flat().filter((word) => typeof word === 'string')];
    for (const typed of mine) {
        // (some of them stand in the book itself by now, or are turned down by their own rule)
        for (const id of ASKS) if (rules.judge(id, typed, bookFor(rules, typed, id)).is === 'unknown') assert.equal((await ask(id, typed)).is, 'unknown', id + ' ' + typed);
    }
});

test('no pig comes in by its English or Latin name', async () => {
    const { rules } = await all;
    for (const typed of read('scripts/rare-abroad/fix/ja.json').pig_sounds) assert.notEqual((await askAny(typed)).is, 'yes', typed);
    for (const file of fs.readdirSync(path.join(root, folder))) for (const name of Object.values(boxFor(file.replace('.json', '')).ways)) assert.ok(!rules.isPig(name), name);
});

test('every other spelling leads to an animal of our book, and every list is light enough', async () => {
    const { rules, boxOf } = await all;
    const files = fs.readdirSync(path.join(root, folder));
    let ways = 0, genera = 0, lost = [];
    for (const file of files) {
        const name = file.replace('.json', ''), box = boxFor(name);
        assert.match(file, /^[0-9a-f]{2}\.json$/);
        assert.ok(zlib.gzipSync(JSON.stringify(box)).length < 20 * 1024, file);
        for (const [key, animal] of Object.entries(box.ways)) {
            ways++;
            assert.equal(boxOf(key), name);
            if (!bookFor(rules, animal).get(rules.clean(animal))) lost.push(key + ' ' + animal);
        }
        for (const [key, row] of Object.entries(box.latin)) {
            genera++;
            assert.equal(boxOf(key), name);
            assert.match(row, /^[A-Z][a-z-]+(_[a-z-]+)*( [a-zA-Z]+)?$/);
        }
    }
    assert.deepEqual(lost.slice(0, 5), [], lost.length + ' lead nowhere');
    assert.ok(ways > 80000 && genera > 36000, `${ways} ${genera}`);
});

test('an animal is called what people call it, not by its family or a sign nobody sees', async () => {
    const { rules } = await all;
    for (const [id, typed] of [['crab', 'ダンゴムシ'], ['insect', 'ハナアブ'], ['anyfish', 'ハリセンボン']]) {
        const got = rules.judge(id, typed, bookFor(rules, typed, id));
        assert.deepEqual([got.is, got.name, got.said], ['yes', typed, undefined], typed);
        assert.match(got.hiddenId, /科$/);
    }
    for (const [typed, is] of [['スズメバチ', 'スズメバチ'], ['トンボ', 'トンボ'], ['オオスズメバチ', 'オオスズメバチ']]) assert.equal(rules.judge('insect', typed, bookFor(rules, typed, 'insect')).name, is);
    const { instead, gone } = read('scripts/rare-abroad/fix/ja.json');
    for (const file of fs.readdirSync(path.join(root, 'data/rare/abroad/ja/names'))) {
        const { animals, names } = read('data/rare/abroad/ja/names/' + file);
        for (const line of names) {
            const at = line.lastIndexOf('|'), [name] = animals[line.slice(at + 1)];
            assert.doesNotMatch(name, /[\u200b-\u200f\u2060\ufeff#]/, file + ' ' + name);
            assert.ok(!instead[name] && !gone.includes(name) && !gone.includes(line.slice(0, at)), file + ' ' + line);
        }
    }
});

test('the server replays such a round like the page, and one animal in two spellings counts once', async () => {
    const { replay } = require('../lib/rare.js');
    const { questionsOn } = await import('../astro/src/lib/rare-day.mjs');
    const { first } = game.plan;
    const play = (day, rows) => replay({ day, typed: questionsOn(day, game.plan).map((id, i) => rows[i] ?? null), tongue: 'ja' }, null, true);
    let counted = 0;
    for (let day = first; day < first + 7; day++) for (const [i, id] of questionsOn(day, game.plan).entries()) for (const name of ['サイドワインダー', 'ウンボニア', 'カンポノタス', 'ロクソドンタ', 'スピノサウラス', 'ジラファ', 'ポエキロテリア']) {
        const here = await ask(id, name);
        counted += here.is === 'yes';
        const there = play(day, { [i]: name });
        assert.equal(Boolean(there?.picks[i]), here.is === 'yes', id + ' ' + name);
        if (here.is === 'yes') assert.equal(there.picks[i][0], here.name);
    }
    assert.ok(counted > 8, counted + ' of them fit the questions of the first week');
});

test('what the counter hears is a name of our book or a Latin one, never the letters somebody typed', async () => {
    const { saidWord } = await import('../astro/src/lib/quiet-guest.mjs');
    globalThis.localStorage = { getItem: () => '0.01' };
    const picks = [{ name: 'ウンボニア', hiddenId: 'Umbonia' }, { name: 'カバ' }, { name: 'サイドワインダー', hiddenId: 'ヨコバイガラガラ' }, { name: 'ダンゴムシ', hiddenId: 'オカダンゴムシ科' }, null];
    assert.equal(saidWord({ kind: 'day', day: 11, picks }, '/ja/rare-spawn'), 'said_11_Umbonia|カバ|ヨコバイガラガラ|ダンゴムシ|');
});
