'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepare, apply } = require('../scripts/new-game-animal.mjs');
const { fight } = require('../astro/src/lib/game-fight.mjs');
const { standings } = require('./helpers/game-cards.cjs');
const { games, numbers } = require('./fixtures/game-cards.json');
const { latestDay } = require('../lib/game-day.mjs');

const now = Date.parse('2027-01-05T15:15:00Z'), open = latestDay(now);
const time = { read: '2027-01-05', updated: '2027-01-05T14:59:26.571Z', all: false };
const newCard = { slug: 'cape-buffalo', name: 'Cape Buffalo', health: 425, damage: 24, bites: .9, speed: 28,
    stamina: 80, class: 'Tank', price: 16000, lb: 1543, region: 'Savannah', ability: 'Charge', does: 'runs at its target' };
const gameKeys = { feral: 'feral-animal-survival', savannah: 'savannah-life', pixel: 'pixel-savannah' };
const pretty = value => JSON.stringify(value, null, 2).replaceAll('\n', '\r\n') + '\r\n';
const files = {
    numbers: pretty(numbers),
    games: pretty({ games: games.map(g => ({ ...g, read: numbers[g.code].read, key: gameKeys[g.code], pages: g.code === 'feral' })) }),
    days: pretty(Object.fromEntries(games.map(g => [g.code, { first: open - 1, days: [['giraffe'], ['african-lion'], ['cougar']], best: [600, 610, 620] }]))),
    codes: '{}\n', clips: '{}\n',
    news: '[\n    { "at": "2027-01-01T12:00:00Z", "words": "Earlier.", "href": "/" }\n]\n',
    google: "export const NEW_ANIMALS = ['/tier-list/feral-animal-survival/giraffe'];\n"
};
const roster = (writes, code) => JSON.parse(writes.games).games.find(g => g.code === code);
const update = (data, before = files) => prepare('feral', { ...time, ...data }, before, now);
const fresh = () => update({ new: newCard });

test('rejects malformed cards and unknown fields before writing', () => {
    for (const [patch, message] of [
        [{ read: '2027-02-29' }, /real date/], [{ updated: '2027-01-01' }, /timestamp/],
        [{ all: 1 }, /true or false/], [{ price: 10 }, /Unknown field/],
        [{ new: { ...newCard, slug: 'giraffe' } }, /already/],
        [{ new: { ...newCard, slug: 'no-such-photo' } }, /guest-animals\.json.*credit/],
        [{ new: { ...newCard, slug: require('../astro/src/lib/extreme-diff.mjs').NEVER_OURS[0] } }, /excluded/],
        [{ new: { ...newCard, damage: '4' } }, /damage/], [{ new: { ...newCard, lb: 0 } }, /lb/],
        [{ new: { ...newCard, rage: { under: .2 } } }, /rage.faster/],
        [{ new: { ...newCard, class: 'Unknown' } }, /class/],
        [{ new: newCard, hour: 0 }, /hour/], [{ new: newCard, rewards: [1, null] }, /rewards/],
        [{ changed: { misspelled: { price: 20 } } }, /Unknown slug/],
        [{ changed: { giraffe: { hit: 1 } } }, /Unknown field/],
        [{ classes: { Tank: { first: .5 } } }, /Unknown field/], [{ classes: { Tanks: {} } }, /class/],
        [{ answers: [['Question?', '']] }, /plain text/]
    ]) assert.throws(() => update(patch), message);
    for (const key of ['health', 'damage', 'bites', 'price', 'speed', 'stamina', 'lb']) {
        const card = { ...newCard };
        delete card[key];
        assert.throws(() => update({ new: card }), new RegExp('Missing new.' + key));
    }
    assert.throws(() => prepare('unknown', time, files, now), /Game must/);
});

test('three different safe fights, both close results, and the tiger if the lion gives away an answer', () => {
    const { writes, report } = fresh();
    const game = roster(writes, 'feral'), cards = JSON.parse(writes.numbers).feral;
    assert.equal(cards.read, numbers.feral.read);
    assert.equal(cards.animals[newCard.slug].read, time.read);
    assert.equal(cards.animals[newCard.slug].since, time.read);
    assert.equal(cards.updated, time.updated);
    assert.equal(game.listed, Object.keys(cards.animals).length);
    assert.deepEqual(game.profiles[0], ['cape-buffalo', 'cape buffalo']);
    const ranked = standings(cards, game.animals);
    const me = ranked.find(a => a.slug === newCard.slug);
    const rivals = ranked.filter(a => a !== me && !['giraffe', 'african-lion'].includes(a.slug));
    const margin = foe => {
        const winner = fight(me, foe).winner;
        return winner.left / (winner.animal.health * (1 + (winner.animal.armor || 0)));
    };
    const closest = side => rivals.filter(a => fight(me, a).winner?.animal === (side ? me : a)).sort((a, b) => margin(a) - margin(b))[0].slug;
    const front = game.matchups.slice(0, 3).map(([slug, other]) => {
        assert.equal(slug, me.slug);
        return other;
    });
    assert.deepEqual(front, [closest(true), closest(false), 'siberian-tiger']);
    assert.deepEqual(game.first, [me.slug, front[0]]);
    assert.ok(report.some(line => line.includes('ten updates') && line.includes('Tuesday or Friday')));
    assert.ok(report.some(line => line.includes('the Cape Buffalo costs 16,000.')));
    assert.ok(report.includes('What beats the Cape Buffalo in FERAL?'));
    const page = '/tier-list/feral-animal-survival/cape-buffalo';
    assert.ok(writes.google.includes(page));
    assert.deepEqual(JSON.parse(writes.news)[0], { at: new Date(now).toISOString(), words: 'The cape buffalo is in FERAL now. What beats it?', href: page });
    assert.deepEqual(JSON.parse(writes.numbers).pixel, numbers.pixel);
    assert.deepEqual(roster(writes, 'savannah'), roster(files, 'savannah'));
    assert.doesNotMatch(writes.numbers + writes.games, /(?<!\r)\n/);
});

test('successive updates keep old answers and pages, clear card dates on a full read and remember a break in the pattern', () => {
    const first = fresh().writes;
    const second = update({ read: '2027-01-06', updated: '2027-01-06T14:59:00Z', all: true,
        new: { ...newCard, name: 'Moose', slug: 'moose', damage: 19 }, hour: 900, seen: '2027-01-06',
        changed: { giraffe: { stamina: 82 } }, classes: { Tank: { armor: .12 } },
        answers: { 'A new question?': 'New answer.' } }, { ...files, ...first }).writes;
    const game = roster(second, 'feral'), cards = JSON.parse(second.numbers).feral, answers = new Map(game.asked);
    assert.equal(cards.read, '2027-01-06');
    assert.ok(Object.values(cards.animals).every(card => !card.read));
    assert.equal(cards.animals.giraffe.stamina, 82);
    assert.equal(cards.classes.Tank.armor, .12);
    assert.deepEqual(game.added, ['giraffe', 'cape-buffalo', 'moose']);
    assert.equal(answers.get('A new question?'), 'New answer.');
    const plan = name => answers.get(`How do I get the ${name} in FERAL fast?`);
    assert.deepEqual(plan('cape buffalo'), { ...plan('giraffe'), to: 'cape-buffalo' });
    assert.deepEqual(plan('moose'), { ...plan('giraffe'), to: 'moose', hour: 900, seen: '2027-01-06' });
    const history = 'When is the next FERAL update?';
    assert.match(answers.get(history), /January 6, 2027, eleven updates.*the Giraffe, the Cape Buffalo and the Moose\./);
    assert.doesNotMatch(answers.get(history), /Tuesday|Friday/);
    for (const slug of game.added) assert.ok(second.google.includes('/' + slug + "'"));
    const third = update({ updated: '2027-01-08T15:00:00Z', read: '2027-01-08',
        new: { ...newCard, name: 'Zebra', slug: 'zebra', health: 1, damage: 1, price: 0 } }, { ...files, ...second }).writes;
    const final = roster(third, 'feral');
    assert.equal(new Set(final.matchups.slice(0, 3).map(pair => pair[1])).size, 3);
    assert.doesNotMatch(new Map(final.asked).get(history), /Tuesday|Friday/);
});

test('a correction replaces an exact question, has no announcement and leaves the roster alone', () => {
    const q = 'What does First Dash do in FERAL?';
    const { writes, report } = update({ changed: { giraffe: { damage: 31 } }, answers: [[q, 'A corrected answer.']] });
    const game = roster(writes, 'feral');
    assert.deepEqual(game.animals, roster(files, 'feral').animals);
    assert.deepEqual(game.asked.filter(([key]) => key === q), [[q, 'A corrected answer.']]);
    assert.ok(report.includes('A corrected answer.') && report[0].includes('Giraffe'));
    assert.deepEqual(Object.keys(writes), ['numbers', 'games']);
});

test('a changed result cannot give away an open answer in the opening or first three fights', () => {
    const { writes } = update({ changed: { giraffe: { health: 100 } } });
    const game = roster(writes, 'feral');
    const list = standings(JSON.parse(writes.numbers).feral, game.animals);
    for (const [a, b] of [game.first, ...game.matchups.slice(0, 3)]) {
        const [one, two] = [a, b].map(slug => list.find(animal => animal.slug === slug));
        const { winner } = fight(one, two);
        if (winner) assert.ok(!['giraffe', 'african-lion'].includes(winner.animal === one ? b : a));
    }
});

test('Savannah Life and Pixel Savannah link to the list and keep the exclusion count', () => {
    for (const [code, animal] of [
        ['savannah', { slug: 'cougar', name: 'Cougar', health: 270, damage: 20, grow: 24, speed: 45, swim: 6, diet: 'Carnivore', price: 8100 }],
        ['pixel', { slug: 'bison', name: 'Bison', health: 850, damage: 48, plates: 35, speed: 45, stamina: 81, grow: 32, price: 10100, diet: 'Herbivore', ability: 'Charge', does: 'runs at its target' }]
    ]) {
        const { writes } = prepare(code, { ...time, new: animal }, files, now);
        const game = roster(writes, code);
        assert.equal(game.listed, roster(files, code).listed + 1);
        assert.equal(game.added.at(-1), animal.slug);
        assert.equal(game.first[0], animal.slug);
        assert.equal(JSON.parse(writes.news)[0].href, '/tier-list/' + game.key + '#' + game.first.join('/'));
        assert.ok(!writes.google);
        assert.throws(() => prepare(code, { ...time, new: { ...animal, bites: 1 } }, files, now), /Unknown field/);
    }
});

test('a credited guest can join Pixel Savannah without getting a daily slot or a stats page', () => {
    const copy = structuredClone(numbers);
    const card = copy.pixel.animals.liger;
    delete copy.pixel.animals.liger;
    delete card.photo;
    delete card.extra;
    const lists = JSON.parse(files.games);
    const pixel = lists.games.find(g => g.code === 'pixel');
    pixel.matchups = pixel.matchups.filter(pair => !pair.includes('liger'));
    pixel.first = pixel.matchups[0].slice(0, 2);
    pixel.listed--;
    const { writes } = prepare('pixel', { ...time, new: { ...card, slug: 'liger', price: 12000 } },
        { ...files, numbers: pretty(copy), games: pretty(lists) }, now);
    const game = roster(writes, 'pixel');
    assert.equal(JSON.parse(writes.numbers).pixel.animals.liger.photo, false);
    assert.ok(!game.animals.includes('liger') && !game.added.includes('liger'));
    assert.equal(game.profiles[0][0], 'liger');
    assert.ok(!writes.google);
});

test('trials and errors after either child process restore all original bytes, including local edits', () => {
    const paths = { numbers: 'data/game-numbers.json', games: 'data/roblox-animal-games.json', days: 'data/game-days.json',
        codes: 'data/game-day-codes.json', clips: 'data/game-clips.json', news: 'data/news-lines.json', google: 'astro/src/lib/google.mjs' };
    const before = Object.fromEntries(Object.entries(paths).map(([key, path]) => [path, files[key]]));
    const prepared = fresh();
    for (const fail of [0, 1, 2]) {
        const disk = { ...before };
        let count = 0;
        const io = { read: path => disk[path], write: (path, data) => { disk[path] = data; }, log() {}, run(args) {
            if (!count) {
                assert.deepEqual(args, ['scripts/build-game-days.mjs', 'feral', '--keep', 'open']);
                disk[paths.days] += '\n';
                disk[paths.codes] = 'changed';
                disk[paths.clips] = 'changed';
            } else assert.ok(args.includes('--test'));
            if (++count === fail) throw new Error('simulated failure');
        } };
        const attempt = () => apply('feral', true, files, prepared, io);
        if (fail) assert.throws(attempt, /simulated failure/);
        else attempt();
        assert.deepEqual(disk, before);
        assert.equal(count, fail || 2);
    }
});
