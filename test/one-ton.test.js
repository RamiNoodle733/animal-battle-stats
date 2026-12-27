'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { land, counts } = require('../scripts/build-one-ton.mjs');
const engine = require('../js/battle-engine');
const { fight, NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { dealer } = require('../astro/src/lib/again.mjs');
const { TON, LIMIT, allowedName, called, challenge, cost, deal, ending, rules, wasteOf } = require('../astro/src/lib/one-ton.mjs');
const data = require('../data/one-ton.json');
const game = rules(land);
const light = [...land.keys()].sort((a, b) => game.weight(a) - game.weight(b));
const wins = (s, foe) => s !== foe && game.outcome(s, foe) === 'win';
const winners = new Map();
function choices(run) {
    if (!winners.has(run.foe)) winners.set(run.foe, light.filter(s => wins(s, run.foe)));
    return winners.get(run.foe).filter(s => game.weight(s) <= run.left && !run.picks.includes(s));
}

test('the release roster, days 5 to 20 and shared lines stay fixed', () => {
    const hash = words => createHash('sha256').update(words).digest('hex');
    const file = fs.readFileSync(require.resolve('../data/one-ton.json'), 'utf8').replaceAll('\r\n', '\n');
    assert.equal(hash(file), '61580a833d4fbdca273b10010e090c369f872ce81960c6a7c09ae5247c87315f');
    assert.deepEqual(counts(), data);
    assert.equal(hash(JSON.stringify(Array.from({ length: 16 }, (_, i) => deal(i + 5)))), '09ec4b05f63fae7d5a0abfbba8283aef1fc5a75e7a3d839290f0708131669b6a');
    assert.equal(hash(JSON.stringify(deal('bcdfg'))), '84409467bb5d6a52ac55ac479c89dad861225fcb4720a4f484278504778c3048');
    assert.equal(hash(JSON.stringify(deal('wk3sh'))), '607dc44a205fd183dd2c6ad7594353beb76052f1d777ee6485739d4e5b438bb1');
    assert.deepEqual(challenge('#beat-14-bcdfg', 5), { goal: 14, key: 'bcdfg' });
    assert.deepEqual(challenge('#beat-0-4', 5), { goal: 0, key: 4 });
    assert.equal(challenge('#beat-14-6', 5), null);
    assert.equal(challenge('#beat-31-5', 5), null);
});

test('in sentences only proper names keep their capitals across the land roster', () => {
    const examples = {
        'syrian-hamster': 'Syrian hamster', 'russian-tortoise': 'Russian tortoise', 'siberian-tiger': 'Siberian tiger',
        'komodo-dragon': 'Komodo dragon', 'african-lion': 'African lion', 'mountain-goat': 'mountain goat',
        'south-american-coati': 'South American coati', 'yellow-naped-amazon': 'yellow-naped Amazon'
    };
    for (const [slug, expected] of Object.entries(examples)) assert.equal(called(land, slug), expected);
    const profile = new Map([...land].map(([slug, animal]) => [slug, { n: animal.name }]));
    const sentences = [];
    for (const [slug, animal] of land) {
        const word = called(land, slug);
        assert.equal(called(profile, slug), word, slug);
        assert.equal(word.toLowerCase(), allowedName(slug) ? animal.name.toLowerCase() : 'animal', slug);
        sentences.push(slug + ':' + word);
    }
    // Snapshot every capitalization so roster changes prompt a review of new proper names.
    assert.equal(createHash('sha256').update(sentences.sort().join('\n')).digest('hex'), 'b242d03c88a0e03469e3bfab1406473ae22cf9c649fdef5593a322ce2adc5dbd');
});

test('the reason for stopping precedes the tip and uses the right article', () => {
    const run = { left: 132, foe: 'mountain-goat', over: 'weight' };
    assert.equal(ending(land, run), '132 lb left. Nothing you could still send beats a mountain goat. ');
    assert.equal(ending(land, { ...run, over: 'stop' }), 'You stopped at the mountain goat. ');
    assert.equal(ending(land, { ...run, foe: 'african-lion' }), '132 lb left. Nothing you could still send beats an African lion. ');
    assert.equal(ending(land, { ...run, over: 'clear' }), '');
});

test('five nearest with four days off at every place', () => {
    const seen = new Map();
    const orders = Array.from({ length: LIMIT }, (_, i) => {
        const want = Math.max(4, 230 * .9 ** i);
        const distance = s => Math.abs(Math.log(data[s] / want));
        return Object.keys(data).sort((a, b) => distance(a) - distance(b));
    });
    for (let d = 0; d < 365; d++) {
        const line = deal(d), used = new Set();
        assert.equal(line.length, 30);
        for (const [i, s] of line.entries()) {
            assert.ok(orders[i].filter(a => !used.has(a)).slice(0, 5).includes(s));
            assert.ok(!NEVER_OURS.includes(s));
            assert.ok(d - (seen.get(i + s) ?? -10) >= 5);
            seen.set(i + s, d);
            used.add(s);
        }
    }
});

test('land only, spend even on a loss or double KO, three shields, no undo or fourth try', () => {
    assert.equal(cost(.0004), 1);
    assert.equal(game.weight('african-lion'), 419);
    let run = game.start(5);
    assert.equal(run.left, TON);
    assert.throws(() => game.send(run, 'orca'), /land/);
    assert.throws(() => game.send(run, run.foe), /standing/);
    assert.throws(() => game.send(run, 'african-elephant'), /heavy/);
    const foe = run.foe;
    const draw = light.find(s => s !== foe && game.outcome(s, foe) === 'draw');
    for (const slug of [draw, ...light.filter(s => game.outcome(s, foe) === 'loss').slice(0, 2)]) {
        const prev = run;
        run = game.send(run, slug);
        assert.equal(run.foe, foe);
        assert.equal(run.left, prev.left - game.weight(slug));
        assert.equal(run.lives, prev.lives - 1);
        if (!run.over) assert.throws(() => game.send(run, slug), /used/);
    }
    assert.equal(run.over, 'lives');
    assert.deepEqual(game.replay(5, run.picks), run);
    assert.throws(() => game.replay(5, [...run.picks, 'african-lion']), /over/);
    assert.equal(game.replay(5, ['african-lion'], true).over, 'stop');
    for (const s of NEVER_OURS) {
        assert.equal(called(land, s), 'animal');
        assert.equal(game.send(game.start(5), s).picks[0], s);
    }
});

// A perfect player knows future opponents. Add the cheapest animal that can extend a
// matching, moving earlier picks to other opponents when needed (minimum cost basis).
function possible(line) {
    const assigned = new Map();
    function extend(s, seen) {
        for (const foe of line) {
            if (seen.has(foe) || !wins(s, foe)) continue;
            seen.add(foe);
            if (!assigned.has(foe) || extend(assigned.get(foe), seen)) {
                assigned.set(foe, s);
                return true;
            }
        }
        return false;
    }
    let left = TON;
    for (const s of light) {
        if (game.weight(s) > left) break;
        if (extend(s, new Set())) left -= game.weight(s);
        if (assigned.size === line.length) return line.map(foe => assigned.get(foe));
    }
    return null;
}

test('60 days reward saving weight, including a perfect player with full foresight', t => {
    const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const strong = [], careful = [], perfect = [];
    for (let d = 5; d < 65; d++) {
        for (const results of [strong, careful]) {
            let run = game.start(d);
            while (!run.over) {
                const open = choices(run);
                const slug = results === strong ? [...land.keys()].find(s => open.includes(s)) : open[Math.floor(open.length * .45)];
                run = game.send(run, slug);
            }
            results.push(run.n);
        }
        let best = [];
        for (let n = 1; n <= LIMIT; n++) {
            const plan = possible(deal(d).slice(0, n));
            if (!plan) break;
            best = plan;
        }
        assert.equal(game.replay(d, best).n, best.length);
        perfect.push(best.length);
    }
    t.diagnostic('Medians for strongest, careful and perfect: ' + [strong, careful, perfect].map(median).join(', '));
    assert.ok(median(strong) <= 6);
    assert.ok(median(careful) >= 10 && median(careful) <= 15);
    assert.ok(median(perfect) >= 17 && median(perfect) <= 20);
});

test('2,400 runs: every suggested win is real, available or spent exactly where stated', t => {
    const random = dealer('play');
    const seen = new Set();
    let weightEnds = 0;
    for (let i = 0; i < 2400; i++) {
        let run = game.start(i % 60);
        while (!run.over) {
            const open = choices(run);
            assert.ok(open.length);
            const miss = random() < .08 && light.find(s => !game.blocked(run, s) && !wins(s, run.foe));
            run = game.send(run, miss || open[Math.floor(random() * open.length * .72)]);
        }
        if (run.over === 'weight') { weightEnds++; assert.equal(choices(run).length, 0); }
        const tip = game.insight(run);
        seen.add(tip.kind);
        if (tip.slug) {
            assert.ok(allowedName(tip.slug));
            assert.equal(fight(engine, land.get(tip.slug), land.get(run.foe), 'land').end, 'win');
            assert.ok(tip.text.includes(called(land, tip.slug)));
        }
        if (tip.kind === 'spent') {
            const spent = run.fights.filter(f => allowedName(f.slug) && wins(f.slug, run.foe));
            assert.ok(spent.some(f => f.slug === tip.slug && f.foe === tip.foe));
            assert.equal(data[tip.foe], Math.max(...spent.map(f => data[f.foe])));
            assert.ok(tip.text.includes(called(land, tip.foe)));
        } else if (tip.kind === 'open') {
            assert.equal(tip.slug, choices(run).find(allowedName));
            assert.ok(tip.text.includes(game.weight(tip.slug) + ' lb'));
        } else {
            const least = light.find(s => wins(s, run.foe));
            assert.ok(tip.text.includes(game.weight(least) + ' lb'));
        }
        if (i < 100) {
            const waste = wasteOf(run, game, land);
            if (waste) assert.ok(allowedName(waste.slug) && run.picks.includes(waste.slug));
        }
    }
    t.diagnostic(weightEnds + ' runs ended on weight');
    assert.deepEqual(seen, new Set(['spent', 'open', 'weight']));
    assert.ok(weightEnds > .8 * 2400);
});
