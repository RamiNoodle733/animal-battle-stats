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

test('the farm box knows every breed and shows the sixty most viewed', async () => {
    const { breeds } = await import('../scripts/rare-names/breeds.mjs');
    const { judgeBoard, rankOf } = await import('../astro/src/lib/common-spawn.mjs');
    const board = { id: 'farm', ...require('../data/boards.json').farm };
    const { bookOf, filesFor, judgeBy, judge, keyOf, pointsOf } = await rules;
    const { names, also } = require('../data/rare/traits/farm.json');
    const rule = { only: new Set([...names, ...also]) };
    const featured = require('../data/rare-lists.json').farm.kinds.farmBreeds;
    assert.deepEqual(featured.map(([name]) => name), [...breeds].sort((a, b) => b.views - a.views).slice(0, 60).map(b => b.name));
    const books = new Map();
    for (const { name, views, groups, questions, farm } of breeds) {
        const ids = filesFor(name);
        if (!books.has(ids.join())) books.set(ids.join(), bookOf(...ids.map(id => require(path.join(dir, id + '.json')))));
        const words = books.get(ids.join());
        const got = judgeBy(rule, name, words);
        assert.equal(got.name, name, name);
        const rank = rankOf(board, judgeBoard(rule, board, name, words));
        assert.equal(rank <= 10 ? board.top[rank - 1]?.[0] : board.more[rank - 11], farm, name);
        assert.equal(got.slip, undefined, name);
        assert.equal(got.points, pointsOf(got.looks), name);
        const entry = words.get(keyOf(name)).find(one => one.animal[0] === name).animal;
        if (entry[6]?.farm) {
            assert.equal(got.looks, views, name);
            assert.equal(got.photo, 0, name);
        }
        assert.equal(judge(groups.includes('M') ? 'mammal' : 'anybird', name, words).name, name, name);
        if (groups.includes('u')) assert.equal(judge('duck', name, words).name, name, name);
        for (const id of ['place', 'colour', 'food', 'named', 'body', 'job']) {
            assert.equal(judge(id, name, words).is === 'yes', questions.split(' ').includes(id), id + ': ' + name);
        }
    }
});

test('farm aliases keep the breed, and shared words keep their earlier meanings', async () => {
    const { judge } = await rules;
    for (const [id, word, expected] of [
        ['mammal', 'holstein cows', 'Holstein Friesian'], ['mammal', 'jersey cow', 'Jersey cattle'],
        ['mammal', 'ankole cattle', 'Ankole cattle'], ['mammal', 'holland lop bunny', 'Holland Lop rabbit'],
        ['mammal', 'angora', 'Turkish Angora'], ['horse', 'charolais', 'Charolais horse'],
        ['mammal', 'charolais', 'Cattle'], ['anybird', 'leghorn hen', 'Leghorn chicken'],
        ['anybird', 'silkies', 'Silkie'], ['anybird', 'orpington', 'Orpington chicken'],
        ['mammal', 'boer goats', 'Boer goat'], ['mammal', 'alpine goat', 'Alpine goat']
    ]) {
        const got = judge(id, word, await book(word));
        assert.equal(got.name, expected, word);
        assert.equal(got.slip, undefined, word);
    }
});

test('pigs and peccaries don’t count under their Latin names either, a seal and a capybara with the same ending do', async () => {
    const { judge } = await rules;
    for (const word of ['pig', 'Sus scrofa vittatus', 'Phacochoerus africanus', 'Platygonus', 'Babyrousa celebensis', 'Pecari tajacu', 'Kubanochoerus gigas', 'Tayassuidae']) {
        assert.equal(judge('mammal', word, await book(word)).is, 'pig', word);
    }
    for (const word of ['Halichoerus grypus', 'Neochoerus', 'Hydrochoerus hydrochaeris']) assert.notEqual(judge('mammal', word, await book(word)).is, 'pig', word);
});
