'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { registerHooks } = require('node:module');
const { makeRow } = require('../lib/extreme-record.mjs');
const { utcDay, DAY } = require('../lib/game-day.mjs');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { fold, rebuild, view, current, heldBy, forget } = require('../lib/held');
const User = require('../lib/models/User');
const Round = require('../lib/models/ExtremeRound');
const Month = require('../lib/models/HeldMonth');
const Notice = require('../lib/models/Notice');
const news = require('../lib/news');
const start = Date.UTC(2027, 0, 1);
const now = start + 2 * DAY;
const a = '000000000000000000000001', b = '000000000000000000000002';
const one = { _id: a, username: 'rhino_szn' };
const two = { _id: b, username: 'noodle' };
const live = { skip: !HELD };

function row(u, hp, at = start, r = 1, slug = 'ostrich', z = 0) {
    const p = [slug, 'leopard', 'orca', 'jaguar', 'black-bear', 'walrus', 'emu'];
    const fights = p.map(() => ({ slug: 'polar-bear' }));
    const results = p.map((_, i) => i ? { grade: 'loss', hp: 3, points: 0 }
        : { grade: hp > 15 ? 'high' : 'extreme', hp, points: 100 });
    return { u, at: new Date(at), ...makeRow(utcDay(at), r, p, fights, results, z) };
}

function people(t, users = [one, two]) {
    t.mock.method(User, 'find', filter => ({ select: () => ({ lean: () => users.filter(u => filter._id.$in.includes(u._id)) }) }));
}

test('lower HP wins, later ties take even 1 HP, and another win by the same owner is silent', live, async t => {
    people(t);
    const first = row(a, 3);
    const later = row(b, 4, start + 1);
    const closer = row(b, 1, start + 2, 2);
    const equal = row(a, 1, start + 3, 2);
    const repeat = row(a, 1, start + 4, 3);
    const results = async rows => (await fold(rows, now)).holders.ostrich;
    assert.deepEqual(await results([later, first]), [a, 3, start]);
    assert.deepEqual(await results([closer, first]), [b, 1, start + 2]);
    assert.deepEqual(await results([equal, later, closer, first]), [a, 1, start + 3]);
    const board = await fold([equal, repeat], now);
    assert.equal(board.last.ostrich.from, a);
    assert.deepEqual(board.holders.ostrich, [a, 1, start + 4]);
    const tied = row(b, 1, start + 3);
    assert.deepEqual(await results([equal, tied]), await results([tied, equal]));
    assert.equal((await results([equal, tied]))[0], b);
});

test('the UTC reveal instant determines the month, never the visitor or account clock', live, async t => {
    people(t, [{ ...one, gameDay: 999 }, two]);
    const old = row(a, 1, start - 1);
    const daily = row(a, 1, start - 2000, null);
    const extra = row(b, 1);
    const noon = start + DAY / 2;
    assert.deepEqual((await fold([old, daily], start)).holders, {});
    assert.deepEqual((await fold([old, daily, extra], noon - 1)).holders, { ostrich: [b, 1, start] });
    assert.deepEqual((await fold([old, daily, extra], noon)).holders, { ostrich: [a, 1, noon] });
    assert.deepEqual((await fold([daily, row(a, 1, now + 1)], Date.UTC(2027, 1, 1))).holders, {});
    assert.equal((await fold([extra], start)).month, '2027-01');
});

test('only finished chosen wins by a visible eligible account count', live, async t => {
    const users = [one, two];
    people(t, users);
    for (const excluded of [null, { requiresUsernameChange: true }, { mutedUntil: new Date(now + 1) },
        { movedTo: a }, { isTest: true }, { isBlocked: true }, { isDeleted: true }, { hidden: true }]) {
        users.splice(1, 1, ...(excluded ? [{ ...two, ...excluded }] : []));
        const { holders } = await fold([row(a, 15), row(b, 1), row(a, 1, start, 2, 'jaguar', 1),
            row(a, 1, start, -1, 'elk'), row(a, 1, start, 3, 'warthog'), row(a, 16, start, 4, 'emu'),
            { ...row(a, 1, start, 5, 'lion'), g: 'e------' }], now);
        assert.deepEqual(holders, { ostrich: [a, 15, start] });
    }
});

function database(t, rows, initial, users) {
    t.mock.method(Date, 'now', () => now);
    people(t, users);
    const doc = { _id: '2027-01', version: 5, holders: initial };
    let scans = 0, writes = 0;
    t.mock.method(Month, 'findById', () => ({ lean: async () => structuredClone(doc) }));
    t.mock.method(Round, 'find', (filter, fields) => {
        assert.deepEqual(filter.x, { $gt: 0 });
        assert.equal(+filter.$or[1].at.$gte, start);
        scans++;
        // Only what was asked for comes back, as from the real database.
        return { lean: () => ({ cursor: () => rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => fields[key]))) }) };
    });
    t.mock.method(Month, 'updateOne', async (filter, update) => {
        writes++;
        if (filter._id !== doc._id || filter.version !== doc.version) return { matchedCount: 0 };
        doc.version += update.$inc.version;
        doc.holders = update.$set.holders;
        return { matchedCount: 1 };
    });
    return { doc, scans: () => scans, writes: () => writes };
}

test('two competing writers produce one bell, one saved version, no names and no replay notice', live, async t => {
    const rows = [row(a, 5), row(b, 2, start + 4)];
    const db = database(t, rows, { ostrich: [a, 5, start] });
    const bells = t.mock.method(news, 'tell', async () => {});
    await Promise.all([rebuild(now), rebuild(now)]);
    assert.equal(db.writes(), 2);
    assert.equal(db.doc.version, 6);
    assert.deepEqual(db.doc.holders, { ostrich: [b, 2, start + 4] });
    assert.deepEqual(bells.mock.calls[0].arguments, ['held', { from: b, to: a, hp: 2, slug: 'ostrich', animals: ['ostrich'], now }]);
    await rebuild(now);
    rows.push(row(b, 1, start + 5, 2));
    await rebuild(now);
    assert.equal(bells.mock.callCount(), 1);
    assert.deepEqual(await heldBy(b), [{ slug: 'ostrich', hp: 1, when: start + 5, month: '2027-01' }]);
    assert.deepEqual(await heldBy(a), []);
});

test('reads share a scan, resolve current names, and show only public wins and the actual extra takeover', live, async t => {
    const users = [one, { ...two }];
    const db = database(t, [row(a, 4), row(b, 3, start + 1), row(b, 1, now, null, 'jaguar')], {}, users);
    await Promise.all([current(true), current(), current()]);
    assert.equal(db.scans(), 1);
    const plate = () => view(null, { animal: 'ostrich' });
    assert.equal((await plate()).holder.username, two.username);
    users[1].displayName = 'NewName';
    assert.equal((await plate()).holder.username, 'NewName');
    assert.deepEqual((await view(b, { extra: '1', day: String(utcDay(start)) })).taken, [{ slug: 'ostrich', from: one.username }]);
    assert.deepEqual((await view(a, { extra: '1', day: String(utcDay(start)) })).taken, []);
    assert.deepEqual((await view(null, { targets: 'now' })).targets, { ostrich: 3 });
    assert.deepEqual((await view(b, { targets: 'now' })).targets, { ostrich: 0 });
    const list = await view(b, {});
    assert.equal(list.count, 1);
    assert.equal(list.rows[0].you, true);
    assert.deepEqual(list.rows[0].animals, ['ostrich']);
    assert.deepEqual([list.taken, list.taken.length], [['ostrich'], list.count]);
    assert.deepEqual(await view(b, { mine: '1' }), { count: 1, month: '2027-01', animals: ['ostrich'] });
    assert.equal(db.scans(), 1);
    users.pop();
    assert.equal((await plate()).holder, null);
    t.mock.method(Month, 'updateMany', async () => {});
    await forget(b);
    assert.equal((await plate()).holder.username, one.username);
    assert.equal(db.scans(), 2);
});

test('one notice per UTC day, with one animal link or a combined list, even after reading', live, async t => {
    t.mock.method(Date, 'now', () => now);
    t.mock.method(require('../lib/week-winner'), 'medals', async () => () => ({}));
    people(t);
    const notices = new Map();
    t.mock.method(Notice, 'updateOne', async ({ _id }, { $addToSet, $setOnInsert }) => {
        const entry = notices.get(_id) || { ...$setOnInsert, _id, animals: [] };
        entry.animals = [...new Set([...entry.animals, ...$addToSet.animals.$each])];
        notices.set(_id, entry);
    });
    t.mock.method(Notice, 'find', () => ({ sort: () => ({ limit: () => ({ lean: () => [...notices.values()] }) }) }));
    t.mock.method(Notice, 'updateMany', async () => {});
    const event = { to: a, from: b, slug: 'ostrich', hp: 2, now };
    const open = async () => (await news.openNews({ ...one, createdAt: new Date(now) })).find(row => row.kind === 'held');
    await news.tell('held', event);
    const first = await open();
    assert.equal(first.person.authorUsername, 'noodle');
    assert.equal(first.words, 'took your Ostrich with 2 HP left');
    assert.equal(first.href, TAKE ? '/extreme-diff#take-ostrich' : '/stats/ostrich');
    [...notices.values()][0].seenAt = new Date(now);
    await news.tell('held', { ...event, now: now + 1 });
    assert.equal((await open()).count, 1);
    await news.tell('held', { ...event, slug: 'leopard', animals: ['leopard', 'jaguar'], now: now + 10 });
    assert.equal(notices.size, 1);
    const more = await open();
    assert.equal(more.words, 'took your Ostrich, and 2 more are gone');
    assert.equal(more.href, '/community#held');
    assert.equal(more.unseen, false);
    await news.tell('held', { ...event, now: now + DAY });
    assert.equal(notices.size, 2);
});

test('the real engine finds every possible plate, excluding every NEVER_OURS animal', live, async t => {
    const hook = registerHooks({ load(url, ctx, next) {
        if (url.endsWith('.json')) ctx.importAttributes = { type: 'json' };
        return next(url, ctx);
    } });
    t.after(() => hook.deregister());
    const { holdable } = await import('../astro/src/lib/barely.js');
    const { NEVER_OURS, fight } = require('../astro/src/lib/extreme-diff.mjs');
    const { GET } = await import('../astro/src/pages/data/animals-lite.json.js');
    const roster = await GET().json();
    const models = require('../lib/extreme-replay.mjs').fightersOf(roster);
    const pools = require('../data/extreme-diff-fighters.json');
    const engine = require('../js/battle-engine');
    let impossible = 0;
    for (const { s } of roster) {
        const possible = Object.entries(models).some(([arena, map]) => map.has(s) && pools[arena].some(other =>
            other !== s && map.has(other) && fight(engine, map.get(s), map.get(other), arena).grade === 'extreme'));
        if (!possible) impossible++;
        assert.equal(holdable().has(s), possible && !NEVER_OURS.includes(s), s);
    }
    assert.ok(impossible > 0 && holdable().has('ostrich'));
    // The links that whoever holds an animal sends know them by this list.
    assert.deepEqual(require('../data/holdable.json'), Object.fromEntries(roster.filter(({ s }) => holdable().has(s)).map(({ s, n }) => [s, n])),
        'an animal or its numbers changed: node scripts/build-holdable.mjs');
});

test('HELD off skips reads, writes and bell delivery', () => {
    execFileSync(process.execPath, ['-e', `
        const { registerHooks } = require('node:module');
        const assert = require('node:assert/strict');
        registerHooks({ load(url, ctx, next) {
            const result = next(url, ctx);
            if (url.endsWith('/held.mjs')) result.source = String(result.source).replace('HELD = true', 'HELD = false');
            return result;
        } });
        const held = require('./lib/held');
        const Notice = require('./lib/models/Notice');
        let calls = 0;
        Notice.updateOne = () => { calls++; };
        held.afterSave();
        Promise.all([held.current(), held.rebuild(), held.view(null, {}), held.heldBy('a'),
            require('./lib/news').tell('held', { to: 'a', from: 'b' })]).then(results => {
            assert.deepEqual(results, [null, null, null, [], undefined]);
            assert.equal(calls, 0);
        });
    `], { cwd: require('node:path').resolve(__dirname, '..'), stdio: 'pipe' });
});

test('only a new hand-picked extra schedules a refresh, and its failure leaves the save intact', live, async t => {
    const extreme = require('../lib/extreme');
    t.mock.method(Date, 'now', () => now);
    t.mock.method(extreme, 'loadFighters', async () => ({}));
    t.mock.method(extreme, 'replayRow', ({ r, z }) => row(a, 2, now, r, 'ostrich', z));
    t.mock.method(require('../lib/indexes'), 'waitForIndexes', async () => {});
    t.mock.method(require('../lib/win-sets'), 'saveSets', async () => {});
    t.mock.method(User, 'exists', async () => true);
    t.mock.method(Round, 'find', () => ({ lean: async () => [] }));
    let inserted = true;
    t.mock.method(Round, 'bulkWrite', async () => ({ upsertedIds: inserted ? { 0: 'new' } : {} }));
    const later = Promise.withResolvers();
    const read = t.mock.method(Month, 'findById', () => ({ lean: () => later.promise }));
    const { saveRecord } = require('../lib/extreme-rounds');
    const d = utcDay(now);
    const save = (r, z) => saveRecord({ ...one, economy: { extreme: { days: [[d, 100]] } } }, [{ d, r, z }]);
    await save(null);
    await save(2, 1);
    inserted = false;
    await save(2);
    assert.equal(read.mock.callCount(), 0);
    inserted = true;
    const result = await save(3);
    assert.deepEqual(result.kept, ['E' + d + '-3']);
    assert.equal(read.mock.callCount(), 1);
    later.reject(new Error('month unavailable'));
    await new Promise(resolve => setImmediate(resolve));
});

test('the top ten, a personal row below, five cut-outs and one refresh after sixty seconds', live, async t => {
    const users = Array.from({ length: 12 }, (_, i) => ({ _id: (i + 1).toString(16).padStart(24, '0'), username: 'Player' + i }));
    const slugs = require('../lib/collection').ROSTER.map(card => card.slug).filter(s =>
        !require('../astro/src/lib/extreme-diff.mjs').NEVER_OURS.includes(s));
    const rows = users.map((user, i) => row(user._id, 2, start, 1, slugs[i]));
    for (let i = 1; i <= 6; i++) rows.push(row(a, 3, start, i + 1, slugs[12 + i]));
    const db = database(t, rows, {}, users);
    await current(true);
    const list = await view(users[11]._id, {});
    assert.equal(list.rows.length, 10);
    assert.equal(list.own.rank, 12);
    assert.equal(list.own.you, true);
    assert.equal(list.rows[0].count, 7);
    assert.equal(new Set(list.taken).size, list.count);
    assert.equal(list.rows[0].animals.length, 5);
    assert.equal(list.count, 18);
    assert.equal((await view(a, {})).own, undefined);
    assert.equal(JSON.stringify(list).includes(a), false);
    Date.now.mock.mockImplementation(() => now + 59999);
    await current();
    assert.equal(db.scans(), 1);
    Date.now.mock.mockImplementation(() => now + 60001);
    await Promise.all([current(), current()]);
    assert.equal(db.scans(), 2);
});

test('the finish waits for a saved extra, skips a repeat and ignores a late reply after leaving', live, async () => {
    const source = require('node:fs').readFileSync(require.resolve('../astro/src/scripts/extreme-diff-finish.js'), 'utf8');
    const events = new EventTarget();
    const labels = [], counts = [], dares = [];
    const game = { practice: true, day: 8, picks: ['ostrich', 'leopard'], results: [{ hp: 2 }, { hp: 3 }] };
    const animals = new Map([['ostrich', { n: 'Ostrich' }], ['leopard', { n: 'Leopard' }]]);
    const line = { isConnected: true, textContent: '', closest: () => true, before: node => labels.push(node),
        cloneNode: () => ({ style: {}, removeAttribute() {}, setAttribute() {} }) };
    let answer;
    const pending = new Set(['E3-8']);
    const show = require('node:vm').runInNewContext(source.slice(source.indexOf('async function showHeld('),
        source.indexOf('export function showKeeps(')) + '\nshowHeld', {
        window: { ABS_USER: one }, document: events, dayNumber: () => 3, pendingKeys: () => pending,
        say: require('../astro/src/lib/tongue.mjs').say, held: async () => answer, matchMedia: () => ({ matches: false }),
        countHeld: name => counts.push(name), offerTaking: (_, game, won) => { dares.push(won.slug + ' ' + won.animal + ' ' + won.hp); }
    });
    const draw = () => show(null, game, animals, ['silver', 'silver'], 3, line, new AbortController().signal);
    answer = { taken: [{ slug: 'ostrich', from: 'rhino_szn' }] };
    await draw();
    assert.equal(labels.length, 0);
    pending.clear();
    events.dispatchEvent(new CustomEvent('abs:record', { detail: ['E3-8'] }));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(labels.pop().textContent, 'You took the Ostrich from rhino_szn.');
    answer = { taken: [{ slug: 'ostrich' }] };
    await draw();
    assert.equal(labels.pop().textContent, 'The Ostrich carries your name now.');
    answer.taken.push({ slug: 'leopard' });
    await draw();
    assert.equal(labels.pop().textContent, '2 animals carry your name now.');
    answer = { taken: [] };
    await draw();
    const late = Promise.withResolvers();
    answer = late.promise;
    const done = draw();
    line.isConnected = false;
    late.resolve({ taken: [{ slug: 'ostrich' }] });
    await done;
    assert.equal(labels.length, 0);
    assert.deepEqual(counts, ['held_took', 'held_took', 'held_took']);
    assert.deepEqual(dares, Array(3).fill('ostrich Ostrich 2'), 'the closest win is the dare');
});

// The moment the name lands for everybody who comes through a friend's link.
test('a guest wins a name and makes the account on the spot: the line and the button follow without a reload', live, async () => {
    const source = require('node:fs').readFileSync(require.resolve('../astro/src/scripts/extreme-diff-finish.js'), 'utf8');
    const node = () => ({ style: {}, dataset: {}, kids: [], text: '', removeAttribute() {}, setAttribute() {}, append(...kids) { this.kids.push(...kids); },
        set textContent(said) { this.text = said; this.kids = []; }, get textContent() { return this.text + this.kids.map(kid => kid.textContent ?? kid).join(''); }, remove() { this.gone = true; } });
    for (const practice of [true, false]) for (const won of [true, false]) {
        const events = Object.assign(new EventTarget(), { createElement: node });
        const window = {}, shown = [], counts = [], dares = [], asked = [];
        const game = { practice, day: 8, picks: ['leopard', 'ostrich'], results: [{ hp: 9 }, { hp: 2 }] };
        const animals = new Map([['ostrich', { n: 'Ostrich' }], ['leopard', { n: 'Leopard' }]]);
        const line = { isConnected: true, textContent: '', closest: () => true, cloneNode: node, before: one => shown.push(one) };
        const pending = new Set([practice ? 'E3-8' : 'D8']);
        let answer = { targets: { ostrich: 2, leopard: 1 } };
        const stop = new AbortController();
        const show = require('node:vm').runInNewContext(source.slice(source.indexOf('async function showHeld('), source.indexOf('export function showKeeps(')) + '\nshowHeld', {
            window, document: events, location: { pathname: '/extreme-diff' }, dayNumber: () => 3, pendingKeys: () => pending, scoreVisitor: Promise.resolve(null),
            say: require('../astro/src/lib/tongue.mjs').say, held: async params => { asked.push(Object.keys(params).join()); return answer; }, matchMedia: () => ({ matches: false }),
            countHeld: name => counts.push(name), offerTaking: (_, game, one) => dares.push(one.slug)
        });
        const settle = () => new Promise(resolve => setImmediate(resolve));
        const save = keys => events.dispatchEvent(new CustomEvent('abs:record', { detail: keys }));
        await show(() => null, game, animals, ['silver', 'silver'], 3, line, stop.signal);
        assert.equal(shown[0].textContent, 'The Ostrich can carry your name. Make a free account');
        window.ABS_USER = one;
        answer = practice ? { taken: won ? [{ slug: 'ostrich' }] : [] } : { targets: won ? { ostrich: 2 } : { ostrich: 1, leopard: 1 } };
        save(['E3-9']);
        await settle();
        assert.match(shown[0].textContent, /Make a free account/, 'another round was saved');
        pending.clear();
        save([practice ? 'E3-8' : 'D8']);
        await settle();
        assert.equal(shown.length, 1, 'the same line');
        if (won) assert.equal(shown[0].textContent, practice ? 'The Ostrich carries your name now.' : 'If nobody else gets this close today, the Ostrich carries your name tomorrow.');
        else assert.equal(shown[0].gone, true, 'somebody was closer meanwhile');
        assert.deepEqual(dares, practice && won ? ['ostrich'] : []);
        assert.deepEqual(counts, practice && won ? ['held_guest', 'held_took'] : ['held_guest']);
        assert.deepEqual(asked, practice ? ['targets', 'extra,day'] : ['targets', 'targets']);
        stop.abort();
    }
});

test('a dare goes out without any name of a player and only counts once it is out', live, async () => {
    const source = require('node:fs').readFileSync(require.resolve('../astro/src/scripts/held.js'), 'utf8').replaceAll('import.meta.env.PUBLIC_ABS_VIP', "''")
        .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const words = 'i hold the Ostrich on animal battle stats with 2 HP left. take it from me', url = 'https://animalbattlestats.com/take/ostrich';
    async function send({ touch = true, share, copy }) {
        const counts = [];
        const dare = require('node:vm').runInNewContext(source + '\ncountHeld = name => counts.push(name); dare', { counts, measure() {}, matchMedia: () => ({ matches: touch }),
            window: { ABS_USER: { username: 'noodle' } }, say: require('../astro/src/lib/tongue.mjs').say, navigator: { share, clipboard: { writeText: copy } } });
        const out = await dare({ slug: 'ostrich', animal: 'Ostrich', hp: 2 });
        assert.equal(out.words, words + '\n' + url);
        return [out.how, ...counts];
    }
    const sent = [], fail = name => async () => { throw Object.assign(new Error(name), { name }); };
    const keep = async what => { sent.push(what); };
    assert.deepEqual(await send({ share: keep, copy: keep }), ['native', 'take_dare']);
    assert.equal(JSON.stringify(sent.pop()), JSON.stringify({ text: words, url }));
    assert.deepEqual(await send({ share: fail('AbortError'), copy: keep }), ['stopped']);
    assert.equal(sent.length, 0);
    assert.deepEqual(await send({ share: fail('NotAllowedError'), copy: keep }), ['copy', 'take_dare']);
    assert.deepEqual(await send({ touch: false, share: keep, copy: keep }), ['copy', 'take_dare']);
    assert.deepEqual(sent, [words + '\n' + url, words + '\n' + url]);
    assert.deepEqual(await send({ touch: false, copy: fail('NotAllowedError') }), [undefined]);
});

test('the score screen: the dare on the button, the same seven fights below it, and back again', live, async () => {
    const source = require('node:fs').readFileSync(require.resolve('../astro/src/scripts/extreme-diff-finish.js'), 'utf8').replace(/\r/g, '');
    const part = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
    const label = {}, own = {}, status = {}, field = { select() {} }, copied = [];
    let same = null, out = { how: 'copy', words: 'dare' };
    const button = { lastElementChild: label, after: one => { same = one; one.remove = () => { same = null; }; } };
    const $ = name => ({ '[data-share]': button, '.xd-own': own, '[data-same]': same, '[data-status]': status, '[data-copy]': field })[name];
    const { offerTaking, share } = require('node:vm').runInNewContext(part('function offerTaking(', 'let heldRequest;') + source.slice(source.indexOf('export async function share(')).replace('export ', '')
        + '\n({ offerTaking, share })', { TAKE: true, document: { createElement: () => ({ dataset: {} }) }, say: require('../astro/src/lib/tongue.mjs').say, matchMedia: () => ({ matches: false }),
        navigator: { clipboard: { writeText: async words => { copied.push(words); } } }, measure() {}, shareText: () => ({ words: 'score', url: 'link' }), dare: async one => { copied.push(one.slug); return out; } });
    const game = {};
    offerTaking($, game, { slug: 'ostrich', animal: 'Ostrich', hp: 2 });
    assert.deepEqual([label.textContent, own.hidden, same.textContent], ['Dare a friend to take it', true, 'Or send them the same 7 fights']);
    await share(game, null, null, { matches: false }, $);
    assert.equal(status.textContent, 'Copied. Paste it to a friend.');
    await same.onclick();
    assert.equal(status.textContent, 'Copied. Paste it to a friend. Your picks stay secret.');
    assert.deepEqual(copied, ['ostrich', 'score\nlink']);
    status.textContent = '';
    out = { how: 'stopped', words: 'dare' };
    await share(game, null, null, { matches: false }, $);
    assert.equal(status.textContent, '');
    out = { words: 'dare' };
    await share(game, null, null, { matches: false }, $);
    assert.deepEqual([status.textContent, field.value, field.hidden], ['Copy it below.', 'dare', false]);
    offerTaking($, game, null);
    assert.deepEqual([label.textContent, own.hidden, same, game.dare], ['Challenge a friend', false, null, null]);
});
