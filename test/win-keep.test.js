// Win barely with an animal and it's yours (astro/src/lib/win-keep.mjs, lib/extreme-record.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { addUp, makeRow } = require('../lib/extreme-record.mjs');
const { SETS, complete, has, nextSet, rimOf, setsDone, together, wonOf } = require('../astro/src/lib/win-keep.mjs');
const { byHand, earned } = require('../astro/src/lib/kept-fights.mjs');
const { firstGoal, roundKeeps } = require('../astro/src/lib/kept-score.mjs');
const { firstExtra, unseenFirst, secretOn, dealExtra, fight, validFirst } = require('../astro/src/lib/extreme-diff.mjs');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const starters = require('../data/first-fights.json');

const picks = ['black-bear', 'grizzly-bear', 'polar-bear', 'sun-bear', 'spectacled-bear', 'leopard', 'jaguar'];
const foes = Array.from({ length: 7 }, () => ({ slug: 'gray-wolf' }));
const win = (hp) => ({ grade: hp <= 15 ? 'extreme' : 'high', hp, points: 1 });
const row = (d, results, z) => ({ ...makeRow(d, null, picks, foes, results), ...(z && { z }) });
const loss = { grade: 'loss', hp: 1, points: 0 };

test('a win with 1 to 15 HP keeps the animal, 16 HP, a loss and an empty turn don\'t', () => {
    const { kept } = addUp([row(3, [win(1), win(6), win(7), win(15), win(16), loss, win(60)])]);
    assert.deepEqual(kept, { 'black-bear': [1, 3], 'grizzly-bear': [6, 3], 'polar-bear': [7, 3], 'sun-bear': [15, 3] });
    assert.deepEqual([1, 2, 6, 7, 15].map(rimOf), ['gold', 'silver', 'silver', 'bronze', 'bronze']);
});

test('the lowest HP counts, and a later win never takes anything away', () => {
    const rows = [row(1, [win(9), loss, loss, loss, loss, loss, loss]), row(2, [win(2), loss, loss, loss, loss, loss, loss]), row(4, [win(14), loss, loss, loss, loss, loss, loss])];
    assert.deepEqual(addUp(rows).kept, { 'black-bear': [2, 2] });
    assert.deepEqual(addUp([...rows, rows[1]]).kept, { 'black-bear': [2, 2] });
    assert.deepEqual(together({ leopard: [4, 1] }, { leopard: [9, 2], jaguar: [1, 3] }, null), { leopard: [4, 1], jaguar: [1, 3] });
});

test('an animal that PANIC! sent isn\'t won, the same animal chosen later is', () => {
    const results = [win(1), win(3), loss, loss, loss, loss, loss];
    assert.deepEqual(addUp([row(1, results, 0b01)]).kept, { 'grizzly-bear': [3, 1] });
    assert.deepEqual(addUp([row(1, results, 0b11), row(2, results)]).kept, { 'black-bear': [1, 2], 'grizzly-bear': [3, 2] });
});

test('the sets', () => {
    const bears = Object.fromEntries(SETS[0].animals.map(slug => [slug, [5, 1]]));
    const four = { ...bears };
    delete four['sun-bear'];
    assert.equal(wonOf(SETS[0], four), 4);
    assert.equal(nextSet(four).id, 'bears');
    assert.deepEqual(setsDone(bears), ['bears']);
    assert.equal(nextSet(bears).id, 'big-cats');
    assert.equal(complete(SETS[1], bears), false);
    assert.equal(has({ warthog: [1, 1] }, 'warthog'), false);
});

test('every animal of a set has a fight it can barely win', async () => {
    const { loadFighters } = require('../lib/extreme');
    const fighters = await loadFighters();
    for (const set of SETS) for (const slug of set.animals) {
        const wins = ['land', 'water'].flatMap(arena => fighters[arena].has(slug) ? pools[arena].filter(foe => foe !== slug && fighters[arena].has(foe) &&
            fight(engine, fighters[arena].get(slug), fighters[arena].get(foe), arena).grade === 'extreme') : []);
        assert.ok(wins.length, slug + ' can never be won');
    }
});

const played = (...health) => ({
    picks,
    results: health.map(hp => hp ? { ...win(hp), end: 'win' } : { ...loss, end: 'loss' })
});
test('the finish compares only new close wins to the previous best, then improvements, then a real miss', () => {
    const game = played(1, 6, 7, 15, 16, 0, 25);
    const first = roundKeeps(game, {}, 3);
    assert.deepEqual(first.fresh, picks.slice(0, 4));
    assert.deepEqual(first.rims, ['gold', 'silver', 'bronze', 'bronze']);
    assert.deepEqual(first.miss, { slug: picks[4], hp: 16 });
    assert.deepEqual(first.after, addUp([row(3, game.results)]).kept);
    assert.equal(first.gold, false);
    const second = roundKeeps(played(1, 15, 3, 14, 9, 25, 26), first.after, 4);
    assert.equal(second.gold, true);
    assert.deepEqual(second.fresh, [picks[4]]);
    assert.deepEqual(second.better, { slug: picks[2], hp: 3 });
    assert.deepEqual(second.after[picks[1]], [6, 3]);
    assert.deepEqual(second.miss, { slug: 'leopard', hp: 25 });
    const again = roundKeeps(game, second.after, 5);
    assert.deepEqual(again.fresh, []);
    assert.equal(again.better, undefined);
    assert.equal(again.gold, false);
    assert.deepEqual(again.miss, { slug: 'jaguar', hp: 25 });
    assert.equal(roundKeeps(played(0, 0, 0, 26, 0, 80, 0), {}, 5).miss, undefined);
    const panic = { ...game, z: 127 };
    assert.deepEqual(roundKeeps(panic, {}, 3).after, {});
    assert.equal(roundKeeps(panic, {}, 3).miss, undefined);
    for (const mode of ['warm', 'sent', 'past', 'themed']) {
        const other = { ...game, practice: true, [mode]: true };
        assert.equal(earned(other, 0), false);
        assert.equal(roundKeeps(other, {}, 4), null);
    }
    const excluded = { ...game, picks: ['warthog', ...picks.slice(1)] };
    assert.equal(earned(excluded, 0), false);
    assert.ok(!Object.hasOwn(roundKeeps(excluded, {}, 3).after, 'warthog'));
});

test('the seven private tiles, the one line below, the anonymous clue and the public squares', () => {
    const { readFileSync } = require('node:fs');
    const { runInNewContext } = require('node:vm');
    const rules = require('../astro/src/lib/extreme-diff.mjs');
    const source = readFileSync(require.resolve('../astro/src/scripts/extreme-diff-finish.js'), 'utf8')
        .replace(/^import .*;$/gm, '').replace(/^export \{.*$/gm, '').replace(/^export /gm, '');
    const events = [];
    const { showKeeps, drawAgain, shareText } = runInNewContext(source + '\n({showKeeps, drawAgain, shareText})', {
        ...rules, ...require('../astro/src/lib/tongue.mjs'), ...require('../astro/src/lib/kept-fights.mjs'),
        SETS, complete, rimOf, wonOf, roundKeeps, EXTRA: require('../lib/extreme-pay.mjs').EXTRA,
        esc: s => s, measure: e => events.push(e), window: {}, URL, location: { origin: 'https://example.invalid' }
    });
    const nodes = {};
    const $ = selector => nodes[selector] ||= { classList: { toggle() {} } };
    const animals = new Map(picks.map(s => [s, { n: s === 'leopard' ? 'Leopard' : s, i: s + '.webp' }]));
    function show(game, before = {}) {
        showKeeps($, game, animals, { before: () => before, include() {}, already: () => 0 }, 4);
        return $('[data-kept-line]').innerHTML;
    }
    assert.equal(show(played(1, 6, 7, 15, 23, 18, 0)), '<b>4 new animals are yours.</b> Bears 4 of 5.');
    assert.equal(show(played(1, 6, 7, 15, 5, 18, 0)), '<b>All five bears are yours.</b> Your arena is gold now.');
    const one = { ...played(0, 0, 0, 0, 1, 6, 0), day: 4, z: 16, picks: [...picks.slice(0, 6), null] };
    assert.equal(show(one), 'New: Leopard, silver');
    const html = $('[data-kept]').innerHTML;
    assert.equal((html.match(/<li /g) || []).length, 7);
    assert.equal((html.match(/, yours/g) || []).length, 1);
    assert.match(html, /href="\/stats\/leopard" aria-label="Leopard, 1 point, yours"/);
    assert.match(html, /aria-label="Nobody, 0 points"/);
    assert.ok($('[data-strip]').hidden && $('[data-sum]').hidden);
    assert.equal(show(one, { leopard: [6, 1] }), '');
    assert.equal($('[data-kept-line]').hidden, true);
    assert.equal(show(played(0, 0, 0, 0, 0, 1, 0), { leopard: [6, 1] }), 'Leopard is gold now.');
    assert.equal(show(played(0, 0, 0, 0, 0, 18, 21)), "Leopard, 18 HP left. 3 less and it's yours.");
    assert.deepEqual(events, ['near_miss_seen']);
    const extras = { draw: () => '1 left today', position: () => 1, unlimited: () => false };
    one.nextGoal = { set: SETS[0], animal: 'moose' };
    drawAgain($, one, false, extras, '', { more: () => 1 });
    assert.match($('[data-again]').innerHTML, /<small>A bear can win the first one · 1 left today<\/small>/);
    one.nextGoal.set = SETS[1];
    drawAgain($, one, false, { ...extras, unlimited: () => true }, '', { more: () => 1 });
    assert.match($('[data-again]').innerHTML, /<small>A big cat can win the first one<\/small>/);
    const { words, url } = shareText(one, null, { line: () => '' });
    assert.ok(words.includes(rules.squares(one.results)));
    assert.doesNotMatch(words + url, /leopard|bear|moose|[?&]z=/i);
    show({ ...one, practice: true, past: true });
    assert.ok(!$('[data-sum]').hidden && !$('[data-strip]').hidden && $('[data-kept]').hidden && $('[data-kept-line]').hidden);
});

test('each bit is one turn, a malformed mask acts like an old row, and zero is never written', () => {
    const results = picks.map(() => win(1));
    for (const z of [undefined, null, false, '1', -1, 128, 63.5, NaN, Infinity, {}, 0, ...Array.from({ length: 127 }, (_, i) => i + 1)]) {
        const mask = Number.isInteger(z) && z > 0 && z < 128 ? z : 0;
        const stored = makeRow(2, null, picks, foes, results, z);
        assert.equal(Object.hasOwn(stored, 'z'), Boolean(mask));
        assert.equal(stored.z || 0, mask);
        const stats = addUp([{ ...stored, z }]);
        assert.equal(stats.grades.extreme, 7);
        assert.equal(stats.won, 7);
        picks.forEach((slug, i) => {
            assert.equal(byHand({ z }, i), !(mask & 1 << i));
            assert.equal(has(stats.kept, slug), byHand({ z }, i));
        });
    }
});

test('for every subset, every clue has exactly one missing winner and never names it', async () => {
    const { land } = await require('../lib/extreme').loadFighters();
    const allBears = Object.fromEntries(SETS[0].animals.map(slug => [slug, [8, 0]]));
    for (const set of SETS) {
        const wins = new Map(set.animals.map(slug => [slug, starters.filter(foe => foe !== slug &&
            fight(engine, land.get(slug), land.get(foe), 'land').grade === 'extreme')]));
        if (set === SETS[0]) assert.deepEqual(Object.fromEntries(wins), {
            'black-bear': ['orangutan', 'cougar', 'red-deer'], 'grizzly-bear': ['moose', 'african-lion'],
            'polar-bear': [], 'spectacled-bear': ['wild-horse'], 'sun-bear': ['rottweiler', 'llama', 'chimpanzee']
        });
        for (let bits = 0; bits < 2 ** set.animals.length; bits++) {
            const missing = set.animals.filter((_, i) => !(bits & 1 << i));
            const kept = set === SETS[0] ? {} : { ...allBears };
            for (const slug of set.animals) if (!missing.includes(slug)) kept[slug] = [1, 0];
            if (!missing.length && set === SETS[0]) continue; // the next goal is the cats
            const day = bits % 40;
            const secret = secretOn(day, pools);
            const eligible = starters.filter(foe => !secret.has(foe) && missing.filter(s => wins.get(s).includes(foe)).length === 1);
            const goal = firstGoal(engine, land, day, pools, kept, starters);
            assert.equal(goal?.animal, eligible[0]);
            assert.equal(firstGoal(engine, land, day, pools, kept, starters.filter(s => s !== eligible[0]))?.animal, eligible[1]);
            if (!goal) continue;
            assert.equal(goal.set, set);
            assert.ok(validFirst(day, pools, goal.animal));
            assert.deepEqual(dealExtra(19, pools, goal.animal)[0], { arena: 'land', slug: goal.animal });
            assert.deepEqual(Object.keys(goal).sort(), ['animal', 'set']);
        }
    }
});

test('looking at a clue costs no card, playing it takes just that card, midnight protects a new pair of days', async t => {
    const { land } = await require('../lib/extreme').loadFighters();
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
    let saved = JSON.stringify(['red-deer', 'moose', 'arctic-fox']);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: () => saved, setItem: (_, value) => { saved = value; }
    } });
    assert.equal(firstGoal(engine, land, 1, pools, {}).animal, 'moose');
    assert.equal(firstGoal(engine, land, 2, pools, {}).animal, 'red-deer');
    assert.deepEqual(unseenFirst(), ['red-deer', 'moose', 'arctic-fox']);
    assert.equal(firstExtra(2, pools, 'red-deer'), 'red-deer');
    assert.deepEqual(unseenFirst(), ['moose', 'arctic-fox']);
    assert.equal(firstGoal(engine, land, 2, pools, {}).animal, 'moose');
    assert.equal(firstGoal(engine, land, 2, pools, {}, ['arctic-fox']), null);
    assert.equal(firstGoal(engine, land, 2, pools, {}, []), null);
});

test('the last animal can be earned later in a normal, replayable extra without changing the first fight', async () => {
    const { lastChance } = require('../astro/src/lib/kept-score.mjs');
    const { guestExtra } = require('../astro/src/lib/extreme-diff.mjs');
    const { loadFighters, checkRounds } = require('../lib/extreme');
    const { verify } = require('../lib/extreme-rounds');
    const models = await loadFighters();
    const day = 4, seed = 99999;
    const first = starters.find(s => validFirst(day, pools, s));
    const all = SETS.flatMap(set => set.animals);
    const owned = list => Object.fromEntries(list.map(s => [s, [5, 1]]));
    const find = (kept, d = day, fresh = () => true) => lastChance(engine, models, d, pools, kept, seed, fresh);
    assert.equal(find({}), null);
    assert.equal(find(owned(all)), null);
    assert.equal(find(owned(all.filter(s => s !== 'sun-bear'))), null);
    assert.equal(find(owned(all.filter(s => s !== 'polar-bear' && s !== 'sun-bear'))), null);
    for (const [pick, protectedDay] of [['polar-bear', 1], ['jaguar', 6], ['bengal-tiger', 6], ['siberian-tiger', 7]]) {
        const kept = owned((pick === 'polar-bear' ? SETS[0].animals : all).filter(s => s !== pick));
        assert.equal(firstGoal(engine, models.land, day, pools, kept, starters), null);
        assert.ok(secretOn(protectedDay, pools).has(pick));
        assert.equal(find(kept, protectedDay), null);
        if (pick === 'siberian-tiger') {
            assert.ok(secretOn(2, pools).has('thresher-shark'));
            assert.equal(find(kept, 2).round, null);
        }
        assert.equal(find(kept, day, () => false), null);
        const chance = find(kept);
        const r = chance.round;
        assert.ok(Number.isInteger(r) && r !== seed);
        assert.notEqual(find(kept, day, n => n !== r)?.round, r);
        assert.ok(chance.accepts(first, kept));
        assert.ok(!chance.accepts('unknown', kept) && !chance.accepts(first, owned(all)));
        const cards = dealExtra(r, pools, first);
        assert.equal(cards[0].slug, first);
        const secret = secretOn(day, pools);
        assert.ok(cards.every(c => !secret.has(c.slug)));
        const slot = cards.findIndex(({ slug, arena }, i) => i && slug !== pick && models[arena].has(pick)
            && fight(engine, models[arena].get(pick), models[arena].get(slug), arena).grade === 'extreme');
        assert.ok(slot > 0);
        const p = [];
        for (const [i, { slug, arena }] of cards.entries()) {
            p.push(i === slot ? pick : pools[arena].find(s => s !== slug && !all.includes(s) && !p.includes(s)));
        }
        const record = { d: day, r, p, animal: first };
        const checked = verify([record], [], models, day);
        const row = [...checked.rows.values()][0];
        assert.deepEqual(row.o, cards.map(c => c.slug));
        assert.ok(has(addUp([row]).kept, pick));
        assert.ok(!has(addUp([{ ...row, z: 1 << slot }]).kept, pick));
        assert.equal(verify([{ ...record, animal: 'unknown' }], [], models, day).refused.size, 1);
        const start = 'extra-' + r + '-' + '0'.repeat(24);
        const sent = { round: r, picks: p, animal: first, start };
        const bound = { day, starts: [start], animals: { [start]: first } };
        assert.equal((await checkRounds([sent], bound))[0].score, row.s);
        assert.deepEqual(await checkRounds([{ ...sent, round: seed }, { ...sent, animal: 'unknown' }], bound), []);
        const link = guestExtra(r + '-' + first, pools.land);
        assert.deepEqual(dealExtra(link.seed, pools, link.animal), cards);
    }
});

test('turning off the single switch disables the verdict, finish and chase without changing a round', async t => {
    // Load a fresh module graph with just the build-time switch replaced.
    const hook = require('node:module').registerHooks({
        resolve(name, context, next) {
            const resolved = next(name, context);
            if (!/(?:win-keep|kept-fights|kept-score)\.mjs$/.test(resolved.url)) return resolved;
            return { ...resolved, url: resolved.url + '?off' };
        },
        load(url, context, next) {
            const loaded = next(url, context);
            if (!url.endsWith('win-keep.mjs?off')) return loaded;
            return { ...loaded, source: String(loaded.source).replace('WIN_KEEP = true', 'WIN_KEEP = false') };
        }
    });
    t.after(() => hook.deregister());
    const off = await import('../astro/src/lib/kept-fights.mjs');
    const score = await import('../astro/src/lib/kept-score.mjs');
    const game = played(1, 1, 1, 1, 1, 1, 1);
    const untouched = structuredClone(game);
    assert.equal(off.collecting(game), false);
    assert.equal(off.earned(game, 0), false);
    assert.equal(score.roundKeeps(game, {}, 1), null);
    assert.equal(score.firstGoal(engine, new Map(), 1, pools, {}, starters), null);
    assert.deepEqual(game, untouched);
});
