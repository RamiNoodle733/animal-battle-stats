'use strict';

// The daily Extreme Diff post: only ever about a day that is over, short enough for X, never sent
// twice, and never sent with somebody else's X account. Nothing here touches the internet.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const built = fs.existsSync(lite) ? { skip: false } : { skip: 'dist/ not built' };
const maker = import('../scripts/social/extreme-diff-post.mjs');
const rules = import('../astro/src/lib/extreme-diff.mjs');
const roster = () => JSON.parse(fs.readFileSync(lite, 'utf8'));

test('the post is about the day that just ended', built, async () => {
    const { lastDay, makePost } = await maker;
    const { dayStart, deal } = await rules;
    assert.equal(lastDay(dayStart(5)), 3);
    assert.equal(lastDay(dayStart(5) + 12 * 3600000 - 1), 3);
    assert.equal(lastDay(dayStart(5) + 12 * 3600000), 4);
    assert.equal(lastDay(dayStart(6) - 1), 4);
    assert.equal(lastDay(dayStart(0) + 1000), -2, 'nothing to show on the first day');
    const pools = require('../data/extreme-diff-fighters.json');
    const { card } = makePost(4, roster());
    assert.deepEqual(card.fights.map((fight) => fight.loser.slug).reverse(), deal(4, pools).map((round) => round.slug));
});

test('the words fit X, hold no link and name every fight', built, async () => {
    const { makePost } = await maker;
    const animals = roster();
    const seen = new Set();
    for (let day = 0; day < 120; day += 1) {
        const post = makePost(day, animals);
        assert.equal(post.day, day + 1);
        assert.ok(post.text.length <= 240, post.text);
        assert.ok(post.alt.length <= 1000, `alt ${post.alt.length}`);
        assert.doesNotMatch(post.text, /https?:|\w\.\w/, `X would charge for a link: ${post.text}`);
        assert.doesNotMatch(`${post.text} ${post.alt}`, /undefined|NaN|\b(odds|bets?|betting|wagers?|gambl\w*)\b/i);
        assert.equal(post.card.fights.length, 7);
        assert.equal(new Set(post.card.fights.map((fight) => fight.winner.slug)).size, 7);
        for (const { winner, loser, hp } of post.card.fights) {
            assert.ok(hp >= 1 && hp <= 15, `${winner.name} beats ${loser.name} on ${hp} HP: not extreme diff`);
            assert.ok(post.alt.includes(`${winner.name} beats ${loser.name} with ${hp} HP left.`));
        }
        seen.add(post.text);
    }
    assert.equal(seen.size, 120, 'no two days read the same');
});

test('the picture is one tall JPEG, small enough for X', built, async () => {
    const { makePost } = await maker;
    const { drawCard, WIDTH, HEIGHT } = await import('../scripts/social/extreme-diff-card.mjs');
    const { loadImage } = require('@napi-rs/canvas');
    const picture = await drawCard(makePost(5, roster()).card, async (file) => fs.readFileSync(path.join(root, 'dist', file)));
    const { width, height } = await loadImage(picture);
    assert.deepEqual([width, height], [WIDTH, HEIGHT]);
    assert.ok(picture.length > 100000 && picture.length < 1000000, `${picture.length} bytes`);
});

// Stands in for Discord, and remembers what it was asked.
function fakeWeb(status = 200) {
    const calls = [];
    const request = async (url, options = {}) => {
        calls.push({ pathname: new URL(url).pathname, body: options.body });
        return new Response(JSON.stringify({ id: '901', name: 'ABS' }), { status });
    };
    return { calls, request };
}
const env = { DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/secret' };
const post = { day: 12, text: 'A win is a win.', link: 'https://animalbattlestats.com/extreme-diff', alt: 'Seven fights.', picture: Buffer.from('jpeg') };

test('a day goes out once, even when the run dies halfway', async () => {
    const { postOnce } = await maker;
    const { calls, request } = fakeWeb();
    const saved = [];
    const save = async (now) => { saved.push(JSON.stringify(now)); };
    const tools = { record: {}, save, env, request };
    assert.equal(await postOnce('discord', post, tools), 'day 12 is on discord');
    assert.match(saved[0], /"discord":\{"started"/, 'the record is written before anything is sent');
    assert.match(await postOnce('discord', post, tools), /already on discord/);
    assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/webhooks/1/secret']);
    const words = JSON.parse(calls[0].body.get('payload_json'));
    assert.deepEqual(words.allowed_mentions, { parse: [] });
    assert.match(words.content, /<https:\/\/animalbattlestats\.com\/extreme-diff>$/);

    // A refused post is not tried again by the next run: someone has to look first.
    const down = fakeWeb(503);
    const later = { record: {}, save, env, request: down.request };
    await assert.rejects(postOnce('discord', post, later), /Discord said 503/);
    assert.match(await postOnce('discord', post, later), /already on discord/);
    assert.equal(down.calls.length, 1);
});

test('nothing is sent without the key', async () => {
    const { postOnce } = await maker;
    const { calls, request } = fakeWeb();
    await assert.rejects(postOnce('discord', post, { record: {}, save: async () => {}, env: {}, request }), /DISCORD_WEBHOOK_URL/);
    assert.equal(calls.length, 0);
});

test('the command refuses days still being played and posting without a record', built, async () => {
    const run = (...args) => {
        try {
            return execFileSync(process.execPath, ['--no-warnings', path.join(root, 'scripts/social/extreme-diff-post.mjs'), '--from', 'dist', ...args], { env: { PATH: process.env.PATH }, encoding: 'utf8', stdio: 'pipe' });
        } catch (error) { return `${error.stderr}`; }
    };
    assert.match(run('--day', '99999'), /still being played|No day is over yet/);
    assert.match(run('--post', 'discord'), /--post needs --log/);
    assert.match(run('--post', 'myspace', '--log', 'x.json'), /unknown place/);
});
