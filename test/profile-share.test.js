'use strict';

// What a chat app shows for a link to a profile or to somebody's Extreme Diff score: words that never repeat the
// name in the address (server/player-links.js), and a picture of the player it belongs to (server/player-card.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/profile-share-test';
const mongodbPath = require.resolve('../lib/mongodb');
require.cache[mongodbPath] = { id: mongodbPath, filename: mongodbPath, loaded: true, exports: { connectToDatabase: async () => {} } };

const { loadImage } = require('@napi-rs/canvas');
const User = require('../lib/models/User');
const { addGames, newSave } = require('../lib/extreme-pay.mjs');
const { dayNumber } = require('../astro/src/lib/extreme-diff.mjs');
const { linkPreview, pageFor, pictureOf, takeOf } = require('../server/player-links');
const { COLORS, drawPlayer, drawScore, findPlayer } = require('../server/player-card');

const root = path.join(__dirname, '..');
const PAGE = `<html><head><title>Player profile</title><meta name="description" content="Your profile."><link rel="canonical" href="https://animalbattlestats.com/profile"><meta property="og:type" content="website"><meta property="og:title" content="Player profile"><meta property="og:description" content="Your profile."><meta property="og:url" content="https://animalbattlestats.com/profile"><meta property="og:image" content="/home.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:alt" content="Battle cards"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Player profile"><meta name="twitter:description" content="Your profile."><meta name="twitter:image" content="/home.jpg"><meta name="twitter:image:alt" content="Battle cards"></head><body data-profile>Page</body></html>`;
const preview = (pathname, query = '') => linkPreview(PAGE, pathname, new URLSearchParams(query));

test('a profile link gets its own picture and address, and the page stays as it was', () => {
    const html = preview('/profile/Some_User', 'd=37');
    assert.equal(html.split('</head>')[1], PAGE.split('</head>')[1]);
    const picture = 'https://animalbattlestats.com/player-card/Some_User.jpg?d=37';
    for (const tag of [
        `<meta property="og:image" content="${picture}">`, `<meta name="twitter:image" content="${picture}">`,
        '<meta property="og:url" content="https://animalbattlestats.com/profile/Some_User">',
        '<link rel="canonical" href="https://animalbattlestats.com/profile/Some_User">',
        '<meta property="og:type" content="website">', '<meta name="twitter:card" content="summary_large_image">'
    ]) assert.ok(html.includes(tag), tag);
    // One answer for every question a chat app asks.
    const keys = [...html.matchAll(/<meta (?:property|name)="([^"]+)"/g)].map(([, key]) => key);
    assert.deepEqual(keys, [...new Set(keys)]);
    assert.doesNotMatch(html, /Player profile|Your profile|home\.jpg|Battle cards/);
});

test('a challenge link shows the score of its day, and stays Extreme Diff for a search engine', () => {
    const html = preview('/beat/Some_User', 'd=37');
    for (const tag of [
        '<meta property="og:title" content="Can you beat this score?">',
        '<meta property="og:image" content="https://animalbattlestats.com/player-card/Some_User/37.jpg">',
        '<meta property="og:url" content="https://animalbattlestats.com/beat/Some_User?d=37">'
    ]) assert.ok(html.includes(tag), tag);
    assert.equal(html.match(/<link rel="canonical"[^>]*>/)[0], PAGE.match(/<link rel="canonical"[^>]*>/)[0]);
    const plain = preview('/beat/Some_User');
    assert.ok(plain.includes('/player-card/Some_User.jpg">') && plain.includes('/beat/Some_User">'));
    assert.doesNotMatch(html.replace(/https:\/\/animalbattlestats\.com\/(?:beat|player-card)\/Some_User/g, ''), /Some_User/);
});

test('a guest challenge shows only the checked score and uses the game canonical', () => {
    const page = PAGE.replace('/profile"', '/extreme-diff"');
    const html = linkPreview(page, '/score/305', new URLSearchParams('d=7&title=Other'));
    for (const tag of [
        '<title>Can you beat 305?</title>',
        '<meta property="og:url" content="https://animalbattlestats.com/score/305?d=7">',
        '<meta property="og:image" content="https://animalbattlestats.com/score-card/305/7.jpg">',
        '<meta name="twitter:image:alt" content="A score of 305 in Extreme Diff">',
        '<link rel="canonical" href="https://animalbattlestats.com/extreme-diff">',
        preview('/beat/Some_User').match(/<meta property="og:description"[^>]+>/)[0]
    ]) assert.ok(html.includes(tag), tag);
    assert.doesNotMatch(html, /Other|home\.jpg/);
    for (const n of ['0', '305', '700']) {
        assert.equal(pageFor('/score/' + n), '/extreme-diff');
        assert.deepEqual(pictureOf('/score-card/' + n + '/7.jpg'), { score: Number(n), day: 6 });
    }
    for (const n of ['', '00', '007', '701', 'abc', '-1', '3.5', '2e1', '1/2', '%30']) {
        assert.equal(pageFor('/score/' + n), null, n);
        assert.equal(preview('/score/' + n), PAGE);
        assert.equal(pictureOf('/score-card/' + n + '/7.jpg'), null, n);
    }
    for (const day of ['', '0', '01', '-1', '1e3', '123456', 'Other', String(require('../lib/game-day.mjs').latestDay(Date.now()) + 2)]) {
        const plain = preview('/score/0', day && 'd=' + day);
        assert.ok(plain.includes('og:url" content="https://animalbattlestats.com/score/0">'));
        assert.ok(plain.includes('og:image" content="/home.jpg">') && plain.includes('twitter:image" content="/home.jpg">'));
        assert.doesNotMatch(plain, /score-card|Other/);
    }
});

test('an extra challenge keeps the round and optional land opponent but has no day on its picture', () => {
    for (const round of ['0', '1234', '1234-honey-badger', '99999']) {
        const html = preview('/score/412', 's=' + round);
        assert.ok(html.includes('<title>Can you beat 412?</title>'));
        assert.ok(html.includes(`og:url" content="https://animalbattlestats.com/score/412?s=${round}"`));
        assert.ok(html.includes('og:image" content="https://animalbattlestats.com/score-card/412.jpg"'));
        assert.equal(preview('/score/412', 'd=1&s=' + round), html);
    }
    for (const bad of ['100000', '-1', '12-<script>', '', '01', '12-', '12-great-white-shark', '12-unknown']) {
        assert.equal(preview('/score/412', 's=' + bad), preview('/score/412'), bad);
        assert.equal(preview('/score/412', 's=' + bad + '&d=1'), preview('/score/412', 'd=1'), bad);
    }
    assert.deepEqual(pictureOf('/score-card/412.jpg'), { score: 412, day: null });
    for (const bad of ['007', '701', '412/', '-1']) assert.equal(pictureOf('/score-card/' + bad + '.jpg'), null);
});

test('the link of whoever holds an animal opens the round with its fight', () => {
    const page = PAGE.replace('/profile"', '/extreme-diff"');
    const html = linkPreview(page, '/take/ostrich', new URLSearchParams('lang=de&title=Other'));
    for (const tag of [
        '<title>Take the Ostrich from me</title>',
        '<meta property="og:title" content="Take the Ostrich from me">',
        '<meta property="og:url" content="https://animalbattlestats.com/take/ostrich">',
        '<meta property="og:image" content="https://animalbattlestats.com/take-card/ostrich.jpg">',
        '<meta name="twitter:image:alt" content="The Ostrich in the arena of Extreme Diff">',
        '<link rel="canonical" href="https://animalbattlestats.com/extreme-diff">'
    ]) assert.ok(html.includes(tag), tag);
    assert.doesNotMatch(html, /Other|home\.jpg|Player profile/);
    assert.equal(html.split('</head>')[1], page.split('</head>')[1]);
    // The address has changed before any other script of the page looks at it, and keeps its language.
    const [, script] = /^<html><head><script>(.*?)<\/script><title>/.exec(html);
    for (const [search, want] of [['', '/extreme-diff#take-ostrich.f'], ['?lang=de', '/extreme-diff?lang=de#take-ostrich.f']]) {
        let now;
        new Function('history', 'location', script)({ replaceState: (state, title, url) => { now = url; } }, { search });
        assert.equal(now, want);
    }
    for (const same of ['/take/ostrich/', '/take/Ostrich', '/Take/OSTRICH']) {
        assert.equal(pageFor(same), '/extreme-diff', same);
        assert.equal(linkPreview(page, same, new URLSearchParams()), html, same);
    }
    assert.equal(takeOf('/take-card/ostrich.jpg'), 'ostrich');
    // The orca wins no fight closely enough, and nobody can hold an animal we don't have.
    for (const nobody of ['orca', 'dragon', '', 'ostrich/x', '__proto__', 'constructor', 'toString', '%3Cscript%3E', 'x'.repeat(90)]) {
        assert.equal(pageFor('/take/' + nobody), null, nobody);
        assert.equal(linkPreview(page, '/take/' + nobody, new URLSearchParams()), page, nobody);
        assert.equal(takeOf('/take-card/' + nobody + '.jpg'), null, nobody);
    }
    assert.equal(pageFor('/take-card/ostrich.jpg'), null);
});

test('guest and custom round pictures are full-sized JPEGs', async () => {
    const { drawRound } = require('../server/round-card');
    const { drawTake } = require('../server/take-card');
    const held = (name, slug, sea) => drawTake(root, slug, { name, image: '/images/animals/' + slug + '.png', sea });
    const roster = new Map(['bengal-tiger', 'african-elephant', 'bald-eagle', 'great-white-shark'].map(slug =>
        [slug, { image: '/images/animals/' + slug + '.png', sea: slug === 'great-white-shark' }]));
    for (const bytes of [
        await drawScore(root, 305, 6, roster), await drawScore(root, 7, 6, roster), await drawScore(root, 305, null, roster),
        await drawRound(root, { maker: 'Animal Battle Stats', first: 'bald-eagle' }, roster.get('bald-eagle')),
        await drawRound(root, { maker: 'W'.repeat(20), first: 'great-white-shark' }, roster.get('great-white-shark')),
        await held('Emu', 'emu'), await held('Black-necked Spitting Cobra', 'black-necked-spitting-cobra'), await held('Mako Shark', 'mako-shark', true)
    ]) {
        assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8]);
        const { width, height } = await loadImage(bytes);
        assert.deepEqual([width, height], [1200, 630]);
    }
});

test('a name from the address never becomes words', () => {
    const html = preview('/profile/BuyMyStuffNow', 'd=1&title=BuyMyStuffNow');
    const addresses = /https:\/\/animalbattlestats\.com\/(?:profile\/BuyMyStuffNow|player-card\/BuyMyStuffNow\.jpg\?d=1)(?=")/g;
    assert.match(html, addresses);
    assert.doesNotMatch(html.replace(addresses, ''), /BuyMyStuffNow/);
    for (const query of ['', 'd=', 'd=-1', 'd=1e9', 'd=123456', 'd="><script>', 'd=%0A3']) {
        assert.ok(preview('/profile/Some_User', query).includes('/player-card/Some_User.jpg">'), query);
    }
});

test('only an address that could be a username opens a page or a picture', () => {
    for (const name of ['abc', 'Otter_Power77', 'x'.repeat(20)]) {
        assert.equal(pageFor(`/profile/${name}`), '/profile', name);
        assert.equal(pageFor(`/beat/${name}`), '/extreme-diff', name);
        assert.deepEqual(pictureOf(`/player-card/${name}.jpg`), { username: name, day: null });
        assert.deepEqual(pictureOf(`/player-card/${name}/1.jpg`), { username: name, day: 0 });
    }
    for (const name of ['', 'ab', 'x'.repeat(21), 'a/b', 'a.b', '%3Cb%3E', '<script>', 'a b', 'abc/', '.*.*', '__proto__/x']) {
        for (const kind of ['profile', 'beat']) {
            assert.equal(pageFor(`/${kind}/${name}`), null, name);
            assert.equal(preview(`/${kind}/${name}`), PAGE, name);
        }
        assert.equal(pictureOf(`/player-card/${name}.jpg`), null, name);
    }
    for (const address of ['/player-card/abc.png', '/player-card/abc/0.jpg', '/player-card/abc/-1.jpg', '/player-card/abc/1e3.jpg', '/player-card/abc/123456.jpg', '/player-card/abc/.jpg', '/profile', '/beat', '/constructor/abc']) {
        assert.equal(pictureOf(address), null, address);
        assert.equal(pageFor(address), null, address);
    }
});

/* ---- the picture */

const today = dayNumber(Date.now());
function economyWith(days) {
    const extreme = newSave();
    for (const day of days) addGames(extreme, [{ day, score: 480, grades: ['extreme', 'high', 'mid', 'low', 'no', 'loss', 'none'], picks: ['goose', 'lion', 'orca', 'wolf', 'bison', null, null] }], day);
    return { extreme, title: 'title_rookie' };
}
async function find(user, asked = 'otter_power') {
    const original = User.findOne;
    const seen = {};
    User.findOne = (query) => { seen.query = query; return { select: (fields) => { seen.fields = fields; return { lean: async () => user }; } }; };
    try { return { player: await findPlayer(asked), ...seen }; } finally { User.findOne = original; }
}

test('the picture shows what the public profile shows', async () => {
    const { player, query, fields } = await find({ username: 'Otter_Power', displayName: 'Big Cat Fan', level: 34, profileAnimal: 'African Lion', economy: economyWith([today - 1, today]) });
    assert.ok(query.username.test('Otter_Power') && !query.username.test('Otter_Power2'));
    assert.doesNotMatch(fields, /email|password|roblox/i);
    assert.deepEqual(Object.keys(player), ['name', 'level', 'title', 'animal', 'extreme']);
    assert.deepEqual([player.name, player.level, player.animal, player.extreme.streak], ['Big Cat Fan', 34, 'African Lion', 2]);
    assert.doesNotMatch(JSON.stringify(player), /goose|bison/, 'today’s animals stay out');
});

test('nobody, and a name that may not show, get no picture', async () => {
    assert.equal((await find(null)).player, null);
    assert.equal((await find({ username: 'Otter_Power', requiresUsernameChange: true })).player, null);
});

test('a name the font cannot draw gives way to the username', async () => {
    const named = async (displayName) => (await find({ username: 'Otter_Power', displayName })).player.name;
    assert.equal(await named('José 99'), 'José 99');
    for (const name of ['Ωmega', 'نمر', '虎', 'Tiger 🐯', '', undefined]) assert.equal(await named(name), 'Otter_Power', name);
});

test('every kind of player gets a full picture', async () => {
    const lion = { image: '/images/animals/african-lion.png', sea: false };
    const { player: regular } = await find({ username: 'Otter_Power', displayName: 'The Undefeated Honey Badger 99', level: 100, economy: economyWith([today - 3, today - 2, today]) });
    const { player: fresh } = await find({ username: 'trainer_48213' });
    assert.equal(fresh.level, 1);
    for (const [player, animal] of [[regular, lion], [regular, { ...lion, sea: true }], [fresh, undefined]]) {
        const bytes = await drawPlayer(root, player, animal);
        const { width, height } = await loadImage(bytes);
        assert.deepEqual([width, height], [1200, 630]);
        assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8], 'a JPEG');
        assert.ok(bytes.length < 300_000, `${bytes.length} bytes`);
    }
});

test('a challenge link gets the score of its day, or the usual picture when that day has none', async () => {
    const { player } = await find({ username: 'Otter_Power', displayName: 'Big Cat Fan', level: 34, economy: economyWith([today - 1, today]) });
    const lion = { image: '/images/animals/african-lion.png', sea: false };
    const [plain, dared, unplayed] = await Promise.all([null, today, today - 5].map((day) => drawPlayer(root, player, lion, day)));
    assert.ok(!plain.equals(dared), 'the score is on it');
    assert.ok(plain.equals(unplayed));
    const { width, height } = await loadImage(dared);
    assert.deepEqual([width, height], [1200, 630]);
});

test('a fight has the same colour in the picture and on the page', () => {
    const css = fs.readFileSync(path.join(root, 'astro/src/styles/abs.css'), 'utf8');
    const gold = css.match(/--extreme: (#[0-9a-f]{6})/)[1];
    for (const [grade, color] of Object.entries(COLORS)) {
        const shown = css.match(new RegExp(`\\.g-${grade} \\{ --g: ([^;]+);`))[1];
        assert.equal(shown === 'var(--extreme)' ? gold : shown, color, grade);
    }
});

test('packing the site can read both pictures\' artwork without a database', () => {
    const script = "process.stdout.write(JSON.stringify(['matchup-card', 'player-card'].flatMap((name) => require('./server/' + name).artwork)))";
    const result = spawnSync(process.execPath, ['-e', script], { cwd: root, encoding: 'utf8', env: { ...process.env, MONGODB_URI: '' } });
    assert.equal(result.status, 0, result.stderr);
    for (const asset of JSON.parse(result.stdout)) assert.ok(fs.existsSync(path.join(root, asset)), asset);
});
