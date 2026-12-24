// "Remind me every day" on Extreme Diff's score screen: the calendar file, Google Calendar's link, and the address that
// answers with the file (astro/src/lib/reminder.mjs, edge/worker.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const NOW = Date.UTC(2026, 11, 24, 11, 20);
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
let lib;
let codes;
test.before(async () => {
    lib = await import('../astro/src/lib/reminder.mjs');
    codes = Object.keys((await import('../astro/src/lib/tongue.mjs')).TONGUES);
});
const lines = (file) => file.replace(/\r\n /g, '').split('\r\n'); // folded lines put together again

test('the entry is for tomorrow, at the half hour they played', () => {
    const at = (...when) => lib.sameTimeTomorrow(new Date(...when));
    assert.equal(at(2026, 11, 24, 19, 43), '20261225T193000');
    assert.equal(at(2026, 11, 24, 7, 29, 59), '20261225T070000');
    assert.equal(at(2026, 11, 31, 0, 5), '20270101T000000');
    assert.equal(at(2027, 1, 28, 23, 59), '20270301T233000');
});

test('an iPhone and a Mac get the file, everybody else Google Calendar’s link', () => {
    const now = new Date(2026, 11, 24, 19, 43);
    assert.equal(lib.reminderLink(IPHONE, now, 'de'), '/api/extreme-diff.ics?at=20261225T193000&lang=de');
    assert.equal(lib.reminderLink('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', now, 'xx'), '/api/extreme-diff.ics?at=20261225T193000&lang=en');
    const link = new URL(lib.reminderLink(ANDROID, now, 'ja'));
    assert.equal(link.origin + link.pathname, 'https://calendar.google.com/calendar/render');
    const { details, ...rest } = Object.fromEntries(link.searchParams);
    assert.deepEqual(rest, { action: 'TEMPLATE', text: 'Extreme Diff', dates: '20261225T193000/20261225T193500', recur: 'RRULE:FREQ=DAILY', crm: 'AVAILABLE' });
    assert.match(details, /^新しい7バトル。.+\nhttps:\/\/animalbattlestats\.com\/extreme-diff\?from=calendar&lang=ja$/);
});

test('the file is a calendar in all nine languages: one entry, every day, with a line and the link', () => {
    const said = new Set();
    for (const code of codes) {
        const file = lib.calendarFile('20261225T190000', code, NOW);
        assert.ok(file.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(file), code);
        for (const line of file.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `${code}: ${line}`);
        const all = lines(file);
        for (const line of ['DTSTART:20261225T190000', 'DTEND:20261225T190500', 'RRULE:FREQ=DAILY', 'SUMMARY:Extreme Diff', 'DTSTAMP:20261224T112000Z', 'TRIGGER:PT0S',
            `URL:https://animalbattlestats.com/extreme-diff?from=calendar${code === 'en' ? '' : `&lang=${code}`}`]) assert.ok(all.includes(line), `${code}: ${line}`);
        assert.equal(all.filter((line) => line === 'BEGIN:VEVENT').length, 1);
        const words = all.find((line) => line.startsWith('DESCRIPTION:'));
        assert.match(words, /7/, code);
        assert.doesNotMatch(words, /[–—]|(?<!\\)[,;]/, `${code}: a comma needs a backslash here`);
        said.add(words);
    }
    assert.equal(said.size, 9, 'every language has a line of its own');
});

test('the address gives out the file, and only a time and a language count', async () => {
    const { handle } = await import('../edge/worker.mjs');
    const start = lib.sameTimeTomorrow(Date.now());
    const get = (query, method = 'GET') => handle(new Request(`https://animalbattlestats.com/api/extreme-diff.ics${query}`, { method }), {});
    const good = await get(`?at=${start}&lang=fr&text=hello`);
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('content-type'), 'text/calendar; charset=utf-8');
    assert.match(good.headers.get('content-disposition'), /^inline; filename="extreme-diff\.ics"$/);
    assert.match(good.headers.get('cache-control'), /no-store/);
    const file = await good.text();
    assert.ok(file.includes(`DTSTART:${start}`) && file.includes('nouveaux combats') && !file.includes('hello'));
    assert.equal(await (await get(`?at=${start}`, 'HEAD')).text(), '');
    for (const broken of ['', '?at=', '?at=20261340T190000', '?at=20200101T190000', `?at=${start}%0D%0ABEGIN:VEVENT`, '?at=20261225T191500']) {
        const answer = await get(broken);
        assert.deepEqual([answer.status, answer.headers.get('location')], [302, '/extreme-diff'], broken);
    }
});
