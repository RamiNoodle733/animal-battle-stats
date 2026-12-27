'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const boards = require('../data/boards.json');
const credits = require('../data/rare/credits.json');
const common = import('../astro/src/lib/common-spawn.mjs');
const rare = import('../astro/src/lib/rare.mjs');
const dir = path.join(__dirname, '../data');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, 'rare', name + '.json'), 'utf8'));
const books = new Map();
async function ask(id, name) {
    const { ASKS, filesFor, bookOf } = await rare;
    const { ruleOf, judgeBoard } = await common;
    const { traitWord } = await import('../astro/src/lib/trait-word.mjs');
    name = traitWord(id, name);
    const files = filesFor(name);
    if (!books.has(files.join())) books.set(files.join(), bookOf(...files.map((file) => read('names/' + file))));
    return judgeBoard(ruleOf(id, ASKS[id] ? null : read('traits/' + id)), boards[id], name, books.get(files.join()));
}

test('ten different animals in order, all accepted under the name on their plate', async () => {
    const { ORDER, BAD, rankOf, animalOf } = await common;
    const { example } = await import('../astro/src/lib/rare-lists.mjs');
    const { PIG } = await import('../scripts/families.mjs');
    const { LEAD, PHOTO } = await import('../scripts/boards/hand.mjs');
    assert.deepEqual(Object.keys(boards), ORDER);
    let bare = 0;
    for (const [id, one] of Object.entries(boards)) {
        const board = { id, ...one };
        assert.equal(board.top.length, 10, id);
        assert.deepEqual(Object.keys(one), ['question', 'top', 'more']);
        const animals = [...board.top.map(animalOf), ...board.more];
        assert.equal(new Set(animals).size, animals.length, id);
        assert.ok(board.more.length <= 30 && board.more.length > 0, id);
        for (const [i, name] of board.more.entries()) {
            assert.equal(typeof name, 'string');
            assert.equal(rankOf(board, { name }), i + 11, id + ': ' + name);
        }
        assert.doesNotMatch(board.question, BAD);
        for (const [i, [name, photo, as]] of board.top.entries()) {
            const got = await ask(id, name);
            const label = id + ': ' + name;
            assert.equal(got.is, 'yes', label);
            assert.equal(board.top[i].length, as ? 3 : 2);
            assert.equal(rankOf(board, got), i + 1, label);
            if (as) assert.equal(rankOf(board, await ask(id, as)), i + 1, label + ' as ' + as);
            if (!PHOTO[name]) assert.equal(got.photo || 0, photo, label);
            if (photo) assert.ok(credits[photo], label); else bare++;
            assert.ok(LEAD[id]?.split(',').includes(name) || example(id, name), label);
            assert.doesNotMatch(name, PIG);
            assert.doesNotMatch(name, BAD);
        }
    }
    assert.ok(bare > 0, 'names with no photo still make the ten');
    assert.ok(gzipSync(fs.readFileSync(path.join(dir, 'boards.json'))).length <= 45000);
});

test('pinned deals stay put and a round never repeats a board, a letter or a single group', async () => {
    const { FIRST, ORDER, roundOf, family, friend, verdict } = await common;
    const { newCode, dealer } = await import('../astro/src/lib/again.mjs');
    assert.deepEqual(roundOf('k7m2x'), ['anybird', 'spots', 'africa']);
    assert.deepEqual(roundOf(FIRST), ['farm', 'stripes', 'extinct']);
    const random = dealer('test');
    const seen = new Set();
    for (let i = 0; i < 5000; i++) {
        const code = newCode(random);
        const ids = roundOf(code);
        assert.equal(ids.length, 3);
        assert.equal(new Set(ids.map(family)).size, 3, code);
        assert.deepEqual(roundOf(code), ids);
        for (const id of ids) { assert.ok(boards[id]); seen.add(id); }
    }
    assert.equal(seen.size, ORDER.length);
    assert.deepEqual(friend('#beat-22-k7m2x'), { found: 22, code: 'k7m2x' });
    assert.equal(friend('#beat-0-k7m2x').found, 0);
    assert.equal(friend('#beat-31-k7m2x'), null);
    assert.equal(friend('#beat-2-abcde'), null);
    assert.equal(new Set(Array.from({ length: 31 }, (_, i) => verdict(i))).size, 10);
});

test('a place belongs to the animal, including its other names', async () => {
    const { rankOf } = await common;
    const place = async (id, word) => { const got = await ask(id, word); assert.equal(got.is, 'yes', id + ': ' + word); return rankOf({ id, ...boards[id] }, got); };
    for (const [id, word, rank] of [
        ['farm', 'cow', 1], ['farm', 'bull', 1], ['farm', 'horses', 3], ['farm', 'Suffolk Punch', 3], ['stripes', 'zebra', 1], ['stripes', 'snake', null], ['stripes', 'cat', null], ['flippers', 'california sea lion', 9],
        ['australia', 'kangaroo', 1], ['k', 'orca', 3], ['p', 'giant panda', 3], ['p', 'dove', 1], ['ocean', 'whale', 2], ['shark', 'great white', 1], ['faster', 'cheetah', 1], ['arctic', 'polar bear', 1]
    ]) assert.equal(await place(id, word), rank, id + ': ' + word);
    assert.equal(rankOf(boards.ocean, { name: 'Another' }), null);
    // One kind of what stands on a line opens it.
    for (const [id, line, words] of [
        ['bigger', 'Elephant', 'african elephant,asian elephant'], ['bigger', 'Whale', 'blue whale,killer whale,humpback whale'], ['bigger', 'Bear', 'grizzly bear,polar bear'], ['africa', 'Rhinoceros', 'black rhino,white rhino'],
        ['africa', 'Elephant', 'african elephant'], ['nocturnal', 'Owl', 'barn owl'], ['nocturnal', 'Bat', 'fruit bat'], ['blood', 'Bat', 'vampire bat'], ['faster', 'Dog', 'greyhound,german shepherd'], ['extinct', 'Tyrannosaurus', 't rex,t-rex,tyrannosaurus rex'], ['dino', 'Tyrannosaurus', 't rex'], ['faster', 'Horse', 'thoroughbred'],
        ['insect', 'Fly', 'house fly,fruit fly'], ['insect', 'Bee', 'honey bee,bumblebee'], ['insect', 'Ant', 'fire ant'], ['mammal', 'Dog', 'golden retriever,poodle'], ['mammal', 'Cat', 'siamese cat'], ['ocean', 'Turtle', 'sea turtle'],
        ['ocean', 'Shark', 'hammerhead shark,great white shark'], ['horns', 'Goat', 'mountain goat'], ['horns', 'Deer', 'white tailed deer'], ['primate', 'Gorilla', 'mountain gorilla'], ['desert', 'Camel', 'dromedary,bactrian camel'],
        ['arctic', 'Fox', 'arctic fox'], ['arctic', 'Wolf', 'arctic wolf'], ['arctic', 'Seal', 'harp seal'], ['flippers', 'Seal', 'harbor seal'], ['cat', 'Tiger', 'bengal tiger'], ['sting', 'Bee', 'honey bee'], ['snake', 'Cobra', 'king cobra'],
        ['webbed', 'Duck', 'duck'], ['farm', 'Cow', 'holstein,jersey cow,angus,longhorn,highland cow'], ['farm', 'Goat', 'boer goat,pygmy goat'], ['farm', 'Sheep', 'merino,suffolk sheep'], ['farm', 'Chicken', 'leghorn,rhode island red,silkie,bantam,hen,rooster'], ['farm', 'Duck', 'mallard,pekin duck'], ['farm', 'Rabbit', 'holland lop,flemish giant'], ['wolf', 'Fox', 'fennec fox']
    ]) for (const word of words.split(',')) assert.equal(boards[id].top[await place(id, word) - 1]?.[0], line, id + ': ' + word);
    // Not when only the last word is the same, and not where the first letter counts.
    for (const [id, line, word] of [['mammal', 'Lion', 'sea lion'], ['mammal', 'Dog', 'prairie dog'], ['mammal', 'Cat', 'meerkat'], ['mammal', 'Cow', 'sea cow'], ['b', 'Bear', 'black bear'], ['anybird', 'Turkey', 'turkey vulture']]) {
        const rank = await place(id, word);
        assert.ok(!rank || boards[id].top[rank - 1]?.[0] !== line, id + ': ' + word);
    }
});

test('the best forgotten place wins, then the earlier board, with one photo per animal', async () => {
    const { forgotten } = await common;
    const missed = [
        { index: 3, row: ['Hippo', 0, 'Hippopotamus'] }, { index: 4, row: ['Cat', 0] },
        { index: 0, row: ['Horse', 0] }, { index: 0, row: ['Hippopotamus', 0] }
    ];
    assert.deepEqual(forgotten(missed).map(([name]) => name), ['Horse', 'Hippopotamus', 'Cat']);
});

test('the extra box answers fit without putting the new names on list pages', async () => {
    const { example } = await import('../astro/src/lib/rare-lists.mjs');
    const lists = require('../data/rare-lists.json');
    const coast = 'Octopus,Squid,Seahorse,Starfish,Stingray,Ray,Eel,Lobster';
    const extra = {
        bigger: 'Bear,Shark,Crocodile,Alligator,Ostrich,Gorilla,Dolphin,Giant panda',
        faster: 'Dog,Cat,Bear,Fox,Rabbit,Rhinoceros,Kangaroo,Polar bear,Elephant,Hippopotamus,Gorilla,Cow,Goat',
        nocturnal: 'Fox,Beaver,Scorpion,Toad,Frog,Leopard,Cat,Lion,Hippopotamus,Spider,Wolf,Snake,Cockroach,Cricket,Octopus',
        ocean: 'Ray,Stingray,Polar bear', sting: 'Ray', hibernate: 'Mouse,Wasp', stripes: 'Snake', arctic: 'Duck,Swan,Eagle,Mosquito,Jellyfish,Crab',
        desert: 'Rabbit,Rat,Ant,Eagle,Cat,Bat,Bee,Wasp,Fly', farm: 'Dog,Cat,Bee,Buffalo,Bison,Deer,Pigeon,Peacock,Camel',
        africa: 'Dog,Cat,Donkey,Buffalo,' + coast, southamerica: 'Wolf,Bear,Dog,Raccoon,Cat,' + coast,
        northamerica: 'Sheep,Goat,Cat,Buffalo,' + coast, australia: coast, asia: 'Buffalo'
    };
    for (const [id, list] of Object.entries(extra)) {
        const { names, also } = read('traits/' + id);
        assert.equal(new Set([...names, ...also]).size, names.length + also.length);
        for (const word of list.split(',')) {
            assert.equal((await ask(id, word)).is, 'yes', id + ': ' + word);
            assert.ok(!example(id, word) || !JSON.stringify(lists[id]).includes(JSON.stringify(word)), id + ': ' + word);
        }
    }
    assert.equal((await ask('africa', 'buffalo')).name, 'African buffalo');
    assert.equal((await ask('asia', 'buffalo')).name, 'Water buffalo');
    assert.equal((await ask('africa', 'American bison')).is, 'no');
});

test('the opposite list links, names, counters and sitemap dates', async () => {
    const { KINDS } = await import('../astro/src/lib/krillion-opposite.mjs');
    const { OTHERS, ENDLESS } = await import('../astro/src/lib/krillion-list.mjs');
    const { countedAs } = await import('../astro/src/lib/counted.mjs');
    const others = KINDS.flatMap(({ games }) => games);
    assert.deepEqual(others.map(({ name }) => name), ['Crowdict', 'Hivemind', 'Wonderhop', 'Unkrillion']);
    for (const game of others) assert.ok(fs.existsSync(path.join(__dirname, '../images/animals', game.animal + '.png')));
    assert.equal(OTHERS.find((one) => one.name === 'Crowdict').url, 'https://crowdict.com/');
    assert.equal(ENDLESS.flatMap(({ games }) => games).find((one) => one.name === 'Crowdict').url, 'https://crowdict.com/unlimited');
    for (const name of ['common_start', 'common_finish', 'share']) assert.equal(countedAs(name), name);
    for (const page of ['/common-spawn', '/games-like-krillion/opposite']) assert.equal(require('../data/page-updates.json')[page], '2026-12-27');
});
