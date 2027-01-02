'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../js/battle-engine.js');
const {old, read, local, slug} = require('../scripts/more-animals/source.mjs');
const {head, keys, features} = require('../scripts/more-animals/traits.mjs');
const {rate, rateAll, originalRate} = require('../scripts/more-animals/ruler.mjs');
const {peakKmh, medium, clocks, fit, speedCurve, usualSpeed, discounted, equipment} = require('../scripts/more-animals/scale.mjs');
const {assemble, replay, report, resolveAliases, rankings} = require('../scripts/more-animals/assemble.mjs');
const {allowed} = require('../scripts/more-animals/replay.mjs');

const built = assemble();
const animals = read('animals.json');
const named = new Map([...old, ...animals].map(a => [a.name, a]));
const speed = name => named.get(name).substats.speed;
const value = (a, k) => a[k] ?? a.substats[k];
const group = a => a.scientific_name.split(' ')[0];
const parrotsAndCrows = new Set(['Ara', 'Cacatua', 'Coloeus', 'Corvus', 'Eolophus', 'Myiopsitta', 'Psittacula', 'Strigops', 'Trichoglossus']);
const ordinaryBird = a => a.type === 'Bird' && !parrotsAndCrows.has(group(a));
const ceilings = Object.groupBy(old, a => a.type);
const max = (rows, k) => Math.max(...rows.map(a => value(a, k)));
const min = (rows, k) => Math.min(...rows.map(a => value(a, k)));
function compareRatings(a, b) {
    for (const k of keys) assert.equal(value(a, k), value(b, k), a.name + ' ' + k);
}

test('all five drafts reproduce the original fit and all 733 saved rows match a fresh batch in shortlist order', () => {
    const list = read('list.json').concat(read('profiles/J/list.json'));
    assert.equal(animals.length, 733);
    assert.equal(old.length, 347);
    assert.equal(named.size, 1080);
    assert.equal(new Set([...named.values()].map(a => a._id)).size, 1080);
    for (const [i, a] of animals.entries()) {
        const draft = built.drafts[i];
        assert.deepEqual([a.name, a.scientific_name, a._id], [list[i].name, list[i].species, list[i].absId]);
        assert.deepEqual(a, built.animals[i], a.name);
        compareRatings(draft, originalRate(draft, 'relatives'));
        compareRatings(a, rate(a));
        for (const k of keys) assert.ok(Number.isFinite(value(a, k)) && value(a, k) >= 0 && value(a, k) <= 100, a.name + ' ' + k);
        assert.equal(a.weight_kg, draft.weight_kg);
        assert.equal(a.speed_mps, draft.speed_mps);
        assert.deepEqual(a.sources, draft.sources);
    }
});

test('titles are reserved across blocks, existing words stay owned and an earlier alias beats a later one', () => {
    const owners = new Map();
    for (const a of named.values()) owners.set(slug(a.name), a.name);
    assert.equal(owners.size, 1080);
    for (const [title, words] of Object.entries(read('../../data/animal-other-names.json'))) {
        assert.ok(owners.has(title));
        for (const word of words) {
            assert.ok(!owners.has(slug(word)) || owners.get(slug(word)) === owners.get(title), word);
            owners.set(slug(word), owners.get(title));
        }
    }
    for (const a of animals) for (const word of a.other_names) {
        assert.ok(slug(word) && !owners.has(slug(word)), word);
        owners.set(slug(word), a.name);
    }
    const example = [
        {name:'First contender', other_names:['shared word', 'second CONTENDER', 'greyhound']},
        {name:'Second contender', other_names:['Shared-word', 'unshared word']}
    ];
    assert.equal(resolveAliases(example).length, 3);
    assert.deepEqual(example.map(a => a.other_names), [['shared word'], ['unshared word']]);
});

test('four monotone speed fits, outlier resistance, measured ordering and no sprint inflation', () => {
    assert.deepEqual(Object.keys(clocks).sort(), ['crawl', 'fly', 'run', 'swim']);
    assert.equal(Object.values(clocks).flat().length, old.filter(a => a.speed_mps > 0 && a.substats.speed > 0).length);
    const sample = Array.from({length:5}, () => ({score:50, kmh:20}));
    assert.equal(fit([...sample, {score:99, kmh:0.001}]), fit(sample));
    for (const [m, rows] of Object.entries(clocks)) {
        assert.ok(rows.length && Number.isFinite(fit(rows)) && fit(rows) > 0);
        for (let v = 1; v <= 325; v++) assert.ok(speedCurve(m, v) >= speedCurve(m, v - 1));
    }
    for (const [name, m] of [['Greyhound', 'run'], ['Peregrine Falcon', 'fly'], ['Mako Shark', 'swim'], ['Galapagos Tortoise', 'crawl']]) {
        assert.equal(medium(named.get(name)), m);
    }
    for (const a of animals) {
        const v = peakKmh(a);
        if (v === null) continue;
        const m = medium(a);
        assert.ok(Math.abs(speed(a.name) - speedCurve(m, v)) <= 4, a.name);
        for (const other of old) {
            if (other.speed_mps * 3.6 > v && other.substats.speed > 0 && medium(other) === m) {
                assert.ok(speed(a.name) <= other.substats.speed, a.name + ' vs ' + other.name);
            }
        }
    }
    for (const name of ['Dik-dik', 'Onager', 'Yellowfin tuna', 'Gentoo penguin', 'Springbok']) assert.ok(peakKmh(named.get(name)), name);
    for (const faster of ['Greyhound', 'Onager']) assert.ok(speed('Dik-dik') + 15 < speed(faster));
});

test('unclocked animals use their build median and non-peak readings affect no rating', () => {
    for (const name of ['Horse', 'Jackdaw', 'Steller sea lion', 'Blacktip shark', 'Cod', 'Dusky shark', 'Canada lynx', 'Bat', 'Crabeater seal']) {
        assert.equal(peakKmh(named.get(name)), null, name);
    }
    for (const a of animals) {
        if (peakKmh(a) !== null) continue;
        if (a.speed_mps) compareRatings(a, rate({...a, speed_mps:null}));
        if (a.plan === 'bivalve' || a.type === 'Invertebrate' && ['bug', 'venombug'].includes(a.plan)) continue;
        const typical = usualSpeed(a);
        if (a.plan === 'turtle' && a.traits.water < 2) assert.ok(speed(a.name) <= 5);
        else assert.equal(speed(a.name), typical, a.name);
        assert.ok(speed(a.name) >= typical / 2, a.name);
    }
    assert.equal(speed('Mexican free-tailed bat'), (speed('Vampire Bat') + speed('Flying Fox')) / 2);
    assert.equal(speed('Wolf eel'), (speed('Moray Eel') + speed('Electric Eel')) / 2);
    assert.equal(speed('Bigeye tuna'), [speed('Tuna'), speed('Marlin'), speed('Swordfish')].sort((a, b) => a - b)[1]);
    assert.equal(medium(named.get('Epaulette shark')), 'crawl');
    assert.ok(speed('Water deer') < speed('Onager'));
    assert.ok(speed('Mexican free-tailed bat') > speed('Wolf eel'));
    assert.ok(speed('Blacktip shark') < speed('Mako Shark'));
    assert.ok(speed('Shrimp') > speed('Snail'));
});

test('slow bodies, passive defenses, venom and diminishing bonuses', () => {
    for (const a of animals) {
        const f = features(a);
        if (a.plan === 'bivalve' || ['Earthworm', 'Slug', 'Tardigrade', 'Cone snail'].includes(a.name)) {
            assert.ok(speed(a.name) <= 3 && a.agility <= 8 && a.substats.maneuverability <= 8, a.name);
            if (f.weapon === 'none') assert.ok(a.attack <= 5 && a.special <= 35 && a.substats.abilities <= 35, a.name);
        }
        if (f.protection === 'shell') {
            const bare = rate({...a, equipment:a.equipment.replace('shell', 'none')});
            assert.ok(a.defense >= bare.defense && a.special <= bare.special, a.name);
        }
        const stack = [f.weapon, f.protection, f.mechanism].filter(x =>
            ['sting', 'mild', 'strong', 'severe', 'quills', 'toxin', 'spines', 'sonar', 'heat', 'electricitySense', 'disguise'].includes(x));
        if (stack.length >= 2) {
            const peers = ceilings[a.type] ?? [];
            assert.ok(a.special < (peers.length >= 5 ? max(peers, 'special') : max(old, 'special') - 5), a.name);
        }
    }
    assert.ok(named.get('Cone snail').attack > 5);
    assert.equal(discounted([14, 30, 23]), 30 + 23 / 2 + 14 / 4);
    const scores = {special:95, abilities:88, defense:40};
    equipment(scores, {weapon:'severe', protection:'spines', mechanism:'disguise'});
    assert.deepEqual(scores, {special:73, abilities:66, defense:40});
});

test('cruising and gliding cannot buy a tighter turn and squid stay below the hummingbird', () => {
    for (const a of animals) {
        if (/squid$/i.test(a.name)) {
            assert.ok(a.agility < named.get('Hummingbird').agility);
            assert.ok(a.substats.maneuverability < named.get('Hummingbird').substats.maneuverability);
        }
        if (a.movement !== 'cruise' && !a.equipment.includes('glide')) continue;
        const ordinary = rate({...a, movement:'ordinary', equipment:a.equipment.replace('glide', 'none')});
        assert.equal(a.agility, ordinary.agility, a.name);
        assert.equal(a.substats.maneuverability, ordinary.substats.maneuverability, a.name);
        assert.ok(a.stamina >= ordinary.stamina, a.name);
    }
});

test('each class ceiling, bird and crustacean limits, insect and spider ranges and waterfowl stamina', () => {
    for (const a of animals) {
        const peers = ceilings[a.type] ?? [];
        for (const k of head) {
            const limit = peers.length < 5 ? max(old, k) - 5 : max(peers, k);
            assert.ok(a[k] <= limit, a.name + ' ' + k);
        }
        if (ordinaryBird(a)) assert.ok(a.intelligence <= 60, a.name);
        if (/\b(crab|lobster)$/i.test(a.name)) assert.ok(a.intelligence <= 25, a.name);
        if (a.type === 'Insect' || a.type === 'Arachnid') assert.ok(a.intelligence >= min(peers, 'intelligence'), a.name);
        if (a.type === 'Bird' && /\b(duck|pintail|goose|eider|swan)$/i.test(a.name)) {
            assert.ok(Math.abs(a.stamina - named.get('Goose').stamina) <= 4, a.name);
        }
    }
});

const farmed = a => ['Cow', 'Goat', 'Sheep'].includes(a.name);

test('a cow, a goat and a sheep lose to what eats them', () => {
    for (const [hunter, prey] of [['African Lion', 'Cow'], ['Siberian Tiger', 'Cow'], ['Gray Wolf', 'Sheep'], ['Gray Wolf', 'Goat'], ['Leopard', 'Goat'], ['Cougar', 'Sheep']]) {
        const chance = engine.compare(named.get(hunter), named.get(prey)).probability;
        assert.ok(chance >= .65, hunter + ' / ' + prey + ' ' + chance);
    }
    // Size still counts: one wolf doesn't bring down a grown cow.
    assert.ok(engine.compare(named.get('Cow'), named.get('Gray Wolf')).probability > .8);
});

test('all new relatives and breeds agree regardless of tool tags or input order', () => {
    const reversed = rateAll(animals.toReversed()).reverse();
    for (const [i, a] of animals.entries()) compareRatings(a, reversed[i]);
    for (const family of Object.values(Object.groupBy(animals, group))) {
        for (const a of family) for (const b of family) for (const k of head) {
            const ratio = Math.max(a.weight_kg, b.weight_kg) / Math.min(a.weight_kg, b.weight_kg);
            if (ratio >= 2 && ['attack', 'defense'].includes(k)) continue;
            if (farmed(a) !== farmed(b) && ['attack', 'defense'].includes(k)) continue; // bred for milk and wool, not for a fight
            assert.ok(Math.abs(a[k] - b[k]) <= (k === 'intelligence' ? 5 : 12) + 1e-9, a.name + ' / ' + b.name + ' ' + k);
        }
    }
    for (const name of ['Sumatran orangutan', 'Tapanuli orangutan']) {
        assert.ok(Math.abs(named.get(name).intelligence - named.get('Orangutan').intelligence) <= 5);
    }
    const prior = Object.groupBy(old, group);
    for (const a of animals) {
        const peers = prior[group(a)] ?? [];
        for (const k of head) {
            if (farmed(a) && ['attack', 'defense'].includes(k)) continue;
            const comparable = peers.filter(b => !['attack','defense'].includes(k) ||
                Math.max(a.weight_kg, b.weight_kg) < 2 * Math.min(a.weight_kg, b.weight_kg));
            if (!comparable.length) continue;
            const span = k === 'intelligence' ? 5 : 12;
            const lo = max(comparable, k) - span, hi = min(comparable, k) + span;
            if (lo > hi) continue; // The fixed references already disagree.
            if (k === 'intelligence' && ordinaryBird(a) && lo > 60) {
                assert.equal(a.intelligence, 60, a.name);
                continue;
            }
            assert.ok(a[k] >= lo && a[k] <= hi, a.name + ' vs old relatives on ' + k);
        }
    }
});

test('prewritten predictions, original references, daily winners and both ends of all 18 rankings', () => {
    const japan = read('profiles/J/bets.json');
    const fresh = new Set(read('profiles/J/list.json').map(a => a.name));
    assert.equal(japan.length, 40);
    assert.ok(japan.every(({ name, foe }) => fresh.has(name) || fresh.has(foe)));
    const bets = read('bets-30.json').concat(japan);
    assert.equal(new Set(bets.map(b => [b.name, b.foe].sort().join('|'))).size, 70);
    for (const {name, foe} of bets) {
        const a = named.get(name), b = named.get(foe);
        assert.ok(a.plan || b.plan);
        // A hunting owl meets a mouse on land, even though one flies.
        const eligible = (animal, arena) => allowed({...animal, traits:features(animal)}, arena);
        assert.ok(['land', 'water'].some(arena => eligible(a, arena) && eligible(b, arena)), name + ' / ' + foe);
    }
    const result = replay(built);
    assert.equal(result.references, 305);
    assert.deepEqual([result.first, result.refit, result.revised], [400, 400, 400]);
    assert.deepEqual([...'ABCD'].map(b => result.groups[b]), [60, 58, 60, 59]);
    assert.equal(result.flips.filter(r => r.block !== 'E').length, 0);
    assert.ok(result.groups.E >= 28);
    assert.ok(result.groups.J >= 38);
    assert.equal(result.close.length, 5);
    // Sheep vs Dall sheep was a close bet until farm animals got their own rule. The wild one wins now.
    assert.deepEqual(result.close.filter(r => Math.abs(r.percent - 50) > 15).map(r => [r.name, r.foe]), [['Sheep', 'Dall sheep']]);
    assert.equal(result.summary.all.count, 208);
    assert.equal(result.summary.all.lost, 0);
    assert.equal(result.summary.all.before, 783);
    assert.ok(result.summary.all.after > result.summary.all.before);
    let n = 0;
    for (const {k, high, low} of rankings(animals)) {
        assert.equal(high.length, 15);
        assert.equal(low.length, 15);
        assert.equal(Number(high[0].split(' ').pop()), max([...named.values()], k));
        assert.equal(Number(low[0].split(' ').pop()), min([...named.values()], k));
        n++;
    }
    assert.equal(n, 18);
    assert.ok(local('ruler-changes.md').replaceAll('\r', '').trimEnd() === report(built, result).trimEnd(), 'Rebuild ruler-changes.md');
});
