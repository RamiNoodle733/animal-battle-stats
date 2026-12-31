// Win barely with an animal and it's yours (astro/src/lib/win-keep.mjs, lib/extreme-record.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { addUp, makeRow } = require('../lib/extreme-record.mjs');
const { SETS, complete, has, nextSet, rimOf, setsDone, together, wonOf } = require('../astro/src/lib/win-keep.mjs');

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
    const pools = require('../data/extreme-diff-fighters.json');
    const { loadFighters } = require('../lib/extreme');
    const { fight } = await import('../astro/src/lib/extreme-diff.mjs');
    const engine = require('../js/battle-engine.js');
    const fighters = await loadFighters();
    for (const set of SETS) for (const slug of set.animals) {
        const wins = ['land', 'water'].flatMap(arena => fighters[arena].has(slug) ? pools[arena].filter(foe => foe !== slug && fighters[arena].has(foe) &&
            fight(engine, fighters[arena].get(slug), fighters[arena].get(foe), arena).grade === 'extreme') : []);
        assert.ok(wins.length, slug + ' can never be won');
    }
});
