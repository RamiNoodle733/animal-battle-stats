'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const allowance = require('../lib/allowance.mjs');
const device = require('../astro/src/lib/extreme-diff-day.mjs');
const ton = require('../astro/src/lib/one-ton.mjs');
const { land } = require('../scripts/build-one-ton.mjs');
const { say } = require('../astro/src/lib/tongue.mjs');
const roster = Array.from(land, ([s, a]) => ({ s, n: a.name }));
const noop = () => {};
const source = file => fs.readFileSync('astro/src/scripts/' + file + '.js', 'utf8')
    .replace(/^import .+$/gm, '').replace('export function', 'function').replaceAll('import.meta.env.PUBLIC_ABS_VIP', 'flag');

// Run the two clients with the actual device store and rules. Only the page and network are stand-ins.
async function page(hash, flag, account = null, authApi = assert.fail) {
    const events = [];
    const nodes = {};
    const node = selector => nodes[selector] ||= {
        dataset: {}, children: [], classList: { toggle: noop }, style: {},
        querySelector: node, addEventListener: noop, setAttribute: noop, hasAttribute: () => false,
        contains(child) { return child.parentElement === this; },
        insertBefore(child) { child.parentElement = this; },
        append(child) { child.parentElement = this; }
    };
    node('[data-again]').parentElement = node('actions');
    const context = {
        latestDay: require('../lib/game-day.mjs').latestDay,
        ...device, ...allowance, ...ton, ...require('../astro/src/scripts/one-ton-save.js'),
        ...require('../astro/src/lib/guest-level.mjs'), count: String, say, tongue: () => 'en', flag, Date, document: node('document'), location: { hash }, history: { replaceState: noop },
        matchMedia: () => ({ matches: true }), addEventListener: noop, measure: name => events.push(name), COUNTED: new Set(), makeReminder: () => noop,
        loadAnimalIndex: async () => roster, canFight: () => true, toModel: a => land.get(a.s),
        makePicker: () => ({ open: noop, toTop: noop, close: noop, load: noop, touch: () => true }),
        facing: { left: [] }, esc: String, newCode: () => hash === '#more' && !account ? 'fghjk' : 'bcdfg', clearInterval: noop, setInterval: noop,
        authApi, visitor: Promise.resolve(account), scoreVisitor: Promise.resolve(account),
        async joinedHere() {
            const detail = { allowance: { left: 4, used: 1 } };
            context.onReady({ detail });
            return detail;
        }
    };
    context.document.addEventListener = (name, listen) => { if (name === 'abs:ready') context.onReady = listen; };
    context.extraRounds = runInNewContext(source('extra-rounds') + '\nextraRounds', context);
    const client = runInNewContext(source('one-ton') + '\n({ send, extras, more, continueHere, picks: () => run.picks })', context);
    await new Promise(resolve => setImmediate(resolve));
    return { ...client, node, events };
}

function storage(t) {
    const data = new Map();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => data.get(key), setItem: (key, value) => data.set(key, value)
    } });
    t.after(() => {
        if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
        else delete globalThis.localStorage;
    });
}

for (const flag of ['off', 'on']) test('one guest extra across both games in either order, switch ' + flag, async t => {
    storage(t);
    let day = 10;
    t.mock.method(Date, 'now', () => device.dayStart(day));
    const first = await page('', flag);
    assert.ok(!first.events.includes('ton_start'));
    await first.send('african-lion');
    assert.equal(first.events.filter(name => name === 'ton_start').length, 1);
    assert.ok(!(await page('', flag)).events.includes('ton_start'), 'restoring a pick is not a start');
    for (const hash of ['#beat-3-10', '#beat-3-9', '#beat-3-xwzbc']) {
        const friend = await page(hash, flag);
        await friend.send('syrian-hamster');
    }
    assert.equal(device.keptRounds().starts, undefined);
    first.more();
    assert.equal(device.keptRounds().starts, undefined, 'opening One Ton is free');
    const diff = await page('', flag);
    assert.equal((await diff.extras.start(allowance.startId('extra', 4), 'owl')).left, 0);
    await first.send('african-lion');
    assert.equal(first.picks().length, 0);
    assert.equal(first.node('[data-limit]').hidden, false);
    assert.equal(first.node('[data-continue]').href, '/signup?returnTo=%2Fone-ton%23more');
    assert.equal(first.node('[data-limit-login]').href, '/login?returnTo=%2Fone-ton%23more');
    const stopped = await page('#more', flag);
    assert.equal(stopped.node('[data-screen="limit"]').hidden, false);
    await stopped.continueHere();
    assert.equal(stopped.node('[data-screen="limit"]').hidden, true);
    assert.equal(stopped.node('[data-limit]').hidden, true);
    assert.equal(stopped.extras.blocked(), false);
    assert.equal(stopped.node('[data-extra]').hidden, false);
    assert.equal(stopped.picks().length, 0, 'the next run opens before the first animal spends a start');
    day++;
    const next = await page('#run-bcdfg', flag);
    assert.equal(next.extras.draw(false, '/one-ton#more'), '1 left today');
    await next.send('african-lion');
    assert.equal(next.picks().length, 1);
    const shared = device.keptRounds().starts;
    assert.equal(shared.day, day);
    assert.equal(shared.starts.length, 1);
    assert.match(shared.starts[0], /^ton-11-/);
    const other = await page('', flag);
    assert.equal(other.extras.blocked(), true);
    assert.equal((await other.extras.start(allowance.startId('extra', 5), 'owl')).accepted, false);
    assert.equal((await diff.extras.start(allowance.startId('extra', 6), 'owl')).stale, true);
    const friend = await page('#beat-2-zwxwv', flag);
    await friend.send('african-lion');
    assert.equal(friend.picks().length, 1);
    assert.deepEqual(device.keptRounds().starts, shared);
});

test('account starts on the first animal, retries reuse the slot and a reload never spends twice', async t => {
    storage(t);
    t.mock.method(Date, 'now', () => device.dayStart(10));
    const account = { allowance: { left: 5 } };
    const starts = [];
    const api = async (action, { body }) => {
        assert.equal(action, 'allowance');
        starts.push(body.round);
        if (starts.length === 1) return { ok: false };
        return { ok: true, body: { data: { left: 4, accepted: true, position: 1 } } };
    };
    const game = await page('#more', 'on', account, api);
    assert.equal(starts.length, 0);
    await game.send('african-lion');
    assert.equal(game.picks().length, 0);
    await game.send('african-lion');
    assert.equal(game.extras.draw(false, '/one-ton#more'), '4 left today');
    const resumed = await page('#run-bcdfg', 'on', account, api);
    await resumed.send('siberian-tiger');
    assert.equal(resumed.picks().length, 2);
    assert.equal(starts.length, 2);
    assert.equal(starts[0], starts[1]);
    assert.equal(device.keptRounds().starts, undefined);
});

test('an account without a limit fights at once, and the server hears of the round before it pays', async t => {
    storage(t);
    t.mock.method(Date, 'now', () => device.dayStart(10));
    const asked = [];
    let up = false;
    const game = await page('#more', 'off', { allowance: { left: null, used: 2 } }, async (action, { body }) => {
        assert.equal(action, 'allowance');
        asked.push(body.round);
        return up ? { ok: true, body: { data: { left: null, accepted: true, position: 3 } } } : { ok: false, status: 503 };
    });
    await game.send('african-lion');
    assert.equal(game.picks().length, 1, 'a server that is still waking up holds nobody up');
    assert.equal(game.extras.position(), 3);
    await game.extras.told();
    up = true;
    await game.extras.told();
    const calls = asked.length;
    assert.ok(calls > 1, 'a lost start is sent again');
    assert.equal(new Set(asked).size, 1);
    await game.extras.told();
    assert.equal(asked.length, calls, 'and only until it arrived');
    const older = { start: allowance.startId('extra', 4711), picks: [null, 'owl'] };
    await game.extras.told([older]);
    await game.extras.told([older]);
    assert.deepEqual(asked.slice(calls), [older.start], 'a round from an earlier page is told once too');
});

test('the last account start elsewhere closes One Ton, while daily and sent fights remain open', async t => {
    storage(t);
    t.mock.method(Date, 'now', () => device.dayStart(10));
    const account = { allowance: { left: 1 } };
    const game = await page('#more', 'on', account, async () => ({
        ok: true, body: { data: { left: 0, accepted: false } }
    }));
    await game.send('african-lion');
    assert.equal(game.picks().length, 0);
    assert.equal(game.node('[data-limit-guest]').hidden, true);
    assert.equal(game.node('[data-continue]').href, '/vip?back=%2Fone-ton%23more');
    for (const hash of ['', '#beat-4-9', '#beat-1-bcdfg']) {
        const free = await page(hash, 'on', account);
        await free.send('syrian-hamster');
        assert.equal(free.picks().length, 1);
    }
    const off = await page('', 'off', account);
    assert.equal(off.extras.blocked(), false);
    assert.equal(off.extras.draw(false, '/one-ton#more'), '');
    assert.equal(off.node('[data-limit]').hidden, true);
});
