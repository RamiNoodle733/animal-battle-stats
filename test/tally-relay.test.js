'use strict';

// The counts of the Japanese pages on their way to our counter: our own server collects them and sends them on once a minute
// (server/tally-relay.js, edge/tally.mjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createRelay, toCounter, ours } = require('../server/tally-relay');

const at = (words) => Date.parse(words), log = { warn() {}, log() {} };

test('a crowd becomes one line for each message, and an hour of its own', async () => {
    let now = at('2027-01-02T05:59:30Z');
    const sent = [], relay = createRelay({ now: () => now, log, post: async (part) => sent.push(part) });
    for (let i = 0; i < 50; i += 1) assert.equal(relay.take('came_ja_rare*20 rare_start_ja*20', 'visitor ' + i), 204);
    assert.equal(relay.take('share', 'visitor 1'), 204);
    now += 60000;
    assert.equal(relay.take('share', 'visitor 1'), 204);
    await relay.flush();
    const hour = at('2027-01-02T05:00:00Z') / 3600000;
    assert.deepEqual(sent, [{ hour, rows: [['came_ja_rare*20 rare_start_ja*20', 50], ['share', 1]] }, { hour: hour + 1, rows: [['share', 1]] }]);
    await relay.flush();
    assert.equal(sent.length, 2, 'nothing twice');
});

test('while the counter takes nothing everything waits, can be read, and then goes on once', async () => {
    let now = at('2027-01-02T06:10:00Z'), open = false;
    const sent = [], tried = [], relay = createRelay({ now: () => now, log, post: async (part) => {
        tried.push(part.rows.length);
        if (open === 'broken') throw new Error('no network');
        return open && sent.push(part);
    } });
    relay.take('ja_beat_finish*10 ja_beat_p40*10', 'a');
    relay.take('ja_beat_finish*10 said_11_コアラ|||||| gap_アオイルカ vip_paid_month', 'b');
    await relay.flush();
    open = 'broken';
    now += 3600000;
    relay.take('ja_beat_finish*10', 'a');
    await relay.flush();
    assert.deepEqual(relay.waiting(), { waiting: { '2027-01-02T06': { ja_beat_finish: 20, ja_beat_p40: 10 }, '2027-01-02T07': { ja_beat_finish: 10 } } });
    assert.deepEqual(sent, []);
    open = true;
    await Promise.all([relay.flush(), relay.flush()]);
    assert.deepEqual(tried, [2, 0, 0, 2, 1], 'after a no an empty request asks first, because this server may only send so many gigabytes a month');
    assert.deepEqual(relay.waiting(), { waiting: {} });
});

test('everybody\'s answers to the day\'s questions can be read here too, once that day is over in Japan', () => {
    let now = at('2027-01-02T14:59:00Z');
    const relay = createRelay({ now: () => now, log, post: async () => false });
    relay.take('rare_finish_ja*20 said_11_コアラ|ラッコ|||||アカ~ガエル gap_アオイルカ', 'a');
    relay.take('said_11_コアラ||||||', 'b');
    relay.take('said_11_コアラ||||||', 'c');
    relay.take('said_10_トラ||||||', 'd');
    relay.take('said_11_トラ', 'e');
    relay.take('said_12_トラ||||||', 'f');
    assert.equal(relay.answers(11), null, 'a minute before midnight in Japan');
    now += 60000;
    assert.deepEqual(JSON.parse(JSON.stringify(relay.answers(11))), { day: 11, rounds: 3, said: [{ コアラ: 3 }, { ラッコ: 1 }, {}, {}, {}, {}, { 'アカ ガエル': 1 }] });
    assert.equal(relay.answers(10).rounds, 1);
    assert.equal(relay.answers(9).rounds, 0);
    for (const day of [12, 99999, NaN]) assert.equal(relay.answers(day), null);
});

test('with the stream\'s key a copy can be taken, and after a restart it goes back once', () => {
    let now = at('2027-01-02T09:10:00Z');
    const make = () => createRelay({ now: () => now, log, post: async () => false }), first = make();
    first.take('rare_finish_ja*20 said_11_コアラ||||||', 'a');
    first.take('rare_finish_ja*20', 'b');
    now += 60 * 60000;
    first.take('rare_finish_ja*20', 'c');
    const copy = JSON.parse(JSON.stringify(first.copy()));
    assert.deepEqual(copy.waiting, { '2027-01-02T09': [['rare_finish_ja*20 said_11_コアラ||||||', 1], ['rare_finish_ja*20', 1]], '2027-01-02T10': [['rare_finish_ja*20', 1]] });
    assert.deepEqual(Object.keys(first.copy('2027-01-02T10').waiting), ['2027-01-02T10']);
    const second = make();
    assert.notEqual(second.copy().boot, copy.boot);
    second.take('rare_finish_ja*20', 'd');
    for (const [hour, rows] of Object.entries(copy.waiting)) {
        assert.deepEqual(second.putBack({ piece: copy.boot + hour, hour, rows }), { rows: rows.length });
        assert.deepEqual(second.putBack({ piece: copy.boot + hour, hour, rows }), { rows: 0 }, 'only once');
    }
    assert.deepEqual(second.waiting().waiting, { '2027-01-02T09': { rare_finish_ja: 40 }, '2027-01-02T10': { rare_finish_ja: 40 } });
    for (const wrong of [{}, { piece: 'x', hour: '2027-01-02T09', rows: [['<b>', 1]] }, { piece: 'x', hour: '2027-01-02T09', rows: [['share', -1]] }, { piece: 'x', hour: '2027-01-09T09', rows: [['share', 1]] },
        { piece: 'x', hour: 'gestern', rows: [] }, { hour: '2027-01-02T09', rows: [] }]) assert.equal(second.putBack(wrong), null, JSON.stringify(wrong));
    for (const key of ['', 'Bearer ' + '0'.repeat(48), undefined]) assert.equal(ours(key), false);
});

test('the last minute knows whether Cloudflare lets anybody through, otherwise one empty request asks', async () => {
    let now = at('2027-01-02T06:10:00Z'), open = true;
    const sent = [], relay = createRelay({ now: () => now, log, post: async (part) => { sent.push(part.rows.length); if (open === 'broken') throw new Error('no network'); return open; } });
    assert.deepEqual(await Promise.all([relay.through(), relay.through(), relay.through()]), [true, true, true]);
    now += 60000;
    assert.equal(await relay.through(), true);
    assert.deepEqual(sent, [0], 'asked once');
    open = false;
    relay.take('share', 'a');
    await relay.flush();
    assert.equal(await relay.through(), false);
    assert.deepEqual(sent, [0, 1], 'the minute\'s own request said so');
    for (const [next, says] of [['broken', false], [true, true]]) {
        open = next;
        now += 91000;
        assert.equal(await relay.through(), says);
    }
    assert.deepEqual(sent, [0, 1, 0, 0]);
    await relay.flush();
    assert.deepEqual(relay.waiting(), { waiting: {} });
});

test('a payment tap checks through again even within the last good minute', async () => {
    let open = true;
    const relay = createRelay({ log, post: async () => open });
    assert.equal(await relay.through(), true);
    open = false;
    assert.equal(await relay.through(), true);
    assert.equal(await relay.through(true), false);
    assert.equal(await relay.through(), false);
});

test('no nonsense, no flood, and never more than fits', async () => {
    let now = at('2027-01-02T06:10:00Z');
    const relay = createRelay({ now: () => now, log, post: async () => false });
    for (const text of [undefined, '', 'Share', '<b>', 'share  share', 'share\nshare', 'rare_start_ja*', 'a'.repeat(1501), 'gap_<']) assert.equal(relay.take(text, 'x' + text), 400, String(text));
    for (let i = 0; i < 120; i += 1) assert.equal(relay.take('share', 'one'), 204);
    assert.equal(relay.take('share', 'one'), 429);
    assert.equal(relay.take('share', 'another'), 204);
    now += 60000;
    assert.equal(relay.take('share', 'one'), 204);
    const codes = new Set(Array.from({ length: 4100 }, (_, i) => relay.take('share_' + i, 'visitor ' + i)));
    assert.deepEqual([...codes], [204, 503]);
    assert.equal(relay.take('share', 'late'), 204, 'what is there already still counts');
});

test('the counter adds them up in their own hour, tells our server from everybody else, and takes the answers too', async (t) => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const db = new DatabaseSync(':memory:'), written = [];
    const sql = { exec(words, ...values) {
        if (/^INSERT INTO counts/.test(words)) written.push(values[1]);
        const asked = db.prepare(words);
        return { toArray: () => (/^SELECT/.test(words) ? asked.all(...values) : (asked.run(...values), [])) };
    } };
    // (a real one runs every statement, read or not)
    const ran = { exec(words, ...values) { const { toArray } = sql.exec(words, ...values), rows = toArray(); return { toArray: () => rows }; } };
    const one = new Tally({ storage: { sql: ran } });
    const SECRET = 'k'.repeat(40), env = { ABS_EDGE_SECRET: SECRET, TALLY: { idFromName: (name) => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    let now = at('2027-01-02T05:20:00Z'), used = true; // 11:20 PM on January 1 in Houston, January 2 in Japan
    t.mock.timers.enable({ apis: ['Date'], now });
    t.mock.method(globalThis, 'fetch', async (url, init) => (used ? new Response('<html>Error 1027</html>', { status: 429 }) : tally(new Request(url, init), env)));
    const relay = createRelay({ log, post: toCounter('game.test', SECRET) });
    for (let i = 0; i < 30; i += 1) relay.take('rare_finish_ja*20 ja_km3*20 share', 'visitor ' + i);
    relay.take('said_11_コアラ|||||| gap_アオイルカ', 'somebody');
    await relay.flush();
    assert.deepEqual(written, []);
    assert.equal(await relay.through(), false);
    // Twelve hours later the day's share is new.
    t.mock.timers.setTime(now += 12 * 3600000);
    used = false;
    relay.take('share no_such_name', 'late');
    await relay.flush();
    assert.deepEqual(relay.waiting(), { waiting: {} });
    const { days } = one.read();
    assert.deepEqual(days, { '2027-01-01': { rare_finish_ja: 600, ja_km3: 600, share: 30 }, '2027-01-02': { share: 1 } });
    assert.deepEqual(written.sort(), ['ja_km3', 'rare_finish_ja', 'share', 'share'], 'one row for each name and hour');
    const said = one.readSaid(11);
    assert.equal((one.answers.get(11)?.sums || said).rounds, 1);
    const lines = written.length;
    t.mock.timers.setTime(now += 120000);
    assert.equal(await relay.through(), true);
    assert.equal(written.length, lines, 'the empty request writes nothing');

    const part = JSON.stringify({ hour: Math.floor(now / 3600000), rows: [['share', 1000]] });
    for (const headers of [{}, { 'X-ABS-Edge-Secret': 'wrong' }]) assert.equal((await tally(new Request('https://game.test/api/tally', { method: 'POST', body: part, headers }), env)).status, 400);
    assert.equal((await tally(new Request('https://game.test/api/tally', { method: 'POST', body: part, headers: { 'X-ABS-Edge-Secret': SECRET } }), { ...env, ABS_EDGE_SECRET: '' })).status, 400);
    assert.equal(one.read().days['2027-01-02'].share, 1);
});
