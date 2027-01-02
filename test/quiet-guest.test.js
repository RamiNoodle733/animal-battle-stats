'use strict';

// Guests on the Japanese pages ask our server nothing, and one in twenty is counted for twenty (astro/src/scripts/quiet-guest.js, data/quiet-guests.mjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NUMBERS, SPEAKS_FOR, STYLES, WAYS, WORDS } = require('../data/quiet-guests.mjs');

const GLOBALS = ['location', 'navigator', 'window', 'document', 'localStorage'];
const USUAL = ['came_ja_rare', 'rare_start_ja', 'rare_finish_ja', 'ja_km3', 'offer_seen'], MANY = SPEAKS_FOR['/ja/rare-spawn'];
let pages = 0;
// The script in a page of its own, with what would have gone out.
async function open(t, { pathname = '/ja/rare-spawn', search = '', lot, marks = {}, hostname = 'animalbattlestats.com', webdriver = false, daily = false, date = new Date().toUTCString() } = {}) {
    const saved = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
    t.after(() => { for (const [name, was] of saved) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; });
    const sent = [], kept = { ...marks, ...(lot !== undefined && { 'abs:lot': String(lot) }) };
    Object.defineProperty(kept, 'getItem', { value: (key) => kept[key] ?? null });
    const values = {
        location: { hostname, pathname, search }, localStorage: kept, document: { querySelector: () => (daily ? {} : null) },
        window: { fetch: async (u, { method = 'GET' } = {}) => { if (method === 'HEAD') return { headers: new Headers({ Date: date }) }; sent.push(`${method} ${u}`); return new Response('"server"'); } },
        navigator: { webdriver, sendBeacon: (u, data) => { sent.push(`${u} ${typeof data === 'string' ? data : 'blob'}`); return true; } }
    };
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    await import(`../astro/src/scripts/quiet-guest.js?${pages += 1}`);
    const post = { method: 'POST', body: '{}' };
    return { sent, kept, get: (u, o) => globalThis.window.fetch(u, o), post: (u) => globalThis.window.fetch(u, post), beacon: (u, d) => globalThis.navigator.sendBeacon(u, d) };
}
// What a visit with one round asks.
async function visit({ get, post, beacon }) {
    await post('/api/animals?action=notify'); await post('/api/community?action=visit'); await post('/api/community?action=ping');
    const me = await (await get('/api/auth?action=me', { headers: { 'X-Clock': '-540' } })).json();
    for (const name of USUAL) beacon('/api/tally', name);
    const [ways, name] = await Promise.all([get('/api/auth?action=providers'), get('/api/auth?action=name&name=')]);
    beacon('/api/animals?action=notify', { words: '{"type":"site_leave"}' });
    return [me, await ways.json(), await name.json()];
}

test('nineteen guests in twenty cost nothing, and the last one is counted for all of them', async (t) => {
    assert.equal(MANY, 20);
    const quiet = await open(t, { lot: 1 / MANY });
    const [me, ways, name] = await visit(quiet);
    assert.deepEqual(quiet.sent, []);
    assert.deepEqual([me, ways], [{ success: true, data: { user: null } }, { success: true, data: WAYS }]);
    assert.equal(name.ideas.length, 2);

    const drawn = await open(t, { lot: 1 / MANY - 0.0001 });
    await visit(drawn);
    assert.deepEqual(drawn.sent, ['POST /api/animals?action=notify', 'POST /api/community?action=visit', 'POST /api/community?action=ping', ...USUAL.map((one) => `/api/tally ${one}*${MANY}`), '/api/animals?action=notify blob']);

    // The smaller games draw one in ten, for their own steps.
    const small = await open(t, { pathname: '/ja/wrong-size', lot: 0.0999 });
    for (const name of ['came_ja_size', 'size_start_ja', 'size_finish_ja', 'share']) small.beacon('/api/tally', name);
    assert.deepEqual(small.sent, ['came_ja_size*10', 'size_start_ja*10', 'size_finish_ja*10', 'share'].map((name) => '/api/tally ' + name));
});

test('what only a few do is counted from everybody, one by one', async (t) => {
    const page = await open(t, { lot: 0.9 });
    for (const name of ['share', 'ja_shelf', 'sign_up', 'vip_open', 'quick_made', 'offer_name', 'rare_start_ja share']) page.beacon('/api/tally', name);
    assert.deepEqual(page.sent, ['share', 'ja_shelf', 'sign_up', 'vip_open', 'quick_made', 'offer_name', 'share'].map((name) => '/api/tally ' + name));
});

test('an account is never skipped: not with one, not back from Google, and not from the moment somebody makes one here', async (t) => {
    const player = await open(t, { lot: 0.9, marks: { 'abs:in': '1' } });
    await visit(player);
    assert.equal(player.sent.length, 12);
    assert.ok(player.sent.every((one) => !one.includes('*')));

    const back = await open(t, { lot: 0.9, search: '?auth_event=sign_up&auth_method=google' });
    assert.equal(await (await back.get('/api/auth?action=me')).json(), 'server');

    const joins = await open(t, { lot: 0.9 });
    await joins.get('/api/auth?action=me');
    assert.deepEqual(joins.sent, []);
    await joins.post('/api/auth?action=signup');
    assert.equal(await (await joins.get('/api/auth?action=me')).json(), 'server');
    joins.beacon('/api/tally', 'rare_start_ja');
    assert.deepEqual(joins.sent, ['POST /api/auth?action=signup', 'GET /api/auth?action=me', '/api/tally rare_start_ja']);
});

test('each browser is drawn once, and the pages without a crowd count everybody', async (t) => {
    const first = await open(t, {});
    const lot = first.kept['abs:lot'];
    assert.match(lot, /^[01]\.\d{4}$/);
    const again = await open(t, { marks: { 'abs:lot': lot } });
    assert.equal(again.kept['abs:lot'], lot);

    const other = await open(t, { pathname: '/ja/how-many-men', lot: 0.9 });
    await visit(other);
    assert.deepEqual(other.sent, ['POST /api/animals?action=notify', 'POST /api/community?action=visit', 'POST /api/community?action=ping', ...USUAL.map((one) => '/api/tally ' + one), '/api/animals?action=notify blob']);
    const daily = await open(t, { pathname: '/ja/extreme-diff', lot: 0.9, daily: true });
    await daily.get('/api/auth?action=me');
    assert.deepEqual(daily.sent, ['GET /api/auth?action=me']);
    for (const where of [{ hostname: 'localhost' }, { webdriver: true }]) {
        const page = await open(t, { ...where, lot: 0.9 });
        await page.get('/api/auth?action=me');
        assert.deepEqual(page.sent, ['GET /api/auth?action=me']);
    }
});

test('the day comes from our own clock, as it did from the server', async (t) => {
    const { calendarDay } = await import('../lib/game-day.mjs');
    const date = 'Sun, 03 Jan 2027 12:00:00 GMT';
    const page = await open(t, { lot: 0.9, date });
    const { headers } = await page.get('/api/auth?action=me');
    assert.deepEqual([headers.get('Date'), headers.get('X-Game-Day')], [date, String(calendarDay(Date.parse(date)))]);
    const without = await open(t, { lot: 0.9, date: '' });
    assert.equal((await without.get('/api/auth?action=me')).headers.get('X-Game-Day'), null);
});

test('every suggested name is one a player in Japan can read and the server takes', async () => {
    const { nameIdea } = await import('../astro/src/lib/quiet-guest.mjs');
    const { validatePublicName } = require('../lib/moderation');
    const nameError = (name) => validatePublicName(name, { newName: true }).error || null;
    let mixes = 0;
    for (const word of WORDS) for (const style of STYLES) {
        if ((style + word).length > 18) continue;
        mixes += NUMBERS.length;
        for (const number of [NUMBERS[0], NUMBERS.at(-1)]) assert.equal(nameError(style + word + number), null, style + word + number);
    }
    for (const number of NUMBERS) assert.equal(nameError('NemuiKapibara' + number), null);
    assert.ok(mixes > 20000, mixes + ' names'); // 646 before, for hundreds of people an evening
    const names = new Set(Array.from({ length: 500 }, () => nameIdea({ STYLES, WORDS, NUMBERS })));
    assert.ok(names.size > 450);
    for (const name of names) assert.match(name, /^[A-Z][a-z]+[A-Z][a-z]+\d\d$/);
    assert.ok([...names].every((name) => name.length <= 20));
});

test('the counter takes one guest for ten, and nothing else that way', async () => {
    const { spoken } = await import('../astro/src/lib/quiet-guest.mjs');
    assert.deepEqual([spoken('rare_start_ja*10'), spoken('share'), spoken('came_ja_rare*100')], [['rare_start_ja', 10], ['share', 1], ['came_ja_rare', 100]]);
    for (const word of ['rare_start_ja*0', 'rare_start_ja*101', 'rare_start_ja*1000', 'rare_start_ja*-5', 'rare_start_ja*', 'share*10', 'sign_up*10', 'vip_paid_month*10', '*10', '']) assert.deepEqual(spoken(word), ['', 0], word);
    assert.ok(Object.values(SPEAKS_FOR).every((n) => Number.isInteger(n) && n >= 1 && n <= 100));
});
