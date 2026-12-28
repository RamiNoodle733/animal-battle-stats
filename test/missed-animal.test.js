'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { registerHooks } = require('node:module');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../astro/src/scripts/missed-animal.js'), 'utf8')
    .replace(/^import .*$/m, '').replace(/^export /gm, '');

function device(localStorage = new Map()) {
    const sent = [];
    const page = (live = true) => runInNewContext(source + '\ncountMiss', {
        live, Date,
        localStorage: { getItem: key => localStorage.get(key) ?? null, setItem: (key, value) => localStorage.set(key, value) },
        navigator: { sendBeacon: (path, body) => sent.push([path, body]) }
    });
    return { page, sent, localStorage };
}

test('only live pages count, once per animal across pages, up to 20 each local day', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 28, 12) });
    const { page, sent, localStorage } = device();
    page(false)('cattle');
    const count = page();
    count('a'.repeat(51));
    count('duck hawk');
    assert.equal(localStorage.size, 0);
    assert.deepEqual(sent, []);
    count('cattle');
    count('cattle');
    const next = page();
    next('cattle');
    assert.deepEqual(sent, [['/api/tally', 'miss_cattle']]);
    const names = require('../data/rare/names/a.json').animals.slice(0, 25);
    const { keyOf } = require('../astro/src/lib/rare.mjs');
    for (const [name] of names) next(keyOf(name));
    count('duck');
    assert.equal(sent.length, 20);
    assert.equal(JSON.parse(localStorage.get('abs-missed')).names.length, 20);
    t.mock.timers.tick(86400000);
    next('cattle');
    page()('cattle');
    assert.equal(sent.length, 21);
    assert.deepEqual(JSON.parse(localStorage.get('abs-missed')).names, ['cattle']);
});

test('a page remembers names when storage is blocked or read only', () => {
    const blocked = () => { throw new Error('Blocked'); };
    for (const get of [blocked, () => null]) {
        const { sent, page } = device({ get, set: blocked });
        const count = page();
        count('duck');
        count('duck');
        count('chicken');
        count('duck');
        assert.deepEqual(sent, [['/api/tally', 'miss_duck'], ['/api/tally', 'miss_chicken']]);
    }
});

test('only the latest unchanged search counts after 1.5 seconds, using the book key', async t => {
    const { notHere } = require('../astro/src/scripts/real-animal.js');
    const stub = 'data:text/javascript,export const sent = []; export function countMiss(key) { sent.push(key); }';
    const { sent } = await import(stub);
    const hooks = registerHooks({
        resolve(name, context, next) {
            return name === './missed-animal.js' ? { url: stub, shortCircuit: true } : next(name, context);
        }
    });
    t.after(() => hooks.deregister());
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let release;
    const slow = new Promise(resolve => { release = resolve; });
    t.mock.method(globalThis, 'fetch', async url => {
        if (url === '/data/rare/names/ro.json') await slow;
        if (url === '/data/rare/roster.json') return Response.json({});
        return new Response(readFileSync(join(__dirname, '..', url)));
    });
    const advance = async ms => {
        t.mock.timers.tick(ms);
        await new Promise(resolve => setImmediate(resolve));
    };
    await notHere('cow', []);
    await advance(1500);
    let same = true;
    await notHere('cow', [], () => same);
    same = false;
    await advance(1500);
    assert.deepEqual(sent, []);
    await notHere('duck', [], () => true);
    await advance(1000);
    await notHere('cow', [], () => true);
    await advance(1499);
    assert.deepEqual(sent, []);
    await advance(1);
    assert.deepEqual(sent, ['cattle']);
    const earlier = notHere('rooster', [], () => true);
    await notHere('duck', [], () => true);
    release();
    await earlier;
    await advance(1500);
    assert.deepEqual(sent, ['cattle', 'duck']);
});
