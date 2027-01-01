'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { dayNumber } = require('../lib/game-day.mjs');

const root = path.join(__dirname, '..');
const live = { skip: !(HELD && TAKE) };
const source = name => fs.readFileSync(path.join(root, 'astro/src/scripts', name), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');

const built = path.join(root, 'dist', 'index.html');
test('the built page keeps eight crawlable animal links after More to do, and a place for the animal to take that says nothing', { skip: !fs.existsSync(built) && 'dist/ not built' }, () => {
    const html = fs.readFileSync(built, 'utf8');
    const daily = html.indexOf('data-daily-game');
    const more = html.indexOf('More to do with animals');
    const [place, list] = html.match(/<div class="take-way"[^>]* data-home-take="([^"]*)"[^>]*><\/div>/) || [];
    assert.equal(Boolean(place), HELD && TAKE);
    if (place) {
        const at = html.indexOf(place);
        assert.ok(daily > 0 && daily < at && at < html.indexOf('data-roblox-place="home"') && at < more);
        assert.match(place, / data-nosnippet/);
        assert.match(place, / hidden/);
        assert.ok(list.split(' ').length >= 10);
    }
    assert.doesNotMatch(html, /Just researched|class="ticker/);
    assert.doesNotMatch(html, /data-week-|leading this week|Nobody holds|#take-/);
    const fresh = html.slice(more).match(/New animals: ([\s\S]*?)<\/p>/)?.[1];
    assert.ok(fresh);
    assert.equal(new Set([...fresh.matchAll(/href="(\/stats\/[^"]+)"/g)].map(m => m[1])).size, 8);
    assert.doesNotMatch(fresh, /<b[ >]/);
});

test('every animal on the list can be won on the days it is offered, and has its turn', live, async () => {
    const hook = require('node:module').registerHooks({ load(url, ctx, next) {
        return url.endsWith('.json') ? { format: 'json', shortCircuit: true, source: fs.readFileSync(new URL(url)) } : next(url, ctx);
    } });
    const { offers, famous } = await import('../astro/src/lib/barely.js').finally(() => hook.deregister());
    const { roundFor } = require('../astro/src/lib/take-it.mjs');
    const pools = require('../data/extreme-diff-fighters.json');
    const roster = await (await import('../astro/src/pages/data/animals-lite.json.js')).GET().json();
    const models = require('../lib/extreme-replay.mjs').fightersOf(roster);
    const engine = require('../js/battle-engine');
    const inTurn = runInNewContext(source('home-take.js') + '\ninTurn');
    const list = offers();
    const slugs = famous().map(({ s }) => s);
    assert.deepEqual(list.split(' ').map(item => item.split('.')[0]), slugs);
    const today = dayNumber(Date.now());
    const first = new Set();
    for (let day = today; day < today + 40; day++) {
        const offered = [...inTurn(list, day)];
        assert.equal(new Set(offered).size, offered.length);
        assert.notEqual(offered[0], inTurn(list, day + 1)[0], 'another animal on another day');
        if (day < today + slugs.length) first.add(list.split(' ')[day * 7 % slugs.length].split('.')[0]);
        for (const slug of slugs) {
            const close = roundFor({ engine, models, pools, slug, most: 15, today: day });
            assert.equal(Boolean(close), offered.includes(slug), slug + ' on day ' + day);
        }
    }
    assert.equal(first.size, slugs.length);
});

// Only text nodes, elements and events: a name is never HTML.
class Element extends EventTarget {
    children = [];
    hidden = false;
    constructor(tag) { super(); this.tag = tag; }
    append(...parts) { this.children.push(...parts); }
    replaceChildren(...parts) { this.children = parts; }
    get firstElementChild() { return this.children.find(part => part.tag) || null; }
    find(tag) { return this.tag === tag ? this : this.children.map(part => part.find?.(tag)).find(Boolean); }
    get textContent() { return this.children.map(part => part.textContent ?? part).join(''); }
    set innerHTML(_) { assert.fail('Names must be text'); }
}

const NOW = Date.UTC(2027, 0, 7, 15);
const LIST = 'african-lion gorilla.16 ostrich';
const ANIMALS = [['african-lion', 'African Lion'], ['gorilla', 'Gorilla'], ['ostrich', 'Ostrich']].map(([s, n]) => ({ s, n, i: '/' + s + '.webp' }));
const LONG = 'W'.repeat(20);

// The server's answers stand in state.free, lost, targets and holder; null is no answer.
function page(t, { user = null, xp = 40, now = NOW, slot = new Element('div') } = {}) {
    const store = new Map(), timers = new Map();
    slot.dataset = { homeTake: LIST };
    const state = { now, slot, xp, user, asked: [], counted: [], observers: [], timers, taken: [], lost: null, targets: null, holder: null, store };
    const document = Object.assign(new EventTarget(), { readyState: 'complete', hidden: false, querySelector: () => state.slot, createElement: tag => new Element(tag) });
    class Observer {
        constructor(look, { threshold }) { Object.assign(this, { look, threshold }); state.observers.push(this); }
        observe(target) { this.target = target; }
        disconnect() { this.target = null; }
        show(intersectionRatio) { if (this.target) this.look([{ intersectionRatio }]); }
    }
    const window = Object.assign(new EventTarget(), { IntersectionObserver: Observer });
    const context = {
        document, window, IntersectionObserver: Observer, AbortController, countHeld: name => state.counted.push(name),
        dayNumber: () => state.day ?? 17, guestLevel: () => ({ xp: state.xp }),
        Date: { now: () => state.now },
        sessionStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
        setTimeout: (run, ms, ...args) => { const id = {}; timers.set(id, [ms, () => run(...args)]); return id; },
        clearTimeout: id => timers.delete(id),
        held: async (params, signal) => {
            state.asked.push(Object.keys(params)[0] || 'list');
            if (state.stuck) await new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('late'))));
            if (state.offline) throw Error('offline');
            if ('lost' in params) return { month: '2027-01', lost: state.lost };
            if ('targets' in params) return state.targets && { month: '2027-01', targets: state.targets };
            if ('animal' in params) return { month: '2027-01', holder: state.holder };
            return state.taken && { month: '2027-01', taken: state.taken };
        }
    };
    const view = runInNewContext(source('home-take.js') + '\n({ offerTake })', context);
    const start = runInNewContext(source('watch-take.js').replace("import('./home-take.js')", 'load()') + '\nstartHomeTake', { ...context, load: async () => view });
    state.start = (saved = Promise.resolve()) => start(Promise.resolve(state.user), saved, async () => ANIMALS);
    state.late = () => { for (const [, run] of [...timers.values()]) run(); };
    state.text = () => slot.hidden ? null : slot.textContent;
    state.link = () => slot.find('a')?.href;
    return Object.assign(state, { document, window });
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const player = { id: 'a', username: 'noodle', lifetimeXp: 90 };

test('whoever has not played sees nothing, and nothing is asked', async t => {
    for (const given of [{ xp: 0 }, { user: { ...player, lifetimeXp: 0 } }]) {
        const p = page(t, given);
        await p.start();
        assert.deepEqual([p.slot.hidden, p.slot.children.length, p.asked.length], [true, 0, 0]);
    }
    // Nobody answered who this is, or what waited on the device could not be saved.
    const unsure = page(t);
    unsure.window.ABS_UNSURE = true;
    await unsure.start();
    const unsaved = page(t, { user: player });
    await unsaved.start(Promise.reject(Error('offline')));
    for (const p of [unsure, unsaved]) assert.deepEqual([p.slot.hidden, p.asked.length], [true, 0]);
});

test('the switches off: no place, no question', async t => {
    const p = page(t);
    p.slot = null;
    await p.start();
    assert.equal(p.asked.length, 0);
});

test('an animal nobody holds: the first free one of that day, for a guest and for an account', async t => {
    const guest = page(t);
    await guest.start();
    assert.deepEqual(guest.asked, ['list'], 'a guest has lost nothing');
    // Day 17 begins at place 17 * 7 % 3.
    assert.equal(guest.text(), 'Nobody holds the Ostrich yet Win with it at 15 HP or less and it can carry your name Take it');
    assert.equal(guest.link(), '/extreme-diff#take-ostrich');
    assert.equal(guest.slot.find('img').src, '/ostrich.webp');
    const one = page(t, { user: player });
    one.taken = ['ostrich', 'giraffe'];
    await one.start();
    assert.equal(one.text(), 'Nobody holds the African Lion yet Win with it at 15 HP or less and it carries your name Take it');
    const nameless = page(t, { user: { ...player, requiresUsernameChange: true } });
    await nameless.start();
    assert.match(nameless.text(), /it can carry your name/);
    // The gorilla's turn is day 16, when its fight is a secret.
    const other = page(t);
    other.day = 16;
    await other.start();
    assert.equal(other.link(), '/extreme-diff#take-ostrich');
    other.day = 19;
    other.now += 60000;
    await other.start();
    assert.equal(other.link(), '/extreme-diff#take-gorilla');
});

test('an animal they have lost comes first', async t => {
    const p = page(t, { user: player });
    p.lost = { slug: 'gorilla', from: '<i>' + LONG, took: true };
    await p.start();
    assert.equal(p.text(), '<i>' + LONG + ' took your Gorilla Win just as close and it’s yours again Take it back');
    assert.equal(p.slot.find('bdi').textContent, '<i>' + LONG);
    assert.equal(p.link(), '/extreme-diff#take-gorilla');
    p.lost = { slug: 'gorilla', from: 'rhino_szn', took: false };
    p.now += 60000;
    await p.start();
    assert.match(p.text(), /^rhino_szn holds your Gorilla now /);
});

test('with every well-known animal held it is one that is not theirs, at the number that takes it', async t => {
    const p = page(t, { user: player });
    Object.assign(p, { taken: ['african-lion', 'gorilla', 'ostrich'], targets: { ostrich: 0, 'african-lion': 12, gorilla: 3 }, holder: { username: LONG, hp: 12 } });
    await p.start();
    assert.deepEqual(p.asked, ['list', 'lost', 'targets', 'animal']);
    assert.equal(p.text(), LONG + ' holds the African Lion Win with 12 HP or less and take it Take it');
    assert.equal(p.link(), '/extreme-diff#take-african-lion');
    for (const [more, words] of [[{ holder: null }, /^Nobody holds the African Lion yet/], [{ holder: { username: 'noodle', hp: 12, you: true } }, null],
        [{ targets: { ostrich: 0, 'african-lion': 0, gorilla: 0 } }, null], [{ targets: null }, null]]) {
        const other = page(t, { user: player });
        Object.assign(other, { taken: p.taken, targets: p.targets, holder: p.holder }, more);
        await other.start();
        if (words) assert.match(other.text(), words);
        else assert.equal(other.text(), null);
    }
});

test('the place stays open until the answer. None, an empty one or a late one closes it', async t => {
    for (const given of [{ offline: true }, { taken: null }, { taken: [], unknown: true }]) {
        const p = Object.assign(page(t), given);
        if (given.unknown) p.slot.dataset.homeTake = 'dodo';
        await p.start();
        assert.deepEqual([p.slot.hidden, p.slot.children.length], [true, 0]);
    }
    const p = page(t, { user: player });
    p.stuck = true;
    const ready = p.start();
    await settle();
    assert.equal(p.slot.hidden, false, 'nothing below it moves while the server thinks');
    assert.ok([...p.timers.values()].every(([ms]) => ms === 6000));
    p.late();
    await ready;
    assert.deepEqual([p.slot.hidden, p.slot.children.length], [true, 0]);
});

test('seen once at least half in sight, and a tap', async t => {
    const p = page(t);
    await p.start();
    const [seen] = p.observers;
    assert.deepEqual([seen.target, seen.threshold], [p.slot, 0.5]);
    seen.show(0.4);
    p.document.hidden = true;
    seen.show(1);
    assert.deepEqual(p.counted, []);
    p.document.hidden = false;
    p.document.dispatchEvent(new Event('visibilitychange'));
    seen.show(1);
    p.slot.find('a').dispatchEvent(new Event('click'));
    assert.deepEqual(p.counted, ['home_take_seen', 'home_take_tap']);
    const { ONCE, COUNTED } = require('../astro/src/lib/counted.mjs');
    for (const name of p.counted) assert.ok(ONCE.has(name) && COUNTED.has(name));
});

test('a tab keeps the answer for a minute, apart for each account, score and day', async t => {
    const p = page(t);
    await p.start();
    p.now += 59999;
    await p.start();
    assert.equal(p.asked.length, 1);
    p.now++;
    await p.start();
    p.xp = 50;
    await p.start();
    p.day = 18;
    await p.start();
    assert.equal(p.asked.length, 4);
    for (const user of [player, { ...player, id: 'b' }, { ...player, lifetimeXp: 91 }]) {
        p.user = user;
        await p.start();
    }
    assert.equal(p.asked.length, 10);
    const offline = page(t);
    offline.offline = true;
    await offline.start();
    assert.equal(offline.store.size, 0, 'no answer is not kept');
});

test('back from the round it asks again in place, and keeps what stands without a new answer', async t => {
    const p = page(t, { user: player });
    await p.start();
    const back = () => { p.window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); return settle(); };
    assert.match(p.text(), /Ostrich/);
    p.taken = ['ostrich']; // theirs now
    await back();
    assert.match(p.text(), /African Lion/);
    p.offline = true;
    await back();
    assert.match(p.text(), /African Lion/);
    Object.assign(p, { offline: false, taken: ['ostrich', 'african-lion'] });
    p.document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    assert.match(p.text(), /African Lion/, 'not within a minute');
    p.now += 60000;
    p.document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    assert.match(p.text(), /Gorilla/);
    Object.assign(p, { taken: ['ostrich', 'african-lion', 'gorilla'], targets: { ostrich: 0, 'african-lion': 0, gorilla: 0 } });
    await back();
    assert.equal(p.text(), null);
});
