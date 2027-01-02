const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../astro/src/scripts/rare-card.js'), 'utf8');

function lookup(t, fetch) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const script = source.replace(/^import .*$/gm, '').replace(/^export /gm, '');
    return vm.runInNewContext(script + '\nnamesIn("ja/names")', { fetch, AbortController, setTimeout, clearTimeout });
}

for (const stage of ['connection', 'body']) {
    test('a stalled ' + stage + ' releases the shared lookup for one caller retry', async t => {
        const signals = [];
        const book = { names: ['ok'] };
        const names = lookup(t, async (_, { signal } = {}) => {
            signals.push(signal);
            const pending = new Promise(() => {}); // deliberately ignores abort
            if (signals.length > 1) return { ok: true, json: () => book };
            return stage === 'connection' ? pending : { ok: true, json: () => pending };
        });
        const first = names('k-ko');
        assert.equal(names('k-ko'), first);
        await new Promise(setImmediate);
        t.mock.timers.tick(4000);
        await assert.rejects(first, /timed out/);
        assert.equal(signals.length, 1);
        assert.ok(signals[0].aborted);
        assert.equal(await names('k-ko'), book);
        t.mock.timers.tick(4000);
        assert.equal(await names('k-ko'), book);
        assert.equal(signals.length, 2);
        assert.equal(signals[1].aborted, false);
    });
}

test('a missing prefix stays cached as an empty book', async t => {
    let calls = 0;
    const names = lookup(t, async () => { calls++; return { status: 404 }; });
    const empty = await names('xx');
    assert.equal(JSON.stringify(empty), '{"animals":[],"names":[]}');
    t.mock.timers.tick(4000);
    assert.equal(await names('xx'), empty);
    assert.equal(calls, 1);
});
