'use strict';

// What a chat app shows for a link to a profile: words that never repeat the name in the address
// (server/profile-preview.js), and a picture of the player that name belongs to (server/player-card.js).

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
const { isProfile, picturePlayer, profilePreview } = require('../server/profile-preview');
const { COLORS, drawPlayer, findPlayer } = require('../server/player-card');

const root = path.join(__dirname, '..');
const PAGE = `<html><head><title>Player profile</title><meta name="description" content="Your profile."><link rel="canonical" href="https://animalbattlestats.com/profile"><meta property="og:type" content="website"><meta property="og:title" content="Player profile"><meta property="og:description" content="Your profile."><meta property="og:url" content="https://animalbattlestats.com/profile"><meta property="og:image" content="/home.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:alt" content="Battle cards"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Player profile"><meta name="twitter:description" content="Your profile."><meta name="twitter:image" content="/home.jpg"><meta name="twitter:image:alt" content="Battle cards"></head><body data-profile>Page</body></html>`;
const preview = (pathname, query = '') => profilePreview(PAGE, pathname, new URLSearchParams(query));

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

test('a name from the address never becomes words', () => {
    const html = preview('/profile/BuyMyStuffNow', 'd=1&title=BuyMyStuffNow');
    const addresses = /https:\/\/animalbattlestats\.com\/(?:profile\/BuyMyStuffNow|player-card\/BuyMyStuffNow\.jpg\?d=1)(?=")/g;
    assert.match(html, addresses);
    assert.doesNotMatch(html.replace(addresses, ''), /BuyMyStuffNow/);
    for (const query of ['', 'd=', 'd=-1', 'd=1e9', 'd=123456', 'd="><script>', 'd=%0A3']) {
        assert.ok(preview('/profile/Some_User', query).includes('/player-card/Some_User.jpg">'), query);
    }
});

test('only an address that could be a username is a profile', () => {
    for (const name of ['abc', 'Otter_Power77', 'x'.repeat(20)]) {
        assert.ok(isProfile(`/profile/${name}`), name);
        assert.equal(picturePlayer(`/player-card/${name}.jpg`), name);
    }
    for (const name of ['', 'ab', 'x'.repeat(21), 'a/b', 'a.b', '%3Cb%3E', '<script>', 'a b', 'abc/', '.*.*', '__proto__/x']) {
        assert.equal(isProfile(`/profile/${name}`), false, name);
        assert.equal(picturePlayer(`/player-card/${name}.jpg`), null, name);
        assert.equal(preview(`/profile/${name}`), PAGE, name);
    }
    assert.equal(picturePlayer('/player-card/abc.png'), null);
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
