// The daily reminder (edge/remind.mjs) without Cloudflare: its storage and alarm are stand-ins here, and so is the push service.
// What a browser gets is in push.test.js, the words are in reminder.test.js.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');

const loaded = Promise.all([import('../edge/remind.mjs'), import('../astro/src/lib/extreme-diff-day.mjs')]);
const HOUR = 3600000;
const DAY = 24 * HOUR;
const KEYS = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
const browser = (name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, expirationTime: null, keys: KEYS });

// What is stored and the alarm outlast a nap, like at Cloudflare.
async function place(t, begin, answers = () => 201) {
    const [{ Reminders }, { dayNumber, dayStart }] = await loaded;
    t.mock.timers.enable({ apis: ['Date'], now: begin });
    t.mock.method(console, 'error', () => {});
    const db = new DatabaseSync(':memory:');
    const kept = new Map();
    const cloud = { alarm: null, sent: [], all: null };
    const sql = { databaseSize: 0, exec: (query, ...values) => { const said = db.prepare(query).all(...values); return { toArray: () => said }; } };
    let starting;
    const ctx = {
        storage: { sql, get: async (key) => kept.get(key), put: async (key, value) => void kept.set(key, structuredClone(value)), setAlarm: async (at) => { cloud.alarm = at; } },
        blockConcurrencyWhile: (work) => { starting = work(); }
    };
    const send = async (one, message, more) => { cloud.sent.push({ to: one.address.split('/').pop(), at: Date.now(), body: message.body, url: message.url, lasts: more.lasts }); return answers(one, cloud.sent.length); };
    const at = {
        cloud, sql, kept, dayNumber, dayStart,
        async nap() { cloud.all = new Reminders(ctx, { BUILD: 'abc' }, send); await starting; },
        async post(body, headers = {}) { return (await cloud.all.fetch(new Request('https://animalbattlestats.com/api/remind', { method: 'POST', headers, body: JSON.stringify(body) }))).status; },
        rows: () => db.prepare('SELECT * FROM reminders ORDER BY address').all().map((row) => ({ ...row })),
        // Time passes, and the alarm rings whenever it is due.
        async until(when) {
            while (cloud.alarm !== null && cloud.alarm <= when) { t.mock.timers.setTime(Math.max(Date.now(), cloud.alarm)); cloud.alarm = null; await at.nap(); await cloud.all.alarm(); }
            t.mock.timers.setTime(when);
        }
    };
    await at.nap();
    return at;
}
// Somebody played day `day` and wants it at `at`.
const on = (name, at, day, more = {}) => ({ subscription: browser(name), at, lang: 'en', day, streak: 1, ...more });

test('a stored clock silences a finished day and expires an unplayed reminder at local midnight', async t => {
    const now = Date.UTC(2026, 11, 29, 4);
    const it = await place(t, now);
    const chicago = { 'X-Clock': '360' };
    const evening = it.dayNumber(now) - 1;
    await it.post(on('played', now + HOUR, evening), chicago);
    await it.post(on('waiting', now + HOUR, null), chicago);
    await it.post(on('old', now + HOUR, evening));
    await it.until(now + HOUR);
    assert.deepEqual(it.cloud.sent.map(row => [row.to, row.lasts]).sort(), [['old', 21600], ['waiting', 3600]]);
});

test('a reminder stays at noon across a daylight saving change without another visit', async t => {
    const noon = Date.UTC(2027, 2, 13, 17);
    const it = await place(t, noon - HOUR);
    await it.post(on('east', noon, null), { 'X-Clock': '300', 'X-Zone': 'America/New_York' });
    await it.until(noon + DAY);
    assert.deepEqual(it.cloud.sent.map(row => row.at), [noon, noon + 23 * HOUR]);
});

test('one a day at their time, until five in a row went without a game', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    const today = it.dayNumber(noon);
    assert.equal(await it.post(on('ann', noon + 24 * HOUR, today, { streak: 3 })), 200);
    await it.until(noon + 23 * HOUR);
    assert.equal(it.cloud.sent.length, 0);
    await it.until(noon + 9 * DAY);
    assert.deepEqual(it.cloud.sent.map(({ at }) => (at - noon) / DAY), [1, 2, 3, 4, 5]);
    assert.equal(it.cloud.sent[0].body, '3 days in a row. 7 new fights are up.');
    assert.doesNotMatch(it.cloud.sent[1].body, /in a row/, 'they missed a day');
    assert.match(it.cloud.sent[4].body, /^Last reminder/);
    assert.deepEqual(it.rows(), [], 'the address is thrown away');
    // A finished day brings it back.
    assert.equal(await it.post(on('ann', noon + 10 * DAY, today + 9)), 200);
    await it.until(noon + 10 * DAY);
    assert.equal(it.cloud.sent.length, 6);
});

test('none on a day that is played, and the count starts again', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    const today = it.dayNumber(noon);
    await it.post(on('ann', noon + DAY, today));
    await it.until(noon + 3 * DAY + HOUR); // three came
    assert.equal(it.rows()[0].unanswered, 3);
    await it.post(on('ann', noon + 4 * DAY, today + 4)); // it is noon and one hour on day 3: they can't have played day 4
    assert.equal(it.rows()[0].last, null);
    await it.post(on('ann', noon + 3 * DAY + 4 * HOUR, today + 3)); // played, and the chosen time is still to come today
    assert.equal(it.rows()[0].unanswered, 0);
    await it.until(noon + 4 * DAY);
    assert.equal(it.cloud.sent.length, 3, 'played today, so nothing came');
    await it.until(noon + 4 * DAY + 5 * HOUR);
    assert.equal(it.cloud.sent.length, 4);
});

test('a time right when the new fights begin is about the new ones, also when the alarm rings a moment early', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    const today = it.dayNumber(noon);
    await it.post(on('ann', it.dayStart(today + 1), today));
    t.mock.timers.setTime(it.dayStart(today + 1) - 4);
    await it.cloud.all.alarm();
    assert.equal(it.cloud.sent.length, 1);
    assert.equal(it.cloud.sent[0].lasts, 6 * 3600);
    // Shortly before the day ends it may only wait until then: tomorrow has other fights.
    await it.post(on('bob', it.dayStart(today + 2) - HOUR / 2, today));
    await it.until(it.dayStart(today + 2) - HOUR / 2);
    assert.equal(it.cloud.sent.find(({ to }) => to === 'bob').lasts, 1800);
});

test('many at the same minute go out in turns, nobody twice', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    const today = it.dayNumber(noon);
    for (let n = 0; n < 95; n += 1) await it.post(on(`p${n}`, noon + DAY, today));
    await it.until(noon + DAY + 10000);
    assert.equal(it.cloud.sent.length, 95);
    assert.equal(new Set(it.cloud.sent.map(({ to }) => to)).size, 95);
    assert.equal(it.cloud.alarm, noon + 2 * DAY);
});

test('an address its browser gave up is forgotten; one the service couldn’t reach today is tried tomorrow', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon, ({ address }) => { if (/ann$/.test(address)) return 410; if (/bob$/.test(address)) throw new Error('no line'); return 503; });
    const today = it.dayNumber(noon);
    for (const name of ['ann', 'bob', 'cat']) await it.post(on(name, noon + DAY, today));
    await it.until(noon + DAY);
    assert.deepEqual(it.rows().map(({ address }) => address.split('/').pop()), ['bob', 'cat']);
    await it.until(noon + 2 * DAY);
    assert.deepEqual(it.cloud.sent.map(({ to }) => to).sort(), ['ann', 'bob', 'bob', 'cat', 'cat']);
});

test('a game finished while the last one was on its way keeps the reminder', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    let it;
    it = await place(t, noon, async (one, count) => { if (count === 5) await it.post(on('ann', noon + 6 * DAY, today + 5)); return 201; });
    const today = it.dayNumber(noon);
    await it.post(on('ann', noon + DAY, today));
    await it.until(noon + 5 * DAY);
    assert.equal(it.rows()[0].unanswered, 0);
    await it.until(noon + 6 * DAY);
    assert.equal(it.cloud.sent.length, 6);
});

test('after a long outage that day is left out', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    await it.post(on('ann', noon + DAY, it.dayNumber(noon)));
    t.mock.timers.setTime(noon + 3 * DAY + 4 * HOUR);
    await it.cloud.all.alarm();
    assert.equal(it.cloud.sent.length, 0);
    assert.equal(it.rows()[0].next, noon + 4 * DAY);
    assert.equal(it.rows()[0].unanswered, 0);
});

test('off is off, and nothing odd gets in', async (t) => {
    const noon = Date.UTC(2026, 11, 25, 12);
    const it = await place(t, noon);
    const today = it.dayNumber(noon);
    const good = on('ann', noon + DAY, today, { lang: 'de', streak: 2 });
    for (const bad of [null, 7, 'x', {}, { ...good, subscription: null }, { ...good, subscription: { endpoint: 'https://example.com/x', keys: KEYS } }, { ...good, subscription: { ...browser('ann'), keys: {} } },
        { ...good, at: noon - DAY }, { ...good, at: noon + 3 * DAY }, { ...good, at: '7' }, { ...good, at: NaN }]) assert.equal(await it.post(bad), 400, JSON.stringify(bad));
    assert.deepEqual(it.rows(), []);
    for (const [more, lang, last, streak] of [[{}, 'de', today, 2], [{ lang: 'xx' }, 'en', today, 2], [{ day: today + 1 }, 'de', null, 2], [{ day: today - 5 }, 'de', null, 2], [{ streak: 1e9 }, 'de', today, 0], [{ streak: '9' }, 'de', today, 0]]) {
        assert.equal(await it.post({ ...good, ...more }), 200);
        const [row] = it.rows();
        assert.deepEqual([row.lang, row.last, row.streak], [lang, last, streak], JSON.stringify(more));
    }
    it.sql.databaseSize = 1e12; // full: whoever is in stays in
    assert.equal(await it.post(on('bob', noon + DAY, today)), 400);
    assert.equal(await it.post(good), 200);
    assert.equal(await it.post({ off: browser('ann').endpoint }), 200);
    assert.deepEqual(it.rows(), []);
    await it.until(noon + 2 * DAY);
    assert.equal(it.cloud.sent.length, 0);
});

test('our key is made once and outlasts every nap', async (t) => {
    const it = await place(t, Date.UTC(2026, 11, 25, 12));
    const key = async () => (await it.cloud.all.fetch(new Request('https://animalbattlestats.com/api/remind'))).json();
    const first = await key();
    assert.match(first.key, /^B[\w-]{86}$/);
    assert.equal(first.build, 'abc');
    await it.nap();
    assert.deepEqual(await key(), first);
    assert.deepEqual(Object.keys(first).sort(), ['build', 'key'], 'the secret half stays inside');
});

test('the door: our own pages only, nothing long, not too often', async () => {
    const [{ default: door }] = await loaded;
    let open = true;
    const passed = [];
    const env = { KNOCKS: { limit: async () => ({ success: open }) }, REMINDERS: { idFromName: (name) => name, get: () => ({ fetch: async (request) => { passed.push(request.method); return new Response('in'); } }) } };
    const call = async (method, headers = {}, body) => (await door.fetch(new Request('https://animalbattlestats.com/api/remind', { method, headers, body }), env)).status;
    const ours = { Origin: 'https://animalbattlestats.com', 'Content-Length': '2' };
    assert.equal(await call('GET'), 200);
    assert.equal(await call('POST', ours, '{}'), 200);
    assert.equal(await call('POST', { 'Content-Length': '2' }, '{}'), 403);
    assert.equal(await call('POST', { ...ours, Origin: 'https://example.com' }, '{}'), 403);
    assert.equal(await call('POST', { ...ours, 'Content-Length': '9000' }, '{}'), 413);
    assert.equal(await call('POST', { Origin: ours.Origin }, '{}'), 413);
    assert.equal(await call('DELETE', ours), 405);
    open = false;
    assert.equal(await call('GET'), 429);
    assert.deepEqual(passed, ['GET', 'POST']);
});
