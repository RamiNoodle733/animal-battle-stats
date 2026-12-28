'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { importsOf } = require('../scripts/performance/early-modules');
const sharp = require('sharp');
const { PRIZE, medal } = require('../astro/src/lib/prize.mjs');
const { coinCount, frameBudget, playSequence, sequence } = require('../astro/src/lib/round-end.mjs');

test('the first scripts on every built page exclude prize-coins, including shared chunks and preloads',
    { skip: !fs.existsSync('dist/index.html') }, () => {
        const seen = new Set();
        function check(file) {
            if (seen.has(file)) return;
            seen.add(file);
            const code = fs.readFileSync(path.join('dist/_astro', file), 'utf8');
            assert.doesNotMatch(code, /prize-coins/, file);
            importsOf(code).forEach(check);
        }
        for (const page of fs.readdirSync('dist', { recursive: true })) {
            if (!page.endsWith('.html')) continue;
            const html = fs.readFileSync(path.join('dist', page), 'utf8');
            for (const [, file] of html.matchAll(/<(?:script\b[^>]*\bsrc|link\b(?=[^>]*\brel="modulepreload")[^>]*\bhref)="\/_astro\/([\w.-]+\.js)"/g)) check(file);
        }
        assert.ok(seen.size, 'expected to find Astro entry scripts');
    });

// Replace only the network and the clock, so slow and late replies are deterministic.
function loader(request, reduced = false) {
    const code = fs.readFileSync('astro/src/scripts/load-effects.js', 'utf8')
        .replaceAll('export function', 'function').replace("import('./round-end.js')", 'request()');
    let now = 0;
    const client = runInNewContext(code + '\n({ preparePrizes, roundEnd, burst })', {
        document: { hidden: false }, matchMedia: () => ({ matches: reduced }), request,
        performance: { now: () => now }
    });
    return { ...client, wait: ms => { now += ms; } };
}

const flush = () => new Promise(resolve => setImmediate(resolve));
test('the last fight and the award share a download, and a replay stays still', async () => {
    const events = [];
    const client = loader(async () => {
        events.push('fetch');
        return { warmEnd: full => events.push(full), burst: () => events.push('coins'), roundEnd: () => events.push('end') };
    });
    assert.deepEqual(events, []);
    client.preparePrizes(true);
    await flush();
    client.roundEnd({}, 350, false);
    client.burst();
    const root = { dataset: {}, querySelector: () => ({}) };
    client.roundEnd(root, 350, true);
    assert.equal(root.dataset.prize, 'done');
    assert.deepEqual(events, ['fetch', true, 'end', 'coins']);
});

test('a slow phone still gets its coins when they arrive during the last fight', async () => {
    const events = [];
    let reply;
    const client = loader(() => new Promise(resolve => { reply = resolve; }));
    client.preparePrizes(true);
    client.wait(4000);
    reply({ warmEnd: full => events.push(full), burst: () => events.push('coins'), roundEnd: () => events.push('end') });
    await flush();
    client.roundEnd({}, 350, false);
    client.burst();
    assert.deepEqual(events, [true, 'end', 'coins']);
});

test('offline, too late and reduced motion leave a complete score and never play late', async () => {
    for (const mode of ['offline', 'late', 'reduce']) {
        let reply, requests = 0, effects = 0;
        const client = loader(() => {
            requests++;
            if (mode === 'offline') return Promise.reject(new Error('offline'));
            return new Promise(resolve => { reply = resolve; });
        }, mode === 'reduce');
        client.preparePrizes(true);
        client.burst();
        if (mode === 'late') client.wait(600);
        await flush();
        const total = {}, root = { dataset: {}, querySelector: () => total };
        const ending = client.roundEnd(root, 410, false);
        ending.pay({});
        ending.rows({});
        ending.stop();
        const play = () => effects++;
        reply?.({ warmEnd() {}, burst: play, roundEnd: play });
        await flush();
        assert.equal(requests, mode === 'reduce' ? 0 : 1);
        assert.equal(effects, 0);
        assert.equal(total.textContent, 410);
        assert.equal(root.dataset.prize, 'done');
    }
});

test('seven counts, coins, placement, climb and level fit in five seconds', () => {
    for (const n of [10, 14, 18]) {
        const beats = sequence(n);
        assert.deepEqual(beats.slice(0, 7).map(b => b.at), [92, 184, 276, 368, 460, 552, 644]);
        assert.deepEqual(beats.map(b => b.step), [...Array(7).fill('square'), 'coins', 'place', 'impact', 'rows', 'level', 'done']);
        assert.ok(beats.every((b, i) => !i || b.at > beats[i - 1].at));
        assert.equal(beats.at(-1).at, 5000);
        assert.ok(beats.at(-2).at + 25 * 26 + 420 <= 5000);
    }
});

test('tap at any beat cancels every remaining callback and finishes exactly once', () => {
    const steps = sequence(18);
    for (let i = 0; i <= steps.length; i++) {
        const seen = [], queued = new Map();
        const clock = { setTimeout(fn, at) { queued.set(at, fn); return at; }, clearTimeout(at) { queued.delete(at); } };
        const skip = playSequence(steps, ({ step }) => seen.push(step), false, clock);
        for (const callback of [...queued.values()].slice(0, i)) callback();
        skip();
        skip();
        assert.deepEqual(seen, [...steps.slice(0, Math.min(i, steps.length - 1)).map(b => b.step), 'done']);
        assert.equal(queued.size, 0);
    }
});

test('replay, less motion and a hidden page need no timers', () => {
    const seen = [];
    playSequence(sequence(14), beat => seen.push(beat.step), true, {});
    assert.deepEqual(seen, ['done']);
});

test('the three counts repeat, halving only below 50 frames per second after 300ms', () => {
    assert.deepEqual([1, 2, 3, 4].map(coinCount), [14, 18, 10, 14]);
    for (const n of [10, 14, 18]) {
        assert.equal(frameBudget(n, 8, 299), n);
        assert.equal(frameBudget(n, 15, 300), n);
        assert.equal(frameBudget(n, 14, 300), n / 2);
        assert.equal(frameBudget(n, 16, 340), n / 2);
    }
});

test('all nine prize pictures have a working 96px version and only podium places have medals', async () => {
    assert.deepEqual(Object.keys(PRIZE), ['coin', 'coin-turned', 'coin-side', 'medal-1', 'medal-2', 'medal-3', 'plate', 'level', 'flame']);
    for (const { full, small } of Object.values(PRIZE)) {
        const original = await sharp('.' + full).metadata();
        const preview = await sharp('.' + small).metadata();
        assert.equal(original.format, 'webp');
        assert.equal(preview.format, 'webp');
        assert.equal(Math.max(preview.width, preview.height), 96);
        assert.ok(Math.abs(preview.width / preview.height - original.width / original.height) < .1);
    }
    for (const n of [1, 2, 3]) {
        assert.ok(medal(n).includes(PRIZE['medal-' + n].small));
        assert.match(medal(n), /width="34" height="34" loading="lazy"/);
    }
    assert.equal(medal(4, '4th'), '4th');
});

test('site templates, scripts and styles retire the old prize paths', () => {
    const old = /images\/(?:ui\/(?:icons\/(?:coin|fire)|medal-[123]|level)\.svg|icons\/abs\/coin\.webp)/;
    for (const file of fs.readdirSync('astro/src', { recursive: true })) {
        if (/\.(?:astro|css|[cm]?js|ts)$/.test(file)) assert.doesNotMatch(fs.readFileSync(path.join('astro/src', file), 'utf8'), old, file);
    }
    assert.doesNotMatch(fs.readFileSync('server/player-card.js', 'utf8'), old);
});
