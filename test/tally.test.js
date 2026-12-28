'use strict';

// Our own counter (edge/tally.mjs, docs/tally.md): one number goes up, hour by hour, and nothing about who.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');

const read = (path) => readFileSync(join(__dirname, '..', path), 'utf8');
// A Durable Object's own table, in memory. `written` counts the rows, as Cloudflare does.
function storage() {
    const db = new DatabaseSync(':memory:');
    const sql = {
        written: 0,
        exec(words, ...values) {
            if (/^INSERT/.test(words)) this.written += 1;
            const asked = db.prepare(words);
            const rows = /^SELECT/.test(words) ? asked.all(...values).map((row) => ({ ...row })) : (asked.run(...values), []);
            return { toArray: () => rows };
        }
    };
    return { storage: { sql } };
}
const at = (words) => Date.parse(words);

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
    for (const { slug } of require('../data/zoos.json')) {
        for (const step of ['open', 'guess', 'done', 'send', 'on']) {
            const name = `zoo_${step}_${slug.replaceAll('-', '_')}`;
            assert.equal((await send(name)).status, 204, name);
        }
    }
    assert.equal((await send('zoo_open_unknown')).status, 400);
    one.add('share', 501);
    one.add('nfl_bills', 1, Date.now(), 0.99);
    assert.equal((await send('nfl_lions')).status, 204);
    assert.equal((await send('nfl_unknown')).status, 400);
    const fans = await tally(new Request('https://animalbattlestats.com/api/tally?nfl'), env);
    assert.deepEqual(await fans.json(), { nfl_bills: 1, nfl_lions: 1 });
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

test('the day’s own game counts under its name, every other round with “_more”', async () => {
    const { COUNTED, countedAs } = await import('../astro/src/lib/counted.mjs');
    assert.equal(countedAs('puzzle_start', { mode: 'daily' }), 'puzzle_start');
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
    for (const name of ['next_seen', 'next_locked', 'next_remind', 'next_open', 'next_right', 'next_wrong', 'daily_back', 'guess_open', 'guess_locked', 'guess_play', 'week_seen', 'week_home_seen', 'week_home_tap', 'week_more', 'week_join', 'record_seen', 'record_keep', 'today_waiting', 'today_thing']) {
        assert.equal(countedAs(name), name);
        assert.ok(read('docs/tally.md').includes(name));
    }
    assert.equal(countedAs('zoom_start', { game: 'friend' }), 'zoom_start');
    assert.equal(countedAs('sign_up', { method: 'google' }), 'sign_up');
    for (const name of ['guest_limit', 'limit_typed', 'limit_join']) {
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

test('signup, game offers, untimed play, direct guesses and Rare animals steps count once per page and never under automation', async () => {
    const { countedAs, ONCE } = await import('../astro/src/lib/counted.mjs');
    const names = ['call_streak_3', 'call_streak_5', 'call_streak_10', 'vs_band', 'signup_seen', 'signup_begun', 'signup_google', 'signup_roblox', 'offer_seen', 'offer_google', 'offer_roblox', 'offer_name', 'offer_login', 'rare_untimed', 'rare_animals_open', 'rare_animals_try', 'guess_open', 'week_seen', 'week_home_seen', 'record_seen', 'today_waiting', 'friend_open', 'friend_finish'];
    assert.deepEqual([...ONCE], names);
    const source = read('astro/src/scripts/analytics.js').replace(/^import .*$/m, '').replace('export function measure', 'function measure');
    for (const webdriver of [false, true]) {
        const sent = [];
        const measure = require('node:vm').runInNewContext(source + '\nmeasure', {
            countedAs, ONCE, URLSearchParams, document: { addEventListener() {} }, window: {},
            navigator: { webdriver, sendBeacon: (to, name) => sent.push([to, name]) },
            location: { hostname: 'animalbattlestats.com', pathname: '/signup', search: '' }
        });
        const taps = ['week_home_tap', 'week_home_tap', 'rare_animals_play', 'rare_animals_play', 'record_keep', 'record_keep', 'today_thing', 'today_thing'];
        for (const name of [...names, ...names, ...taps]) measure(name);
        assert.deepEqual(sent, webdriver ? [] : [...names, ...taps].map((name) => ['/api/tally', name]));
    }
});
