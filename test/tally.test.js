'use strict';

// Our own counter (edge/tally.mjs, docs/tally.md): one number goes up, hour by hour, and nothing about who.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');

const read = (path) => readFileSync(join(__dirname, '..', path), 'utf8');
// A Durable Object's own table, in memory. `written` and `looked` count the rows, as Cloudflare does, and `plans` says how they were found.
function storage() {
    const db = new DatabaseSync(':memory:');
    const sql = {
        written: 0,
        looked: 0,
        plans: new Set(),
        exec(words, ...values) {
            if (/^INSERT/.test(words)) this.written += 1;
            const asked = db.prepare(words);
            const rows = /^SELECT/.test(words) ? asked.all(...values).map((row) => ({ ...row })) : (asked.run(...values), []);
            if (/^SELECT/.test(words)) for (const { detail } of db.prepare('EXPLAIN QUERY PLAN ' + words).all(...values)) this.plans.add(detail);
            this.looked += rows.length;
            return { toArray: () => rows };
        }
    };
    return { storage: { sql } };
}
const at = (words) => Date.parse(words);

test('only finished Japanese days give answers, and a bad answer word never costs another step', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const ctx = storage(), one = new Tally(ctx);
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const ask = (query, init) => tally(new Request('https://game.test/api/tally' + query, init), env);
    const send = async body => (await ask('', { method: 'POST', body })).status;
    const midnight = at('2027-01-02T15:00:00Z'); // January 3, game day 12
    let now = midnight - 1;
    t.mock.method(Date, 'now', () => now);
    const good = 'said_11_コアラ||蛙|ア・イ（小）|A~B2|ねこ|';
    assert.equal(await send('rare_finish_ja*10 ' + good + ' ja_km3*10'), 204);
    for (const word of ['said_11_|||||', 'said_11_|||||||', 'said_11_||||||カ<', 'said_11_' + 'ア'.repeat(31) + '||||||',
        'said_12_||||||', 'said_4_||||||', 'said_11_||||||!', good + '*10', 'said_11_||||||' + 'a'.repeat(500)]) {
        assert.equal(await send(word + ' share'), 400, word);
    }
    assert.equal((await ask('?said=11')).status, 404);
    assert.equal((await ask('?said=12')).status, 404);
    assert.equal((await ask('?said=')).status, 404);
    now = midnight;
    assert.equal(await send(good), 204);
    assert.equal(await send('said_12_||||||'), 204);
    assert.equal(await send('said_10_||||||'), 400);
    const answer = await ask('?said=11');
    assert.equal(answer.headers.get('Cache-Control'), 'public, max-age=3600');
    assert.deepEqual(await answer.json(), { day: 11, rounds: 2, said: [{ コアラ: 2 }, {}, { 蛙: 2 }, { 'ア・イ（小）': 2 }, { 'A B2': 2 }, { ねこ: 2 }, {}] });
    assert.equal((await ask('?said=12')).status, 404);
    const { days, hours } = await (await ask('')).json();
    assert.deepEqual(Object.values(days), [{ rare_finish_ja: 10, ja_km3: 10, share: 9 }]);
    assert.deepEqual(Object.values(hours), Object.values(days));
    assert.deepEqual(one.always(''), []);
});

test('only the owner can read Japanese gaps, including today, and the tool removes names the book knows', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const { main } = await import('../scripts/ja-gaps.mjs');
    const settings = require('../data/own-rounds.json'), real = settings.stream;
    const { createHash, randomBytes } = require('node:crypto');
    const key = randomBytes(24).toString('hex');
    const previous = process.env.ABS_STREAM_KEY;
    t.after(() => {
        settings.stream = real;
        if (previous === undefined) delete process.env.ABS_STREAM_KEY;
        else process.env.ABS_STREAM_KEY = previous;
    });
    settings.stream = createHash('sha256').update('own:' + key).digest('hex');
    process.env.ABS_STREAM_KEY = key;
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const ask = (query, init) => tally(new Request('https://game.test/api/tally' + query, init), env);
    const send = async body => (await ask('', { method: 'POST', body })).status;
    const owner = { headers: { Authorization: 'Bearer ' + key } };
    let now = at('2027-01-02T14:59:59Z');
    t.mock.method(Date, 'now', () => now);
    const finish = 'rare_finish_ja*10 said_11_コアラ||||||';
    assert.equal(await send(finish + ' gap_アオイロサメ gap_タナカヒロシ gap_コツメカワウソ ja_km3*10' + ' share'.repeat(22)), 400);
    assert.equal(await send('rare_finish_ja gap_アオイロクジラ gap_アオイロサメ gap_コツメカワウソ gap_アオイロイヌ'), 400);
    assert.equal(await send('rare_finish_ja gap_アオイロサメ rare_finish_ja gap_コツメカワウソ'), 204);
    for (const bad of ['あおいろさめ', '青イロイルカ', 'アイルカ', 'ア'.repeat(19) + 'ザメ', 'アオイロサメ*10']) {
        assert.equal(await send('gap_' + bad), 400);
    }
    for (const query of ['?gaps=11', '?gaps=11&said=10']) assert.equal((await ask(query)).status, 404);
    assert.equal((await ask('?gaps=11', { headers: { Authorization: 'Bearer ' + randomBytes(24).toString('hex') } })).status, 404);
    for (const day of ['', '-12', '12', 'abc']) assert.equal((await ask('?gaps=' + day, owner)).status, 404);
    const counts = { アオイロサメ: 3, コツメカワウソ: 3, アオイロクジラ: 1 };
    const answer = await ask('?gaps=11', owner);
    assert.equal(answer.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await answer.json(), counts);
    for (const init of [undefined, owner]) {
        const report = await (await ask('', init)).json();
        assert.deepEqual(Object.values(report.days), [{ rare_finish_ja: 13, ja_km3: 10, share: 22 }]);
        assert.doesNotMatch(JSON.stringify(report), /gap|サメ|カワウソ/);
    }
    const lines = [];
    t.mock.method(globalThis, 'fetch', (url, init) => tally(new Request(url, init), env));
    await main([], line => lines.push(line));
    assert.match(lines[0], /Day 11/);
    assert.deepEqual(lines.slice(1), ['3\tアオイロサメ', '1\tアオイロクジラ']);
    // Missing Arabic names stay out of both public endpoints and the Japanese list.
    const word = require('../astro/src/lib/rare-abroad.mjs').cleanArabic('قرش النمر');
    assert.equal(await send('rare_finish_ar*20 gap_ar_' + word.replace(' ', '~')), 204);
    assert.equal((await ask('?gaps=11&lang=ar')).status, 404);
    assert.deepEqual(await (await ask('?gaps=11&lang=ar', owner)).json(), { [word]: 1 });
    assert.ok(!JSON.stringify(await (await ask('')).json()).includes(word));
        now += 1000;
    assert.equal(await send('rare_finish_ja gap_アオイロイヌ'), 204);
    assert.deepEqual(await (await ask('?gaps=12', owner)).json(), { アオイロイヌ: 1 });
    assert.deepEqual(await (await ask('?gaps=11', owner)).json(), counts);
    assert.equal((await ask('?said=-12')).status, 404);
    const said = await (await ask('?said=11')).json();
    assert.equal(said.rounds, 1);
    assert.deepEqual(said.said[0], { コアラ: 1 });
    assert.doesNotMatch(JSON.stringify(said), /gap|サメ|カワウソ/);
});

test('one gap row per Japanese day saves by round and time, and keeps counting known keys at the cap after restart', async () => {
    const { Tally } = await import('../edge/tally.mjs');
    const ctx = storage(), { sql } = ctx.storage;
    let one = new Tally(ctx);
    const now = at('2027-01-02T12:00:00Z');
    const word = i => 'アオ' + String.fromCharCode(0x30a1 + Math.floor(i / 50), 0x30a1 + i % 50) + 'サメ';
    for (let i = 0; i < 10; i++) assert.ok(one.addGaps([word(i), word(i + 10)], now));
    assert.equal(sql.written, 1);
    for (let i = 20; i < 2000; i++) assert.ok(one.addGaps([word(i)], now));
    assert.equal(sql.written, 199);
    one = new Tally(ctx);
    assert.equal(one.addGaps([word(2000), word(12)], now), false);
    assert.ok(one.addGaps([word(12)], now + 14999));
    assert.equal(sql.written, 199);
    assert.ok(one.addGaps([word(12)], now + 15000));
    assert.equal(sql.written, 200);
    const rows = sql.exec('SELECT sums FROM said').toArray();
    assert.equal(rows.length, 1);
    const sums = JSON.parse(rows[0].sums);
    assert.equal(Object.keys(sums).length, 2000);
    assert.equal(sums[word(12)], 4);
    assert.equal(sums[word(2000)], undefined);
});

test('a thousand Japanese rounds in an hour use a hundred writes in bursts and survive a restart', async t => {
    const { Tally } = await import('../edge/tally.mjs');
    const ctx = storage(), { sql } = ctx.storage;
    let one = new Tally(ctx);
    const start = at('2027-01-02T12:00:00Z'), word = 'said_11_コアラ||||||';
    for (let i = 0; i < 1000; i++) {
        if (i === 500) {
            one = new Tally(ctx);
            // The first round of the last burst triggered the timer. Nine were still in memory.
            assert.equal(one.readSaid(11).rounds, 491);
        }
        assert.ok(one.addSaid(word, start + Math.floor(i / 10) * 36000));
    }
    assert.equal(sql.written, 100);
    assert.equal(sql.looked, 2); // one restart, one explicit check
    const last = start + 99 * 36000;
    assert.ok(one.addSaid(word, last)); // the tenth since the timed write
    assert.equal(sql.written, 101);
    assert.ok(one.addSaid(word, last + 14999));
    assert.equal(sql.written, 101);
    assert.ok(one.addSaid(word, last + 15000));
    assert.equal(sql.written, 102);
    one = new Tally(ctx);
    t.mock.method(Date, 'now', () => at('2027-01-02T15:01:00Z'));
    const before = sql.looked;
    const answer = await (await one.fetch(new Request('https://tally/said?day=11'))).json();
    assert.equal(sql.looked - before, 1);
    assert.equal(answer.rounds, 994);
    assert.equal(answer.said[0].コアラ, 994);
    assert.ok([...sql.plans].every(plan => !/SCAN said/.test(plan)));

    // Five evenly spaced rounds already span 18 seconds since the previous save.
    const steady = storage(), even = new Tally(steady);
    for (let i = 0; i < 1000; i++) assert.ok(even.addSaid(word, start + i * 3600));
    assert.equal(steady.storage.sql.written, 199);
});

test('Japanese day and question caps are atomic and even the largest possible row fits', async () => {
    const { Tally } = await import('../edge/tally.mjs');
    const ctx = storage(), now = at('2027-01-02T12:00:00Z');
    let one = new Tally(ctx);
    // 30 four-byte kanji per key, all seven questions full.
    const name = i => '𠮷'.repeat(29) + String.fromCodePoint(0x20000 + i);
    const word = i => 'said_11_' + Array(7).fill(name(i)).join('|');
    for (let i = 0; i < 1500; i++) assert.ok(one.addSaid(word(i), now));
    one = new Tally(ctx);
    assert.equal(one.addSaid('said_11_' + name(1) + '||||||コアラ', now), false);
    for (let i = 1500; i < 6000; i++) assert.ok(one.addSaid(word(i % 1500), now));
    assert.equal(one.addSaid(word(0), now), false);
    const [row] = ctx.storage.sql.exec('SELECT sums FROM said WHERE day = ?', 11).toArray();
    assert.ok(Buffer.byteLength(row.sums) < 1500000);
    const sums = JSON.parse(row.sums);
    assert.equal(sums.rounds, 6000);
    for (const counts of sums.said) {
        assert.equal(Object.keys(counts).length, 1500);
        assert.ok(Object.values(counts).every(n => n === 4));
    }
    assert.ok(one.addSaid('said_10_constructor||||||toString', now));
    assert.equal(one.answers.get(10).sums.said[0].constructor, 1);
});

test('numbers go up hour by hour, and a day is a day in Chicago', async () => {
    const { Tally, placeOf } = await import('../edge/tally.mjs');
    assert.deepEqual(placeOf(at('2026-12-26T05:59:00Z')), ['2026-12-25', '23']);
    assert.deepEqual(placeOf(at('2026-12-26T06:00:00Z')), ['2026-12-26', '0']);
    const tally = new Tally(storage());
    for (const time of ['2026-12-26T05:30:00Z', '2026-12-26T15:10:00Z', '2026-12-26T15:50:00Z', '2026-12-26T16:01:00Z']) tally.add('rare_start', 1, at(time));
    tally.add('rare_finish', 1, at('2026-12-26T16:02:00Z'));
    tally.add('party_people', 4, at('2026-12-26T16:03:00Z'));
    assert.deepEqual(tally.read(at('2026-12-26T17:00:00Z')), {
        days: { '2026-12-25': { rare_start: 1 }, '2026-12-26': { rare_start: 3, party_people: 4, rare_finish: 1 } },
        hours: { 9: { rare_start: 2 }, 10: { party_people: 4, rare_finish: 1, rare_start: 1 } }
    });
    assert.deepEqual(tally.read(at('2027-02-01T00:00:00Z')), { days: {}, hours: {} }); // it tells about the last two weeks
});

test('in a crowded hour it writes one row in ten, and the sum stays about right', async () => {
    const { Tally } = await import('../edge/tally.mjs');
    const ctx = storage();
    let tally = new Tally(ctx);
    const now = at('2026-12-26T15:00:00Z');
    for (let index = 0; index < 5500; index += 1) {
        if (index === 2000) tally = new Tally(ctx); // Cloudflare starts it anew whenever it likes
        tally.add('share', 1, now, (index % 10) / 10);
    }
    const { share } = tally.read(now).days['2026-12-26'];
    assert.ok(share > 5200 && share < 5800, `${share}`);
    assert.ok(ctx.storage.sql.written < 1100, `${ctx.storage.sql.written} rows`);
    tally.add('share', 1, now + 3600000, 0.99);
    assert.equal(tally.read(now + 3600000).days['2026-12-26'].share, share + 1); // a quiet hour counts everything again
});

test('sign_up and its One Tap subset count once per signal across the busy threshold and a restart', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const ctx = storage();
    let one = new Tally(ctx);
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const now = at('2026-12-26T15:00:00Z');
    t.mock.method(Date, 'now', () => now);
    let chance = 0.99;
    t.mock.method(Math, 'random', () => chance);
    one.add('share', 499, now);
    assert.equal((await send('sign_up')).status, 204);
    assert.equal(one.sum, 500);
    assert.equal((await send('sign_up quick_made share rare_start_ja')).status, 204);
    assert.equal(one.now.sign_up, 2);
    assert.equal(one.now.quick_made, 1);
    assert.equal(ctx.storage.sql.written, 4);
    one = new Tally(ctx);
    chance = 0.01;
    assert.equal((await send('sign_up quick_made share rare_start_ja')).status, 204);
    for (const weighted of ['sign_up*10', 'quick_made*10']) assert.equal((await send(weighted)).status, 400);
    assert.equal(ctx.storage.sql.written, 8);
    assert.deepEqual(new Tally(ctx).read(now).hours[9], { share: 509, sign_up: 3, quick_made: 2, rare_start_ja: 10 });
});

test('the requests our own Worker took stand under the UTC day, as they are, and nobody else can write them', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const ctx = storage(), one = new Tally(ctx);
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = (body, taken) => tally(new Request('https://game.test/api/tally', { method: 'POST', body, headers: taken ? { 'X-Taken': taken } : {} }), env);
    const now = at('2026-12-27T03:00:00Z'); // still December 26 in Houston
    t.mock.method(Date, 'now', () => now);
    t.mock.timers.enable({ apis: ['Date'], now });
    t.mock.method(Math, 'random', () => 0.99);
    one.add('share', 600, now); // a crowded hour
    for (const taken of ['me=12&together=8', 'me=3&page=-3&rare-board=2&tally=2.5&api=100001&X=5']) assert.equal((await send(undefined, taken)).status, 204, taken);
    for (const taken of ['', '7', 'many', 'me=0']) assert.equal((await send(undefined, taken || '=')).status, 400, taken);
    assert.equal((await send('asked_2026-12-27')).status, 400);
    const { share, ...asked } = one.read(now).days['2026-12-26'];
    assert.equal(share, 600);
    assert.deepEqual(asked, { 'asked_2026-12-27': 25, 'asked_2026-12-27_me': 15, 'asked_2026-12-27_together': 8, 'asked_2026-12-27_rare-board': 2 });
});

test('neither our own requests nor those who speak for twenty make an hour a crowded one, also after the counter starts anew', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const ctx = storage(), now = at('2026-12-27T17:00:00Z');
    let one = new Tally(ctx);
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = (body, taken) => tally(new Request('https://game.test/api/tally', { method: 'POST', body, headers: taken ? { 'X-Taken': taken } : {} }), env);
    t.mock.timers.enable({ apis: ['Date'], now });
    t.mock.method(Math, 'random', () => 0.99); // in a crowded hour this one wouldn't be written
    assert.equal((await send(undefined, 'me=4000&together=3000')).status, 204);
    for (let i = 0; i < 40; i += 1) assert.equal((await send('rare_start_ja*20 rare_finish_ja*20')).status, 204);
    for (const restart of [false, true, true]) {
        if (restart) one = new Tally(ctx);
        assert.equal((await send('share')).status, 204);
    }
    const { share, rare_start_ja: started } = one.read(now).days['2026-12-27'];
    assert.deepEqual([share, started], [3, 800]);
});

// Cloudflare stops every room we have once 5 million rows a day were looked at, and a reading used to look at all of them.
test('a reading looks at the running hour only, and says the same as counting everything again', async () => {
    const { Tally, placeOf } = await import('../edge/tally.mjs');
    const ctx = storage();
    const { sql } = ctx.storage;
    let seed = 7;
    const random = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const names = ['came_feral', 'puzzle_start', 'tier_feral_people', 'tier_feral_cheetah_a', 'miss_Duck', 'ja_beat_p0', 'ja_beat_p40', 'ja_beat_finish', 'vip_open', ...Array.from({ length: 40 }, (_, i) => 'home_' + i)];
    const counted = []; // [time, what, n]
    let tally = new Tally(ctx);
    const begin = at('2027-01-01T00:20:00Z'), HOUR = 3600000;
    const expected = (now) => {
        const days = {}, hours = {}, always = {};
        const [today] = placeOf(now), [first] = placeOf(now - 15 * 24 * HOUR);
        for (const [time, what, n] of counted) {
            const [day, hour] = placeOf(time);
            if (/^(tier|miss|ja_beat_p)/.test(what)) always[what] = (always[what] || 0) + n;
            if (day < first || what.startsWith('miss_') || (what.startsWith('tier_') && !what.endsWith('_people'))) continue;
            (days[day] ||= {})[what] = (days[day][what] || 0) + n;
            if (day === today) (hours[hour] ||= {})[what] = (hours[hour][what] || 0) + n;
        }
        return { days, hours, always };
    };
    const same = (now) => {
        const { days, hours, always } = expected(now);
        assert.deepEqual(tally.read(now), { days, hours });
        assert.deepEqual(Object.fromEntries(tally.always('', now)), always);
    };
    for (let hour = 0; hour < 20 * 24; hour += 1) {
        const now = begin + hour * HOUR;
        for (let i = random(30); i > 0; i -= 1) {
            const what = names[random(names.length)], n = 1 + random(3);
            tally.add(what, n, now + i, 0);
            counted.push([now, what, n]);
            if (!random(60)) tally = new Tally(ctx); // Cloudflare starts it anew whenever it likes
        }
        if (!random(40)) same(now);
    }
    const end = begin + (20 * 24 - 1) * HOUR;
    same(end);
    assert.ok(sql.looked > 5000);

    let before = sql.looked;
    for (let i = 0; i < 50; i += 1) { tally.read(end); tally.always('tier_feral_', end); tally.always('ja_beat_p', end); }
    assert.equal(sql.looked, before); // as long as it runs, a reading looks at nothing
    tally = new Tally(ctx);
    same(end);
    assert.ok(sql.looked - before <= names.length + 2, `${sql.looked - before} rows after a new start`);
    before = sql.looked;
    tally.add('puzzle_start', 1, end + HOUR, 0);
    counted.push([end + HOUR, 'puzzle_start', 1]);
    same(end + HOUR);
    assert.ok(sql.looked - before <= names.length + 2, `${sql.looked - before} rows in a new hour`);

    // A machine whose clock is behind counts into an hour that was added up already.
    tally.add('ja_beat_p40', 2, end, 0);
    counted.push([end, 'ja_beat_p40', 2]);
    same(end + HOUR);
    tally = new Tally(ctx);
    same(end + HOUR);
    assert.ok([...sql.plans].every((plan) => !/SCAN counts/.test(plan)), [...sql.plans].join(' | '));
});

test('the Japanese game gets its eleven sums over all days and nothing else, and a phone may keep them', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const ask = () => tally(new Request('https://game.test/api/tally?beat'), env);
    assert.deepEqual(await (await ask()).json(), { days: { all: {} } });
    for (const [what, n, ago] of [['ja_beat_p0', 3, 40], ['ja_beat_p0', 2, 1], ['ja_beat_p100', 4, 0], ['ja_beat_finish', 9, 0], ['vip_open', 5, 0]]) one.add(what, n, Date.now() - ago * 86400000, 0);
    one.add('ar_beat_p40', 10, Date.now(), 0);
    one.add('ja_hand_b7c', 20, Date.now() - 86400000, 0);
    one.add('ja_hand_b7c', 10, Date.now(), 0);
    one.add('ar_hand_000', 10, Date.now(), 0);
    one.add('ko_beat_p90', 20, Date.now() - 86400000, 0);
    one.add('ko_hand_fff', 10, Date.now(), 0);
    one.add('ko_beat_p90', 10, Date.now(), 0);
    assert.deepEqual(await (await tally(new Request('https://game.test/api/tally?beat=ko'), env)).json(), { days: { all: { ko_beat_p90: 30 } } });
    assert.deepEqual(await (await tally(new Request('https://game.test/api/tally?hands=ko'), env)).json(), { hands: { fff: 10 } });
    const hands = await tally(new Request('https://game.test/api/tally?hands'), env);
    assert.deepEqual(await hands.json(), { hands: { b7c: 30 } });
    assert.deepEqual(await (await tally(new Request('https://game.test/api/tally?hands=ar'), env)).json(), { hands: { '000': 10 } });
    assert.ok(!JSON.stringify(one.read()).includes('_hand_'), 'the daily report stays as small as it is');
    const arabic = await tally(new Request('https://game.test/api/tally?beat=ar'), env);
    assert.deepEqual(await arabic.json(), { days: { all: { ar_beat_p40: 10 } } });
    const answer = await ask();
    assert.equal(answer.headers.get('cache-control'), 'public, max-age=300');
    assert.deepEqual(await answer.json(), { days: { all: { ja_beat_p0: 5, ja_beat_p100: 4 } } });
    const { comparison } = await import('../astro/src/lib/ja-beat.mjs');
    one.add('ja_beat_p40', 41, Date.now(), 0);
    assert.equal(comparison((await (await ask()).json()).days, 40), 8);
    env.TALLY.get = () => ({ fetch: () => Promise.reject(new Error('asleep')) });
    const log = console.error;
    console.error = () => {};
    try { assert.equal((await ask()).status, 503); } finally { console.error = log; }
});

test('all vip_ events are private and the five Japanese steps stay public', async t => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const settings = require('../data/own-rounds.json'), real = settings.stream, key = 'ab'.repeat(24);
    t.after(() => { settings.stream = real; });
    settings.stream = require('node:crypto').createHash('sha256').update('own:' + key).digest('hex');
    const one = new Tally(storage());
    const env = { PUBLIC_ABS_VIP: 'on', TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const open = ['ja_ans_free', 'ja_ans_lock', 'ja_ans_seen', 'ja_vip_open', 'ja_vip_tap', 'share'];
    const all = [...open, 'vip_open', 'vip_paid_month'];
    for (const name of all) assert.equal((await send(name)).status, 204);
    const ask = async (headers) => {
        const { days, hours } = await (await tally(new Request('https://game.test/api/tally', { headers }), env)).json();
        return [days, hours].map(group => Object.keys(Object.values(group)[0]).sort());
    };
    assert.deepEqual(await ask({}), [open, open]);
    for (const wrong of ['cd'.repeat(24), key + 'a', key.slice(1), 'Bearer', real]) assert.deepEqual(await ask({ Authorization: 'Bearer ' + wrong }), [open, open]);
    assert.deepEqual(await ask({ Authorization: 'Bearer ' + key }), [all, all]);
    const now = Date.now();
    one.add('share', 600, now);
    for (const name of open.filter(name => name.startsWith('ja_'))) {
        assert.equal((await send(name + '*20')).status, 400);
        one.add(name, 1, now, .99);
        assert.equal(Object.values(one.read(now).days).reduce((n, day) => n + (day[name] || 0), 0), 2);
    }
});

test('sums that are too big for one row stay in memory', async () => {
    const { Tally } = await import('../edge/tally.mjs');
    const ctx = storage(), { sql } = ctx.storage, exec = sql.exec;
    sql.exec = function (words, ...values) {
        if (words.startsWith('INSERT INTO finished')) throw new Error('string or blob too big');
        return exec.call(this, words, ...values);
    };
    const one = new Tally(ctx), log = console.error, now = Date.now();
    one.add('share', 3, now - 7200000);
    one.add('share', 2, now);
    console.error = () => {};
    try {
        for (let i = 0; i < 2; i++) assert.equal(Object.values(one.read(now).days).reduce((sum, day) => sum + day.share, 0), 5);
    } finally { console.error = log; }
});

test('dare, review and extra round counts are private to the enabled edition and never sampled', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const events = ['dare_seen', 'dare_send', 'dare_finish', 'dare_rounds',
        'review_seen', 'review_open', 'review_free', 'review_full', 'review_swap', 'review_demo', 'review_demo_swap',
        'review_offer_seen', 'review_offer', 'review_vip_seen', 'career_open', 'career_offer',
        'extra_slot_1', 'extra_slot_2', 'extra_slot_3', 'extra_slot_4', 'extra_slot_5'];
    for (const name of events) assert.equal((await send(name)).status, 400);
    env.PUBLIC_ABS_VIP = 'on';
    for (const name of ['extra_slot_0', 'extra_slot_6', 'review_unknown']) assert.equal((await send(name)).status, 400);
    const now = Date.now();
    one.add('share', 600, now);
    for (const name of events) {
        assert.equal((await send(name)).status, 204);
        one.add(name, 1, now, .99);
        assert.equal(Object.values(one.read(now).days).reduce((total, row) => total + (row[name] || 0), 0), 2);
    }
});

test('home, number picks and the daily fight each reach the counter by name alone', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    for (const name of ['home_type', 'home_fight', 'men_seen', 'men_pick', 'puzzle_start']) {
        assert.equal((await send(name)).status, 204);
        assert.equal((await send(name + '_leopard')).status, 400);
    }
    assert.deepEqual(Object.values(one.read(Date.now()).days), [{ home_type: 1, home_fight: 1, men_seen: 1, men_pick: 1, puzzle_start: 1 }]);
    for (const game of ['feral', 'savannah', 'pixel']) {
        for (const step of ['seen', 'fight', 'out']) assert.equal((await send(`embed_${step}_${game}`)).status, 204);
    }
    for (const name of ['embed_seen_other', 'embed_out_pixel_extra', 'embed_open_feral']) assert.equal((await send(name)).status, 400);
});

test('review impressions require a visible half, and stop after the first one or dismissal', () => {
    const source = read('astro/src/scripts/review-seen.js').replace(/^import .*$/m, '').replace('export function', 'function');
    let report, active;
    const seen = [];
    class Observer {
        constructor(callback) { report = callback; }
        observe(el) { active = el; }
        disconnect() { active = null; }
    }
    const document = Object.assign(new EventTarget(), { hidden: true });
    const whenSeen = require('node:vm').runInNewContext(source + '\nwhenSeen', {
        document, window: { IntersectionObserver: Observer }, IntersectionObserver: Observer, measure: event => seen.push(event)
    });
    const node = { isConnected: true };
    whenSeen(node, 'review_seen');
    assert.equal(active, null);
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    report([{ intersectionRatio: .49 }]);
    assert.deepEqual(seen, []);
    assert.equal(active, node);
    report([{ intersectionRatio: .5 }]);
    assert.deepEqual(seen, ['review_seen']);
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(active, null);
    whenSeen(node, 'review_offer_seen')();
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(active, null);
    whenSeen(node, 'review_vip_seen');
    node.isConnected = false;
    report([{ intersectionRatio: 1 }]);
    assert.equal(active, null);
    assert.deepEqual(seen, ['review_seen']);
});

test('the chart and the live round’s address accept only their arrival and play counters', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    for (const name of ['came_clicks', 'clicks_play', 'came_100men', 'came_100men_play', 'came_ja_rare', 'came_ja_zoom', 'came_ja_size', 'size_start_ja', 'size_finish_ja', 'zoom_start_ja', 'zoom_finish_ja', 'ja_shelf', 'rare_start_ja', 'rare_finish_ja', 'ja_km0', 'ja_km13', 'ja_missing']) assert.equal((await send(name)).status, 204);
    for (const name of ['came_ja_size_play', 'came_ja_zoom_play', 'came_ja_rare_play', 'came_ja_rare_rate', 'came_clicks_play', 'came_clicks_rate', 'clicks_unknown', 'came_100men_rate', 'came_64men', '100men', 'ja_km14', 'ja_km']) assert.equal((await send(name)).status, 400);
});

test('Japanese confidence buckets count every round, even in a crowded hour', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const { countedAs } = await import('../astro/src/lib/counted.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    const events = ['ja_key', 'ja_back', 'ja_talk_seen', 'ja_talk_tap', 'ja_talk_post', 'ja_talk_line', 'ja_talk_line_post', 'came_ja_mid', 'ja_mid_start', 'ja_mid_more', 'came_ja_ton', 'ja_ton_start', 'ja_ton_finish', 'came_ja_beat', 'ja_beat_start', 'ja_beat_finish', ...Array.from({ length: 11 }, (_, i) => 'ja_beat_p' + i * 10)];
    const now = Date.now();
    one.add('share', 600, now);
    for (const name of events) {
        assert.equal(countedAs(name, { tongue: 'ja' }), name);
        assert.equal((await send(name)).status, 204);
        one.add(name, 1, now, .99);
        assert.equal(Object.values(one.read(now).days)[0][name], 2);
    }
    assert.equal((await send('ja_key*10 ja_back*10 rare_start_ja*10')).status, 204);
    assert.equal((await send('ja_talk_seen*20 ja_talk_tap*20')).status, 204);
    assert.equal((await send('ja_talk_post*20')).status, 400);
    for (const name of ['ja_keys', 'ja_back_more', 'came_ja_mid_play', 'ja_mid_finish', 'came_ja_ton_play', 'ja_ton_play', 'came_ja_beat_play', 'ja_beat_p01', 'ja_beat_p5', 'ja_beat_p110', 'ja_beat_p00']) assert.equal((await send(name)).status, 400);
});

test('a visit from /100men counts once per device and day, before the fight can start', async () => {
    const { countedAs } = await import('../astro/src/lib/counted.mjs');
    const source = read('astro/src/scripts/short-address.js').replace(/^import .*$/m, '');
    const store = (...pairs) => {
        const values = new Map(pairs);
        return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    };
    const sent = [], localStorage = store(), sessionStorage = store(['abs:entry', '-']);
    const open = (search, live = true) => require('node:vm').runInNewContext(source, { live, URLSearchParams, localStorage, sessionStorage, location: { search }, navigator: { sendBeacon: (_, name) => sent.push(name) } });
    for (const search of ['', '?na=100', '?na=100&utm_campaign=feral']) open(search);
    open('?na=100&utm_campaign=100men', false);
    assert.deepEqual(sent, []);
    for (let i = 0; i < 2; i++) open('?na=100&utm_source=video&utm_medium=short-address&utm_campaign=100men');
    assert.deepEqual(sent, ['came_100men']);
    assert.equal(sessionStorage.getItem('abs:entry'), '- came_100men');
    assert.equal(countedAs('came_100men_play'), 'came_100men_play');
    const page = read('astro/src/pages/compare/human-vs-[animal].astro');
    assert.ok(page.indexOf('scripts/short-address.js') > 0 && page.indexOf('scripts/short-address.js') < page.indexOf('scripts/versus.js'));
});

test('game ratings stay exact, roll up across all days, and stay out of the daily details', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const { countedAs, COUNTED } = await import('../astro/src/lib/counted.mjs');
    const { games } = require('../data/roblox-animal-games.json');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const ask = (query = '', init) => tally(new Request('https://animalbattlestats.com/api/tally' + query, init), env);
    const send = body => ask('', { method: 'POST', body });
    assert.equal(new Set(games.map(game => game.code)).size, games.length);
    for (const { code, animals } of games) {
        assert.match(code, /^[a-z]+$/);
        for (const slug of animals) assert.ok(`tier_${code}_${slug}_s`.length <= 60);
        for (const name of [`came_${code}`, `came_${code}_animal`, `came_${code}_play`, `came_${code}_rate`, `came_${code}_fight`, `fight_${code}`, `fight_${code}_send`, `fight_${code}_discord`, `fight_${code}_pack`, `codes_${code}_copy`,
            ...['start', 'finish', 'send', 'join'].map(step => `day_${code}_${step}`)]) {
            assert.equal(countedAs(name), name);
            assert.equal((await send(name)).status, 204);
        }
    }
    assert.equal((await ask('?tiers=unknown')).status, 404);
    for (const name of ['tier_pixel_elk_s', 'tier_feral_cheetah_e', 'tier_unknown_cheetah_a', 'tier_unknown_people',
        'tier_feral_people_a', 'tier_feral_cheetah', 'tier_feral_cheetah_ss', 'came_unknown', 'came_pixel_visit',
        'came_unknown_fight', 'came_unknown_animal', 'came_feral_animal_elk', 'fight_unknown', 'fight_unknown_send', 'fight_feral_rate', 'fight_pixel_send_send',
        'fight_unknown_discord', 'fight_pixel_discord_send', 'fight_unknown_pack', 'fight_pixel_pack_send', 'fight_pixel_5_pack', 'codes_pixel', 'codes_unknown_copy', 'codes_pixel_copy_send',
        'day_unknown_start', 'day_feral', 'day_feral_play', 'day_pixel_join_send']) {
        assert.equal((await send(name)).status, 400, name);
    }
    const old = Date.now() - 30 * 86400000;
    one.add('tier_feral_cheetah_a', 1, old);
    one.add('tier_feral_people', 2, old);
    one.add('share', 500);
    for (const name of ['tier_feral_people', 'tier_feral_cheetah_a', 'tier_feral_cheetah_b', 'tier_pixel_cheetah_f',
        'tier_savannah_black-necked-spitting-cobra_s']) {
        assert.equal(COUNTED.has(name), false);
        assert.equal((await send(name)).status, 204);
    }
    const result = await ask('?tiers=feral');
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await result.json(), { people: 3, animals: { cheetah: [0, 2, 1, 0, 0, 0] } });
    assert.deepEqual((await (await ask('?tiers=savannah')).json()).animals['black-necked-spitting-cobra'], [1, 0, 0, 0, 0, 0]);
    const plain = await (await ask()).json();
    for (const group of [plain.days, plain.hours]) {
        assert.deepEqual(Object.values(group).flatMap(row => Object.keys(row).filter(name => name.startsWith('tier_'))), ['tier_feral_people']);
        assert.equal(Object.values(group)[0].tier_feral_people, 1);
    }
    for (const name of ['came_feral', 'came_feral_animal', 'came_feral_play', 'came_feral_rate', 'came_feral_fight', 'fight_feral', 'fight_feral_send', 'fight_feral_discord', 'fight_feral_pack', 'codes_pixel_copy',
        'day_feral_start', 'day_feral_finish', 'day_feral_send', 'day_feral_join']) {
        one.add(name, 1, Date.now(), .99);
        assert.equal(Object.values(one.read().days)[0][name], 2);
    }
});

test('misses count exact book names across days, separately from games', async t => {
    const { tally, Tally } = await import('../edge/tally.mjs');
    const ctx = storage();
    let failed;
    const env = {
        TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) },
        NAMES: { fetch(url) {
            assert.match(url, /^https:\/\/names\/[a-z0-9]{1,2}\.json$/);
            if (url === failed) return new Response(null, { status: 503 });
            try { return new Response(read('data/rare/names/' + url.split('/').pop())); }
            catch (error) {
                if (error.code !== 'ENOENT') throw error;
                return new Response(null, { status: 404 });
            }
        } }
    };
    const one = new Tally(ctx, env);
    const ask = (query = '', init) => tally(new Request('https://animalbattlestats.com/api/tally' + query, init), env);
    const send = key => ask('', { method: 'POST', body: 'miss_' + key });
    one.add('miss_Cattle', 3, Date.now() - 30 * 86400000);
    one.add('share', 500);
    for (const key of ['duck', 'cattle', 'rooster', 'cow', 'duck', 'cattle']) assert.equal((await send(key)).status, 204);
    const result = await ask('?missed');
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Object.entries(await result.json()), [['Cattle', 5], ['Duck', 2], ['Chicken', 1], ['Cow', 1]]);
    const plain = await (await ask()).json();
    for (const group of [plain.days, plain.hours]) assert.deepEqual(Object.values(group), [{ share: 500 }]);
    const written = ctx.storage.sql.written;
    for (const key of ['asdf', 'zzzzzz', 'duck hawk', 'Duck', 'ab!', 'a', 'a'.repeat(51)]) assert.equal((await send(key)).status, 400);
    failed = 'https://names/ca.json';
    t.mock.method(console, 'error', () => {});
    assert.equal((await send('cattle')).status, 503);
    assert.equal(ctx.storage.sql.written, written);
    const animals = require('../data/rare/names/a.json').animals;
    for (const [name] of animals.slice(0, 201)) one.add('miss_' + name, 1, Date.now(), 0.99);
    const top = Object.entries(await (await ask('?missed')).json());
    assert.equal(top.length, 200);
    assert.deepEqual(top[0], ['Cattle', 5]);
});

test('only an external first page counts, with one rating and first play across pages', async () => {
    const { countedAs, ONCE, FRIENDS, linked } = await import('../astro/src/lib/counted.mjs');
    const source = read('astro/src/scripts/analytics.js').replace(/^import .*$/m, '').replace(/^export /gm, '');
    const store = () => {
        const values = new Map();
        return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    };
    for (const play of ['puzzle_start', 'own_play', 'matchup_play', 'vs_chat_start']) {
        const sent = [];
        const localStorage = store();
        let sessionStorage = store();
        function page(code, referrer = '', webdriver = false, animal = false) {
            return require('node:vm').runInNewContext(source + '\n({ measure, visitStep })', {
                countedAs, ONCE, FRIENDS, linked, URL, URLSearchParams, localStorage, sessionStorage, window: {},
                document: { referrer, addEventListener() {}, querySelector: () => code && { dataset: animal ? { gameAnimal: code } : { gameRate: code } } },
                navigator: { webdriver, sendBeacon: (_, name) => { if (name.startsWith('came_')) sent.push(name); } },
                location: { hostname: 'animalbattlestats.com', pathname: '/', search: '' }
            });
        }
        page('feral', '', true).visitStep('rate');
        page('feral', 'https://www.animalbattlestats.com/').measure(play);
        sessionStorage = store();
        page();
        page('feral').visitStep('rate');
        assert.deepEqual(sent, []);
        sessionStorage = store();
        page('feral', 'https://example.org/').visitStep('rate');
        page('feral').visitStep('rate');
        page().measure('rare_finish');
        assert.deepEqual(sent, ['came_feral', 'came_feral_rate']);
        page('feral').visitStep('fight');
        page('feral').visitStep('fight');
        page().measure(play);
        page().measure('rare_start');
        sessionStorage = store();
        page('feral').measure(play);
        assert.deepEqual(sent, ['came_feral', 'came_feral_rate', 'came_feral_fight', 'came_feral_play']);
        sent.length = 0;
        sessionStorage = store();
        localStorage.setItem('came_feral', '');
        page('feral', '', false, true).visitStep('fight');
        page('feral', '', false, true).measure('day_feral_start');
        sessionStorage = store();
        page('feral', '', false, true).visitStep('fight');
        assert.deepEqual(sent, ['came_feral', 'came_feral_animal', 'came_feral_fight', 'came_feral_play']);
    }
});

test('a sent link has the same name where it goes out and where it is opened', async () => {
    const { countedAs, FRIENDS, LINKED, linked, ONCE } = await import('../astro/src/lib/counted.mjs');
    const at = (address) => { const { pathname, search, hash } = new URL(address, 'https://animalbattlestats.com'); return FRIENDS.test(pathname + search + hash) ? linked(pathname) : ''; };
    const links = {
        '/score/412?d=10': 'extreme-diff', '/score/412?s=71234-lion': 'extreme-diff', '/beat/TestEmu?d=10': 'extreme-diff', '/extreme-diff?day=3&beat=412': 'extreme-diff',
        '/league/bcdfghj': 'league', '/rare-spawn/bcdfghj': 'league', '/round/895hdtm': 'round', '/rare-spawn#beat-531-9': 'rare-spawn', '/de/rare-spawn#beat-300-9': 'rare-spawn',
        '/rare-spawn/unlimited#beat-531-m369dh': 'rare-spawn', '/mystery-fighter/unlimited#run-369dh-6': 'mystery-fighter', '/mystery-fighter#hidden-abc': 'mystery-fighter',
        '/guess-the-animal/n-halqdq#beat-320-369dh': 'guess-the-animal', '/wrong-size#beat-410-369dh': 'wrong-size', '/common-spawn#beat-21-369dh': 'common-spawn',
        '/one-ton#beat-9-9': 'one-ton', '/dont-wake-the-lion#beat-17': 'dont-wake-the-lion', '/dont-wake-the-lion#48213': 'dont-wake-the-lion', '/animal-bracket#2-5a3c': 'animal-bracket',
        '/animals-i-could-beat-in-a-fight#1-01234012340123401234': 'animals-i-could-beat-in-a-fight', '/tier-list#mine-cute-ab.cd': 'tier-list',
        '/compare?a=lion&b=tiger&challenge=1&pick=a': 'compare', '/vote?ch=abc': 'vote'
    };
    for (const [link, name] of Object.entries(links)) assert.equal(at(link), name, link);
    for (const own of ['/', '/extreme-diff', '/extreme-diff#play', '/extreme-diff?from=home', '/one-ton#more', '/one-ton#run-369dh', '/one-ton#continue-1', '/tier-list#make', '/tier-list#make-cute',
        '/rare-spawn#languages', '/rare-spawn/unlimited', '/rare-spawn/chat?auto&live', '/animal-bracket#2', '/animals-i-could-beat-in-a-fight#2', '/compare?a=lion&b=tiger', '/vote?mode=rank',
        '/guess-the-animal/n-halqdq', '/make-a-round', '/live', '/vs-chat?auto#famous', '/stats/lion',
        '/tier-list/pixel-savannah#gray-wolf/african-elephant', '/tier-list/pixel-savannah#5-gray-wolf/african-elephant', '/tier-list/pixel-savannah#3-african-lion/african-elephant']) assert.equal(at(own), '', own);
    assert.deepEqual(['/extreme-diff', '/score/300', '/profile'].map((path) => linked(path, 'extreme_diff')), Array(3).fill('extreme-diff'));
    assert.deepEqual([linked('/extreme-diff', 'league'), linked('/rare-spawn', 'rare_league'), linked('/make-a-round', 'own_round'), linked('/stats/lion', 'animal_card')], ['league', 'league', 'round', '']);

    // The Worker takes these names and no others.
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const post = async (body) => (await tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env)).status;
    for (const place of LINKED) for (const name of ['sent_' + place, 'got_' + place, 'got_' + place + '_play']) assert.equal(await post(name), 204, name);
    for (const name of ['sent_stats', 'got_profile', 'got_', 'sent_one-ton_play', 'got_one-ton_rate', 'got_one-ton_play_play', 'sent_score']) assert.equal(await post(name), 400, name);

    // One browser: a friend's link, a game on the next page, and a result sent on.
    const source = read('astro/src/scripts/analytics.js').replace(/^import .*$/m, '').replace(/^export /gm, '');
    const visit = () => {
        const values = new Map(), sent = [];
        const store = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
        const page = (address, { game, webdriver = false } = {}) => {
            const { pathname, search, hash, hostname } = new URL(address, 'https://animalbattlestats.com');
            return require('node:vm').runInNewContext(source + '\n({ measure, visitStep })', {
                countedAs, ONCE, FRIENDS, linked, URL, URLSearchParams, localStorage: store, sessionStorage: store, window: {},
                document: { referrer: '', addEventListener() {}, querySelector: () => game && { dataset: { gameRate: game } } },
                navigator: { webdriver, sendBeacon: (_, name) => sent.push(name) }, location: { hostname, pathname, search, hash }
            });
        };
        return { page, sent };
    };
    let { page, sent } = visit();
    page('/rare-spawn#beat-531-9');
    page('/rare-spawn#beat-531-9');
    page('/one-ton#beat-9-9').measure('ton_friend_start');
    page('/one-ton#beat-9-9').measure('ton_start');
    page('/rare-spawn').measure('rare_start', { game: 'day' });
    page('/rare-spawn').measure('share', { method: 'copy', content_type: 'rare_spawn' });
    assert.deepEqual(sent, ['got_rare-spawn', 'ton_friend_start', 'got_rare-spawn_play', 'ton_start', 'rare_start', 'share', 'sent_rare-spawn']);
    ({ page, sent } = visit());
    page('/tier-list/feral-animal-survival#beat-300-9', { game: 'feral' }).measure('day_feral_start');
    assert.deepEqual(sent, ['got_tier-list', 'came_feral', 'got_tier-list_play', 'came_feral_play', 'day_feral_start']);
    ({ page, sent } = visit());
    page('/extreme-diff');
    page('/score/412?d=10').measure('puzzle_start', { mode: 'friend' });
    page('/one-ton#beat-9-9', { webdriver: true }).measure('ton_start');
    assert.deepEqual(sent, ['puzzle_start'], 'a visit that began by itself, and an automated browser');
});

test('it takes the names we know from our own pages, and nothing else', async () => {
    const { tally, Tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { BUILD: 'abc', TALLY: { idFromName: (name) => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const ask = (init) => tally(new Request('https://animalbattlestats.com/api/tally', init), env);
    const send = (body, headers = {}) => ask({ method: 'POST', body, headers });
    assert.equal((await send('rare_start', { Origin: 'https://animalbattlestats.com' })).status, 204);
    assert.equal((await send('rare_untimed')).status, 204);
    assert.equal((await send('rare_start', { Origin: 'https://example.com' })).status, 403);
    assert.equal((await send('goose@example.com')).status, 400);
    assert.equal((await send('')).status, 400);
    assert.equal((await send('party_people')).status, 400); // only our own Workers say that
    assert.equal((await ask({ method: 'DELETE' })).status, 405);
    const said = await (await ask()).json();
    assert.equal(said.build, 'abc');
    assert.deepEqual(Object.values(said.days), [{ rare_start: 1, rare_untimed: 1 }]);
    for (const name of ['many_fight', 'many_enough']) {
        assert.equal((await send(name)).status, 204, name);
        assert.ok(read('docs/tally.md').includes(name));
    }
    for (const step of ['seen', 'tap', 'on', 'no', 'add', 'off']) {
        const name = 'remind_' + step;
        assert.equal((await send(name)).status, 204, name);
        assert.ok(read('docs/tally.md').includes(name));
        if (step !== 'off') {
            const first = 'remind_new_' + step;
            assert.equal((await send(first)).status, 204, first);
            assert.ok(read('docs/tally.md').includes(first));
        }
    }
    assert.equal((await send('reminder_on')).status, 400);
    for (const { slug } of require('../data/zoos.json')) {
        for (const step of ['open', 'guess', 'done', 'send', 'on']) {
            const name = `zoo_${step}_${slug.replaceAll('-', '_')}`;
            assert.equal((await send(name)).status, 204, name);
        }
    }
    assert.equal((await send('zoo_open_unknown')).status, 400);
    one.add('share', 501);
    assert.equal((await send('nfl_lions')).status, 400, 'a page that is still open from before: nothing new is counted');
    env.COUNTS = { limit: async () => ({ success: false }) };
    assert.equal((await send('rare_start')).status, 429);
    delete env.COUNTS;
    // The day's free share is used up: the page never notices.
    env.TALLY.get = () => ({ fetch: async () => { throw new Error('Exceeded allowed rows written in Durable Objects free tier.'); } });
    const { error } = console;
    console.error = () => {};
    try {
        assert.equal((await send('rare_start')).status, 503);
        assert.equal((await ask()).status, 200);
    } finally { console.error = error; }
});

test('home screen views and launches count once per page, next-day attribution stays in Analytics', async () => {
    const { ONCE, countedAs } = await import('../astro/src/lib/counted.mjs');
    for (const name of ['home_seen', 'home_open', 'home_tap', 'home_add', 'home_no']) {
        assert.equal(countedAs(name), name);
        assert.equal(ONCE.has(name), name === 'home_seen' || name === 'home_open');
        assert.ok(read('docs/tally.md').includes(name));
    }
    for (const name of ['puzzle_return', 'puzzle_return_reminder', 'puzzle_return_home']) assert.equal(countedAs(name), '');
});

test('only the Japanese games and One Ton carry their names in the browser, and each one registers its own', () => {
    // What a built page carries of the list: nothing of the parts that are there without import.meta.env only.
    const everywhere = read('astro/src/lib/counted.mjs').replace(/\.\.\.\(!import\.meta\.env \? \[[\s\S]*?\] : \[\]\),/g, '');
    assert.doesNotMatch(everywhere, /ja_(?:beat|men|mid|ton|shelf|rare)|(?:start|finish)_ja|ton_/);
    for (const [file, names] of Object.entries({
        'scripts/ja-mid.js': ['ja_mid_start', 'ja_mid_more'],
        'scripts/ja-ton.js': ['ja_ton_start', 'ja_ton_finish'],
        'scripts/ja-men.js': ['ja_men_start', 'ja_men_finish'], 'scripts/wrong-size.js': ['size_start_ja', 'size_finish_ja'],
        'scripts/zoom.js': ['zoom_start_ja', 'zoom_finish_ja'], 'components/JapaneseShelf.astro': ['ja_shelf']
    })) for (const name of names) assert.ok(read('astro/src/' + file).includes(`.add('${name}')`), name);
});

test('the day’s own game counts under its name, every other round with “_more”', async () => {
    const { COUNTED, countedAs } = await import('../astro/src/lib/counted.mjs');
    assert.equal(countedAs('puzzle_start', { mode: 'daily' }), 'puzzle_start');
    for (const name of ['xd_send', 'xd_panic', 'home_type', 'home_fight']) assert.equal(countedAs(name), name);
    assert.equal(countedAs('puzzle_finish', { mode: 'league', score: 412 }), 'puzzle_finish');
    assert.equal(countedAs('puzzle_start', { mode: 'practice' }), 'puzzle_more_start');
    assert.equal(countedAs('puzzle_start', { mode: 'team' }), ''); // six orcas, nine wolves
    assert.equal(countedAs('rare_start', { game: 'day' }), 'rare_start');
    assert.equal(countedAs('rare_start', { game: 'more' }), 'rare_more_start');
    assert.equal(countedAs('rare_untimed'), 'rare_untimed');
    assert.equal(countedAs('rare_finish', { game: 'more', points: 300 }), 'rare_more_finish');
    assert.equal(countedAs('rare_start', { game: 'day', tongue: 'de' }), 'rare_start_de');
    assert.equal(countedAs('rare_finish', { game: 'more', tongue: 'pt' }), 'rare_finish_pt');
    assert.equal(countedAs('letters_try', { letter: 'n', tongue: undefined }), 'letters_try');
    assert.equal(countedAs('letters_play', { letter: 'n', tongue: 'pl' }), 'letters_play_pl');
    for (const tongue of ['ru', 'tr', 'nl', 'sv', 'id']) for (const event of ['rare_start', 'rare_finish', 'letters_try', 'letters_play']) {
        assert.equal(countedAs(event, { tongue }), `${event}_${tongue}`);
    }
    assert.equal(countedAs('share', { tongue: 'de' }), 'share');
    assert.equal(countedAs('mystery_start', { game: 'run' }), 'mystery_more_start');
    for (const name of ['next_seen', 'next_locked', 'next_remind', 'next_open', 'next_right', 'next_wrong', 'daily_back', 'guess_open', 'guess_locked', 'guess_play', 'week_seen', 'week_home_seen', 'week_home_tap', 'home_row_feral', 'home_row_savannah', 'home_row_pixel', 'week_play_seen', 'week_play', 'week_more', 'week_take', 'table_seen', 'table_play', 'table_take', 'table_join', 'week_join', 'record_seen', 'record_keep', 'today_waiting', 'today_thing']) {
        assert.equal(countedAs(name), name);
        assert.ok(read('docs/tally.md').includes(name));
    }
    assert.equal(countedAs('zoom_start', { game: 'friend' }), 'zoom_start');
    assert.equal(countedAs('sign_up', { method: 'google' }), 'sign_up');
    for (const name of ['quick_made', 'quick_password', 'quick_back', 'quick_kept', 'guest_limit', 'limit_typed', 'limit_join', 'trial_seen', 'trial_tap', 'card_pick', 'card_join', 'dare_seen', 'dare_send', 'dare_finish', 'dare_rounds']) {
        assert.equal(countedAs(name), name);
        assert.ok(read('docs/tally.md').includes(name));
    }
    assert.equal(countedAs('slow_tap', { page_kind: '/' }), '');
    // What the games really say is on the list.
    const games = ['extreme-diff', 'rare-spawn', 'mystery-fighter', 'zoom', 'beat-animals', 'animal-bracket', 'rare-chat', 'common-chat', 'auth'];
    const said = new Set(games.flatMap((name) => [...read(`astro/src/scripts/${name}.js`).matchAll(/'((?:puzzle|rare|mystery|zoom|beat|bracket|rare_chat|common_chat)_(?:start|finish)|common_chat_room|sign_up)'/g)].map(([, event]) => event)));
    assert.equal(said.size, 18, `${[...said]}`);
    for (const event of said) assert.ok(COUNTED.has(event), event);
});

test('signup needs 1.5 seconds of visible time in total or one interaction, once', async t => {
    const { watchSignup } = await import('../astro/src/scripts/signup-seen.js');
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const page = Object.assign(new EventTarget(), { hidden: true });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: page });
    t.after(() => original ? Object.defineProperty(globalThis, 'document', original) : delete globalThis.document);
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
    t.mock.method(performance, 'now', () => Date.now());
    const visible = value => {
        page.hidden = !value;
        page.dispatchEvent(new Event('visibilitychange'));
    };
    let seen = 0;
    watchSignup(() => seen++);
    t.mock.timers.tick(2000);
    visible(true);
    t.mock.timers.tick(800);
    visible(false);
    page.dispatchEvent(new Event('scroll'));
    t.mock.timers.tick(3000);
    visible(true);
    t.mock.timers.tick(699);
    assert.equal(seen, 0);
    t.mock.timers.tick(1);
    assert.equal(seen, 1);
    for (const type of ['pointerdown', 'touchstart', 'scroll', 'keydown', 'input']) {
        seen = 0;
        watchSignup(() => seen++);
        page.dispatchEvent(new Event(type));
        page.dispatchEvent(new Event('input'));
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(seen, 1);
        t.mock.timers.tick(2000);
        assert.equal(seen, 1);
    }
});

test('signup, game offers, untimed play, direct guesses and Rare animals steps count once per page and never under automation', async () => {
    const { countedAs, ONCE } = await import('../astro/src/lib/counted.mjs');
    const names = ['call_streak_3', 'call_streak_5', 'call_streak_10', 'vs_band', 'signup_seen', 'signup_begun', 'signup_google', 'signup_roblox', 'offer_seen', 'offer_google', 'offer_roblox', 'offer_name', 'offer_login', 'rare_untimed', 'rare_animals_open', 'rare_animals_try', 'guess_open', 'week_seen', 'table_seen', 'record_seen', 'today_waiting', 'friend_open', 'friend_finish', 'week_play_seen', 'card_pick'];
    names.push('home_seen', 'home_open', 'remind_seen');
    names.unshift('bears_seen', 'animal_kept', 'bear_first', 'bear_second', 'bear_all', 'near_miss_seen', 'chase_seen', 'chase_start', 'chase_won');
    names.unshift('held_seen', 'held_free_seen', 'held_tap', 'held_took', 'held_guest', 'held_bell', 'held_list',
        'take_open', 'take_start', 'take_found', 'take_missed', 'take_again', 'take_back', 'take_dare', 'take_dare_open', 'home_take_seen', 'home_take_tap');
    assert.deepEqual([...ONCE], [...names, 'remind_new_seen', 'many_fight', 'many_enough', 'trial_seen', 'week_home_seen']);
    names.push('many_fight', 'many_enough', 'trial_seen', 'week_home_seen');
    const source = read('astro/src/scripts/analytics.js').replace(/^import .*$/m, '').replace(/^export /gm, '');
    for (const webdriver of [false, true]) {
        const sent = [], analytics = [];
        const measure = require('node:vm').runInNewContext(source + '\nmeasure', {
            countedAs, ONCE, URLSearchParams, document: { addEventListener() {} }, window: { gtag: (_, name) => analytics.push(name) },
            navigator: { webdriver, sendBeacon: (to, name) => sent.push([to, name]) },
            location: { hostname: 'animalbattlestats.com', pathname: '/signup', search: '' }
        });
        const taps = ['week_home_tap', 'week_home_tap', 'week_take', 'week_take', 'card_join', 'week_play', 'week_play', 'rare_animals_play', 'rare_animals_play', 'record_keep', 'record_keep', 'today_thing', 'today_thing'];
        taps.push('home_tap', 'home_tap', 'home_add', 'home_no', 'trial_tap', 'trial_tap');
        taps.push('signup_quick', 'signup_quick', 'warmup_play', 'warmup_play', 'home_type', 'home_fight');
        taps.push('remind_tap', 'remind_tap', 'table_take', 'table_take', 'xd_send', 'xd_send', 'xd_panic', 'xd_panic');
        const outcomes = ['on', 'no', 'add', 'off'];
        const events = outcomes.map(step => 'reminder_' + step);
        for (const name of [...names, ...names, ...taps, ...events]) measure(name);
        assert.deepEqual(analytics, webdriver ? [] : [...names, ...taps, ...events]);
        assert.deepEqual(sent, webdriver ? [] : [...names, ...taps, ...outcomes.map(step => 'remind_' + step)].map(name => ['/api/tally', name]));
        const first = ['remind_seen', 'remind_tap', 'reminder_on', 'reminder_no', 'reminder_add'];
        for (const name of [...first, 'remind_seen']) measure(name, { entry_point: 'new_score' });
        assert.deepEqual(analytics.slice(names.length + taps.length + events.length), webdriver ? [] : first);
        assert.deepEqual(sent.slice(names.length + taps.length + events.length), webdriver ? [] :
            ['seen', 'tap', 'on', 'no', 'add'].map(step => ['/api/tally', 'remind_new_' + step]));
        assert.equal(countedAs('reminder_off', { entry_point: 'new_score' }), 'remind_off');
        assert.equal(countedAs('reminder_open'), '');
    }
});

test('one guest who speaks for ten counts ten, also in a crowded hour, and doesn\'t make it one', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    for (let guest = 0; guest < 60; guest += 1) assert.equal((await send('came_ja_rare*10 rare_start_ja*10')).status, 204);
    assert.equal(one.sum, 0);
    assert.equal((await send('share')).status, 204);
    assert.deepEqual(Object.values(one.read(Date.now()).days), [{ came_ja_rare: 600, rare_start_ja: 600, share: 1 }]);
    one.add('share', 600);
    assert.equal((await send('came_ja_rare*10')).status, 204);
    assert.equal(Object.values(one.read(Date.now()).days)[0].came_ja_rare, 610);
    for (const body of ['share*10', 'vip_open*10', 'came_ja_rare*500']) assert.equal((await send(body)).status, 400);
});
