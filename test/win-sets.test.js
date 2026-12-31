'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { SETS } = require('../astro/src/lib/win-keep.mjs');
const { startAt, setClock, DAY } = require('../lib/game-day.mjs');
const { makeRow, addUp } = require('../lib/extreme-record.mjs');
const { keptFor, saveSets, setMark, goldOpen } = require('../lib/win-sets');
const { collectionState, collectionSummary, cardFor } = require('../lib/collection');
const { showcase } = require('../lib/player-profile');
const { publicPerson, serializeCommunityItem } = require('../lib/community-serializer');
const { canPick, placeOf } = require('../lib/grounds');
const Round = require('../lib/models/ExtremeRound');
const User = require('../lib/models/User');
const now = startAt(12, 0) + 3600000;
const player = { _id: 'test-player', username: 'Collector', level: 1, gameDay: 11, economy: {} };
const bears = SETS[0].animals;
const cats = SETS[1].animals;
function row(picks, day, round = null, hp = 3, mask = 0) {
    const seven = Array.from({ length: 7 }, (_, i) => picks[i] || null);
    return { ...makeRow(day, round, seven, seven.map(() => ({ slug: 'elk' })), seven.map(slug =>
        slug ? { grade: 'extreme', hp, points: 100 } : { grade: 'loss', hp: 0, points: 0 })), z: mask };
}

function mockRounds(t, rows) {
    t.mock.method(Round, 'find', (filter, fields) => {
        assert.equal(filter.u, player._id);
        return { sort() { return this; }, lean: async () => rows.map(one =>
            Object.fromEntries(Object.entries(one).filter(([key]) => fields[key]))) };
    });
}

test('the original source survives a later win and summary, starter, best and tier counts agree', () => {
    const eco = { cards: { leopard: { at: 4, from: 'daily' }, orca: { at: 8, from: 'shop' } } };
    const before = structuredClone(eco);
    const kept = { leopard: [2, 9], 'african-lion': [15, 7], warthog: [1, 10] };
    const view = collectionState(eco, now, kept);
    assert.deepEqual(view.cards.leopard, { ...eco.cards.leopard, hp: 2, rim: 'silver' });
    assert.deepEqual(view.cards.orca, eco.cards.orca);
    assert.equal(view.cards['african-lion'].rim, 'bronze');
    assert.ok(!view.starters.some(card => card.slug === 'african-lion'));
    assert.equal(view.count, 3);
    assert.equal(view.tiers[cardFor('leopard').tier].owned, view.best.filter(card => card.tier === cardFor('leopard').tier).length);
    assert.equal(view.best.find(card => card.slug === 'leopard').rim, 'silver');
    assert.deepEqual(showcase(eco, { kept, now }).collection.best, view.best);
    assert.equal(collectionSummary(eco, { kept }).count, 3);
    assert.deepEqual(eco, before);
});

test('a viewer a day ahead cannot reveal a daily win or improve an older rim, but extras are public', async t => {
    mockRounds(t, [row(['leopard'], 10, null, 9), row(['leopard', 'jaguar'], 11, null, 1),
        row(['cheetah'], 11, 200), row(['cougar'], 11, -2), row(['sun-bear'], 10, 7, 4, 1)]);
    const own = await keptFor(player, true, { now });
    assert.equal(own.leopard[0], 1);
    assert.ok(own.jaguar);
    const shared = await keptFor(player, false, { now });
    assert.deepEqual(shared, { leopard: [9, 10], cheetah: [3, 11] });
    assert.equal(collectionState({}, now, shared).cards.leopard.rim, 'bronze');
    assert.ok((await keptFor({ ...player, gameDay: 12 }, false, { now })).jaguar);
    assert.ok((await keptFor(player, false, { now: now + DAY })).jaguar);
});

test('a viewer whose day is still open sees nothing of it on a player whose midnight has passed', async t => {
    mockRounds(t, [row(['leopard'], 10), row(['jaguar'], 11), row(['cheetah'], 11, 200)]);
    const ahead = { ...player, gameDay: 12 };
    assert.deepEqual(Object.keys(await keptFor(ahead, false, { now })).sort(), ['cheetah', 'jaguar', 'leopard']);
    setClock(() => ({ offset: 300 }));
    t.after(() => setClock(() => undefined));
    assert.deepEqual(Object.keys(await keptFor(ahead, false, { now })).sort(), ['cheetah', 'leopard']);
    assert.ok((await keptFor(ahead, true, { now })).jaguar, 'their own binder has it at once');
});

test('only finished days or accepted extras can append a permanent set, including on read after a save', async t => {
    const saved = [];
    t.mock.method(User, 'updateOne', async (filter, update) => {
        assert.deepEqual(filter, { _id: player._id, 'economy.extreme.days.0': { $exists: true } }, 'never makes a save of its own');
        assert.deepEqual(Object.keys(update), ['$addToSet']);
        saved.push(update.$addToSet['economy.extreme.sets'].$each);
    });
    const four = row(bears.slice(0, 4), 10);
    const last = row(bears.slice(4), 12);
    await saveSets(player, [four, last, row(bears.slice(4), 12, -1)], now);
    await saveSets(player, [row(bears, 9, null, 1, 1)], now);
    assert.deepEqual(saved, []);
    await saveSets(player, [four, last], now + DAY);
    assert.deepEqual(saved, [['bears']]);
    const owner = { ...player, economy: { extreme: { sets: ['bears'] } } };
    await saveSets(owner, [], now);
    await saveSets(owner, [four, last], now + DAY);
    assert.equal(saved.length, 1);
    mockRounds(t, [row(cats.slice(0, 7), 10), row(cats.slice(7), 12, 6)]);
    await saveSets(owner, undefined, now);
    assert.deepEqual(saved, [['bears'], ['big-cats']]);
    // The rounds are saved by then, so a note that fails must not turn the answer into an error.
    t.mock.method(console, 'error', () => {});
    t.mock.method(User, 'updateOne', async () => { throw new Error('busy'); });
    await saveSets(player, [four, last], now + DAY);
    assert.equal(console.error.mock.callCount(), 1);
});

test('the bear or tiger appears once on names and named comments and never on an anonymous post', async t => {
    const { rankedName, playerName } = await import('../astro/src/scripts/player-link.js');
    const original = globalThis.document;
    globalThis.document = { createElement: () => ({ insertAdjacentHTML(_, html) { this.mark = html; } }) };
    t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
    for (const [sets, id, title] of [[['bears'], 'bears', 'All five bears'], [['big-cats', 'bears'], 'big-cats', 'All eight big cats']]) {
        const user = { ...player, economy: { extreme: { sets } } };
        const person = publicPerson(user);
        assert.deepEqual(setMark(user), { set: id });
        const comment = serializeCommunityItem({}, { person });
        assert.equal(comment.set, id);
        assert.ok(!('set' in serializeCommunityItem({ isAnonymous: true }, { person })));
        for (const html of [rankedName(comment, 'Collector'), playerName('Collector', person).mark]) {
            assert.equal(html.match(/set-mark/g)?.length, 1);
            assert.ok(html.includes('set-' + id + '.webp'));
            assert.ok(html.includes('alt="' + title + '" title="' + title + '"'));
            assert.ok(html.includes('width="18" height="18"'));
        }
    }
    assert.equal(rankedName({ set: 'untrusted' }, 'Collector'), 'Collector');
});

test('the device guest keeps only chosen, eligible animals and the closest win wins', async t => {
    const rows = [row(['leopard', 'jaguar'], 5, null, 15, 2), row(['leopard', 'warthog'], 9, 4, 1)];
    const { deviceRecord } = await import('../astro/src/scripts/extreme-record.js');
    const { wonCards } = await import('../astro/src/scripts/win-sets.js');
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => key === 'abs-rounds' ? JSON.stringify(rows) : null } });
    t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
    assert.deepEqual(wonCards(deviceRecord().kept), { leopard: { hp: 1, rim: 'gold' } });
    assert.deepEqual(wonCards({}), {});
});

test('gold is earned, never opened by level or prestige, and can be worn immediately without revealing today', () => {
    const wearer = { ...player, economy: { place: 'gold' } };
    assert.equal(canPick({ ...wearer, prestige: 2 }, 'gold'), false);
    const kept = addUp([row(bears, 12)]).kept;
    assert.ok(goldOpen(wearer, kept));
    assert.deepEqual(setMark(wearer, kept), { set: 'bears' });
    assert.deepEqual(setMark(wearer), {});
    assert.equal(placeOf(wearer, kept), 'gold');
    assert.notEqual(placeOf(wearer), 'gold');
    wearer.economy.extreme = { sets: ['bears'] };
    assert.equal(canPick(wearer, 'gold'), true);
    assert.equal(publicPerson(wearer).place, 'gold');
});

test('badges and both sizes of each arena decode under their byte limits', async () => {
    const sharp = require('sharp');
    const { statSync } = require('node:fs');
    const check = async (name, width, height, limit) => {
        const file = resolve(__dirname, '..', 'images', name + '.webp');
        assert.ok(statSync(file).size < limit, name);
        const { info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
        assert.deepEqual([info.width, info.height], [width, height], name);
    };
    for (const set of SETS) await check('ui/set-' + set.id, 64, 64, 6000);
    for (const arena of ['land', 'water']) {
        await check('games/extreme-diff/gold-' + arena, 1600, 900, 150000);
        await check('games/extreme-diff/gold-' + arena + '-800', 800, 450, 60000);
    }
    await check('grounds/gold-96', 96, 54, 6000);
});

test('both pictures switch together once, survive a resize and stay put on failure or navigation', async t => {
    const { goldArena } = await import('../astro/src/scripts/gold-arena.js');
    const requests = [];
    const screen = { matches: true };
    const old = { Image: globalThis.Image, matchMedia: globalThis.matchMedia };
    t.after(() => {
        for (const [key, value] of Object.entries(old)) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    });
    globalThis.matchMedia = () => screen;
    globalThis.Image = class {
        decode() {
            const task = Promise.withResolvers();
            requests.push({ ...task, src: this.src });
            return task.promise;
        }
    };
    const picture = () => ({
        source: { media: '(max-width: 760px)', srcset: 'old-small' }, img: { src: 'old' },
        querySelector(key) { return this[key]; }
    });
    const stage = () => ({
        land: picture(), water: picture(), isConnected: true, dataset: {},
        querySelector(selector) { return this[selector.slice(4)]; },
        contains() { return this.isConnected; }, hasAttribute() { return 'gold' in this.dataset; }
    });
    const playing = stage();
    const first = goldArena(playing);
    const again = goldArena(playing);
    assert.equal(requests.length, 2);
    assert.ok(requests.every(req => req.src.endsWith('-800.webp')));
    requests[0].resolve();
    await Promise.resolve();
    assert.equal(playing.land.img.src, 'old');
    assert.equal(playing.water.source.srcset, 'old-small');
    screen.matches = false;
    requests[1].resolve();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests.length, 4);
    assert.ok(requests.slice(2).every(req => !req.src.endsWith('-800.webp')));
    requests[2].resolve();
    requests[3].resolve();
    await Promise.all([first, again]);
    await goldArena(playing);
    assert.equal(requests.length, 4);
    assert.equal(playing.dataset.gold, '');
    for (const arena of ['land', 'water']) {
        assert.equal(playing[arena].img.src, '/images/games/extreme-diff/gold-' + arena + '.webp');
        assert.equal(playing[arena].source.srcset, '/images/games/extreme-diff/gold-' + arena + '-800.webp');
    }
    for (const leave of [true, false]) {
        const board = stage();
        const task = goldArena(board);
        board.isConnected = !leave;
        requests.at(-2).resolve();
        if (leave) requests.at(-1).resolve();
        else requests.at(-1).reject(new Error('offline'));
        await task;
        assert.equal(board.land.img.src, 'old');
        assert.equal(board.water.source.srcset, 'old-small');
        assert.ok(!('gold' in board.dataset));
    }
});

test('WIN_KEEP off hides past awards, cards and gold without touching saved data or reading rounds', () => {
    // Run in a fresh module graph so the single switch is changed in memory only.
    execFileSync(process.execPath, ['-e', `
        const { registerHooks } = require('node:module');
        const assert = require('node:assert/strict');
        registerHooks({ load(url, context, next) {
            const loaded = next(url, context);
            if (url.endsWith('/win-keep.mjs')) loaded.source = String(loaded.source).replace('WIN_KEEP = true', 'WIN_KEEP = false');
            return loaded;
        } });
        const { saveSets, keptFor, setMark } = require('./lib/win-sets');
        const user = { level: 1, economy: { place: 'gold', extreme: { sets: ['bears', 'big-cats'] } } };
        const kept = { leopard: [1, 4] };
        assert.deepEqual(setMark(user), {});
        assert.equal(require('./lib/grounds').canPick(user, 'gold'), false);
        assert.equal(require('./lib/collection').collectionState(user.economy, Date.now(), kept).count, 0);
        assert.equal(require('./astro/src/scripts/player-link.js').rankedName({ set: 'bears' }, 'You'), 'You');
        assert.deepEqual(require('./astro/src/scripts/win-sets.js').wonCards(kept), {});
        Promise.all([saveSets(user), keptFor(user, true)]).then(([, cards]) => assert.deepEqual(cards, {}));
    `], { cwd: resolve(__dirname, '..'), stdio: 'pipe' });
});
