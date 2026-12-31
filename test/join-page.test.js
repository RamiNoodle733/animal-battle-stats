'use strict';

// /join, where a stream's viewers play along on their phone. The room itself: test/rooms.test.js. Both pages, played
// for real against a real room: scripts/rooms-play.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const dist = path.join(__dirname, '..', 'dist');
const [lite, page] = [path.join(dist, 'data', 'animals-lite.json'), path.join(dist, 'join.html')];
const room = import('../astro/src/lib/room.mjs');
const chat = import('../astro/src/lib/extreme-chat.mjs');
const names = import('../astro/src/lib/animal-names.mjs');

test('signup and login preview only the fresh personal offer, never a link on its own', async () => {
    const { tapFor, canResume, readTap } = await import('../astro/src/lib/vip-tap.mjs');
    const now = Date.now();
    const path = '/vip?back=career&plan=forever';
    const tap = { plan: 'forever', price: '5 €', number: 2, time: now - 1799999 };
    assert.equal(readTap(path), null);
    assert.equal(tapFor(path, tap, now), tap);
    assert.equal(tapFor(path, tap, now + 1), null);
    for (const bad of [null, false, {}, { ...tap, time: now + 1 }, { ...tap, time: String(now) },
        { ...tap, price: 5 }, { ...tap, price: ' ' }, { ...tap, number: 0 }, { ...tap, number: 1.2 }]) {
        assert.equal(tapFor(path, bad, now), null);
    }
    for (const other of ['/', '/vip', '/vip?plan=month', '/vip/for/Other?plan=forever', path + '&gift=Other',
        path + '&paid=fixture', path + '#take-' + 'a'.repeat(48), path + '&plan=forever']) {
        assert.equal(tapFor(other, tap, now), null);
    }
    assert.equal(tapFor('/vip?plan=unknown', { ...tap, plan: 'unknown' }, now), null);
    const offer = { plan: tap.plan, price: tap.price };
    assert.equal(canResume(tap, {}, offer, now), true);
    assert.equal(canResume(tap, {}, offer, now + 1), false);
    assert.equal(canResume(tap, null, offer, now), false);
    assert.equal(canResume(tap, { vip: true }, offer, now), false);
    assert.equal(canResume(tap, {}, { ...offer, plan: 'month' }, now), false);
    assert.equal(canResume(tap, {}, { ...offer, price: '6 €' }, now), false);
});

test('the account step uses the shop’s total and terms without a daily or per-person price', () => {
    const { offerLine } = require('../astro/src/scripts/vip-price.js');
    for (const [plan, expected] of [['month', "30 days, $2.99. Doesn't renew."], ['forever', 'Forever, $2.99. You pay once.'],
        ['friends', 'You and 3 friends, $2.99. Forever.']]) {
        const offer = { plan, price: '$2.99' };
        assert.equal(offerLine(offer), expected);
    }
});

// The site's own search, near enough (searchAnimals in scripts/site.js): the last word says what an animal is.
const search = (list, query, limit) => list.filter((animal) => animal.n.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(b.n.toLowerCase().endsWith(query.toLowerCase())) - Number(a.n.toLowerCase().endsWith(query.toLowerCase()))).slice(0, limit);

test('every name a viewer can get comes with a picture of that animal', { skip: !fs.existsSync(lite) && 'dist/ not built' }, async () => {
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    const [{ CALLED }, { lookUp }] = [await room, await names];
    for (const word of CALLED) {
        const [animal] = lookUp(roster, word, search).found;
        assert.ok(animal, `${word}: no such animal`);
        assert.match(animal.n, new RegExp(word, 'i'), `${word} would be shown as ${animal.n}`);
        assert.ok(animal.i, `${word} has no picture`);
    }
});

test('a room carries every step of a match the way the streamer’s page tells it', async () => {
    const { cleanNow, STEPS } = await room;
    const { dealForChat } = await chat;
    const [{ slug, arena }] = dealForChat(7, require('../data/extreme-diff-fighters.json'), 5);
    const now = { round: 2, slug, arena, seconds: 45, left: 45000, used: { chat: ['ibex'], you: ['moose'] }, picks: { chat: 'elk', you: null }, count: 12, people: 40, won: { you: 1, chat: 0 }, winner: 'chat', best: { name: 'Goose 41', slug: 'elk' }, top: [{ name: 'Goose 41', points: 97, rounds: 3 }] };
    for (const step of STEPS) {
        const kept = cleanNow({ step, ...now });
        for (const part of ['round', 'slug', 'arena', 'seconds', 'left', 'used', 'picks', 'count', 'people', 'won', 'winner', 'best']) assert.deepEqual(kept[part], now[part], `${step}: ${part}`);
        assert.deepEqual(kept.top, [{ name: 'Goose 41', points: 97 }]);
    }
});

test('the built page asks for a code, and search engines leave it out', { skip: !fs.existsSync(page) && 'dist/ not built' }, () => {
    const html = fs.readFileSync(page, 'utf8');
    assert.match(html, /<meta name="robots" content="noindex/);
    assert.ok(!fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').includes('/join<'));
    for (const said of ['Play along with the stream', 'Type the code you see there', 'inputmode="numeric"', 'maxlength="5"', 'href="/extreme-diff"']) assert.ok(html.includes(said), said);
    const streamer = fs.readFileSync(path.join(dist, 'vs-chat.html'), 'utf8');
    for (const said of ['Open a room', 'animalbattlestats.com/join']) assert.ok(streamer.includes(said), said);
    assert.ok(fs.readFileSync(path.join(dist, 'privacy.html'), 'utf8').includes('id="room"'), 'what a room keeps is on the privacy page');
});
