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

test('the chart accepts only its arrival and play counters', async () => {
    const { Tally, tally } = await import('../edge/tally.mjs');
    const one = new Tally(storage());
    const env = { TALLY: { idFromName: name => name, get: () => ({ fetch: (url, init) => one.fetch(new Request(url, init)) }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    for (const name of ['came_clicks', 'clicks_play']) assert.equal((await send(name)).status, 204);
    for (const name of ['came_clicks_play', 'came_clicks_rate', 'clicks_unknown']) assert.equal((await send(name)).status, 400);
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
        for (const name of [`came_${code}`, `came_${code}_animal`, `came_${code}_play`, `came_${code}_rate`, `came_${code}_fight`, `fight_${code}`, `fight_${code}_send`,
            ...['start', 'finish', 'send', 'join'].map(step => `day_${code}_${step}`)]) {
            assert.equal(countedAs(name), name);
            assert.equal((await send(name)).status, 204);
        }
    }
    assert.equal((await ask('?tiers=unknown')).status, 404);
    for (const name of ['tier_pixel_elk_s', 'tier_feral_cheetah_e', 'tier_unknown_cheetah_a', 'tier_unknown_people',
        'tier_feral_people_a', 'tier_feral_cheetah', 'tier_feral_cheetah_ss', 'came_unknown', 'came_pixel_visit',
        'came_unknown_fight', 'came_unknown_animal', 'came_feral_animal_elk', 'fight_unknown', 'fight_unknown_send', 'fight_feral_rate', 'fight_pixel_send_send',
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
    for (const name of ['came_feral', 'came_feral_animal', 'came_feral_play', 'came_feral_rate', 'came_feral_fight', 'fight_feral', 'fight_feral_send',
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
    const { countedAs, ONCE } = await import('../astro/src/lib/counted.mjs');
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
                countedAs, ONCE, URL, URLSearchParams, localStorage, sessionStorage, window: {},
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

test('the day’s own game counts under its name, every other round with “_more”', async () => {
    const { COUNTED, countedAs } = await import('../astro/src/lib/counted.mjs');
    assert.equal(countedAs('puzzle_start', { mode: 'daily' }), 'puzzle_start');
    for (const name of ['xd_send', 'xd_panic']) assert.equal(countedAs(name), name);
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
    for (const name of ['next_seen', 'next_locked', 'next_remind', 'next_open', 'next_right', 'next_wrong', 'daily_back', 'guess_open', 'guess_locked', 'guess_play', 'week_seen', 'week_home_seen', 'week_home_tap', 'week_play_seen', 'week_play', 'week_more', 'week_take', 'table_seen', 'table_play', 'table_take', 'table_join', 'week_join', 'record_seen', 'record_keep', 'today_waiting', 'today_thing']) {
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
    const names = ['call_streak_3', 'call_streak_5', 'call_streak_10', 'vs_band', 'signup_seen', 'signup_begun', 'signup_google', 'signup_roblox', 'offer_seen', 'offer_google', 'offer_roblox', 'offer_name', 'offer_login', 'rare_untimed', 'rare_animals_open', 'rare_animals_try', 'guess_open', 'week_seen', 'table_seen', 'week_home_seen', 'record_seen', 'today_waiting', 'friend_open', 'friend_finish', 'week_play_seen', 'card_pick'];
    names.push('home_seen', 'home_open', 'remind_seen');
    names.unshift('bears_seen', 'animal_kept', 'bear_first', 'bear_second', 'bear_all', 'near_miss_seen', 'chase_seen', 'chase_start', 'chase_won');
    assert.deepEqual([...ONCE], [...names, 'remind_new_seen', 'many_fight', 'many_enough', 'trial_seen']);
    names.push('many_fight', 'many_enough', 'trial_seen');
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
        taps.push('signup_quick', 'signup_quick', 'warmup_play', 'warmup_play');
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
