'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fight, fullHealth, shown, startHealth, closePairs, otherPairs, bestBuys, photoNote,
    resultWords, tierFor, standing, firstPair, gameRanking, gameQuestions, animalWords,
    codesBuy, laterWords, MOST, packFight, packLink, packName, packNeeded, packRows, packWords, reachRule } = require('../astro/src/lib/game-fight.mjs');
const { gameCodes, longDay } = require('../astro/src/lib/game-codes.mjs');
// Exact examples use the cards and questions read on or before January 1.
// The live rosters get an independent count below, including every newcomer.
const { games, numbers } = require('./fixtures/game-cards.json');
const { games: liveGames } = require('../data/roblox-animal-games.json');
const liveNumbers = require('../data/game-numbers.json');

const one = { name: 'One', slug: 'one', health: 20, damage: 4, bites: 1, speed: 5, stamina: 3 };
const two = { name: 'Two', slug: 'two', health: 12, damage: 2, bites: 2, speed: 8, stamina: 6 };
const three = { name: 'Three', slug: 'three', health: 2, damage: 1, bites: 1 };

test('the first bites land at zero and both last bites count, in either order', () => {
    const result = fight(one, two);
    assert.equal(result.time, 2);
    assert.deepEqual(result.sides.map(s => [s.needed, s.hits.length, s.left]), [[3, 3, 10], [10, 5, 0]]);
    assert.deepEqual(result.sides[0].hits, [{ at: 0, left: 8 }, { at: 1, left: 4 }, { at: 2, left: 0 }]);
    assert.equal(result.winner.animal, one);
    const reverse = fight(two, one);
    assert.deepEqual(reverse.sides, result.sides.slice().reverse());
    assert.deepEqual(reverse.winner, result.winner);
    assert.equal(fight(three, one).time, 0);
    assert.equal(fight(three, one).winner.left, 19);
    assert.equal(fight(one, one).winner, null);
    assert.equal(fight(three, { ...three, damage: 2, health: 1 }).winner, null);
});

test('armor is spent first and exact decimal bites stay on the right side of the boundary', () => {
    const armored = { ...one, armor: .1 };
    assert.equal(fullHealth(armored), 22);
    assert.equal(fight(armored, two).winner.left, 12);
    assert.equal(fight(armored, two).sides[1].needed, 11);
    const a = { ...one, health: 11, damage: 3, bites: .6 };
    const b = { ...two, health: 9, damage: 5, bites: .3 };
    assert.equal(fight(a, b).winner.left, 1);
    assert.equal(fight({ ...a, health: 10 }, b).winner, null);
    const decimal = { ...one, health: .14, damage: .01, bites: .7 };
    const result = fight(decimal, decimal);
    assert.equal(result.sides[0].needed, 14);
    assert.equal(result.sides[0].hits.length, 14);
    assert.equal(result.winner, null);
});

test('tiers include each boundary with half a win per draw, wins then health times damage a second set order', () => {
    for (const [min, tier, below] of [[85, 'S', 'A'], [70, 'A', 'B'], [50, 'B', 'C'], [30, 'C', 'D'], [12, 'D', 'F']]) {
        assert.equal(tierFor(min - 1, 2, 100), tier);
        assert.equal(tierFor(min - 1, 1, 100), below);
    }
    const twin = { ...one, slug: 'twin', name: 'Twin', bites: 1.01, health: 19 };
    const list = standing([three, two, twin, one]);
    assert.deepEqual(list.map(a => [a.name, a.wins]), [['Twin', 3], ['One', 2], ['Two', 1], ['Three', 0]]);
    const tied = standing([one, { ...twin, bites: 1, health: 19, damage: 4.5 }, three]);
    assert.equal(tied[0].name, 'Twin');
    assert.deepEqual(tied[0].ties, [{ name: 'One', slug: 'one' }]);
    assert.deepEqual(tied[0].beats, [{ name: 'Three', slug: 'three' }]);
    assert.equal(tied[0].draws, 1);
    assert.equal(tied[2].losses, 2);
    assert.equal(tied[2].losesTo.length, 2);
});

test('a partial roster keeps the real board and a complete one starts with the latest addition and bear', () => {
    const roster = [{ slug: 'one', name: 'One', class: 'Real class' }, { slug: 'two', name: 'Two', stamina: 80 }];
    assert.equal(gameRanking(roster), null);
    for (const bites of [0, -1, NaN, undefined]) {
        assert.equal(gameRanking(roster, { animals: { one, two: { ...two, bites } } }), null);
    }
    assert.equal(gameRanking(roster, { animals: { one } }), null);
    const ranked = gameRanking(roster, { animals: { one, two } });
    assert.equal(ranked[0].class, undefined);
    const partial = gameRanking(roster, { animals: { one, two: { health: 12, damage: 2, bites: 2 } } });
    assert.doesNotMatch(animalWords(partial[1]), /stamina|class/);
    // An animal we have no photo of fights by its name alone. One of ours without a card stops the ranking.
    const named = gameRanking(roster, { animals: { one, two, three: { ...two, name: 'Third', photo: false } } });
    assert.deepEqual(named.map(a => [a.slug, a.wins, a.img]), [['one', 2, undefined], ['two', 0, undefined], ['three', 0, undefined]]);
    assert.equal(gameRanking([...roster, { slug: 'three', name: 'Three' }], { animals: { one, two } }), null);
    assert.deepEqual(firstPair(ranked, ['two']), ranked);
    const bear = { ...three, slug: 'polar-bear' };
    assert.deepEqual(firstPair([...ranked, bear], ['one', 'two']), [ranked[1], bear]);
});

test('results, animal facts and questions come from the same fights and cards', () => {
    assert.deepEqual(resultWords(fight(one, two), 'Test'), {
        title: 'One wins with 10 health left',
        detail: 'It needs 3 bites, 2 seconds. The Two would need 10 bites.',
        share: 'One beats Two in Test with 10 health left. Can your animal beat it?'
    });
    assert.match(resultWords(fight(one, one), 'Test').title, /draw/);
    const ranked = standing([{ ...one, slug: 'polar-bear', class: 'Small', ability: 'Rush', does: 'runs', effect: 'bleeding' },
        { ...two, slug: 'elephant-seal' }, three]);
    assert.match(animalWords(ranked[0]), /4 damage a second.*Small.*Rush: it runs\. Its bite causes bleeding\./);
    assert.doesNotMatch(animalWords(ranked[2]), /undefined|ability|class/);
    assert.deepEqual(bestBuys(ranked), []);
});

const cards = numbers.feral;

test('only FERAL uses the field guide and both grades match all 34 cards read January 1, 2027', () => {
    const { grade } = require('../astro/src/lib/field-guide.mjs');
    assert.deepEqual(games.filter(game => game.look === 'field-guide').map(game => game.code), ['feral']);
    const expected = {
        'Cougar': 'CB', 'Griffon Vulture': 'DB', 'Cheetah': 'CB', 'Bald Eagle': 'DA',
        'Orangutan': 'BB', 'King Cobra': 'BC', 'American Alligator': 'AC', 'Silverback Gorilla': 'AC',
        'Komodo Dragon': 'BC', 'Hippopotamus': 'SC', 'African Lion': 'BB', 'White Rhino': 'AC',
        'Siberian Tiger': 'BB', 'Grizzly Bear': 'BB', 'Saltwater Crocodile': 'SD', 'Polar Bear': 'AC',
        'Elephant Seal': 'SC', 'Asian Elephant': 'SC', 'Peregrine Falcon': 'DS', 'Giant Salamander': 'CC',
        'Red Kangaroo': 'CB', 'Alligator Snapping Turtle': 'BD', 'Giraffe': 'SC', 'Honey Badger': 'CB', 'Elk': 'CB',
        'Gray Wolf': 'CA', 'Red Fox': 'DS', 'River Otter': 'DS', 'Porcupine': 'DA', 'Red Panda': 'DS',
        'White-Tailed Deer': 'DB', 'Reticulated Python': 'CC', 'American Bison': 'BC', 'Harpy Eagle': 'CB'
    };
    const actual = Object.values(cards.animals).map(a => [a.name,
        grade(cards.letters.damage, a.damage) + grade(cards.letters.bites, a.bites)]);
    assert.deepEqual(Object.fromEntries(actual), expected);
});

const feral = games.find(g => g.code === 'feral');
const roster = feral.animals.map(slug => ({ slug, name: 'Real name' }));
const ranked = gameRanking(roster, cards);
const animal = slug => ranked.find(a => a.slug === slug);

test('only the first attack is stronger, scavenging and rage start strictly below the cutoffs', () => {
    const predator = { ...one, ...cards.classes.Predator };
    assert.deepEqual(fight(predator, two).sides[0].hits.map(h => h.left), [6, 2, 0]);
    const scavenger = { ...one, damage: 10, ...cards.classes.Scavenger };
    const target = { ...one, health: 100, damage: 1 };
    assert.deepEqual(fight(scavenger, target).sides[0].hits.slice(-3).map(h => h.left), [20, 10, 0]);
    assert.deepEqual(fight(scavenger, { ...target, health: 99 }).sides[0].hits.slice(-3).map(h => h.left), [19, 7, 0]);
    const hurt = { ...one, health: 100, damage: 1, rage: animal('honey-badger').rage };
    const hits = fight(hurt, { ...target, damage: 10 }).sides[0].hits;
    assert.equal(hits[7].at, 7);
    assert.ok(Math.abs(hits[8].at - 7 - 1 / 1.5) < 1e-6);
    const seal = animal('elephant-seal');
    assert.equal(startHealth(seal), '600 + 60 armor');
    assert.equal(fullHealth(seal), 660);
    assert.equal(startHealth(animal('polar-bear')), '440');
    assert.equal(shown(.1), 1);
});

test('all FERAL fights are symmetric, including simultaneous last hits', () => {
    for (const [i, a] of ranked.entries()) for (const b of ranked.slice(i + 1)) {
        const forward = fight(a, b), reverse = fight(b, a);
        assert.deepEqual(reverse.sides, forward.sides.slice().reverse());
        assert.equal(reverse.winner?.animal, forward.winner?.animal);
        assert.equal(reverse.time, forward.time);
    }
    for (const [a, b, left] of [['polar-bear', 'siberian-tiger', 61], ['elephant-seal', 'polar-bear', 188],
        ['siberian-tiger', 'african-lion', 40]]) {
        const { winner } = fight(animal(a), animal(b));
        assert.equal(winner.animal.slug, a);
        assert.equal(shown(winner.left), left);
    }
    for (const [a, b] of [['giraffe', 'hippopotamus'], ['grizzly-bear', 'saltwater-crocodile']]) {
        const { winner, sides, time } = fight(animal(a), animal(b));
        assert.equal(winner, null);
        for (const side of sides) assert.deepEqual(side.hits.at(-1), { at: time, left: 0 });
    }
});

test('the top ten, all Amber upgrades, and the pool of close fights', () => {
    assert.deepEqual(ranked.slice(0, 10).map(a => [a.name, a.wins]), [
        ['Asian Elephant', 33], ['Elephant Seal', 32], ['White Rhino', 31], ['Giraffe', 29], ['Hippopotamus', 29], ['Polar Bear', 28],
        ['Saltwater Crocodile', 26], ['Grizzly Bear', 26], ['Siberian Tiger', 25], ['African Lion', 24]
    ]);
    assert.deepEqual(bestBuys(ranked).map(a => [a.price, a.name, a.wins]), [
        [0, 'Gray Wolf', 13], [3000, 'Cougar', 17], [4000, 'Alligator Snapping Turtle', 19],
        [7000, 'Orangutan', 21], [8000, 'American Bison', 23], [14000, 'Hippopotamus', 29],
        [15000, 'White Rhino', 31], [21000, 'Elephant Seal', 32], [25000, 'Asian Elephant', 33]
    ]);
    const pairs = closePairs(ranked);
    assert.ok(pairs.length > 1);
    for (const [a, b] of pairs) {
        assert.ok(a !== b && [a, b].every(slug => ranked.slice(0, 25).includes(animal(slug))));
        const { winner } = fight(animal(a), animal(b));
        assert.ok(winner && winner.left < fullHealth(winner.animal) * .15);
        assert.deepEqual(otherPairs(pairs, a, b), otherPairs(pairs, b, a));
        assert.equal(otherPairs(pairs, b, a).length, pairs.length - 1);
    }
});

test('FERAL facts and questions use the same numbers, class rules and names as the table', () => {
    const questions = gameQuestions({ ...feral, animals: roster }, ranked, 'December 28, 2026', cards);
    // The rhino has less health and less damage than the hippo and still wins, so the answer says why.
    assert.match(questions.find(({ q }) => q.startsWith('Rhino or hippo')).a, /^The White Rhino, with 29 health left\. .* But the White Rhino bites more often: 0\.7 times a second against 0\.6\.$/);
    // How long the tiger takes: from the prices, and from what a day pays by the answer above it.
    const long = questions.findIndex(({ q }) => q === 'How long does it take to get the tiger in FERAL?');
    const amber = questions[long - 1].a, sum = list => list.reduce((all, n) => all + Number(n), 0);
    const hour = sum([...amber.matchAll(/(\d+)(?: Amber)? after \d+/g)].map(([, n]) => n));
    assert.ok(hour > 0 && amber.includes(`together ${hour}.`) && questions.some(({ a }) => a.includes(`one hour a day pays ${hour}.`)));
    const quests = sum(amber.match(/paid (\d+), (\d+) and (\d+), and (\d+) more for doing all three/).slice(1));
    assert.ok(amber.includes(`together ${quests}.`));
    const { rewards } = feral.asked.find(([q]) => q === questions[long].q)[1];
    assert.equal(rewards.length, 7);
    const priceOf = name => ranked.find(a => a.name === name).price;
    const days = name => { let day = 0; for (let has = 0; has < priceOf(name); day++) has += hour + quests + (rewards[day] || 0); return day; };
    assert.ok(questions[long].a.startsWith(`${days('Siberian Tiger')} days, if you do it all. `), questions[long].a);
    const told = [...questions[long].a.split(' costs ')[1].matchAll(/[Tt]he ([A-Z]\w+(?: [A-Z]\w+)*) (?:takes )?(\d+)/g)].map(([, name, n]) => [name, Number(n)]);
    assert.deepEqual(told.pop(), ['Siberian Tiger', Math.ceil(priceOf('Siberian Tiger') / hour)], 'with the hour of play alone');
    assert.deepEqual(told.map(([name]) => name), ['Red Fox', 'Cougar', 'Bald Eagle', 'African Lion', 'Polar Bear', 'Asian Elephant']);
    for (const [name, n] of told) assert.equal(n, days(name), name);
    // The giraffe with three sets of quick quests a day.
    const giraffe = 'How do I get the giraffe in FERAL fast?', plan = feral.asked.find(([q]) => q === giraffe)[1], words = questions.find(({ q }) => q === giraffe).a;
    let has = 0, day = 0;
    while (has < priceOf('Giraffe')) has += hour + quests + plan.quick + (rewards[day++] || 0);
    assert.deepEqual(plan.rewards, rewards);
    assert.ok(words.startsWith(`${day} days, if you do it all. `) && words.includes(`That makes ${has.toLocaleString('en-US')}, and the Giraffe costs ${priceOf('Giraffe').toLocaleString('en-US')}. With the hour`), words);
    // The newest animal comes first, with the closest fight it wins.
    const opening = fight(...firstPair(ranked, feral.added, feral.first));
    assert.deepEqual(opening.sides.map(side => side.animal.name), ['Giraffe', 'Polar Bear']);
    assert.equal(resultWords(opening, feral.short).title, 'Giraffe wins with 24 health left');
    assert.equal(questions.find(({ q }) => q.startsWith('Giraffe or hippo')).a, 'It’s a draw. Both reach 0 health at the same time.');
    // Written by hand beside the giraffe: as strong for less.
    const [tall, wide] = [animal('giraffe'), animal('hippopotamus')];
    assert.deepEqual([fullHealth(tall), tall.damage, tall.bites], [fullHealth(wide), wide.damage, wide.bites]);
    assert.ok(wide.armor && feral.asked.some(([, a]) => a.includes?.(`the Hippopotamus is just as strong for ${wide.price.toLocaleString('en-US')}: with its armor`) && a.includes(`It costs ${tall.price.toLocaleString('en-US')} Amber.`)));
    for (const { q, a } of questions) {
        assert.match(a, /\d/, q);
        assert.doesNotMatch(q + ' ' + a, /\b(odds|bets?|betting|luck|lucky|prizes?|chances?|undefined|NaN)\b|[—–]/i);
    }
    const answer = prefix => questions.find(({ q }) => q.startsWith(prefix)).a;
    assert.match(answer('What is the best'), /Asian Elephant.*all 33.*980 health, 34 damage and 0.6 bites a second.*32 wins.*31/);
    assert.match(answer('What should'), /Gray Wolf.*13 wins.*Cougar.*3,000.*17 wins.*American Bison.*8,000.*23 wins.*Hippopotamus.*14,000.*29 wins/);
    assert.doesNotMatch(answer('What should'), /Orangutan|Rhino|Elephant/);
    assert.match(answer('Tiger or'), /Polar Bear, with 61 health left.*440 health and 27.*Siberian Tiger.*350 and 23/);
    assert.match(answer('Is the polar'), /number 6 of 34.*28 animals.*Giraffe.*Hippopotamus.*21,000 Amber/);
    assert.equal(answer('What is the fastest'), 'The Cheetah and the Peregrine Falcon share first place at speed 60.');
    assert.match(answer('What does the C'), /600.*390.*200.*90/);
    assert.match(answer('What do the classes'), /50%.*10%.*20%.*20%.*7 seconds.*twice as fast/);
    assert.match(answer('Where do'), /Combat.*December 28, 2026.*460.*440.*Elasmonian Games/);
    assert.match(answer('What isn’t'), /46 health.*160/);
    assert.equal(answer('How many Gray Wolves does it take to beat the Grizzly Bear in FERAL?'), '3. All of them attack at once and it takes them one by one. With 2 the Grizzly Bear wins with 37 health left.');
    assert.equal(answer('How many African Lions does it take to beat the Asian Elephant in FERAL?'), '2. Both attack at once and it takes them one by one. With 1 the Asian Elephant wins with 722 health left.');
    for (const a of ranked) assert.ok(answer('What animals').includes(a.name));
    assert.match(animalWords(animal('polar-bear'), cards.currency), /21.6 damage a second.*50%.*Polar Pound: it tackles.*bleeding.*992 pounds.*Tundra.*21,000 Amber/);
    assert.match(animalWords(animal('honey-badger'), cards.currency), /20% more damage.*Under 30% health it bites 50% faster/);
    assert.match(animalWords(animal('gray-wolf'), cards.currency), /all regions. Everybody starts with it/);
    assert.equal(photoNote(ranked), 'For the White-Tailed Deer and the Giant Salamander we show a red deer and a hellbender.');
});

// Codes that pay this much. The real list changes whenever one stops working.
const paying = (currency, ...sums) => ({ tried: '2027-01-01', where: 'Type it in.', works: sums.map((sum, i) => ({ code: 'FIXTURE' + i, gives: sum.toLocaleString('en-US') + ' ' + currency })) });
const six = paying('bones', 1000, 750, 750, 750, 750, 500), four = paying('coins', 400, 350, 350, 275);
const savannah = { ...games.find(g => g.code === 'savannah'), codes: four };
const grown = gameRanking(savannah.animals.map(slug => ({ slug })), numbers.savannah);
const pick = slug => grown.find(a => a.slug === slug);

test('Savannah Life uses simultaneous hits, including the last hit, in either order', () => {
    const pair = firstPair(grown, [], ['rhinoceros', 'hippopotamus']);
    assert.deepEqual(pair.map(a => a.name), ['White Rhinoceros', 'Hippopotamus']);
    const result = fight(...pair);
    assert.deepEqual(result.sides.map(s => [s.needed, s.hits.length, s.left]), [[20, 20, 300], [25, 20, 0]]);
    assert.equal(resultWords(result, savannah.short).title, 'White Rhinoceros wins with 300 health left');
    assert.equal(resultWords(result, savannah.short).detail, 'It needs 20 hits. The Hippopotamus would need 25.');
    assert.equal(fight(pick('african-lion'), pick('hyena')).winner.left, 35);
    const draw = fight(pick('nile-crocodile'), pick('cape-buffalo'));
    assert.equal(draw.winner, null);
    assert.equal(resultWords(draw, savannah.short).detail, 'Both reach zero health after 23 hits.');
    for (const a of grown) for (const b of grown) {
        const round = fight(a, b);
        const hits = Math.min(Math.ceil(a.health / b.damage), Math.ceil(b.health / a.damage));
        assert.deepEqual(round.sides.map(s => s.left), [Math.max(0, a.health - hits * b.damage), Math.max(0, b.health - hits * a.damage)]);
        assert.doesNotMatch(JSON.stringify(resultWords(round, savannah.short)), /bite|second|amber|stamina/i);
    }
});

test('Savannah Life top ten, growth upgrades and the closest 30 different decisive fights', () => {
    assert.deepEqual(grown.slice(0, 10).map(a => [a.name, a.wins, a.draws]), [
        ['Bush Elephant', 20, 0], ['White Rhinoceros', 19, 0], ['Hippopotamus', 18, 0], ['Giraffe', 17, 0],
        ['Nile Crocodile', 15, 1], ['Cape Buffalo', 15, 1], ['Wildebeest', 14, 0], ['Plains Zebra', 13, 0],
        ['Lion', 12, 0], ['Spotted Hyena', 10, 1]
    ]);
    assert.equal(pick('southern-ground-hornbill').wins, 0);
    assert.deepEqual(bestBuys(grown, 'grow').map(a => [a.grow, a.name]), [
        [12, 'African Wild Dog'], [15, 'Impala'], [18, 'Chacma Baboon'], [20, 'Spotted Hyena'],
        [30, 'Cape Buffalo'], [40, 'White Rhinoceros'], [60, 'Bush Elephant']
    ]);
    assert.deepEqual(bestBuys(grown).map(a => [a.price, a.name, a.wins]), [
        [0, 'Impala', 2], [4000, 'Wildebeest', 14], [8000, 'Cape Buffalo', 15],
        [20000, 'Giraffe', 17], [50000, 'White Rhinoceros', 19], [80000, 'Bush Elephant', 20]
    ]);
    assert.deepEqual(grown.filter(a => a.price === 0).map(a => a.name), ['Impala', 'African Wild Dog', 'Yellow Hornbill']);
    const pairs = closePairs(grown);
    assert.equal(new Set(pairs.map(pair => pair.slice().sort().join('/'))).size, 30);
    const margins = [];
    for (const [i, a] of grown.entries()) for (const b of grown.slice(i + 1)) {
        const { winner } = fight(a, b);
        if (winner) margins.push(winner.left / winner.animal.health);
    }
    const chosen = pairs.map(([x, y]) => fight(pick(x), pick(y)).winner);
    assert.deepEqual(chosen.map(w => w.left / w.animal.health), margins.sort((a, b) => a - b).slice(0, 30));
    assert.ok(chosen.some((w, i) => w.animal.slug === pairs[i][1]));
    assert.ok(chosen.some((w, i) => w.animal.slug === pairs[i][0]));
});

test('Savannah Life profiles and answers use its own names and grown stats', () => {
    const faq = gameQuestions({ ...savannah, animals: [{ name: 'Real leader' }] }, grown, 'December 28, 2026', numbers.savannah);
    const answer = prefix => faq.find(({ q }) => q.startsWith(prefix)).a;
    // Its makers’ group and the codes, and the animal that buys, if there is one. Never that somebody should buy Premium.
    const coins = codes => gameQuestions({ ...savannah, codes, animals: [{ name: 'Real leader' }] }, grown, 'December 28, 2026', numbers.savannah).filter(({ q }) => q.includes('coins fast'));
    assert.deepEqual(coins(four), [{ q: 'How do you get coins fast in Savannah Life?', a: 'Join its makers’ Roblox group, NOYO: that gives 500 coins and 10% more coins, says the game’s own page. And the four codes on this page give 1,375. That’s 1,875 before bonuses. We read that on January 1, 2027.' }]);
    assert.ok(gameQuestions({ ...savannah, earn: 'Then play.' }, grown, 'December 28, 2026', numbers.savannah).find(({ q }) => q.includes('coins fast')).a.endsWith('We read that on January 1, 2027. Then play.'), 'and what playing pays');
    assert.match(coins(paying('coins', 2500))[0].a, /And the code on this page gives 2,500\. That’s 3,000 before bonuses, enough for the Flamingo\./);
    assert.match(coins()[0].a, /says the game’s own page\. We read that on/);
    assert.doesNotMatch(JSON.stringify(faq), /Premium|Roblox Plus/);
    assert.equal(answer('What should I get first'), 'Start with the free Impala (2 wins). Then get the Wildebeest for 4,000 coins (14 wins) and the White Rhinoceros for 50,000 coins (19 wins).');
    assert.equal(answer('Savannah Life codes'), gameCodes(savannah).answer + ' New ones are in the game’s own update log, and it says which ones have expired.');
    assert.match(answer('What is the best'), /Bush Elephant.*all 20.*2,500 health and 95 damage a hit.*19 wins.*18\./);
    assert.match(answer('Rhino or hippo'), /White Rhinoceros, with 300 health left/);
    assert.match(answer('Lion or hyena'), /Lion, with 35 health left/);
    assert.match(answer('Is the lion'), /number 9 of 21.*12 animals.*costs 20,000 coins\. It’s grown up after 30 minutes/);
    assert.match(answer('Which animal grows'), /Yellow Hornbill, in 10 minutes.*Nile Crocodile takes longest: 80 minutes/);
    assert.match(answer('Which animal does'), /Bush Elephant.*95 damage with one hit.*Hippopotamus.*145 damage with a special attack/);
    assert.match(answer('What is the fastest'), /Cheetah.*68\.06.*Vulture.*43\.75/);
    assert.match(answer('Which animal is the best swimmer'), /Nile Crocodile.*29\.17/);
    assert.ok(answer('What animals').endsWith('That’s ' + grown.length + ' on its cards.'));
    const checked = 'On ' + longDay(numbers.savannah.checked);
    assert.match(answer('Where do'), new RegExp(`100% growth, read on December 28, 2026\\. ${checked} .*the same in the table.*3% higher.*NOYO Productions`));
    // A card read later than the rest says so, until all of them are read again.
    assert.equal(laterWords(grown), '');
    const newer = grown.map(a => ['cheetah', 'leopard'].includes(a.slug) ? { ...a, read: '2027-01-05' } : a.slug === 'zebra' ? { ...a, read: '2027-01-02' } : a);
    assert.equal(laterWords(newer.filter(a => a.slug !== 'zebra')), 'The Leopard’s and the Cheetah’s are from January 5, 2027.');
    assert.equal(laterWords(newer.filter(a => a.slug !== 'zebra'), '2027-01-05'), '', 'read on the same day as all the others');
    assert.match(gameQuestions(savannah, newer, 'December 28, 2026', numbers.savannah).find(({ q }) => q.startsWith('Where do')).a, new RegExp('read on December 28, 2026\\. The Plains Zebra’s are from January 2, 2027\\. The Leopard’s and the Cheetah’s are from January 5, 2027\\. ' + checked));
    assert.match(answer('What isn’t'), /running away.*newborn/);
    assert.equal(answer('How many Lions does it take to beat the Bush Elephant in Savannah Life?'), '6. All of them attack at once and it takes them one by one. With 5 the Bush Elephant wins with 400 health left.');
    const words = slug => animalWords(pick(slug), numbers.savannah.currency);
    assert.equal(words('african-lion'), 'The Lion has 350 health and does 35 damage with a hit. Its special attack does 30. It sprints at 48.61 and swims at 5.83. It’s grown up after 30 minutes. It eats meat. It costs 20,000 coins.');
    assert.match(words('impala'), /It eats plants\. It’s free\.$/);
    assert.match(words('vulture'), /It flies at 43\.75\./);
    assert.match(words('baboon'), /It eats plants and meat\./);
    assert.match(words('porcupine'), /eats plants.*shield of 50%.*35%/);
    assert.match(words('black-necked-spitting-cobra'), /36 studs.*48 damage in 6 seconds\./);
    assert.equal(photoNote(grown), 'For the Yellow Hornbill, the Porcupine and the Chacma Baboon we show a southern ground hornbill, a North American porcupine and an olive baboon.');
    for (const a of grown) assert.ok(answer('What animals').includes(a.name));
    for (const a of grown) assert.doesNotMatch(animalWords(a, numbers.savannah.currency), /undefined|NaN|[—–]/, a.name);
    // The cobra’s poison is the only thing this game gives in seconds.
    assert.doesNotMatch((JSON.stringify(faq) + grown.map(a => words(a.slug)).join(' ')).replace('in 6 seconds', ''), /bite|second|amber|stamina|undefined|NaN|—/i);
});

const pixel = games.find(g => g.code === 'pixel');
const filmed = gameRanking(pixel.animals.map(slug => ({ slug })), numbers.pixel);
const seen = slug => filmed.find(a => a.slug === slug);

test('Pixel Savannah: armor weakens every hit, and a close fight is called close', () => {
    const { animals } = numbers.pixel;
    assert.equal(filmed.length, 28);
    assert.deepEqual(Object.keys(animals).filter(slug => !pixel.animals.includes(slug)), ['liger']);
    const verdict = (...pair) => { const { title, detail } = resultWords(fight(...pair.map(seen)), pixel.short, pixel.close); return title + '. ' + detail; };
    assert.deepEqual(firstPair(filmed, pixel.added, pixel.first).map(a => a.name), ['Tiger', 'Liger']);
    assert.equal(verdict(...pixel.first), 'Liger wins with 325 health left. It needs 15 hits. The Tiger would need 21.');
    assert.equal(verdict('lynx', 'gray-wolf'), 'Wolf wins with 137 health left. It needs 9 hits. The Lynx would need 13.');
    // Under 15% of its health left: close. Only where a game has a sentence for it.
    assert.equal(verdict('siberian-tiger', 'african-lion'), 'Close! Tiger wins with 135 health left. It needs 15 hits. The Lion would need 18. Special attacks and running away decide a fight like this.');
    assert.equal(verdict('african-lion', 'cape-buffalo'), 'Close! Buffalo wins with 52 health left. It needs 25 hits. The Lion would need 27. Special attacks and running away decide a fight like this.');
    assert.equal(resultWords(fight(seen('siberian-tiger'), seen('african-lion')), pixel.short).title, 'Tiger wins with 135 health left');
    for (const pair of pixel.then) assert.ok(pair.length === 2 && pair.every(seen), pair);
    // Armor weakens every hit. These are the damage numbers over bitten animals in the videos, the Tiger’s at Elder V.
    const firstHit = (a, b) => Math.round(b.health - fight(a, b).sides[0].hits[0].left);
    assert.equal(firstHit(seen('african-elephant'), seen('african-elephant')), 60);
    assert.equal(firstHit(seen('african-lion'), seen('cape-buffalo')), 46);
    assert.equal(firstHit(seen('grizzly-bear'), seen('gorilla')), 66);
    assert.equal(firstHit({ ...seen('siberian-tiger'), damage: 84 }, seen('african-lion')), 73);
    assert.equal(firstHit(seen('lynx'), seen('cheetah')), 40);
    assert.equal(startHealth(seen('rhinoceros')), '1800');
    assert.equal(fullHealth(seen('rhinoceros')), 1800);
    // Health times armor times damage puts them in the same order, apart from a Ram and a Cheetah that draw with each other.
    assert.deepEqual(filmed.map(a => a.name), ['Elephant', 'Rhino', 'Hippo', 'Nile Croc', 'Grizzly Bear', 'Liger', 'Gorilla', 'Tiger', 'Buffalo', 'Lion', 'Moose', 'Anaconda', 'Panda', 'Jaguar',
        'Zebra', 'Reindeer', 'Snow Leopard', 'Wolf', 'Chimpanzee', 'Kangaroo', 'Ram', 'Cheetah', 'Lynx', 'Eagle', 'Hyena', 'Capybara', 'Baboon', 'Red Fox']);
    for (const a of filmed) for (const b of filmed) {
        // Whole numbers only, so that 13 hits of 62 on 620 health behind 30 armor are 13 and not 14.
        const needed = (one, other) => Math.ceil(other.health * (100 + other.plates) / (100 * one.damage));
        const { sides } = fight(a, b), hits = Math.min(needed(a, b), needed(b, a));
        assert.deepEqual(sides.map(side => side.needed), [needed(a, b), needed(b, a)], a.name + ' ' + b.name);
        sides.forEach((side, i) => {
            const [own, other] = i ? [b, a] : [a, b];
            assert.ok(Math.abs(side.left - Math.max(0, own.health - hits * other.damage * 100 / (100 + own.plates))) < 1e-6, a.name + ' ' + b.name);
        });
    }
    for (const key of ['price', 'grow']) {
        const buys = bestBuys(filmed, key);
        assert.equal(buys.at(-1).name, 'Elephant');
        for (const [i, a] of buys.slice(1).entries()) assert.ok(a[key] > buys[i][key] && a.wins > buys[i].wins, a.name);
    }
    assert.deepEqual(filmed.filter(a => a.price === 0).map(a => a.name).sort(), ['Hyena', 'Ram']);
});

test('Pixel Savannah’s answers say where the numbers are from and what isn’t in them', () => {
    const { currency } = numbers.pixel;
    const faq = gameQuestions({ ...pixel, codes: six, animals: pixel.animals.map(() => ({ name: 'Real leader' })) }, filmed, 'January 1, 2027', numbers.pixel);
    const answer = prefix => faq.find(({ q }) => q.startsWith(prefix)).a;
    assert.match(answer('What is the best'), /^The Elephant\. It beats all \d+ others.*2,500 health, 90 damage a hit and 50 armor/);
    assert.match(answer('What should I get first'), /^Start with the free Ram .* bones/);
    assert.equal(answer('Lynx or wolf'), 'The Wolf, with 137 health left. It has 480 health, 49 damage a hit and 5 armor. The Lynx has 410, 40 and 5.');
    assert.equal(answer('Tiger or lion'), 'The Tiger, but it’s close: 135 health left. It has 980 health, 70 damage a hit and 10 armor. The Lion has 880, 62 and 15. Special attacks and running away decide a fight like this.');
    assert.equal(answer('How do you get bones fast'), 'The tutorial gives 500 bones and the six codes on this page 4,500. The daily rewards pay 125, 1,000, 1,500, 500, 750, 950 and 1,750 over seven days, 6,575 in all. That’s 11,575, enough for the Buffalo, the strongest animal you can buy for it. We read that in the game on January 1, 2027.');
    assert.match(gameQuestions({ ...pixel, codes: undefined }, filmed, 'January 1, 2027', numbers.pixel).find(({ q }) => q.includes('bones fast')).a, /^The tutorial gives 500 bones\. The daily/);
    assert.match(answer('What does Elder V'), /20%.*from 980 health to 1,176/);
    assert.match(answer('What does armor'), /15 armor takes 13% off.*80 takes 44% off.*players’ videos/);
    assert.equal(answer('Which animal has the most armor'), 'The Rhino leads at 80 armor.');
    assert.equal(answer('Which animal grows'), 'The Ram and the Hyena, in 12 minutes. The Elephant takes longest: 60 minutes.');
    assert.equal(answer('What is the fastest'), 'The Cheetah leads at speed 73.');
    assert.equal(faq.some(({ q }) => q.includes('swimmer')), false);
    for (const a of filmed) assert.ok(answer('What animals').includes(a.name));
    assert.ok(answer('What animals').endsWith('That’s ' + filmed.length + ' on its cards.'));
    assert.match(answer('Where do'), /^From each animal’s stats when you choose one, at 100% growth, read on January 1, 2027\..*in version 1\.10 it’s 2,500.*Pixel Savannah’s own group/);
    assert.match(answer('What isn’t'), /special attacks.*both hit equally often/);
    assert.equal(answer('How many Wolves does it take to beat the Elephant in Pixel Savannah?'), '8. All of them attack at once, and one bite of the Elephant hits up to three of them. With 7 the Elephant wins with 148 health left.');
    assert.equal(answer('How many Red Foxes does it take to beat the Tiger in Pixel Savannah?'), '4. All of them attack at once and it takes them one by one. With 3 it’s a draw.');
    assert.match(answer('And in real life'), new RegExp(`out of ${pixel.animals.length} by`));
    assert.equal(animalWords(seen('african-lion'), currency), 'The Lion has 880 health and does 62 damage with a hit. Its speed is 54. Its 15 armor takes 13% off every hit. It has 90 stamina. Its ability is Takedown: it bites the neck and pulls its prey to the ground. It’s grown up after 30 minutes. It eats meat. It costs 20,000 bones.');
    assert.match(animalWords(seen('siberian-tiger'), currency), /early access, for Robux only\. It costs 35,000 bones\.$/);
    assert.match(animalWords(seen('hyena'), currency), /It’s free\.$/);
    assert.match(animalWords(seen('cheetah'), currency), /It has no armor\./);
    assert.match(animalWords(seen('zebra'), currency), /Its speed is 54\..*gets slower\. It costs 4,000 bones\.$/);
    assert.match(animalWords(seen('nile-crocodile'), currency), /rolls over\. One bite of it hits up to three smaller animals at once\. It’s grown up/);
    assert.match(animalWords(seen('liger'), currency), /only creators had it\.$/);
    assert.doesNotMatch(JSON.stringify(faq), /bites? a second|amber|coins|undefined|NaN|[—–]/i);
    for (const a of filmed) assert.doesNotMatch(animalWords(a, currency), /undefined|NaN|[—–]/, a.name);
});

test('codes: what worked and on which day, first among the questions or in the game’s own one about them', () => {
    // Made up, and only here.
    const codes = { tried: '2027-01-01', where: 'Tap the gift and type one in.', works: [{ code: 'FIXTUREONE', gives: '200 bones' }, { code: 'fixture2' }], gone: ['OLDFIXTURE', 'OLDER'] };
    for (const none of [undefined, { ...codes, works: [] }]) assert.equal(gameCodes({ codes: none }), null);
    const { tried, answer, gone } = gameCodes({ codes });
    assert.equal(tried, 'We typed them in on January\u00a01,\u00a02027. These worked.');
    assert.equal(answer, 'On January 1, 2027 these worked: FIXTUREONE (200 bones), fixture2. Tap the gift and type one in.');
    assert.equal(gone, 'Stopped working: OLDFIXTURE, OLDER');
    const one = gameCodes({ codes: { ...codes, works: codes.works.slice(0, 1), gone: undefined } });
    assert.deepEqual([one.tried, one.answer, one.gone], ['We typed it in on January\u00a01,\u00a02027. It worked.', 'On January 1, 2027 this one worked: FIXTUREONE (200 bones). Tap the gift and type one in.', '']);
    const faq = (game, list, codes) => gameQuestions({ ...game, codes, rewards: undefined, animals: game.animals.map(() => ({ name: 'Real leader' })) }, list, 'January 1, 2027', numbers[game.code]);
    assert.deepEqual(faq(pixel, filmed, codes), [{ q: 'What are the codes for Pixel Savannah?', a: answer }, ...faq(pixel, filmed)]);
    const before = faq(savannah, grown), after = faq(savannah, grown, codes);
    assert.deepEqual(after.map(({ q }) => q), before.map(({ q }) => q));
    assert.deepEqual(after.filter(({ a }, i) => a !== before[i].a).map(({ q, a }) => [q, a.startsWith(answer)]), [['Savannah Life codes: where do I enter them?', true]]);
});

test('what the codes add up to, the dearest animal that buys and the strongest one it beats', () => {
    const buy = (game, list = filmed) => codesBuy(game, list, numbers[game.code].currency);
    const { animal, rival, words } = buy({ ...pixel, codes: six });
    assert.deepEqual([animal.slug, rival.slug, words], ['gray-wolf', 'red-fox', 'All six: 4,500 bones. With the 500 from the tutorial that’s the Wolf.']);
    assert.equal(resultWords(fight(animal, rival), pixel.short, pixel.close).title, 'Wolf wins with 251 health left');
    const clearly = (a, b) => { const { winner } = fight(a, b); return winner?.animal === a && winner.left > fullHealth(a) / 2; };
    assert.ok(clearly(animal, rival));
    for (const stronger of filmed.slice(0, filmed.indexOf(rival))) assert.ok(!clearly(animal, stronger), stronger.name);
    // It stays right when a code stops working, and where a game gives nothing at the start.
    const left = (n, more = {}) => buy({ ...pixel, ...more, codes: { ...six, works: six.works.slice(0, n) } })?.words;
    assert.equal(left(5), 'All five: 4,000 bones. With the 500 from the tutorial that’s enough for the Zebra.');
    assert.equal(left(2), 'Both: 1,750 bones. With the 500 from the tutorial that’s enough for the Baboon.');
    assert.equal(left(1, { start: undefined }), 'This one: 1,000 bones. That’s the Kangaroo.');
    assert.deepEqual([left(0), left(0, { start: 9000 })], [undefined, undefined]);
    const mixed = { ...pixel, codes: { works: [...six.works, { code: 'FIXTUREONE', gives: 'a skin' }, { code: 'fixture2' }] } };
    assert.match(buy(mixed).words, /^Together: 4,500 bones\./);
    assert.equal(buy({ ...savannah, codes: four }, grown), null);
});

test('packs: the fewest that win, for every two animals of every game', () => {
    const two = { ...one, name: 'Two', slug: 'two', health: 12, damage: 2, bites: 2 };
    // After two seconds One is down. It took the first of them with it, and the second one wasn’t touched.
    const result = packFight(one, two, 2);
    assert.deepEqual([result.time, result.standing, result.winner.animal, ...result.sides.map(side => side.left)], [2, 1, two, 0, 12]);
    assert.deepEqual([packNeeded(one, two), packNeeded(two, one), packNeeded(one, one), packNeeded({ ...one, health: 1e6 }, three)], [2, 1, 2, 0]);
    assert.equal(MOST, 50);
    for (const [list, rows] of [[ranked, [2, 3, 4, 5, 6, 7]], [grown, [2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 18]], [filmed, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]]) {
        for (const a of list) for (const b of list) {
            const n = packNeeded(a, b), names = b.name + ' ' + a.name;
            if (n === 1) { assert.equal(fight(a, b).winner.animal, b, names); continue; }
            const pack = packFight(a, b, n);
            assert.ok(pack.sides[1].left && pack.standing > 0 && pack.standing <= n, names);
            assert.equal(packFight(a, b, n - 1).sides[1].left, 0, names);
            // The gold number on the photo is what stands after each bite.
            assert.equal(pack.sides[0].hits.at(-1).standing, pack.standing, names);
            if (!a.reach) assert.equal(Math.ceil(pack.sides[1].left / fullHealth(b) - 1e-6), pack.standing, names);
        }
        for (const a of list) assert.match(packLink(a, a, 50), /^#50-([a-z-]+)\/\1$/, 'the page reads its links like this');
        // The list has everybody but the best one, each once.
        const board = packRows(list);
        assert.deepEqual(board.map(([n]) => n), rows);
        assert.deepEqual(board.flatMap(([, some]) => some).map(a => a.slug).sort(), list.slice(1).map(a => a.slug).sort());
    }
    assert.deepEqual(packRows(filmed).map(([, some]) => some[0].name), ['Rhino', 'Nile Croc', 'Grizzly Bear', 'Buffalo', 'Anaconda', 'Jaguar', 'Wolf', 'Chimpanzee', 'Cheetah', 'Red Fox']);
});

test('packs: one bite of the Elephant, the Rhino, the Hippo and the Nile Croc hits up to three smaller ones', () => {
    assert.deepEqual([...ranked, ...grown, ...filmed].filter(a => a.reach).map(a => [a.name, a.reach]), [['Elephant', 3], ['Rhino', 3], ['Hippo', 3], ['Nile Croc', 3]]);
    // The same count once more by hand: everybody hits once a round, the front `wide` of the pack get the full bite.
    const count = (one, other, n, wide) => {
        const bite = (a, b) => a.damage * 100 / (100 + b.plates);
        let health = one.health, pack = Array(n).fill(other.health);
        while (health > 1e-6 && pack.length) {
            health -= pack.length * bite(other, one);
            pack = pack.map((left, i) => i < wide ? left - bite(one, other) : left).filter(left => left > 1e-6);
        }
        return [pack.length, Math.max(0, health)];
    };
    for (const one of filmed) for (const other of filmed) for (let n = 2; n <= 12; n++) {
        const { standing, sides } = packFight(one, other, n);
        const [left, health] = count(one, other, n, one.reach && other.health < one.health ? 3 : 1);
        assert.ok(standing === left && Math.abs(sides[0].left - health) < 1e-5, `${one.name}, ${n} ${other.name}`);
    }
    // The Liger has more health than the Nile Croc, so the two are taken one by one. The Tiger has less.
    assert.deepEqual(['liger', 'siberian-tiger'].map(slug => packFight(seen('nile-crocodile'), seen(slug), 2).sides[1].left), ['liger', 'siberian-tiger'].map((slug, i) => packFight(seen('nile-crocodile'), seen(slug), 2, [1, 3][i]).sides[1].left));
    const [elephant, wolf] = ['african-elephant', 'gray-wolf'].map(seen);
    assert.equal(reachRule(ranked) + reachRule(grown), '');
    assert.match(reachRule(filmed), /^Only the Elephant, the Rhino, the Hippo and the Nile Croc hit up to three smaller ones with one bite\..*less health on the card\.$/);
    // What the list says about the time before: five wolves, one by one.
    assert.deepEqual([4, 5].map(n => packFight(elephant, wolf, n, 1).standing), [0, 2]);
    assert.match(pixel.reach.join(' '), /^Since update 1\.10 the Elephant’s bite hits three at once\. Before the update of January 1, 2027, 5 Wolves were enough\.$/);
});

test('packs: what the page says after the fight and what gets sent', () => {
    const said = (one, other, n) => { const { title, detail } = packWords(packFight(seen(one), seen(other), n), n, pixel.short); return title + '. ' + detail; };
    assert.equal(packLink(seen('african-elephant'), seen('gray-wolf'), 8), '#8-gray-wolf/african-elephant');
    assert.equal(said('african-elephant', 'gray-wolf', 8), '8 Wolves win. 2 are still standing. With 7 Wolves the Elephant wins with 148 health left.');
    assert.equal(said('siberian-tiger', 'red-fox', 4), '4 Red Foxes win. 3 are still standing. With 3 Red Foxes it’s a draw.');
    // Two animals have just seen what one of them does.
    assert.equal(said('siberian-tiger', 'gray-wolf', 2), '2 Wolves win. One is still standing.');
    assert.equal(said('african-elephant', 'rhinoceros', 2), '2 Rhinos win. Both are still standing.');
    // Somebody typed another number into the link.
    assert.equal(said('african-elephant', 'gray-wolf', 5), 'Elephant wins with 1128 health left. 5 Wolves aren’t enough.');
    assert.equal(said('african-elephant', 'gorilla', 5), '5 Gorillas win. All 5 are still standing. 4 are enough.');
    assert.equal(said('rhinoceros', 'african-elephant', 3), '3 Elephants win. All 3 are still standing. One is enough.');
    assert.equal(said('siberian-tiger', 'red-fox', 3), 'It’s a draw. 3 Red Foxes and the Tiger fall at the same moment.');
    const sent = n => packWords(packFight(seen('african-elephant'), seen('gray-wolf'), n), n, pixel.short).share;
    assert.equal(sent(8), '8 Wolves beat the Elephant in Pixel Savannah. How many of yours does it take?');
    assert.equal(sent(3), 'The Elephant beats 3 Wolves in Pixel Savannah. How many of yours does it take?');
    const many = [...ranked, ...grown, ...filmed].map(a => packName(a, 3).slice(2));
    for (const name of ['Gray Wolves', 'Wolves', 'Lynxes', 'Red Foxes', 'Buffalo', 'Cape Buffalo', 'Moose', 'Reindeer', 'American Bison', 'Elk', 'White-Tailed Deer', 'Nile Crocs',
        'Hippopotamuses', 'White Rhinoceroses', 'Wildebeests', 'Ostriches', 'Ligers']) assert.ok(many.includes(name), name);
    assert.equal(packName(seen('gray-wolf'), 1), 'Wolf');
});

for (const game of liveGames.filter(g => liveNumbers[g.code])) test(game.short + ' live records, buys, packs and questions', () => {
    const { standings, packSize, upgrades } = require('./helpers/game-cards.cjs');
    const cards = liveNumbers[game.code];
    const roster = game.animals.map(slug => ({ slug, name: slug }));
    const expected = standings(cards, game.animals);
    const ranked = gameRanking(roster, cards);
    const record = a => [a.slug, a.wins, a.losses, a.draws];
    assert.deepEqual(ranked.map(record), expected.map(record));
    assert.deepEqual(firstPair(ranked, game.added, game.first).map(a => a.slug), game.first);
    for (const key of ['price', 'grow']) {
        assert.deepEqual(bestBuys(ranked, key).map(record), upgrades(expected, key).map(record));
    }
    const [best, ...rest] = expected;
    const sizes = rest.map(a => [a.slug, packSize(best, a)]).filter(([, n]) => n);
    assert.deepEqual(packRows(ranked).flatMap(([n, group]) => group.map(a => [a.slug, n])).sort(), sizes.sort());
    const faq = gameQuestions({ ...game, animals: roster }, ranked, longDay(cards.read), cards);
    const names = faq.map(({ q }) => q);
    const answer = q => faq.find(item => item.q === q)?.a;
    const { short } = game, { currency } = cards;
    const bySlug = slug => expected.find(a => a.slug === slug);
    const questions = [
        `What is the best animal in ${game.name}?`, `What are the top 5 animals in ${short}?`,
        `Which animal has the most health in ${short}?`, `Which animal does the most damage in ${short}?`,
        `What is the fastest animal in ${short}?`, `What animals are in ${short}?`,
        'Where do the numbers come from?', 'And in real life?',
        ...game.asked.map(([q]) => q),
        ...game.matchups.map(([, , q]) => `${q} in ${short}?`),
        ...game.profiles.map(([, name]) => `Is the ${name} good in ${short}?`)
    ];
    const free = expected.find(a => a.price === 0);
    if (free && best.wins > free.wins) questions.push(`What should I get first in ${short}?`);
    if (game.group || game.rewards) questions.push(`How do you get ${currency} fast in ${short}?`);
    if (game.codes?.works.length && !game.asked.some(([q]) => /\bcodes\b/i.test(q))) questions.push(`What are the codes for ${short}?`);
    if (best.grow) questions.push(`Which animal grows up fastest in ${short}?`);
    if (best.plates != null) questions.push(`Which animal has the most armor in ${short}?`);
    if (best.swim) questions.push(`Which animal is the best swimmer in ${short}?`);
    if (cards.letters) questions.push(`What does the C on a card in ${short} mean?`);
    if (cards.classes) questions.push(`What do the classes do in ${short}?`);
    if (game.omitted || cards.young) questions.push('What isn’t in the numbers?');
    const { plural } = require('../lib/animal-label.mjs');
    for (const [many, one] of game.packs) {
        const a = bySlug(one), b = bySlug(many);
        if (packSize(a, b) > 1) questions.push(`How many ${plural(b.name)} does it take to beat the ${a.name} in ${short}?`);
    }
    assert.deepEqual(names.sort(), questions.sort());
    assert.equal(new Set(names).size, names.length);
    for (const { q, a } of faq) {
        assert.ok(typeof a === 'string' && a.trim(), q);
        assert.doesNotMatch(q + ' ' + a, /\b(undefined|NaN|Infinity)\b|[—–]/);
    }
    const animals = answer(`What animals are in ${short}?`);
    for (const a of expected) assert.ok(animals.includes(a.name), a.name);
    if (game.except) assert.ok(animals.endsWith(`The game has ${game.listed}: we left out ${game.except}.`));
    assert.ok(answer(questions.find(q => q.startsWith('What is the best animal'))).startsWith(`The ${best.name}. It beats ${best.wins === rest.length ? 'all ' : ''}${best.wins} `));
    for (const [slug, name] of game.profiles) {
        const a = bySlug(slug);
        assert.ok(answer(`Is the ${name} good in ${short}?`).startsWith(`It’s number ${expected.indexOf(a) + 1} of ${expected.length}. It beats ${a.wins} `));
    }
});

test('each populated game has a real date and a complete roster of plausible cards', () => {
    for (const [code, { read, animals, currency }] of Object.entries(liveNumbers)) {
        if (code === 'about') continue;
        const game = liveGames.find(item => item.code === code);
        assert.ok(game, code);
        if (!Object.keys(animals).length && !read) continue;
        assert.match(read, /^\d{4}-\d\d-\d\d$/);
        assert.equal(new Date(read).toISOString().slice(0, 10), read);
        assert.deepEqual(Object.keys(animals).filter(slug => animals[slug].photo !== false).sort(), game.animals.slice().sort());
        const [growth, armor] = ['grow', 'plates'].map(key => Object.values(animals).some(a => a[key] != null));
        assert.ok(gameRanking(game.animals.map(slug => ({ slug })), liveNumbers[code]));
        for (const [slug, card] of Object.entries(animals)) {
            const fields = armor ? { grow: 10000, stamina: 10000 } : growth ? { grow: 10000, swim: 1000 } : { bites: 100, stamina: 10000 };
            if (growth) {
                assert.equal(card.bites, undefined);
                assert.ok(['Herbivore', 'Carnivore', 'Omnivore'].includes(card.diet));
                if ('special' in card) fields.special = 10000;
                if ('fly' in card) fields.fly = 1000;
            }
            for (const [key, max] of Object.entries({ health: 100000, damage: 10000, speed: 1000, ...fields })) {
                assert.ok(Number.isFinite(card[key]) && card[key] > 0 && card[key] <= max, code + '/' + slug + ' ' + key);
            }
            // What can’t be bought has no price, and a sentence of ours says so.
            if (currency && !/wasn’t on sale/.test(card.extra)) assert.ok(Number.isInteger(card.price) && card.price >= 0, code + '/' + slug + ' price');
            if (armor) assert.ok(Number.isInteger(card.plates) && card.plates >= 0, slug);
            if (card.armor != null) assert.ok(Number.isFinite(card.armor) && card.armor >= 0 && card.armor <= 1, slug);
            for (const key of ['class', 'ability', 'does', 'effect']) if (key in card) assert.equal(typeof card[key], 'string', slug);
        }
    }
});

test('what Savannah Life’s answer about the lion says is true on today’s cards', () => {
    const game = liveGames.find(g => g.code === 'savannah'), [, answer] = game.asked.find(([q]) => q === 'How do I get the lion in Savannah Life?');
    const ranked = gameRanking(game.animals.map(slug => ({ slug, name: slug })), liveNumbers.savannah);
    const [lion, wildebeest] = ['african-lion', 'wildebeest'].map(slug => ranked.find(a => a.slug === slug));
    assert.ok(answer.includes(`Save up ${lion.price.toLocaleString('en-US')} coins`) && answer.includes(`grows for ${lion.grow} minutes`) && answer.includes(`costs only ${wildebeest.price.toLocaleString('en-US')}`));
    assert.equal(fight(lion, wildebeest).winner.animal.slug, 'wildebeest');
});

test('Savannah Life’s own answers leave FERAL’s words out, before any page is built', () => {
    const { games } = require('../data/roblox-animal-games.json');
    for (const [question, answer] of games.find(({ code }) => code === 'savannah').asked) assert.doesNotMatch(question + ' ' + answer, /bite|second|amber|stamina/i, question);
});
