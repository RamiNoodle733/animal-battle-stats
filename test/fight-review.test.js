'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const { NEVER_OURS, dealExtra } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, replayRow } = require('../lib/extreme-replay.mjs');
const { createReview, reviewFocus, reviewReason } = require('../astro/src/lib/fight-review.mjs');
const { say } = require('../astro/src/lib/tongue.mjs');
const { careerFrom } = require('../astro/src/lib/career-review.mjs');

const picks = ['hedgehog', 'greyhound', 'anglerfish', 'orangutan', 'pygmy-hippopotamus', 'bull-shark', 'spectacled-bear'];
let models, review, saved;
const replay = (p, r = 15362, animal) => replayRow({ d: 6, r, p, animal }, models);
test.before(async () => {
    // Load the actual browser roster before a build, omitting only the image sizes.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        models = fightersOf(await require('../astro/src/pages/data/animals-lite.json.js').GET().json());
    } finally {
        hooks.deregister();
    }
    review = createReview(engine, models);
    saved = replay(picks);
});

test('the only Extreme Diff against lobster and the best legal swap of these seven picks', () => {
    const original = structuredClone(saved);
    const before = review.inspect(saved);
    assert.deepEqual([saved.s, saved.x], [499, 2]);
    assert.equal(before[0].perfect, true);
    assert.deepEqual(before[2], {
        pick: 'anglerfish', foe: 'lobster', arena: 'water', grade: 'extreme', hp: 9, points: 91,
        choices: 110, extremeCount: 1, bestPoints: 91, perfect: false, best: true, only: true
    });
    const { after, ...swap } = review.exchange(saved);
    assert.deepEqual(swap, { i: 3, j: 4, gain: 129, score: 628, extremes: 4 });
    const improved = replay(picks.with(3, picks[4]).with(4, picks[3]));
    assert.deepEqual(after, review.inspect(improved));
    assert.equal(review.exchange(improved), null);
    assert.deepEqual(saved, original);
});

test('the invitation matches the replay, including skips and picks we cannot suggest', () => {
    const prompt = row => reviewReason(review.inspect(row), review.exchange(row), say);
    assert.match(prompt(saved), /129 more points/);
    assert.equal(prompt(replay(picks.with(3, picks[4]).with(4, picks[3]))), 'No swap of two picks beats your score.');
    for (const pick of [null, ...NEVER_OURS]) {
        assert.equal(prompt(replay(picks.with(3, pick))), 'Fight 5 had 100 more points in it.');
    }
    const daily = replayRow({ d: 2, r: null, p: ['snowy-owl', 'proboscis-monkey', 'nautilus', 'hyena', 'bonobo', 'hammerhead-shark', 'komodo-dragon'] }, models);
    assert.equal(daily.s, 397);
    assert.equal(prompt(daily), 'Two of your picks could trade places for 136 more points.');
    assert.equal(review.exchange(daily).score, 533);
});

test('a perfect round comes first, then a swap of at least 20, then the first biggest miss', () => {
    const perfect = Array(7).fill({ perfect: true, points: 100, bestPoints: 100, pick: 'a' });
    const swap = { gain: 20 };
    assert.deepEqual(reviewFocus(perfect, swap, say), { line: 'You won all seven fights with 1 HP left.' });
    const fights = perfect.with(0, { pick: 'a', points: 81, bestPoints: 100 })
        .with(2, { pick: 'b', points: 72, bestPoints: 92 })
        .with(6, { pick: 'c', points: 80, bestPoints: 100 });
    assert.deepEqual(reviewFocus(fights, swap, say), { swap, line: 'Two of your picks could trade places for 20 more points.' });
    const line = 'Fight 3 had 20 more points in it.';
    for (const small of [null, { gain: 1 }, { gain: 19 }]) {
        assert.deepEqual(reviewFocus(fights, small, say), { miss: fights[2], line });
        assert.equal(reviewReason(fights, small, say), line);
    }
});

test('small gaps keep the old reasons and one extra point is singular', () => {
    const close = Array(7).fill({ pick: 'a', bestPoints: 100, points: 81 });
    assert.equal(reviewReason(close, { gain: 1 }, say), 'Two of your picks could trade places for 1 more point.');
    assert.equal(reviewReason(close, { gain: 2 }, say), 'Two of your picks could trade places for 2 more points.');
    assert.match(reviewReason(close.with(1, { pick: null, points: 0, bestPoints: 0 }), null, say), /skipped/);
    for (const pick of NEVER_OURS) assert.match(reviewReason(close.with(1, { ...close[1], pick }), null, say), /each pick/);
    assert.equal(say('Fight {n}: {label}, 1 point', { n: 1, label: 'No diff' }), 'Fight 1: No diff, 1 point');
    assert.equal(say('{hp} HP left · 100 − {hp} = 1 pt', { hp: 99 }), '99 HP left · 100 − 99 = 1 pt');
});

test('the line and card agree on a real one-point fight despite a smaller swap', () => {
    const daily = replayRow({ d: 2, r: null, p: ['leopard', 'proboscis-monkey', 'nautilus', 'bonobo', 'hyena', 'hammerhead-shark', 'komodo-dragon'] }, models);
    const fights = review.inspect(daily);
    const swap = review.exchange(daily);
    assert.equal(swap.gain, 7);
    assert.deepEqual([fights[0].points, fights[0].bestPoints], [1, 94]);
    const line = reviewReason(fights, swap, say);
    assert.equal(line, 'Fight 1 had 93 more points in it.');
    assert.deepEqual(reviewFocus(fights, swap, say), { line, miss: fights[0] });
});

test('shared best scores and earlier picks use the legal options at that point', () => {
    const { inspectFight } = review;
    for (const pick of ['serval', 'coyote']) {
        const item = inspectFight(pick, 'bobcat', 'land');
        assert.deepEqual([item.points, item.best, item.only, item.perfect], [97, true, false, false]);
    }
    const remaining = inspectFight('ocelot', 'bobcat', 'land', ['serval', null, 'coyote', 'bobcat', 'anglerfish']);
    assert.deepEqual([remaining.best, remaining.bestPoints, remaining.choices, remaining.extremeCount], [true, 94, models.land.size - 3, 4]);
    const skipped = inspectFight(null, 'bobcat', 'land', ['serval', 'coyote']);
    assert.deepEqual([skipped.points, skipped.bestPoints], [0, 94]);
    const fights = Array(7).fill(remaining).with(2, skipped);
    assert.deepEqual(reviewFocus(fights, null, say), { miss: skipped, line: 'Fight 3 had 94 more points in it.' });
    // The remaining 1 HP option counts, even though it cannot appear in suggestions.
    const hidden = inspectFight('sun-bear', 'chimpanzee', 'land', ['brown-hyena', 'python', 'reticulated-python', 'tibetan-mastiff']);
    assert.deepEqual([hidden.extremeCount, hidden.only, hidden.bestPoints, hidden.best], [2, false, 100, false]);
});

test('a loss on 1 HP, a draw and a timeout never earn a win or a distinction', () => {
    const timed = review.inspect(replay(picks.with(2, null).with(5, null)));
    assert.equal(timed[5].choices, 109);
    const loss = review.inspectFight('ferret', 'hedgehog', 'land');
    const draw = review.inspectFight('huntsman-spider', 'praying-mantis', 'land');
    for (const [item, grade, hp] of [[loss, 'loss', 1], [draw, 'draw', 0], [timed[2], 'none', 100]]) {
        assert.deepEqual([item.grade, item.hp, item.points, item.perfect, item.best, item.only], [grade, hp, 0, false, false, false]);
    }
    assert.equal(timed[2].pick, null);
    assert.equal(timed[2].extremeCount, 1);
});

test('a promoted opponent can move a water fight or leave only one', () => {
    const p = ['hedgehog', 'greyhound', 'orangutan', 'anglerfish', 'pygmy-hippopotamus', 'bull-shark', 'spectacled-bear'];
    for (const [animal, lineup] of [['goose', p], ['emperor-penguin', p.with(3, 'red-deer')]]) {
        const row = replay(lineup, 0, animal);
        const arenas = dealExtra(0, pools, animal).map(x => x.arena);
        assert.deepEqual(review.inspect(row).map(x => x.arena), arenas);
        assert.deepEqual(review.inspect({ ...row, animal: undefined }).map(x => x.arena), arenas);
        assert.deepEqual(review.exchange(row).after.map(x => x.arena), arenas);
    }
    const daily = replay(picks.with(0, 'ferret'), null);
    assert.deepEqual(review.inspect(daily).map(x => x.foe), daily.o);
});

test('incomplete, stale, duplicate, incompatible and self picks cannot produce a review', () => {
    for (const args of [
        ['ferret', 'ferret', 'land'], ['hedgehog', 'lobster', 'water'], ['greyhound', 'bobcat', 'land', ['greyhound']],
        ['anglerfish', 'missing', 'water'], ['missing', 'bobcat', 'land'], ['greyhound', 'bobcat', 'air']
    ]) assert.equal(review.inspectFight(...args), null);
    for (const change of [
        { d: -1 }, { r: 100000 }, { r: 7 }, { p: picks.slice(1) }, { o: saved.o.slice(1) }, { h: undefined },
        { o: saved.o.with(3, 'bobcat') }, { p: picks.with(3, 'missing') }, { p: picks.with(4, picks[3]) },
        { p: picks.with(0, 'ferret') }, { p: picks.with(2, 'serval') }, { s: 500 }, { x: 3 },
        { g: 'hhehxhh' }, { h: saved.h.with(1, 17) },
        { p: Array(7).fill(null), h: Array(7).fill(100), g: 'aaaaaaa', s: 0, x: 0 }
    ]) {
        const row = { ...saved, ...change };
        assert.equal(review.inspect(row), null);
        assert.equal(review.exchange(row), null);
    }
    const changed = createReview({ ...engine, compareGroups: () => ({ probability: 0.5 }) }, models);
    assert.equal(changed.inspect(saved), null);
    assert.equal(review.inspect(null), null);
});

test('a swap cannot move a skip, suggest a filtered name or fight itself', () => {
    for (const pick of [null, ...NEVER_OURS]) {
        const before = replay(picks.with(3, pick));
        const forbidden = replay(picks.with(3, picks[4]).with(4, pick));
        assert.ok(forbidden.s > before.s);
        assert.ok(review.inspect(before));
        assert.equal(review.exchange(before), null);
    }
    assert.equal(review.exchange(replay(picks.with(3, 'red-deer'))), null);
});

test('compare every legal swap with an independent game replay, including changes between swapped slots', () => {
    for (let r = 0; r < 32; r++) {
        const row = replay(picks, r);
        if (!row) continue;
        let best = null;
        for (let i = 0; i < picks.length; i++) {
            for (let j = i + 1; j < picks.length; j++) {
                const candidate = replay(picks.with(i, picks[j]).with(j, picks[i]), r);
                if (!candidate || candidate.s <= row.s) continue;
                if (!best || candidate.s > best.s || (candidate.s === best.s && candidate.x > best.x)) best = candidate;
            }
        }
        const swap = review.exchange(row);
        assert.deepEqual(swap?.after ?? null, best && review.inspect(best), 'extra ' + r);
    }
});

test('the same matchup is evaluated once across repeated reviews, changed picks and swaps', () => {
    let calls = 0;
    const counted = createReview({
        ...engine,
        compareGroups(...args) { calls++; return engine.compareGroups(...args); }
    }, models);
    counted.inspect(saved);
    counted.inspect(replay(picks.with(3, null)));
    counted.exchange(saved);
    counted.inspectFight('coyote', 'bobcat', 'land', ['serval']);
    assert.equal(calls, 5 * (models.land.size - 1) + 2 * (models.water.size - 1));
});

test('a private record counts real wins once, never the hypothetical swap, duplicate pages or a missed pick', () => {
    const fights = review.inspect(saved);
    const missed = replayRow({ d: 5, r: 15362, p: picks.with(2, null) }, models);
    const summary = careerFrom([{ row: saved, fights }, { row: saved, fights }, { row: missed, fights: review.inspect(missed) },
        { row: { d: 4, r: 15362 }, fights: null }]);
    assert.equal(summary.history.length, 2);
    assert.equal(summary.most.row.s, 499);
    assert.equal(summary.most.extremes, 2);
    assert.deepEqual(summary.routes, { land: 10, water: 3 });
    assert.equal(summary.marks.extreme.length, 3);
    assert.equal(summary.marks.perfect.length, 2);
    assert.deepEqual(summary.marks.only.map(x => x.fight.pick), ['anglerfish']);
    assert.equal(summary.strongest.slug, 'hedgehog');
    assert.equal(summary.trend, null);
});

test('the trend needs ten different completed rounds and compares the latest five with the previous five', () => {
    const past = Array.from({ length: 10 }, (_, i) => {
        const row = replayRow({ d: 10 - i, r: 15362, p: i < 5 ? picks : picks.with(0, null) }, models);
        return { row, fights: review.inspect(row) };
    });
    assert.equal(careerFrom(past.slice(1)).trend, null);
    assert.deepEqual(careerFrom(past).trend, [499, 399]);
});
