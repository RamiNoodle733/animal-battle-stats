'use strict';

// Rare Spawn for a stream (/rare-spawn/chat): what the chat writes, who owns an animal, and how a question gets through a room.
// scripts/rare-chat.test.js plays it in a real browser, scripts/rooms-play.test.js with phones.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const plan = require('../data/rare-days.json');
const ladders = require('../data/rare/ladders.json');
const { ASKS, SIZE } = require('../astro/src/lib/rare.mjs');
const { LOBBY, askOf, chatJudge, dealAsks, isRare, makeHunt, makeReader, sendable, shareText, slugOf, wordsOf, wrong } = require('../astro/src/lib/rare-chat.mjs');
const { cleanNow } = require('../astro/src/lib/room.mjs');

const root = path.join(__dirname, '..');
const load = async (start) => { const file = path.join(root, 'data/rare/names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : { animals: [], names: [] }; };
const read = makeReader(load);

test('a line in a chat is an animal, or a sentence with one in it', async () => {
    const shark = async (line) => (await read('shark', line)).name;
    assert.equal(await shark('goblin shark'), 'Goblin shark');
    assert.equal(await shark('GOBLIN SHARK!!!'), 'Goblin shark');
    assert.equal(await shark('!goblin'), 'Goblin shark');
    assert.equal(await shark('what about a goblin shark lol'), 'Goblin shark');
    assert.equal(await shark('@moss is it a goblin shark?'), 'Goblin shark');
    assert.equal(await shark('thresher sharrk'), 'Thresher shark', 'alone in its line it may have a slip in it');
    for (const line of ['lol', 'gg', 'first', 'hello everyone', 'I love this stream', 'https://example.com/shark', '', '   ', 'a'.repeat(500), 'zzqx zzqx']) assert.notEqual((await read('shark', line)).is, 'yes', line);
    // In every question: a word beside the name never makes another animal out of it.
    for (const id of Object.keys(ASKS)) for (const [name] of ladders[id]) {
        const { name: own } = await read(id, name);
        for (const line of [`lol ${name}`, `${name} lol`]) assert.equal((await read(id, line)).name, own, `${id}: ${line}`);
    }
    assert.equal((await read('bear', 'asain black bear')).name, 'Asian black bear', 'and a slip in the first word is still a slip');
    assert.equal((await read('wolf', 'gry wolf')).name, (await read('wolf', 'gray wolf')).name);
    assert.equal((await read('shark', 'goose')).is, 'no');
    assert.match(wrong('shark', 'james', await read('shark', 'james')), /^james won’t save you here/);
    assert.match(wrong('shark', 'warthog', await read('shark', 'warthog')), /No pigs/);
    assert.equal(wrong('shark', 'goose', { is: 'no' }), ASKS.shark[1]);
});

test('what a chat says all day is no answer, and every animal still is', async () => {
    const { TALK } = require('../astro/src/lib/chat-talk.mjs');
    const heard = makeReader(load, chatJudge, undefined, TALK);
    for (const id of Object.keys(ASKS)) {
        for (const line of ['come on', 'chart', 'COME ON!!', 'the car', 'lets go', 'how are you', 'lol no way', 'hello everyone', 'oh my', 'what is that', 'bro', 'gg wp', 'halo bang', 'say hi to my brother']) {
            assert.notEqual((await heard(id, line)).is, 'yes', id + ': ' + line);
        }
        for (const [name] of ladders[id]) for (const line of [name, name + ' lol', 'come on ' + name]) {
            assert.equal((await heard(id, line)).name, (await heard(id, name)).name, id + ': ' + line);
            assert.equal((await heard(id, name)).name, (await makeReader(load, chatJudge)(id, name)).name, id + ': ' + name);
        }
    }
    assert.equal((await heard('shark', 'what about a goblin shark lol')).name, 'Goblin shark');
});

test('an animal belongs to whoever says it first, and everybody gets the points of their rarest one', async () => {
    const hunt = makeHunt();
    const say = async (person, line) => hunt.say(person, person.toUpperCase(), await read('shark', line));
    assert.ok((await say('a', 'great white')).claim);
    const again = await say('b', 'great white shark');
    assert.equal(again.claim, null);
    assert.equal(again.by.name, 'A');
    await say('b', 'nurse shark');
    await say('b', 'milk shark');
    await say('c', 'great white');
    assert.deepEqual(hunt.ranking().map(({ got, name }) => [got.name, name]), [['Milk shark', 'B'], ['Nurse shark', 'B'], ['Great white shark', 'A']]);
    assert.equal(hunt.people, 3);
    assert.deepEqual(hunt.voters().map(({ person, slug }) => [person, slug]), [['a', 10], ['b', 99]], 'only the rarest one of each counts, and one that was taken counts nothing');
    assert.equal(hunt.crowd().got.name, 'Great white shark', 'what most of them thought of');
    assert.equal(makeHunt().crowd(), null);
    assert.equal(shareText([{ name: 'B', points: 99 }], hunt.ranking()[0]), 'Rare Spawn with my chat\n1. B: 99\nRarest animal: Milk shark, +99, from B');
});

test('a stream that goes on for hours hardly hears a question twice', () => {
    // The same draw on every run: an unlucky one says nothing about the change being tested.
    let seed = 7;
    const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let lately = [];
    for (let round = 0; round < 12; round += 1) {
        const asks = dealAsks(plan, lately, next);
        assert.equal(asks.length, SIZE);
        assert.equal(new Set(asks).size, SIZE);
        for (const id of asks) assert.ok(ASKS[id], id);
        if (round < 5) assert.ok(asks.filter((id) => lately.includes(id)).length <= 1, `round ${round + 1}: ${asks}`);
        lately = [...lately, ...asks].slice(-56);
    }
});

test('every question gets through a room, and every answer comes back as the same animal', async () => {
    for (const id of Object.keys(ASKS)) {
        const slug = slugOf(id);
        assert.equal(askOf(slug), id);
        const now = cleanNow({ match: 7, step: 'vote', round: 6, slug, seconds: 45, left: 44000 });
        assert.deepEqual([now?.slug, now?.round, now?.left, now?.seconds], [slug, 6, 44000, 45], id);
        for (const [name] of ladders[id]) {
            const sent = sendable(name);
            assert.match(sent, /^[a-z0-9]+(-[a-z0-9]+)*$/, name);
            assert.equal((await read(id, wordsOf(sent))).name, name, `${id}: ${sent}`);
        }
    }
    assert.ok(isRare(LOBBY) && !isRare('goose') && !isRare(null));
    assert.equal(askOf(LOBBY), null);
    assert.equal(cleanNow({ step: 'wait', slug: LOBBY })?.slug, LOBBY);
    assert.equal(sendable('!!!'), null);
    assert.equal(sendable('Kākāpō'), 'kakapo');
});

const page = path.join(root, 'dist/rare-spawn/chat.html');
test('the page in the build', { skip: !fs.existsSync(page) && 'needs npm run build' }, () => {
    const html = fs.readFileSync(page, 'utf8');
    assert.match(html, /<title>Rare Spawn for Your Chat/);
    assert.match(html, /<link rel="canonical" href="https:\/\/animalbattlestats\.com\/rare-spawn\/chat"/);
    assert.doesNotMatch(html, /noindex/);
    assert.ok(fs.readFileSync(path.join(root, 'dist/sitemap.xml'), 'utf8').includes('/rare-spawn/chat<'));
    assert.ok(fs.readFileSync(path.join(root, 'dist/llms.txt'), 'utf8').includes('/rare-spawn/chat'));
    for (const from of ['rare-spawn', 'games-like-krillion']) assert.ok(fs.readFileSync(path.join(root, `dist/${from}.html`), 'utf8').includes('href="/rare-spawn/chat"'), from);
    // Twitch sends everybody back to /vs-chat, which passes them on.
    assert.match(fs.readFileSync(path.join(root, 'dist/vs-chat.html'), 'utf8').split('</head>')[0], /abs:twitch-for/);
});
