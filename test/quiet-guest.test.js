'use strict';

// Guests on the Japanese pages ask our server nothing, and one in twenty is counted for twenty (astro/src/scripts/quiet-guest.js, data/quiet-guests.mjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { NUMBERS, SERVER, SPEAKS_FOR, STYLES, WORDS } = require('../data/quiet-guests.mjs');

const GLOBALS = ['location', 'navigator', 'window', 'document', 'localStorage'];
const USUAL = ['came_ja_rare', 'rare_start_ja', 'rare_finish_ja', 'ja_km3', 'ja_key', 'ja_back', 'offer_seen'], MANY = SPEAKS_FOR['/ja/rare-spawn'];
const show = (u) => String(u).replace(SERVER, 'server ');
// What is counted goes out in one message.
const told = (...names) => (names.length ? ['server /api/tally ' + names.join(' ')] : []);
let pages = 0;
// The script in a page of its own, with what would have gone out.
async function open(t, { pathname = '/ja/rare-spawn', search = '', lot, marks = {}, hostname = 'animalbattlestats.com', webdriver = false, daily = false, together = false, blocked = false, answer, date = new Date().toUTCString() } = {}) {
    const saved = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
    t.after(() => { for (const [name, was] of saved) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; });
    const sent = [], kept = { ...marks, ...(lot !== undefined && { 'abs:lot': String(lot) }) };
    Object.defineProperty(kept, 'getItem', { value: (key) => kept[key] ?? null });
    const heard = {}, on = (name, f) => { (heard[name] ||= []).push(f); };
    const values = {
        location: { hostname, pathname, search }, localStorage: kept, document: { querySelector: () => (daily ? {} : null), visibilityState: 'visible', addEventListener: on },
        window: { addEventListener: on, fetch: async (u, options = {}) => { const { method = 'GET' } = options;  if (method === 'HEAD') return { headers: new Headers({ Date: date }) }; if (answer) return answer(u, options); sent.push(`${method} ${show(u)}`); if (blocked && u.startsWith(SERVER)) throw new TypeError('Failed to fetch'); return new Response('"server"'); } },
        navigator: { webdriver, sendBeacon: (u, data) => { sent.push(`${show(u)} ${typeof data === 'string' ? data : 'blob'}`); return true; } }
    };
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    if (together) {
        document.visibilityState = 'hidden';
        document.hidden = true; // flush immediately, even when the last question timed out in the background
        document.addEventListener = window.addEventListener = () => {};
        await import(`../astro/src/scripts/together.js?${pages}`);
    }
    await import(`../astro/src/scripts/quiet-guest.js?${pages += 1}`);
    const post = { method: 'POST', body: '{}' };
    // Whoever looks at what went out looks when somebody leaves and comes back.
    const leave = () => { for (const name of ['pagehide', 'pageshow']) for (const f of heard[name] || []) f(); };
    return { get sent() { leave(); return sent; }, hide() { document.visibilityState = 'hidden'; for (const f of heard.visibilitychange) f(); }, now: sent, kept, get: (u, o) => globalThis.window.fetch(u, o), post: (u) => globalThis.window.fetch(u, post), beacon: (u, d) => globalThis.navigator.sendBeacon(u, d) };
}
// Only our own server knows which sign-ins work right now.
const WAYS_IN = 'GET server /api/auth?action=providers';
// What a visit with one round asks.
async function visit({ get, post, beacon }) {
    await post('/api/animals?action=notify'); await post('/api/community?action=visit'); await post('/api/community?action=ping');
    const me = await (await get('/api/auth?action=me', { headers: { 'X-Clock': '-540' } })).json();
    for (const name of USUAL) beacon('/api/tally', name);
    const [ways, name] = await Promise.all([get('/api/auth?action=providers'), get('/api/auth?action=name&name=')]);
    beacon('/api/animals?action=notify', { words: '{"type":"site_leave"}' });
    return [me, await ways.json(), await name.json()];
}

test('both Arabic roads keep ordinary guest play local and sample one in twenty', async t => {
    const events = ['came_ar_rare', 'rare_start_ar', 'rare_finish_ar', 'ar_km9'];
    for (const pathname of ['/ar/rare-spawn', '/ar/rare-spawn/unlimited']) for (const lot of [0.05, 0.0499]) {
        const page = await open(t, { pathname, lot });
        const me = await (await page.get('/api/auth?action=me')).json();
        assert.equal(me.data.user, null);
        await page.get('/api/auth?action=providers');
        await page.get('/api/auth?action=name&name=');
        for (const name of events) page.beacon('/api/tally', name);
        assert.deepEqual(page.sent, [WAYS_IN, ...told(...(lot < 0.05 ? events.map(name => name + '*20') : []))]);
    }
});

for (const lang of require('../astro/src/lib/beat-editions.mjs').BEAT_LANGS) test(lang + ' game arrivals and completed rounds travel together by lot', async t => {
    const pathname = '/' + lang + '/could-you-beat-it';
    const events = ['came_' + lang + '_beat', lang + '_beat_start', lang + '_beat_finish', lang + '_hand_fff', lang + '_beat_p40'];
    for (const lot of [0.1, 0.0999]) {
        const page = await open(t, { pathname, lot });
        const me = await (await page.get('/api/auth?action=me')).json();
        assert.equal(me.data.user, null);
        for (const name of events) page.beacon('/api/tally', name);
        assert.deepEqual(page.sent, told(...(lot < 0.1 ? events.map(name => name + '*10') : [])));
    }
});

test('nineteen guests in twenty cost nothing, and the last one is counted for all of them', async (t) => {
    assert.equal(MANY, 20);
    const quiet = await open(t, { lot: 1 / MANY });
    const [me, ways, name] = await visit(quiet);
    assert.deepEqual(quiet.sent, [WAYS_IN]);
    assert.deepEqual([me, ways], [{ success: true, data: { user: null } }, 'server']);
    assert.equal(name.ideas.length, 2);

    const drawn = await open(t, { lot: 1 / MANY - 0.0001 });
    await visit(drawn);
    assert.deepEqual(drawn.sent, ['POST /api/animals?action=notify', 'POST /api/community?action=visit', 'POST /api/community?action=ping', WAYS_IN, '/api/animals?action=notify blob', ...told(...USUAL.map((one) => `${one}*${MANY}`))]);

    for (const lot of [0.0499, 0.05]) {
        const page = await open(t, { pathname: '/ja/most-mid', lot });
        const events = ['came_ja_mid', 'ja_mid_start', 'ja_mid_more'];
        assert.equal((await (await page.get('/api/auth?action=me')).json()).data.user, null);
        for (const name of [...events, 'share']) page.beacon('/api/tally', name);
        assert.deepEqual(page.sent, told(...(lot < .05 ? events.map(name => name + '*20') : []), 'share'));
    }
    for (const lot of [0.0499, 0.05]) {
        const ton = await open(t, { pathname: '/ja/one-ton', lot });
        const events = ['came_ja_ton', 'ja_ton_start', 'ja_ton_finish'];
        for (const name of [...events, 'share']) ton.beacon('/api/tally', name);
        assert.deepEqual(ton.sent, told(...(lot < .05 ? events.map(name => name + '*20') : []), 'share'));
    }
    // The smaller games draw one in ten, for their own steps.
    const small = await open(t, { pathname: '/ja/wrong-size', lot: 0.0999 });
    for (const name of ['came_ja_size', 'size_start_ja', 'size_finish_ja', 'share']) small.beacon('/api/tally', name);
    assert.deepEqual(small.sent, told('came_ja_size*10', 'size_start_ja*10', 'size_finish_ja*10', 'share'));
    for (const [lot, said] of [[0.0999, ['came_ja_men*10', 'ja_men_start*10', 'ja_men_finish*10', 'ja_shelf*10']], [0.1, []]]) {
        const men = await open(t, { pathname: '/ja/how-many-men', lot });
        for (const name of ['came_ja_men', 'ja_men_start', 'ja_men_finish', 'ja_shelf']) men.beacon('/api/tally', name);
        assert.deepEqual(men.sent, told(...said));
    }
});

function analytics(google) {
    const source = readFileSync(require.resolve('../astro/src/scripts/analytics.js'), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    return require('node:vm').runInNewContext(source + '\nmeasure', {
        ...require('../astro/src/lib/counted.mjs'), URLSearchParams, location, navigator, localStorage,
        window: { ABS_AUTH: 'guest', gtag: (...args) => google.push(args) },
        document: { addEventListener() {} }
    });
}

test('the sampled timed daily finish carries seven book names in its one beacon, never in Google', async t => {
    const { saidWord } = await import('../astro/src/lib/quiet-guest.mjs');
    const game = { kind: 'day', day: 11, typed: ['private input'], picks: ['コアラ', null, '蛙', 'A B', 'ミニチュア・シュナウザー', 'イ（小）', null].map(name => name && { name }) };
    const word = 'said_11_コアラ||蛙|A~B|ミニチュア・シュナウザー|イ（小）|';
    for (const member of [false, true]) for (const lot of [0, 0.0499, 0.05, 0.0999, 0.1, 0.8]) {
        const page = await open(t, { lot, marks: member ? { 'abs:in': '1' } : {} });
        const google = [];
        const measure = analytics(google);
        const params = { tongue: 'ja', game: 'day', points: 230 };
        measure('rare_finish', params, saidWord(game, location.pathname));
        assert.deepEqual(google, [['event', 'rare_finish', params]]);
        // One in ten says the answers, one in twenty also counts for the others.
        const finish = lot < 1 / MANY ? [`rare_finish_ja*${MANY}`] : [];
        const all = [...finish, ...(lot < 0.1 ? [word] : [])];
        assert.deepEqual(page.sent, all.length ? ['server /api/tally ' + all.join(' ')] : []);
        for (const other of [{ kind: 'past' }, { kind: 'more' }, { untimed: true }]) assert.equal(saidWord({ ...game, ...other }, location.pathname), '');
        for (const path of ['/ja/rare-spawn/unlimited', '/de/rare-spawn', '/rare-spawn']) assert.equal(saidWord(game, path), '');
    }
});

test('only the newest three distinct unknown animal names ride the Japanese finish, including extra rounds', async t => {
    const { gapName, keepGap } = await import('../astro/src/lib/ja-gaps.mjs');
    const { saidWord } = await import('../astro/src/lib/quiet-guest.mjs');
    const { makeTongue } = await import('../astro/src/lib/rare-abroad.mjs');
    const data = require('../data/rare/abroad/ja/game.json');
    const rules = makeTongue('ja', data, data.count);
    for (const word of ['アオイルカ', 'アオイロサメ', 'アオイロコカ', 'ナガーイウサギ', 'ア'.repeat(18) + 'ザメ']) assert.ok(gapName(word), word);
    for (const word of ['あおいるか', '青イロイルカ', 'タナカヒロシ', 'アイルカ', 'アオイサメ', 'アオイロガ', 'ア'.repeat(19) + 'ザメ']) assert.equal(gapName(word), false, word);
    const game = { kind: 'day', day: 11, picks: Array(7).fill(null) };
    for (const typed of ['アオイロイヌ', 'アオイロタカ', 'アオイロクジラ', 'ナガーイウサギ', 'あおいろ・たか', 'タナカヒロシ', '青イロイルカ']) {
        keepGap(game, rules.writtenKana(typed));
    }
    assert.deepEqual(game.gaps, ['アオイロタカ', 'ナガーイウサギ', 'アオイロクジラ']);
    const gaps = 'gap_アオイロタカ gap_ナガーイウサギ gap_アオイロクジラ';
    for (const kind of ['day', 'more']) for (const lot of [0.04, 0.09, 0.1]) for (const member of [false, true]) {
        const pathname = kind === 'day' ? '/ja/rare-spawn' : '/ja/rare-spawn/unlimited/';
        const page = await open(t, { lot, pathname, marks: member ? { 'abs:in': '1' } : {} });
        const google = [];
        const measure = analytics(google);
        const params = { tongue: 'ja', game: kind };
        measure('rare_finish', params, saidWord({ ...game, kind }, pathname));
        assert.deepEqual(google, [['event', 'rare_finish', params]]);
        // (a guest between the two lots answers for the names only, and isn't counted)
        const many = SPEAKS_FOR[pathname.replace(/\/$/, '')], finish = lot * many < 1 ? `rare_finish_ja*${many}` : '';
        const words = [finish, lot < 0.1 && kind === 'day' && 'said_11_||||||', lot < 0.1 && gaps].filter(Boolean);
        assert.deepEqual(page.sent, words.length ? ['server /api/tally ' + words.join(' ')] : []);
        assert.equal(saidWord({ ...game, kind: 'more', untimed: true }, '/ja/rare-spawn'), lot < 0.1 ? gaps : '');
        assert.equal(saidWord({ ...game, kind: 'past' }, pathname), '');
        assert.equal(saidWord({ ...game, kind }, '/de/rare-spawn'), '');
    }
});

test('a guest\'s counts and the seven names go to our own server, and never into the request for the Worker', async t => {
    const { saidWord } = await import('../astro/src/lib/quiet-guest.mjs');
    const game = { kind: 'day', day: 11, picks: [{ name: 'コアラ' }, null, null, null, null, null, null], gaps: ['アオイルカ'] };
    for (const lot of [0.04, 0.09, 0.1]) {
        const page = await open(t, { lot, together: true });
        const word = saidWord(game, location.pathname);
        for (const suffix of ['', word && ' ' + word]) page.beacon('/api/tally', 'rare_finish_ja' + suffix);
        const bodies = lot >= 0.1 ? [] : lot >= 1 / MANY ? ['said_11_コアラ|||||| gap_アオイルカ'] : [`rare_finish_ja*${MANY}`, `rare_finish_ja*${MANY} said_11_コアラ|||||| gap_アオイルカ`];
        assert.deepEqual(page.sent, bodies.map(b => 'server /api/tally ' + b));
    }
});

test('what only a few do is counted from everybody, one by one', async (t) => {
    const page = await open(t, { lot: 0.9 });
    for (const name of ['share', 'sign_up', 'vip_open', 'quick_made', 'offer_name', 'rare_start_ja share']) page.beacon('/api/tally', name);
    assert.deepEqual(page.sent, told('share', 'sign_up', 'vip_open', 'quick_made', 'offer_name', 'share'));
});

test('the server always knows an account: with one, back from Google, and from the moment somebody makes one here', async (t) => {
    // The steps of a round are counted by lot for everybody. What an account says and asks goes out as ever.
    const marks = { 'abs:in': '1' }, own = ['POST /api/animals?action=notify', 'POST /api/community?action=visit', 'POST /api/community?action=ping', 'GET /api/auth?action=me', 'GET /api/auth?action=providers', 'GET /api/auth?action=name&name=', '/api/animals?action=notify blob'];
    const player = await open(t, { lot: 0.9, marks });
    await visit(player);
    assert.deepEqual(player.sent, own);
    const drawn = await open(t, { lot: 0.01, marks });
    await visit(drawn);
    assert.deepEqual(drawn.sent.filter((one) => one.startsWith('server /api/tally')), told(...USUAL.map((one) => `${one}*${MANY}`)));
    assert.equal(drawn.sent.length, own.length + 1);

    const back = await open(t, { lot: 0.9, search: '?auth_event=sign_up&auth_method=google' });
    assert.equal(await (await back.get('/api/auth?action=me')).json(), 'server');

    const joins = await open(t, { lot: 0.9 });
    await joins.get('/api/auth?action=me');
    assert.deepEqual(joins.sent, []);
    await joins.post('/api/auth?action=signup');
    assert.equal(await (await joins.get('/api/auth?action=me')).json(), 'server');
    joins.beacon('/api/tally', 'rare_start_ja');
    joins.beacon('/api/tally', 'sign_up');
    assert.deepEqual(joins.sent, ['POST /api/auth?action=signup', 'GET /api/auth?action=me', 'server /api/tally sign_up']);
});

test('each browser is drawn once, and the pages without a crowd count everybody', async (t) => {
    const first = await open(t, {});
    const lot = first.kept['abs:lot'];
    assert.match(lot, /^[01]\.\d{4}$/);
    const again = await open(t, { marks: { 'abs:lot': lot } });
    assert.equal(again.kept['abs:lot'], lot);

    const other = await open(t, { pathname: '/ja/quiet-page', lot: 0.9 });
    await visit(other);
    assert.deepEqual(other.sent, ['POST /api/animals?action=notify', 'POST /api/community?action=visit', 'POST /api/community?action=ping', WAYS_IN, '/api/animals?action=notify blob', ...told(...USUAL)]);
    const daily = await open(t, { pathname: '/ja/extreme-diff', lot: 0.9, daily: true });
    await daily.get('/api/auth?action=me');
    assert.deepEqual(daily.sent, ['GET server /api/auth?action=me']);
    for (const where of [{ hostname: 'localhost' }, { webdriver: true }]) {
        const page = await open(t, { ...where, lot: 0.9 });
        await page.get('/api/auth?action=me');
        assert.deepEqual(page.sent, ['GET /api/auth?action=me']);
    }
});

test('what has to be asked goes straight to our own server: everything from a guest, and from an account what carries its token', async (t) => {
    const guest = await open(t, { pathname: '/ja/extreme-diff', lot: 0.9, daily: true });
    for (const u of ['/api/auth?action=me', '/api/auth?action=world', '/api/community?action=week', '/api/auth?action=name&name=Otter']) await guest.get(u);
    await guest.post('/api/auth?action=world');
    assert.deepEqual(await (await guest.get('/api/live')).json(), {});
    assert.deepEqual(guest.sent, ['GET server /api/auth?action=me', 'GET server /api/auth?action=world', 'GET server /api/community?action=week', 'GET server /api/auth?action=name&name=Otter', 'POST server /api/auth?action=world']);

    // The cookie never gets there, so without the token an account goes the usual way, and so does everything about the cookie itself.
    const player = await open(t, { lot: 0.9, marks: { 'abs:in': '1' } }), signed = { headers: { Authorization: 'Bearer key' } };
    await player.get('/api/auth?action=me');
    await player.get('/api/auth?action=rare', { method: 'POST' });
    for (const action of ['rare', 'game-record']) await player.get('/api/auth?action=' + action, { method: 'POST', ...signed });
    await player.get('/api/auth?action=rare-board&day=12&tongue=ja', signed);
    await player.get('/api/auth?action=logout', { method: 'POST', ...signed });
    window.ABS_TOKEN = 'key';
    player.beacon('/api/animals?action=notify', { type: 'application/json', words: '{"type":"site_leave"}' });
    assert.deepEqual(player.sent, ['GET /api/auth?action=me', 'POST /api/auth?action=rare', 'POST server /api/auth?action=rare', 'POST server /api/auth?action=game-record',
        'GET server /api/auth?action=rare-board&day=12&tongue=ja', 'POST /api/auth?action=logout', 'POST server /api/animals?action=notify']);

    // A network that doesn't let anybody through to that address: once tried, then the usual way.
    const office = await open(t, { lot: 0.9, blocked: true });
    for (let i = 0; i < 2; i += 1) assert.equal(await (await office.get('/api/auth?action=world')).json(), 'server');
    office.beacon('/api/tally', 'share');
    assert.deepEqual(office.sent, ['GET server /api/auth?action=world', 'GET /api/auth?action=world', 'GET /api/auth?action=world', '/api/tally share']);
});

test('a guest costs our own server little: one message a round, and one question in half an hour that no browser has to ask about first', async (t) => {
    const asked = [], page = await open(t, { lot: 0.01, answer: (u, options) => { asked.push([u, options]); return Response.json({ success: true, data: { google: true } }); } });
    for (const name of ['rare_start_ja', 'rare_finish_ja', 'ja_km3']) page.beacon('/api/tally', name);
    assert.deepEqual(page.now, [], 'they wait for each other');
    page.beacon('/api/tally', 'offer_seen said_11_コアラ||||||');
    assert.deepEqual(page.now.splice(0), told('rare_start_ja*20', 'rare_finish_ja*20', 'ja_km3*20', 'offer_seen*20', 'said_11_コアラ||||||'), 'the seven names take them along at once');
    page.beacon('/api/tally', 'share');
    assert.deepEqual(page.sent, told('share'), 'and nothing stays behind when somebody leaves');
    for (let i = 0; i < 20; i += 1) page.beacon('/api/tally', 'ja_shelf_' + i);
    assert.equal(page.now.length, 2, 'a message has room for 24 names, so a full one goes out');

    const ask = () => page.get('/api/auth?action=providers', { headers: { Accept: 'application/json', 'X-Clock': '-540', 'X-Zone': 'Asia/Tokyo' } }).then((answer) => answer.json());
    for (let round = 0; round < 3; round += 1) assert.deepEqual(await ask(), { success: true, data: { google: true } });
    assert.equal(asked.length, 1);
    assert.equal(asked[0][0], SERVER + '/api/auth?action=providers');
    assert.deepEqual(asked[0][1].headers, { Accept: 'application/json' });
    const [, data] = JSON.parse(page.kept['abs:ways']);
    page.kept['abs:ways'] = JSON.stringify([Date.now() - 1800000, data]);
    await ask();
    assert.equal(asked.length, 2, 'after half an hour it is asked again');
});

test('the first script of the head stands in the page itself: it shares no file with any other script, not even by a detour', () => {
    const scripts = path.join(__dirname, '..', 'astro', 'src', 'scripts'), first = path.join(scripts, 'together.js');
    assert.ok(readFileSync(first, 'utf8').includes(`'${SERVER}'`), 'the same server as in data/quiet-guests.mjs');
    const files = (file, seen = new Set()) => {
        for (const [, next] of readFileSync(file, 'utf8').matchAll(/(?:from|import|import\()\s*'(\.[^']+\.m?js)'/g)) {
            const at = path.resolve(path.dirname(file), next);
            if (!seen.has(at)) files(at, seen.add(at));
        }
        return seen;
    };
    const own = files(first), others = readdirSync(scripts).filter((name) => /\.m?js$/.test(name) && name !== 'together.js');
    assert.ok(own.size > 0 && others.length > 100);
    for (const name of others) assert.deepEqual([...files(path.join(scripts, name))].filter((file) => own.has(file)).map((file) => path.basename(file)), [], name);
});

test('what runs on every page knows the languages of the bare hands quiz without loading their list', () => {
    const { BEAT_LANGS, BEAT_PATHS, beatEvents, crowdPage } = require('../astro/src/lib/beat-editions.mjs');
    const { COUNTED } = require('../astro/src/lib/counted.mjs'), { FILMS } = require('../data/films-on-x.mjs');
    assert.deepEqual(beatEvents().filter((name) => !COUNTED.has(name)), []);
    for (const lang of BEAT_LANGS) assert.equal(typeof (lang === 'ja' ? FILMS : FILMS[lang]).beat, 'string', lang);
    for (const file of ['counted.mjs', 'extreme-diff.mjs']) assert.doesNotMatch(readFileSync(require.resolve('../astro/src/lib/' + file), 'utf8'), /beat-editions\.mjs'/, file);
    const rule = (name, start) => new RegExp(readFileSync(require.resolve('../astro/src/scripts/' + name), 'utf8').split(start)[1].match(/^\/(.+?)\/\.test\(/)[1]);
    const later = rule('game-record.mjs', 'export const syncGames = (...all) => ('), head = rule('together.js', 'const CROWD = ');
    for (const page of [...BEAT_PATHS, ...Object.keys(SPEAKS_FOR), '/', '/ko', '/jaguar', '/extreme-diff', '/rare-spawn', '/de/extreme-diff', '/could-you-beat', '/tier-list/savannah-life']) {
        assert.equal(later.test(page), crowdPage(page), page);
        assert.equal(head.test(page), crowdPage(page) || page === '/ja', page);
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

test('arrival goes promptly, later words wait at most three minutes or twenty words and hiding flushes', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const page = await open(t, { lot: 0.01 });
    const count = words => page.beacon('/api/tally', words);
    count('came_ja_rare');
    t.mock.timers.tick(4500);
    count('rare_start_ja');
    t.mock.timers.tick(500);
    assert.deepEqual(page.now.splice(0), told('came_ja_rare*20', 'rare_start_ja*20'));
    count('rare_start_ja');
    t.mock.timers.tick(179999);
    count('offer_name');
    assert.deepEqual(page.now, []);
    t.mock.timers.tick(1);
    assert.deepEqual(page.now.splice(0), told('rare_start_ja*20', 'offer_name'));
    // A finish doesn't wait with the words before it: X's own browser may close without telling the page.
    count('rare_start_ja');
    t.mock.timers.tick(60000);
    count('rare_finish_ja');
    t.mock.timers.tick(4999);
    assert.deepEqual(page.now, []);
    t.mock.timers.tick(1);
    assert.deepEqual(page.now.splice(0), told('rare_start_ja*20', 'rare_finish_ja*20'));
    for (let n = 0; n < 19; n++) count('share');
    assert.deepEqual(page.now, []);
    count('share');
    assert.deepEqual(page.now.splice(0), told(...Array(20).fill('share')));
    count(Array(19).fill('share').join(' '));
    count('rare_finish_ja said_11_|||||| gap_コアラ gap_イルカ gap_カエル');
    assert.equal(page.now.splice(0)[0].split(' ').length - 2, 24);
    count(Array(52).fill('share').join(' '));
    page.hide();
    const sizes = page.now.splice(0).map(row => row.split(' ').length - 2);
    assert.ok(sizes.every(n => n > 0 && n <= 24));
    assert.equal(sizes.reduce((n, next) => n + next), 52);
    count(Array(8).fill('gap_' + 'x'.repeat(410)).join(' '));
    const bodies = page.now.map(row => row.split(' ').slice(2).join(' '));
    assert.ok(bodies.every(body => body.length <= 1500));
    assert.equal(bodies.join(' ').split(' ').length, 8);
});

test('an account tells the log about a small page once a day', async t => {
    let now = Date.UTC(2027, 0, 2, 8);
    t.mock.method(Date, 'now', () => now);
    const asked = [];
    const page = await open(t, { marks: { 'abs:in': '1' }, answer: (u, { method } = {}) => { if (method === 'POST') asked.push(u); return Response.json({ success: true }); } });
    const notify = '/api/animals?action=notify';
    const visit = async () => {
        for (const u of [notify, '/api/community?action=visit']) await page.get(u, { method: 'POST', body: '{"page":"/ja/rare-spawn"}' });
        return asked.splice(0).length;
    };
    assert.equal(await visit(), 2);
    assert.equal(await visit(), 0);
    const before = page.sent.length;
    assert.equal(page.beacon(notify, '{}'), true);
    assert.equal(page.sent.length, before);
    await page.get(notify, { method: 'POST', body: '{"type":"logout"}' });
    assert.equal(asked.splice(0).length, 1);
    now += 86400000;
    assert.equal(await visit(), 2);
});

test('the guest name check has no preflight headers and a signed-in check keeps its identity', async t => {
    const asked = [];
    const answer = (u, opts) => { asked.push([u, opts]); return Response.json({ free: true }); };
    const name = '/api/auth?action=name&name=Heron';
    const page = await open(t, { answer });
    const signal = new AbortController().signal;
    await page.get(name, { signal, headers: { 'X-Clock': '-540', 'X-Zone': 'Asia/Tokyo' } });
    assert.equal(asked[0][0], SERVER + name);
    assert.equal(asked[0][1].signal, signal);
    assert.deepEqual(asked[0][1].headers || {}, {});
    const player = await open(t, { answer, marks: { 'abs:in': '1' } });
    const headers = { Authorization: 'test' };
    await player.get(name, { headers });
    assert.equal(asked[1][0], name);
    assert.equal(asked[1][1].headers, headers);
});

test('daily comments read directly without preflight, share the game lot and fall back through together', async t => {
    const url = '/api/comments?topic=ja-rare-42&limit=8';
    const calls = [];
    const page = await open(t, { lot: 0.01, answer: async (where, options) => {
        calls.push([where, options.credentials, Object.keys(options.headers || {})]);
        return Response.json({ success: true, data: [] });
    } });
    await page.get(url);
    assert.deepEqual(calls, [[SERVER + url, 'omit', []]]);
    page.beacon('/api/tally', 'ja_talk_seen ja_talk_tap');
    assert.deepEqual(page.sent, told('ja_talk_seen*' + MANY, 'ja_talk_tap*' + MANY));
    const { usual } = await import('../astro/src/lib/quiet-guest.mjs');
    assert.ok(!usual('ja_talk_line') && !usual('ja_talk_line_post'), 'the few who tap the line or write through it are counted one by one');
    const unsampled = await open(t, { lot: 0.9, blocked: true, together: true });
    unsampled.beacon('/api/tally', 'ja_talk_seen ja_talk_tap');
    await unsampled.get(url);
    assert.deepEqual(unsampled.sent, ['GET server ' + url, 'GET ' + url]);
    const player = await open(t, { lot: 0.9, marks: { 'abs:in': '1' } });
    await player.get(url);
    assert.deepEqual(player.sent, ['GET ' + url]);
});
