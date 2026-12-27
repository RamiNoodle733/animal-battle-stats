'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const boards = require('../data/boards.json');
const { dealer } = require('../astro/src/lib/again.mjs');
const { commonReader, dealBoards, inbox, latecomer, makeBoard, question, standings } = require('../astro/src/lib/common-chat.mjs');
const { LOBBY, boardId, isCommon, myLines, owners, results, slugOf } = require('../astro/src/lib/common-room.mjs');
const { ORDER, forgotten } = require('../astro/src/lib/common-spawn.mjs');
const { cleanEach, cleanNow } = require('../astro/src/lib/room.mjs');
const { sendable, wordsOf } = require('../astro/src/lib/rare-chat.mjs');
const file = (name) => path.resolve(__dirname, '..', name);
const read = commonReader(async (start) => {
    const p = file(`data/rare/names/${start}.json`);
    return fs.existsSync(p) ? require(p) : { animals: [], names: [] };
}, boards, async (id) => require(file(`data/rare/traits/${id}.json`)));

test('all three boards come from the game and avoid the previous eight rounds', () => {
    const next = dealer('rw2r6');
    const lately = [];
    for (let i = 0; i < 200; i++) {
        const ids = dealBoards(lately, next);
        assert.equal(new Set(ids).size, 3);
        for (const id of ids) assert.ok(ORDER.includes(id) && !lately.slice(-24).includes(id), id);
        lately.push(...ids);
    }
});

test('the room carries every question and all ten answers on every board', async () => {
    assert.equal(cleanNow({ step: 'wait', slug: LOBBY }).slug, LOBBY);
    assert.ok(isCommon(LOBBY) && !isCommon('rare-lobby') && !isCommon('common-carp') && !isCommon(null));
    const questions = new Set();
    for (const id of ORDER) {
        const slug = slugOf(id);
        assert.equal(boardId(slug), id);
        assert.equal(cleanNow({ step: 'vote', slug }).slug, slug);
        const ask = question(id, boards[id]);
        assert.match(ask, /^Name (a|an) /);
        questions.add(ask);
        for (const [i, [name]] of boards[id].top.entries()) {
            const typed = wordsOf(sendable(name));
            assert.equal((await read(id, typed)).rank, i + 1, `${id}: ${typed}`);
        }
    }
    assert.equal(questions.size, ORDER.length);
    assert.equal(question('farm', boards.farm), 'Name a farm animal');
});

test('the first to name a kind owns the plain line, with points for each find', async () => {
    const board = makeBoard('farm', boards.farm);
    for (const word of ['cow', 'COW!!', 'what about a cow lol', 'what about a Holstein lol']) assert.equal((await read('farm', word)).rank, 1);
    assert.equal((await read('bigger', 'African elephant')).rank, 1);
    assert.equal((await read('faster', 'Golden Retriever')).rank, 3);
    const say = async (who, text) => board.say(who, who, await read('farm', text));
    assert.equal((await say('ゆうた', 'Holstein')).points, 100);
    assert.equal(await say('Björn', 'cow'), 'Cow is open already.');
    assert.equal((await say('Björn', 'chicken')).points, 90);
    assert.equal((await say('ゆうた', 'goose')).points, 10);
    assert.deepEqual(standings(board.claims).map(({ name, points, lines }) => [name, points, lines]), [['ゆうた', 110, 2], ['Björn', 90, 1]]);
});

test('refusals and lower ranks use dictionary words, never the message', async () => {
    const say = async (id, text) => makeBoard(id, boards[id]).say('a', 'Kevin', await read(id, text));
    assert.equal(await say('stripes', 'what about a lion lol'), 'Lion. No stripes on that one.');
    assert.equal(await say('stripes', 'okapi'), `Okapi fits, but it’s number ${11 + boards.stripes.more.indexOf('Okapi')}.`);
    assert.equal(await say('farm', 'dog'), 'Dog fits, but it isn’t in the top ten.');
    assert.equal(await say('farm', 'zzqxzzqx'), '');
    assert.equal(await say('farm', 'warthog'), 'No pigs in this one. Try another.');
    const script = fs.readFileSync(file('astro/src/scripts/common-chat.js'), 'utf8');
    assert.doesNotMatch(script.replace(/^.*\.innerHTML = qrSvg.*$/m, ''), /innerHTML|insertAdjacentHTML|outerHTML/);
    assert.match(script, /small'\).textContent = claim\?\.name/);
});

test('late messages can only open covered lines, and the highest forgotten line wins across boards', async () => {
    const board = makeBoard('farm', boards.farm);
    const cow = await read('farm', 'cow');
    assert.equal(board.say('a', 'A', cow, true).points, 100);
    assert.equal(board.say('b', 'B', cow, true), '');
    assert.equal(board.reveal(1), null);
    const missed = [board.reveal(10), board.reveal(2)];
    assert.equal(board.say('b', 'B', await read('farm', 'chicken'), true), '');
    assert.equal(board.say('b', 'B', await read('farm', 'mule'), true), '');
    assert.equal(board.claims.length, 1);
    const other = makeBoard('stripes', boards.stripes);
    missed.push(other.reveal(2));
    assert.equal(forgotten(missed)[0][0], 'Chicken');
    missed.push(other.reveal(1));
    assert.equal(forgotten(missed)[0][0], 'Zebra');
    // Said on another board, also as one kind of it, or typed where it was wrong: nobody forgot that one.
    assert.equal(forgotten(missed, new Map([['zebras', { is: 'no' }]]))[0][0], 'Chicken');
    assert.equal(forgotten(missed, new Map([['plains zebra', { is: 'yes', name: 'Plains zebra' }]]))[0][0], 'Chicken');
    assert.equal(forgotten(missed, new Map([['zebra', { is: 'no' }], ['bantam', { is: 'yes', name: 'Bantam' }]])).some(([name]) => /Zebra|Chicken/.test(name)), false);
});

test('live on YouTube a line that turned over by itself still gets a name, and an answer to the last board is no mistake', async () => {
    const board = makeBoard('farm', boards.farm, true);
    const chicken = await read('farm', 'chicken');
    assert.ok(board.reveal(2));
    assert.equal(board.say('a', 'A', chicken, true).points, 90);
    assert.equal(board.say('b', 'B', chicken, true), '');
    assert.equal(board.say('b', 'B', await read('farm', 'dog'), true), '');
    assert.equal(board.claims.length, 1);
    const judge = latecomer(read, boards, 'stripes', 'farm');
    assert.equal((await judge('goat')).before, 'Goat');
    for (const word of ['zebra', 'okapi', 'lion']) assert.equal((await judge(word)).before, undefined, word);
    assert.equal((await latecomer(read, boards, 'stripes')('goat')).before, undefined);
});

test('a crowd shares one lookup and an earlier message wins even if its lookup finishes last', async () => {
    let finish, calls = 0;
    const board = makeBoard('farm', boards.farm);
    const slow = new Promise((resolve) => { finish = resolve; });
    const say = inbox(async (word) => {
        calls++;
        if (word === 'Holstein') await slow;
        return { is: 'yes', rank: 1 };
    }, (...args) => board.say(...args));
    const first = say('a', '<b>first</b>', 'Holstein');
    const crowd = Array.from({ length: 1000 }, (_, i) => say(i, 'Other', i % 2 ? 'COW' : ' cow '));
    finish();
    await Promise.all([first, ...crowd]);
    assert.equal(calls, 2);
    assert.equal(board.claims.length, 1);
    assert.equal(board.claims[0].name, '<b>first</b>');
});

test('room results preserve all ten owners and scores above the server cap', () => {
    const board = makeBoard('farm', boards.farm);
    for (let rank = 1; rank <= 10; rank++) board.say('room:a', 'Goose 41', { is: 'yes', rank });
    const { used } = cleanNow({ step: 'result', used: owners(board.claims) });
    assert.deepEqual(myLines(used, 'Goose 41'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(myLines(used, 'Goose 4'), []);
    const all = standings([...board.claims, ...board.claims, ...board.claims]);
    assert.equal(all[0].points, 1650);
    assert.deepEqual(cleanEach(results(all)), [['a', 165, 1]]);
});
