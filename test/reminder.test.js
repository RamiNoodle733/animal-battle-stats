// "Remind me" where One Ton's free rounds end: what a notification says and when, the calendar file, Google Calendar's
// link, and the address that answers with the file (astro/src/lib/reminder.mjs, edge/worker.mjs). Who gets one: remind.test.js.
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

for (const invites of [false, true]) test(invites ? 'one switch brings every invitation on Extreme Diff back'
    : 'Extreme Diff asks nobody, a subscriber can still turn it off everywhere there, and One Ton asks at its limit', async () => {
    const source = require('node:fs').readFileSync('astro/src/scripts/extreme-diff-remind.js', 'utf8')
        .replace(/^import .+$/gm, '').replaceAll('export ', '').replace('const SCORE_INVITES = false;', `const SCORE_INVITES = ${invites};`);
    assert.ok(source.includes(`const SCORE_INVITES = ${invites};`));
    const noop = () => {};
    let place, kept = {};
    const nodes = {};
    const get = key => nodes[key] ||= { addEventListener: noop, dataset: {}, classList: { toggle: noop },
        querySelector: get, closest: () => ({ querySelector: get }), getAttribute: () => '' };
    const box = { hasAttribute: () => false, toggleAttribute: noop, querySelector: get,
        closest: key => ({ '[data-extreme]': place !== 'One Ton', '[data-limit]': /limit|One Ton/.test(place), '[data-wait]': /limit|One Ton/.test(place),
            '[data-next-opponent]': place === 'next' && get('next'), '.xd-guess': place === 'next' })[key] };
    const make = require('node:vm').runInNewContext(source + '\nmakeReminder', {
        URL, location: { href: 'https://example.test/extreme-diff' }, document: { addEventListener: noop },
        navigator: { serviceWorker: {}, userAgent: ANDROID }, window: { PushManager: {}, Notification: {} },
        Notification: { permission: 'granted' }, insideApp: () => false, tongue: () => 'en', say: String,
        localStorage: { getItem: () => JSON.stringify(kept) }, nextTime: lib.nextTime,
        IntersectionObserver: class { disconnect() {} observe() {} }
    });
    const draw = make({ box, today: 5, run: () => 1 });
    for (place of ['score', 'next', 'limit', 'One Ton', 'score']) {
        kept = {};
        draw(true);
        assert.equal(get('[data-remind-tap]').hidden, !invites && place !== 'One Ton', place);
        if (place === 'One Ton') assert.equal(get('span').textContent, 'Remind me');
        assert.equal(get('[data-remind-calendar]').hidden, true);
        kept = { at: '18:30', told: '5.1' };
        draw(true);
        assert.match(get('[data-remind-on]').innerHTML, /Turn it off/);
        assert.equal(get('[data-remind-tap]').hidden, true);
    }
});

test('with invitations enabled the first score within 24 hours of making an account here asks once', () => {
    const marks = new Map();
    const storage = { getItem: key => marks.get(key) ?? null, removeItem: key => marks.delete(key) };
    const asks = (kept = {}, available = true) => lib.firstReminder(kept, available, NOW, storage);
    const made = ago => marks.set('abs:new', String(NOW - ago));
    assert.equal(asks(), false, 'an account from before, or a guest');
    for (const ago of [0, 1, 86399999]) {
        made(ago);
        assert.equal(asks(), true);
        assert.equal(asks(), false, 'only once');
    }
    for (const ago of [86400000, 9 * 86400000]) { made(ago); assert.equal(asks(), false); }
    made(1);
    for (const kept of [{ at: '16:00' }, { day: 0 }, { used: true }]) assert.equal(asks(kept), false);
    assert.equal(asks({}, false), false);
    assert.equal(asks(), true, 'it waits until there is something to offer');
    assert.equal(lib.firstReminder({}, true, NOW, { getItem() { throw new Error('blocked'); } }), false);
});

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

test('a notification says something true in all nine languages', () => {
    const played = (more) => ({ lang: 'en', last: 9, streak: 1, unanswered: 0, ...more });
    for (const lang of codes) {
        const [plain, run, last] = [played({ lang }), played({ lang, streak: 12 }), played({ lang, streak: 12, unanswered: lib.ENOUGH - 1 })].map((one) => lib.reminderWords(one, 10));
        assert.equal(new Set([plain.body, run.body, last.body]).size, 3, lang);
        assert.match(run.body, /12/, lang);
        assert.match(run.body, /7/, lang);
        for (const { title, body, url } of [plain, run, last]) {
            assert.equal(title, 'Extreme Diff');
            assert.ok(body.length <= 80 && !/[–—{}]|undefined/.test(body), `${lang}: ${body}`);
            assert.equal(url, `/extreme-diff?from=reminder${lang === 'en' ? '' : `&lang=${lang}`}`);
        }
        // A run only counts when yesterday was played.
        assert.doesNotMatch(lib.reminderWords(played({ lang, last: 8, streak: 12 }), 10).body, /12/, lang);
        assert.doesNotMatch(lib.reminderWords(played({ lang, last: null, streak: 12 }), 10).body, /12/, lang);
    }
    const week = new Set(Array.from({ length: 6 }, (_, day) => lib.reminderWords(played({ last: null }), day).body));
    assert.equal(week.size, 6, 'English doesn’t say the same thing every day');
});

test('it comes at the half hour they played, and in the afternoon for whoever plays at night', () => {
    const at = (...when) => lib.reminderTime(new Date(2026, 11, 25, ...when));
    assert.deepEqual([at(19, 43), at(8, 0), at(22, 59), at(23, 0), at(0, 10), at(7, 59)], ['19:30', '08:00', '22:30', '16:00', '16:00', '16:00']);
    const next = (time, ...now) => new Date(lib.nextTime(time, new Date(2026, 11, ...now))).toString();
    assert.equal(next('19:30', 25, 19, 43), new Date(2026, 11, 26, 19, 30).toString());
    assert.equal(next('16:00', 25, 9, 0), new Date(2026, 11, 25, 16, 0).toString());
    assert.equal(next('16:00', 25, 16, 0), new Date(2026, 11, 26, 16, 0).toString());
});
