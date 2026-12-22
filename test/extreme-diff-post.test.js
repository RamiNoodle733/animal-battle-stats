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
const sender = import('../scripts/social/send.mjs');
const rules = import('../astro/src/lib/extreme-diff.mjs');
const roster = () => JSON.parse(fs.readFileSync(lite, 'utf8'));

test('the post is about the day that just ended', built, async () => {
    const { lastDay, makePost } = await maker;
    const { dayStart, deal } = await rules;
    assert.equal(lastDay(dayStart(5)), 4);
    assert.equal(lastDay(dayStart(5) + 23 * 60000), 4);
    assert.equal(lastDay(dayStart(6) - 1), 4);
    assert.equal(lastDay(dayStart(0) + 1000), -1, 'nothing to show on the first day');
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

test('X requests are signed the way X documents it', async () => {
    const { signature } = await sender;
    // The worked example (and retired keys) from docs.x.com "Creating a signature".
    assert.equal(signature('POST', 'https://api.x.com/1.1/statuses/update.json', {
        status: 'Hello Ladies + Gentlemen, a signed OAuth request!',
        include_entities: 'true',
        oauth_consumer_key: 'xvz1evFS4wEEPTGEFPHBog',
        oauth_nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg',
        oauth_signature_method: 'HMAC-SHA1',
        oauth_timestamp: '1318622958',
        oauth_token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
        oauth_version: '1.0'
    }, 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw', 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE'), 'Ls93hJiZbQ3akF3HF3x1Bz8/zU4=');
});

// Stands in for Discord and X, and remembers what it was asked.
function fakeWeb(broken = []) {
    const calls = [];
    const request = async (url, options = {}) => {
        const { pathname } = new URL(url);
        calls.push({ pathname, method: options.method || 'GET', body: options.body, headers: options.headers });
        const status = broken.find(([part]) => pathname.includes(part))?.[1] || 200;
        const reply = pathname.includes('webhooks') ? { id: '901', name: 'ABS' }
            : pathname.endsWith('/users/me') ? { data: { username: 'AnimalBattStats' } }
                : pathname.endsWith('/media/upload') ? { data: { id: '55' } }
                    : pathname.endsWith('/tweets') ? { data: { id: '77' } } : { data: { id: '55' } };
        return new Response(JSON.stringify(status === 200 ? reply : { title: 'no' }), { status });
    };
    return { calls, request };
}
const env = { DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/secret', TWITTER_API_KEY: 'a', TWITTER_API_SECRET: 'b', TWITTER_ACCESS_TOKEN: 'c', TWITTER_ACCESS_SECRET: 'd' };
const post = { day: 12, text: 'A win is a win.', link: 'https://animalbattlestats.com/extreme-diff', alt: 'Seven fights.', picture: Buffer.from('jpeg') };

test('a day goes out once per place, even when the run dies halfway', async () => {
    const { postOnce } = await maker;
    const { calls, request } = fakeWeb();
    const saved = [];
    const record = { x: { account: 'AnimalBattStats' } };
    const save = async (now) => { saved.push(JSON.stringify(now)); };
    const tools = { record, save, env, request };
    assert.match(await postOnce('discord', post, tools), /day 12 is on discord/);
    assert.match(await postOnce('x', post, tools), /x\.com\/AnimalBattStats\/status\/77/);
    assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/webhooks/1/secret', '/2/media/upload', '/2/media/metadata', '/2/tweets']);
    assert.match(saved[0], /"discord":\{"started"/, 'the record is written before anything is sent');
    assert.match(await postOnce('discord', post, tools), /already on discord/);
    assert.match(await postOnce('x', post, tools), /already on x/);
    assert.equal(calls.length, 4);

    const [discord, , , tweet] = calls;
    const words = JSON.parse(discord.body.get('payload_json'));
    assert.deepEqual(words.allowed_mentions, { parse: [] });
    assert.match(words.content, /<https:\/\/animalbattlestats\.com\/extreme-diff>$/);
    assert.deepEqual(JSON.parse(tweet.body), { text: post.text, media: { media_ids: ['55'] } });
    assert.match(tweet.headers.authorization, /^OAuth oauth_consumer_key="a", .*oauth_signature="/);

    // A refused post is not tried again by the next run: someone has to look first.
    const down = fakeWeb([['/2/tweets', 503]]);
    const later = { record: { x: { account: 'AnimalBattStats' } }, save, env, request: down.request };
    await assert.rejects(postOnce('x', post, later), /X said 503/);
    assert.match(await postOnce('x', post, later), /already on x/);
    assert.equal(down.calls.filter(({ pathname }) => pathname === '/2/tweets').length, 1);

    // Without a description the picture still goes out.
    const quiet = fakeWeb([['/2/media/metadata', 400]]);
    await postOnce('x', post, { record: { x: { account: 'AnimalBattStats' } }, save, env, request: quiet.request });
    assert.equal(quiet.calls.at(-1).pathname, '/2/tweets');
});

test('nothing is sent without keys, or with keys nobody has checked', async () => {
    const { postOnce } = await maker;
    const { calls, request } = fakeWeb();
    const save = async () => {};
    await assert.rejects(postOnce('discord', post, { record: {}, save, env: {}, request }), /DISCORD_WEBHOOK_URL/);
    await assert.rejects(postOnce('x', post, { record: {}, save, env, request }), /have not been confirmed/);
    await assert.rejects(postOnce('x', post, { record: { x: { account: 'SomeoneElse' } }, save, env, request }), /have not been confirmed/);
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
