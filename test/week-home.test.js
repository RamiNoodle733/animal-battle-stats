'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FIRST, WEEK, weekOf } = require('../astro/src/lib/week.mjs');
const { startWeekHome } = require('../astro/src/scripts/watch-week.js');
const { homePlace, weekLink, showWeekLink } = require('../astro/src/scripts/week-home.js');
const { PENDING, PICK } = require('../astro/src/lib/guest-level.mjs');

const built = path.join(__dirname, '..', 'dist', 'index.html');
test('the built page keeps eight crawlable animal links after More to do and both week slots', { skip: !fs.existsSync(built) && 'dist/ not built' }, () => {
    const html = fs.readFileSync(built, 'utf8');
    const daily = html.indexOf('data-daily-game');
    const mine = html.indexOf('data-week-mine');
    const strip = html.indexOf('data-week-strip');
    const more = html.indexOf('More to do with animals');
    assert.ok(daily > 0 && daily < mine && mine < strip && strip < more);
    assert.doesNotMatch(html, /Just researched|class="ticker/);
    assert.match(html.slice(strip), /^data-week-strip[^>]*>\s*<a href="\/community#players"/);
    const fresh = html.slice(more).match(/New animals: ([\s\S]*?)<\/p>/)?.[1];
    assert.ok(fresh);
    assert.equal(new Set([...fresh.matchAll(/href="(\/stats\/[^"]+)"/g)].map(m => m[1])).size, 8);
    assert.doesNotMatch(fresh, /<b[ >]/);
});

const row = (rank, username, rankedXp) => ({ rank, username, rankedXp });
const leaders = [row(1, 'A<em>', 1240), row(2, 'B', 1000), row(3, 'C', 1000)];
const board = (rows) => ({ week: { began: true, n: weekOf(Date.now()) }, players: rows.length, rows, place: null, xp: 0 });
function ranked(rank, xp, rows) {
    const next = rows.find(r => r.rank === rank - 1);
    const own = { ...row(rank, null, xp), you: true };
    return { ...board([...rows, own]), place: rank, xp, next, missing: next && next.rankedXp - xp + 1 };
}

// The home link only needs text nodes, elements and visibility events.
class Element extends EventTarget {
    children = [];
    constructor(tag) { super(); this.tag = tag; }
    append(...parts) { this.children.push(...parts); }
    replaceChildren(...parts) { this.children = parts; }
    get textContent() { return this.children.map(part => part.textContent ?? part).join(''); }
    set textContent(value) { this.replaceChildren(value); }
    set innerHTML(_) { assert.fail('Home names must be text'); }
}

function page(t, now = FIRST) {
    const store = new Map();
    const mine = new Element('div'), strip = new Element('div');
    const observers = [], calls = [], events = [];
    const state = { now, mine, strip, observers, calls, events };
    t.mock.method(Date, 'now', () => state.now);
    class Observer {
        constructor(callback, options) { Object.assign(this, { callback, options }); observers.push(this); }
        observe(target) { this.target = target; }
        disconnect() { this.target = null; }
        show(ratio) { if (this.target) return this.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]); }
    }
    const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
    const document = Object.assign(new EventTarget(), {
        readyState: 'complete', createElement: tag => new Element(tag),
        querySelector: selector => selector === '[data-week-mine]' ? mine : strip
    });
    const window = Object.assign(new EventTarget(), { IntersectionObserver: Observer });
    const fetch = async (url, options) => {
        calls.push(url);
        if (state.offline) throw Error('offline');
        if (state.timeout) return new Promise((_, reject) => options.signal.addEventListener('abort', reject));
        return { ok: true, json: async () => ({ success: true, data: state.data ?? board(leaders) }) };
    };
    for (const [name, item] of Object.entries({ document, window, IntersectionObserver: Observer, fetch, localStorage: storage, sessionStorage: storage })) {
        const original = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { configurable: true, value: item });
        t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
    }
    t.mock.timers.enable({ apis: ['setTimeout'] });
    state.start = (user = null, saved) => startWeekHome(user, saved, name => events.push(name));
    return state;
}

test('a stranger gets up to three medals, names and scores, or the new-week line', t => {
    page(t);
    for (const n of [4, 3, 2, 1, 0]) {
        const link = weekLink(board([...leaders, row(4, 'D', 20)].slice(0, n)));
        assert.equal(link.href, '/community#players');
        if (!n) assert.equal(link.textContent, 'New week, everybody is at 0. Nobody is first yet.');
        else {
            const [label, names] = link.children;
            assert.equal(label.textContent, 'This week');
            for (const [i, pair] of names.children.entries()) {
                assert.equal(pair.children[0].alt, String(i + 1));
                assert.equal(pair.children[1].tag, 'b');
                assert.equal(pair.children.at(-1).tag, 'strong');
            }
            assert.deepEqual(names.children.map(child => child.textContent), ['A<em> 1,240 XP', 'B 1,000 XP', 'C 1,000 XP'].slice(0, n));
        }
    }
});

test('the weekly action sits beside the link even in a new week and only play adds a play tap', async t => {
    const p = page(t);
    for (const rows of [leaders, []]) {
        const stop = showWeekLink(p.strip, board(rows), false, name => p.events.push(name));
        const [box, play, all] = p.strip.children;
        assert.deepEqual(p.strip.children.map(child => child.tag), ['a', 'a', 'a']);
        assert.equal(box.href, '/community#players');
        assert.equal(play.href, '/extreme-diff#play');
        assert.equal(play.className, 'btn btn-gold btn-sm week-play');
        assert.equal(play.textContent, 'Play today’s 7 fights');
        assert.equal(all.href, '/community#players');
        assert.equal(all.className, 'btn btn-gold btn-sm week-all');
        assert.equal(all.textContent, 'See everybody');
        for (const button of [box, play, all]) button.dispatchEvent(new Event('click'));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(p.events.splice(0), ['week_home_tap', 'week_home_tap', 'week_home_play', 'week_home_tap']);
        stop();
    }
    showWeekLink(p.mine, ranked(1, 100, []), true, name => p.events.push(name));
    assert.equal(p.mine.children.length, 1);
});

test('the signed-in place uses the server order and the one extra XP that breaks a tie', t => {
    page(t);
    for (const [place, words] of [
        [ranked(1, 1240, leaders.slice(1)), 'You’re 1st this week, 240 XP ahead of B.'],
        [ranked(1, 1000, [leaders[1]]), 'You’re 1st this week, 0 XP ahead of B.'],
        [ranked(1, 50, []), 'You’re 1st this week.'],
        [ranked(2, 1000, [leaders[0], leaders[2]]), 'You’re 2nd this week. 241 XP more and you pass A<em>.'],
        [ranked(3, 1000, leaders.slice(0, 2)), 'You’re 3rd this week. 1 XP more and you pass B.'],
        [ranked(4, 881, leaders.slice(1)), 'You’re 4th this week. 120 XP more and you pass C.']
    ]) {
        const link = weekLink(place, true);
        assert.equal(link.href, '/community#players');
        assert.equal(link.textContent, words);
        // A guest isn't in the table yet, so it never says they are.
        assert.equal(weekLink(place, false).textContent, words.replace('You’re', 'You’d be'));
    }
});

test('no request until load and proximity, no view until actually visible, taps still count', async t => {
    const p = page(t);
    document.readyState = 'loading';
    const ready = p.start();
    assert.equal(p.observers.length, 0);
    window.dispatchEvent(new Event('load'));
    await ready;
    const [near] = p.observers;
    assert.equal(near.target, p.strip);
    near.show(0);
    assert.equal(p.calls.length, 0);
    await near.show(1);
    near.show(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.calls.length, 1);
    assert.equal(p.mine.children.length, 0);
    const [link] = p.strip.children;
    const seen = p.observers[1];
    assert.equal(seen.target, p.strip);
    seen.show(0.1);
    document.hidden = true;
    seen.show(1);
    assert.deepEqual(p.events, []);
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    seen.show(1);
    link.dispatchEvent(new Event('click'));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(p.events, ['week_home_seen', 'week_home_tap']);
});

test('device picks go into the guest place and only the top link appears', async t => {
    const p = page(t);
    localStorage.setItem(PENDING, JSON.stringify([{ kind: 'fight', at: FIRST }]));
    p.data = ranked(1, PICK.xp, []);
    await p.start();
    assert.equal(p.calls.length, 1);
    assert.match(p.calls[0], new RegExp('&xp=' + PICK.xp + '$'));
    assert.equal(p.mine.textContent, 'You’d be 1st this week.');
    assert.equal(p.strip.children.length, 0);
});

test('an account waits for saves, never borrows device XP, and clears stale place at rollover', async t => {
    const p = page(t, FIRST + WEEK - 1);
    localStorage.setItem(PENDING, JSON.stringify([{ kind: 'fight', at: p.now }]));
    p.data = ranked(2, 1000, [leaders[0]]);
    const saved = Promise.withResolvers();
    const ready = p.start({ id: 'a' }, saved.promise);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.calls.length, 0);
    saved.resolve();
    await ready;
    assert.doesNotMatch(p.calls[0], /xp=/);
    assert.match(p.mine.textContent, /2nd/);
    p.now++;
    p.data = board([]);
    t.mock.timers.tick(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.mine.textContent, '');
    assert.equal(p.strip.children[0].href, '/community#players');
    assert.equal(p.strip.children[1].href, '/extreme-diff#play');
    assert.equal(p.calls.length, 2);
});

test('the link the page came with stays until there is something better to say', async t => {
    const p = page(t);
    const usual = new Element('a');
    p.strip.append(usual);
    p.offline = true;
    await p.start({ id: 'a' });
    assert.deepEqual(p.strip.children, [usual]);
    p.offline = false;
    p.data = ranked(2, 1000, [leaders[0]]);
    p.now += WEEK;
    document.dispatchEvent(new Event('visibilitychange'));
    p.data.week.n = weekOf(p.now);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(p.mine.textContent, /2nd/);
    assert.deepEqual(p.strip.children, [usual]);
});

test('a tab caches only one minute for the same player, XP and week', async t => {
    const p = page(t, FIRST - 1);
    assert.equal(await homePlace(null, 0), null);
    assert.equal(p.calls.length, 0);
    p.now = FIRST;
    const first = await homePlace(null, 0);
    p.now += 59999;
    assert.deepEqual(await homePlace(null, 0), first);
    assert.equal(p.calls.length, 1);
    p.now++;
    await homePlace(null, 0);
    await homePlace(null, 10);
    await homePlace({ id: 'a' }, 0);
    await homePlace({ id: 'b' }, 0);
    assert.equal(p.calls.length, 5);
});

test('before launch, offline, stale responses and timeouts leave both slots empty', async t => {
    const p = page(t, FIRST - 1);
    p.offline = true;
    await p.start({ id: 'a' });
    assert.equal(p.calls.length, 0);
    p.now++;
    t.mock.timers.tick(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.calls.length, 1);
    assert.equal(p.mine.textContent + p.strip.textContent, '');
    p.offline = false;
    p.data = board(leaders);
    p.now += WEEK;
    assert.equal(await homePlace(null, 0), null);
    p.timeout = true;
    const wait = homePlace(null, 0);
    t.mock.timers.tick(6000);
    assert.equal(await wait, null);
});
