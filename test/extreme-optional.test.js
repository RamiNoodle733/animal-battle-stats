'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function section(file, from, until) {
    const js = readFileSync(require.resolve('../astro/src/scripts/' + file + '.js'), 'utf8');
    const start = js.indexOf(from), end = until ? js.indexOf(until, start) : js.length;
    assert.ok(start >= 0 && end > start);
    return js.slice(start, end).replaceAll('export ', '');
}

const flush = () => new Promise(resolve => setImmediate(resolve));
const duck = { s: 'duck', n: 'Duck' };
const roster = [{ s: 'gorilla', n: 'Gorilla', r: 1 }, { s: 'duck-billed-platypus', n: 'Duck-billed Platypus', r: 2 }];
const noop = () => {};

function run(stall) {
    const gate = Promise.withResolvers(), calls = [], sent = [], delays = new Map();
    const box = { addEventListener: noop, setAttribute: noop, removeAttribute: noop };
    const input = { ...box, value: '' }, list = { ...box, children: [{ ...box, id: 'match' }] };
    const env = vm.createContext({
        lookUp: require('../astro/src/lib/animal-names.mjs').lookUp,
        searchAnimals: require('../astro/src/lib/animal-search.mjs').searchAnimals,
        input, list, AbortController, game: { d: 11, picks: [], startedAt: 1 }, today: 11,
        root: { dataset: { phase: 'pick' } }, original: { roster, models: {} }, animals: new Map(),
        say: line => line, tongue: () => 'en', esc: s => s, weighed: false, talk: null, NEVER_OURS: [],
        choose: slug => sent.push(slug), refuse: noop, withMore: d => d >= 11, fightersOf: () => ({ more: {} }),
        setTimeout(fn, ms) { delays.set(fn, ms); return fn; }, clearTimeout: fn => delays.delete(fn),
        later: async () => {
            if (stall === 'module') await gate.promise;
            return { expand: env.expand };
        },
        fetch: async (url, { signal }) => {
            calls.push(signal);
            const first = calls.length === 1;
            // Even a response that ignores cancellation must not win later.
            if (first && stall === 'headers') await gate.promise;
            return { ok: true, json: async () => {
                if (first && stall === 'body') await gate.promise;
                return first && stall ? [{ s: 'late', n: 'Late' }] : [duck];
            } };
        }
    });
    vm.runInContext('let models, expanded, newcomers, readNames, loadingMore, pending, roster = original.roster, search, reviews;\n' +
        section('site', 'const indexes =', '// Equal-area') +
        section('extreme-more', 'export async function expand(', '// For a week') +
        section('extreme-diff', 'function selectAnswers(', 'let game =').replace("import('./extreme-more.js')", 'later()') +
        section('fight-picker', 'export function fightPicker(') +
        'const picker = fightPicker({ input, list, hint: {}, blocked: () => false, choose, picking: () => true });\n' +
        section('extreme-diff', 'function suggest()', 'function preview('), env);
    const answer = value => { input.value = value; env.suggest(); env.submitPick(); env.submitPick(); };
    async function expire() {
        await flush();
        assert.equal(delays.size, 1);
        for (const [fn, ms] of delays) { assert.ok(ms > 1000 && ms <= 3000); fn(); }
        await flush();
    }
    return { answer, expire, env, calls, sent, release: gate.resolve };
}

for (const stage of ['module', 'headers', 'body']) test('known answer survives stalled ' + stage + ', late completion ignored', async () => {
    const game = run(stage);
    assert.equal(game.env.moreAnswers(10), undefined);
    game.env.moreAnswers(11);
    game.answer('Duck');
    game.answer('GORILLA');
    await game.expire();
    assert.deepEqual(game.sent, ['gorilla']);
    game.release();
    await flush();
    assert.equal(game.calls.length, stage === 'module' ? 0 : 1);
    assert.ok(game.calls.every(signal => signal.aborted));
    assert.equal(game.env.animals.has('late'), false);
    assert.deepEqual(game.sent, ['gorilla']);
});

test('fast Duck sends once, an old pending submission cannot enter a new fight', async () => {
    const ready = run();
    ready.answer('duck');
    await flush();
    assert.deepEqual(ready.sent, ['duck']);
    assert.equal(ready.calls.length, 1);
    const stale = run('headers');
    stale.answer('gorilla');
    stale.env.game.picks.push('duck');
    await stale.expire();
    stale.release();
    await flush();
    assert.deepEqual(stale.sent, []);
});

test('no substitute for Duck, retry the unchanged name without a stale response taking over', async () => {
    const game = run('body');
    game.answer('duck');
    await game.expire();
    assert.deepEqual(game.sent, []);
    game.env.submitPick();
    await flush();
    game.release();
    await flush();
    assert.equal(game.calls.length, 2);
    assert.deepEqual(game.sent, ['duck']);
    assert.equal(game.env.animals.has('late'), false);
});
