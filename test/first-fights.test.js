'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const pools = require('../data/extreme-diff-fighters.json');
const starters = require('../data/first-fights.json');
const { firstExtra, secretOn, bothNames, closest, answers } = require('../astro/src/lib/extreme-diff.mjs');
const { checkRounds, loadFighters } = require('../lib/extreme');
const { answer } = require('../lib/allowance.mjs');
const { verify } = require('../lib/extreme-rounds');
const engine = require('../js/battle-engine');
const built = { skip: !require('node:fs').existsSync('dist/data/animals-lite.json') };
const { dayNumber, deal, dealExtra, guestExtra } = require('../astro/src/lib/extreme-diff.mjs');

const published = [
    'red-fox monitor-lizard seal cassowary komodo-dragon walrus gorilla',
    'bearded-dragon boa-constrictor snapping-turtle wombat honey-badger polar-bear red-deer',
    'indian-cobra beaver sloth impala donkey leopard-seal giant-panda',
    'naked-mole-rat coconut-crab thresher-shark sloth-bear musk-ox tiger-shark polar-bear',
    'raven peregrine-falcon sawfish japanese-macaque emu hammerhead-shark bison',
    'albatross skunk barracuda armadillo greyhound basking-shark dingo',
    'hedgehog aardvark goose alligator moose wels-catfish giraffe',
    'gila-monster lynx bottlenose-dolphin german-shepherd jaguar whale-shark bengal-tiger',
    'red-panda pygmy-hippopotamus ocean-sunfish wild-horse siberian-tiger bengal-tiger nile-crocodile',
    'bald-eagle bonobo moray-eel cheetah python marlin snow-leopard',
    'sugar-glider opossum beaver clouded-leopard llama sea-otter kangaroo',
    'vampire-bat gecko manatee golden-eagle african-wild-dog leatherback-sea-turtle mountain-goat',
    'mexican-red-knee-tarantula barn-owl axolotl baboon arctic-wolf greenland-shark galapagos-tortoise',
    'russian-tortoise green-anaconda goblin-shark sun-bear leopard narwhal cougar',
    'monarch-butterfly praying-mantis platypus king-cobra american-pit-bull-terrier octopus elk',
    'chinchilla peacock emperor-penguin wild-turkey tasmanian-devil arapaima alpaca'
];

test('the first sixteen published days and legacy score links keep their exact fights', () => {
    assert.equal(dayNumber(Date.UTC(2027, 0, 7)), published.length);
    published.forEach((line, day) => assert.deepEqual(deal(day, pools), line.split(' ').map((slug, i) => ({
        slug, arena: i === 2 || i === 5 ? 'water' : 'land'
    }))));
    for (const link of ['42', '42-leopard']) {
        const { seed, animal } = guestExtra(link, pools.land);
        assert.equal(dealExtra(seed, pools, animal).map(foe => foe.slug).join(' '),
            (animal || 'snowy-owl') + ' serval barracuda cheetah elk leopard-seal african-lion');
    }
});

test('every lead has enough familiar opponents that barely beat it on land', built, async () => {
    const known = new Set(require('../data/known-animals.json'));
    const { land } = await loadFighters();
    assert.equal(starters.length, 40);
    assert.equal(new Set(starters).size, 40);
    for (const slug of starters) {
        assert.ok(pools.land.includes(slug), slug);
        const wins = closest(engine, land, slug, 'land', [], land.size).filter(w => known.has(w.slug));
        assert.ok(wins.filter(w => w.hp <= 15).length >= 2 && wins.filter(w => w.hp <= 35).length >= 5, slug);
    }
});

test('400 daily leads rotate without a repeat, the other six match the published shuffle', () => {
    const last = new Map();
    const rest = Array.from({ length: 400 }, (_, i) => {
        const [first, ...six] = deal(i + published.length, pools);
        assert.equal(first.arena, 'land');
        assert.ok(starters.includes(first.slug));
        assert.ok(i - (last.get(first.slug) ?? -Infinity) >= 40, first.slug);
        assert.ok(!six.some(f => bothNames(f.slug).includes(first.slug)));
        last.set(first.slug, i);
        return six;
    });
    // Snapshot of the old deal(day, pools).slice(1), days 16 through 415.
    assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(rest)).digest('hex'),
        '7de60df7f08c6fe5c19a26b424115595219b02b3cf3730060f334a2453d5fe03');
    for (let day = 16; day < 4016; day += 40) {
        const lap = Array.from({ length: 40 }, (_, i) => {
            const [lead, ...rest] = deal(day + i, pools);
            assert.ok(!rest.some(f => bothNames(f.slug).includes(lead.slug)));
            return lead.slug;
        });
        assert.deepEqual(new Set(lap), new Set(starters));
        if (day < 16 + 57 * 40) assert.deepEqual(lap, [...last.keys()], 'the full fixed rotation through lap 57');
    }
});

test('the device holds protected cards back and never picks them with storage blocked', t => {
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
    let saved = null;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: () => saved, setItem: (_, value) => { saved = value; }
    } });
    const taken = new Set();
    for (let day = 16; taken.size < 40; day++) {
        const left = starters.filter(slug => !taken.has(slug));
        const protectedNow = secretOn(day, pools);
        if (left.every(slug => protectedNow.has(slug))) continue;
        const slug = firstExtra(day, pools);
        assert.ok(left.includes(slug) && !protectedNow.has(slug));
        taken.add(slug);
    }
    delete globalThis.localStorage;
    for (let day = 0; day < 30; day++) {
        const slug = firstExtra(day, pools);
        assert.ok(starters.includes(slug) && !secretOn(day, pools).has(slug));
    }
});

test('a new animal travels with its exact slot, retry, replay, score link and record', built, async () => {
    const day = 16, round = 42, start = 'extra-42-' + 'b'.repeat(24);
    const animal = firstExtra(day, pools);
    const fights = dealExtra(round, pools, animal);
    const models = await loadFighters();
    const picks = answers(engine, models, fights).map(a => a.slug);
    const now = Date.UTC(2027, 0, 7);
    const user = { signupDay: 0 };
    const { save } = answer(user, { day, starts: ['extra-1-older'] }, start, now, true, false, picks[0], day, animal);
    const retry = answer(user, save, start, now, true, false, picks[0], day, 'other');
    assert.equal(retry.save.animals[start], animal);
    const request = { round, start, animal, picks };
    const [checked] = await checkRounds([request], save);
    assert.equal(checked.animal, animal);
    for (const bad of [undefined, 'other']) assert.deepEqual(await checkRounds([{ ...request, animal: bad }], save), []);
    const parsed = guestExtra(round + '-' + animal, pools.land);
    assert.deepEqual(dealExtra(parsed.seed, pools, parsed.animal), fights);
    const { rows } = verify([{ d: day, r: round, p: picks, animal }], [], models, day);
    const [row] = rows.values();
    assert.deepEqual(row.o, fights.map(f => f.slug));
    assert.equal(row.s, checked.score);
});
