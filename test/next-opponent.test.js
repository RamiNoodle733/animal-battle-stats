'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { deal, dayNumber, dayStart } = require('../astro/src/lib/extreme-diff.mjs');
const { hide } = require('../astro/src/lib/again.mjs');
const { NEXT } = require('../astro/src/lib/next-pay.mjs');
const { nextOpponent } = require('../lib/next-opponent.mjs');
const { LOOK } = require('../astro/src/lib/next-pay.mjs');
const { signGuess, hasReceipt } = require('../lib/next-guess');
const pools = require('../data/extreme-diff-fighters.json');
const photos = require('../data/zoom.json');
const root = path.join(__dirname, '..');
const { fileOf } = require('../astro/src/lib/zoom.mjs');
const photoPath = (id, look) => path.join(root, fileOf(photos.find((photo) => photo.id === id), look));

process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/abs-next-test';

test('once a day has been out its animal must never change', () => {
    assert.deepEqual(Array.from({ length: 16 }, (_, i) => nextOpponent(5 + i).slug), [
        'skunk', 'hedgehog', 'gila-monster', 'red-panda', 'bald-eagle', 'sugar-glider', 'vampire-bat', 'barn-owl',
        'green-anaconda', 'praying-mantis', 'peacock',
        // The new first-fight deck starts on day 16.
        'cougar', 'porcupine', 'flamingo', 'lynx', 'beaver'
    ]);
    for (const day of [-1, 0.5, '6', null, NaN, Infinity, Number.MAX_SAFE_INTEGER]) assert.equal(nextOpponent(day), null);
    assert.equal(nextOpponent(6), nextOpponent(6), 'the Worker reuses the deal');
});

test('the next 400 days all have six looks at the first eligible opponent', () => {
    const first = dayNumber(Date.now()) + 1;
    const byId = new Map(photos.slice(0, 200).map(photo => [photo.id, photo]));
    for (let day = first; day < first + 400; day++) {
        const fights = deal(day, pools);
        const at = fights.findIndex(({ slug }) => byId.has(hide(slug)));
        assert.ok(at >= 0, `day ${day}`);
        const { slug, arena } = fights[at];
        const photo = byId.get(hide(slug));
        assert.deepEqual(nextOpponent(day), { day, slug, at, arena, ...photo });
        for (let look = 1; look <= 6; look++) assert.ok(fs.statSync(photoPath(photo.id, look)).size > 0);
    }
});

test('photos added after the first 200 cannot move an earlier fight into the reveal', async () => {
    const days = Array.from({ length: 400 }, (_, i) => i + 5);
    const before = days.map(nextOpponent);
    const later = before.find(one => one.at > 0);
    const id = hide(deal(later.day, pools)[0].slug);
    photos.push({ id, x: 0, y: 0, r: 1 });
    try {
        const fresh = await import('../lib/next-opponent.mjs?more-photos');
        assert.deepEqual(days.map(fresh.nextOpponent), before);
    } finally { photos.pop(); }
});

test('the Worker reveals by player clock and never passes through asset metadata', async t => {
    const { handle } = await import('../edge/worker.mjs');
    let now = dayStart(6) - 1;
    t.mock.method(Date, 'now', () => now);
    const { id, slug, at, arena, x, y, r } = nextOpponent(6);
    const requests = [];
    const env = { ASSETS: { fetch(request) {
        const file = new URL(request.url).pathname;
        requests.push([request.method, file]);
        const bytes = request.method === 'HEAD' ? null : fs.readFileSync(path.join(root, file));
        return new Response(bytes, { headers: {
            'Content-Type': 'image/webp', 'Content-Location': file, Location: file, ETag: id, 'X-Animal': slug
        } });
    } } };
    const ask = (file, method = 'GET') => handle(new Request(`https://example.org/api/next/${file}`, { method }), env);
    const hidden = async response => {
        const bytes = Buffer.from(await response.clone().arrayBuffer());
        const all = JSON.stringify([...response.headers]) + bytes.toString('latin1');
        for (const word of [id, slug, '/images/zoom/']) assert.ok(!all.includes(word));
    };
    const missing = async response => {
        assert.equal(response.status, 404);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        await hidden(response);
    };
    const sameAddress = offset => handle(new Request('https://example.org/api/next/6', { headers: { 'X-Clock': String(offset) } }), env);
    const [east, west] = await Promise.all([sameAddress(-330), sameAddress(360)]);
    assert.equal((await east.json()).animal, slug);
    assert.deepEqual(await west.json(), { day: 6, began: false });
    const tomorrow = await ask('6');
    await hidden(tomorrow);
    assert.equal(tomorrow.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await tomorrow.json(), { day: 6, began: false });
    for (const file of ['7', '7/1.webp', '7/2.webp', '7/3.webp', '6/2.webp', '6/4.webp', '6/6.webp', '6/0.webp', '6/7.webp', '06', '-1', '6.2', '6/1.webp/']) {
        await missing(await ask(file));
    }
    await missing(await ask('6/1.webp', 'POST'));
    assert.deepEqual(requests, []);
    const close = await ask('6/1.webp');
    await hidden(close);
    assert.equal(close.headers.get('content-type'), 'image/webp');
    assert.equal(close.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await close.arrayBuffer()), fs.readFileSync(photoPath(id, 1)));
    assert.equal(LOOK, 3);
    const wider = await ask(`6/${LOOK}.webp`);
    await hidden(wider);
    assert.deepEqual(Buffer.from(await wider.arrayBuffer()), fs.readFileSync(photoPath(id, LOOK)));
    for (const file of ['6', '6/1.webp']) {
        const head = await ask(file, 'HEAD');
        assert.equal(head.status, 200);
        await hidden(head);
        assert.equal(await head.text(), '');
    }
    assert.deepEqual(requests, [['GET', 1], ['GET', LOOK], ['HEAD', 1]].map(([method, look]) => [method, `/images/zoom/${id}/${look}.webp`]));
    now++;
    assert.deepEqual(await (await ask('6')).json(), { day: 6, began: true, animal: slug, at, arena, x, y, r });
    for (let look = 1; look <= 6; look++) {
        const photo = await ask(`6/${look}.webp`);
        assert.deepEqual(Buffer.from(await photo.arrayBuffer()), fs.readFileSync(photoPath(id, look)));
    }
    now = dayStart(20);
    assert.equal((await ask('6')).status, 200);
    now = dayStart(21);
    await missing(await ask('6'));
    assert.equal((await ask('6/6.webp')).status, 200);
    env.ASSETS.fetch = () => new Response(slug, { status: 302, headers: { Location: id } });
    await missing(await ask('6/1.webp'));
});

test('a receipt binds one exact day and roster slug', () => {
    const guess = { day: 6, animal: 'hedgehog' };
    const receipt = signGuess(guess);
    assert.ok(hasReceipt({ ...guess, receipt }));
    for (const change of [{ animal: 'african-lion' }, { day: 7 }, { day: '6' }, { animal: ['hedgehog'] },
        { receipt: 'a'.repeat(43) }, { receipt: {} }, { receipt: receipt + '!' }]) {
        assert.equal(hasReceipt({ ...guess, receipt, ...change }), false);
    }
});

test('the server bundle includes the pay table and both shared rules', () => {
    assert.ok(Object.isFrozen(NEXT));
    assert.deepEqual(NEXT, { right: { coins: 300, xp: 60 }, tried: { coins: 50, xp: 10 } });
    const script = fs.readFileSync(path.join(root, 'scripts/render/package-render.js'), 'utf8');
    for (const name of ['next-pay', 'extreme-diff', 'again']) assert.ok(script.includes(`astro/src/lib/${name}.mjs`));
});

test('auth keeps the first guess across devices and pays each day once, including late guest receipts', async t => {
    const mongoose = require('mongoose');
    const User = require('../lib/models/User');
    const RewardClaim = require('../lib/models/RewardClaim');
    const SaveBackup = require('../lib/models/SaveBackup');
    const { signToken } = require('../lib/auth');
    const { economyForUser } = require('../lib/rewards');
    const old = { cards: { 'african-lion': { from: 'welcome', at: 1 } }, call: { streak: 3, best: 9 }, quests: { day: 1, claimed: [1] } };
    const user = new User({ username: 'Player', level: 60, xp: 0, battlePoints: 9, economy: structuredClone(old) });
    const claims = new Map();
    let day = 5;
    let allowed = true;
    t.mock.method(Date, 'now', () => dayStart(day) + 1000);
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    t.mock.method(require('../lib/distributed-rate-limit'), 'consumeRateLimit', async () => ({ allowed }));
    t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: fn => fn(), endSession: async () => {} }));
    t.mock.method(User, 'findById', () => ({ session: async () => user }));
    t.mock.method(User.prototype, 'save', async () => user);
    t.mock.method(require('../lib/site-events'), 'recordSiteEvent', async () => {});
    const backup = t.mock.method(SaveBackup, 'updateOne', async () => {});
    t.mock.method(RewardClaim, 'find', ({ claimKey }) => ({
        session: () => ({ lean: async () => claimKey.$in.filter(key => claims.has(key)).map(key => claims.get(key)) })
    }));
    t.mock.method(RewardClaim, 'create', async docs => {
        for (const doc of docs) {
            assert.ok(!claims.has(doc.claimKey));
            claims.set(doc.claimKey, doc);
        }
    });
    const auth = require('../api/auth');
    const ask = async (action, body, signedIn = true, status = 200, method = 'POST') => {
        const headers = { origin: process.env.SITE_ORIGIN || 'https://animalbattlestats.com' };
        if (signedIn) headers.authorization = 'Bearer ' + signToken({ userId: user._id, username: user.username });
        const res = {
            setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.value = value; }
        };
        await auth({ method, body, headers, query: { action } }, res);
        assert.equal(res.code, status, action);
        return status === 200 ? res.value.data : res.value;
    };
    const open = (...guesses) => ask('next-open', { guesses });
    const pick = { day: 6, animal: 'hedgehog' };
    await ask('next-open', {}, false, 401);
    await ask('next-guess', pick, false, 405, 'GET');
    for (const bad of [null, 'Hedgehog', 'hedgehog ', '__proto__', ['african-lion'], { slug: 'african-lion' }]) {
        await ask('next-guess', { ...pick, animal: bad }, false, 400);
    }
    for (const bad of [-1, 6.5, '6', 7]) await ask('next-guess', { ...pick, day: bad }, false, 400);
    allowed = false;
    await ask('next-guess', pick, false, 429);
    await ask('next-open', {}, true, 429);
    allowed = true;
    const guest = { ...pick, ...await ask('next-guess', pick, false) };
    assert.ok(hasReceipt(guest));
    assert.deepEqual(user.economy, old);
    assert.equal(economyForUser(user).nextGuess, null);
    assert.deepEqual((await open(guest)).economy.nextGuess, pick);
    assert.equal(claims.size, 0);
    assert.deepEqual((await ask('next-guess', { ...pick, animal: 'african-lion' })).guess, pick);
    day++;
    const late = await ask('next-guess', pick, false, 409);
    assert.ok(late.began && late.message && !late.data?.receipt);
    const wrong = { day: 7, animal: 'african-lion' };
    assert.deepEqual((await ask('next-guess', wrong)).guess, wrong);
    assert.deepEqual((await ask('next-guess', { day: 7, animal: 'gila-monster' })).guess, wrong);
    const first = await open();
    assert.deepEqual(first.opened, [{ ...pick, guess: 'hedgehog', right: true, coins: 300, xp: 60 }]);
    assert.deepEqual(first.economy.nextGuess, wrong);
    assert.deepEqual((await open(guest)).opened, []);
    const signed = day => {
        const guess = { day, animal: nextOpponent(day).slug };
        return { ...guess, receipt: signGuess(guess) };
    };
    day = 8;
    const second = await open(signed(7), signed(7), guest, signed(0), { ...signed(8), animal: 'african-lion' });
    assert.deepEqual(second.opened, [{ day: 7, animal: 'gila-monster', guess: 'african-lion', right: false, coins: 50, xp: 10 }]);
    assert.equal(second.economy.nextGuess, null);
    const last = await open(signed(8), signed(1), signed(1), signed(10));
    assert.deepEqual(last.opened.map(one => one.day), [1, 8], 'seven days back counts, eight does not');
    assert.deepEqual((await open(signed(8), signed(1))).opened, []);
    assert.deepEqual([...claims.values()].map(c => [c.action, c.sourceId, c.bpAwarded, c.xpAwarded]), [
        ['next_opponent', '6', 300, 60], ['next_opponent', '7', 50, 10],
        ['next_opponent', '1', 300, 60], ['next_opponent', '8', 300, 60]
    ]);
    assert.deepEqual([user.battlePoints, user.lifetimeXp], [959 + last.levelCoins, 190]);
    assert.deepEqual(user.economy, { ...old, next: { guess: null } });
    assert.equal(backup.mock.callCount(), 1);
    assert.equal(backup.mock.calls[0].arguments[1].$setOnInsert.battlePoints, 9);
});
