const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rules = import('../astro/src/lib/rare.mjs');
const dir = path.resolve(__dirname, '../data/rare/names');
async function book(word) {
    const { filesFor, bookOf } = await rules;
    const files = filesFor(word).map(id => path.join(dir, id + '.json')).filter(f => fs.existsSync(f));
    return bookOf(...files.map(f => JSON.parse(fs.readFileSync(f, 'utf8'))));
}

test('corrected guesses show the right animal and keep the old points only on the old question', async () => {
    const { judge, pointsOf } = await rules;
    for (const [id, word, name, old] of [
        ['hasq', 'tasmanian quoll', 'Eastern quoll', 88],
        ['anyfish', 'kingklip', 'Kingklip', 100],
        ['dog', 'frenchies', 'French Bulldog', 96],
        ['insect', 'skeeter', 'Mosquito', 42],
        ['anybird', 'cockies', 'Cockatoo', 10],
        ['bird', 'moonbird', 'Moonbird', 74]
    ]) {
        const got = judge(id, word, await book(word));
        assert.equal(got.name, name, word);
        assert.equal(got.points, old, word);
        assert.equal(got.slip, undefined, word);
    }
    const quoll = judge('marsupial', 'tasmanian quoll', await book('tasmanian quoll'));
    assert.equal(quoll.name, 'Eastern quoll');
    assert.equal(quoll.points, pointsOf(quoll.looks));
    assert.equal(judge('anybird', 'tasmanian quoll', await book('tasmanian quoll')).is, 'no');
});

test('buffalo belongs to each appropriate list and snapper still names both animals', async () => {
    const { judge, judgeBy } = await rules;
    for (const name of ['American bison', 'African buffalo', 'Water buffalo']) {
        assert.equal(judgeBy({ only: new Set([name]) }, 'buffalo', await book('buffalo')).name, name);
    }
    assert.equal(judge('s', 'snapper', await book('snapper')).points, 54);
    assert.equal(judge('turtle', 'snapper', await book('snapper')).name, 'Snapping turtle');
});

test('common names need no guess, and a coat is no breed', async () => {
    const { judge, keyOf } = await rules;
    for (const word of ['huntsman', 'chiton', 'winkle', 'comb jelly', 'plankton', 'trilobite', 'kissing bug', 'water flea', 'house centipede', 'farm dog', 'glass eel', 'lioness']) {
        const names = await book(word);
        assert.ok(names.has(keyOf(word)), word);
        assert.equal(judge(word[0], word, names).is, 'yes', word);
    }
    for (const [id, word] of [['spider', 'camel spider'], ['catbreed', 'tabby'], ['horse', 'palomino'], ['insect', 'water flea'], ['insect', 'house centipede']]) {
        assert.notEqual(judge(id, word, await book(word)).is, 'yes', word);
    }
    for (const [word, points] of [['hammerhead', 34], ['thresher', 42]]) assert.equal(judge('shark', word, await book(word)).points, points);
});

test('a feather boa is clothing and ax is the US spelling of axe', async () => {
    const { judge } = await rules;
    for (const [id, word] of [['clothes', 'boa constrictor'], ['tool', 'axolotl']]) {
        assert.equal(judge(id, word, await book(word)).is, 'yes', word);
    }
});

test('display spelling preserves stable list names and regional meanings', async () => {
    const { judge } = await rules;
    for (const [id, word, name] of [
        ['mammal', 'equine', 'Equine'], ['r', 'roly poly', 'Roly-poly'],
        ['g', 'giant african snail', 'Giant African snail'],
        ['spider', 'daddy long legs', 'Daddy longlegs'], ['insect', 'daddy long legs', 'Crane fly']
    ]) assert.equal(judge(id, word, await book(word)).name, name, word);
});
