'use strict';

// Mystery Fighter (/mystery-fighter): who hides, what a fight tells, and what the server pays for.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/mystery-fighter-test';

const plan = require('../data/mystery-fighters.json');
const about = require('../data/animal-clues.json');
const { FOUND, KINDS, TRIES, addDays, clues, hiddenOn, hide, homeOf, kindOf, known, newRun, newSave, numberOf, payFor, pointsFor, runOf, scoreOf, signs, unhide, weightOf } = require('../astro/src/lib/mystery.mjs');
const { replay } = require('../lib/mystery.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const animal = (s, t, w, gr = 30) => ({ s, t, w, gr });

test('every animal that hides is known, only once, and never two days in a row of the same kind and place', () => {
    assert.equal(new Set(plan.order).size, plan.order.length);
    assert.ok(plan.order.length > 200);
    for (const slug of plan.order) assert.ok(about[slug], slug);
    const type = new Map(require('../animal_stats.json').map((one) => [one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), one.type]));
    for (const [index, slug] of plan.order.entries()) {
        const next = plan.order[(index + 1) % plan.order.length];
        assert.ok(type.has(slug), slug);
        const alike = kindOf({ t: type.get(slug) }) === kindOf({ t: type.get(next) }) && about[slug].in.some((place) => about[next].in.includes(place));
        assert.ok(!alike || index === plan.order.length - 1, `${slug} and then ${next}`);
    }
    // Whatever somebody sends has a word for its kind: without one the page broke on the giant centipede.
    for (const one of require('../animal_stats.json')) assert.ok(KINDS[kindOf({ t: one.type })], `${one.name}: ${one.type}`);
    for (const [slug, { in: places, eats }] of Object.entries(about)) {
        assert.ok(places.length && new Set(places).size === places.length, slug);
        assert.ok(['animals', 'plants', 'both'].includes(eats), slug);
    }
    // No pigs (HALAL.md), and none of the photos that show another animal (January 6 list).
    for (const slug of ['wild-boar', 'warthog', 'giant-forest-hog', 'great-horned-owl', 'iguana', 'anaconda']) assert.ok(!plan.order.includes(slug), slug);
});

test('a day keeps its animal and the first day is number 1', () => {
    assert.equal(hiddenOn(plan.first - 1, plan), null);
    assert.equal(hiddenOn(plan.first, plan), plan.order[0]);
    assert.equal(hiddenOn(plan.first + plan.order.length, plan), plan.order[0]);
    assert.equal(numberOf(plan.first, plan), 1);
});

test('what a fight tells', () => {
    const facts = { lion: { in: ['africa'], eats: 'animals' }, badger: { in: ['africa', 'asia'], eats: 'animals' }, bear: { in: ['asia', 'europe'], eats: 'both' }, moose: { in: ['europe', 'north america'], eats: 'plants' } };
    const lion = animal('lion', 'Mammal', 190), badger = animal('badger', 'Mammal', 14), bear = animal('bear', 'Mammal', 200), moose = animal('moose', 'Marsupial', 500);
    assert.deepEqual(clues(lion, badger, facts), { weight: 'lighter', kind: 'yes', in: 'part', eats: 'yes' });
    assert.deepEqual(clues(bear, lion, facts), { weight: 'same', kind: 'yes', in: 'no', eats: 'part' });
    assert.deepEqual(clues(moose, lion, facts), { weight: 'lighter', kind: 'yes', in: 'no', eats: 'no' });
    assert.equal(weightOf(lion, moose), 'heavier');
    const told = (...tries) => known(tries.map((one) => ({ animal: one, clues: clues(one, badger, facts) })), facts);
    assert.deepEqual(told(lion).in, { is: null, sure: ['africa'], some: [], not: [] });
    // Asia or Europe, and then the moose rules out Europe.
    assert.deepEqual(told(bear).in, { is: null, sure: [], some: ['asia', 'europe'], not: [] });
    assert.deepEqual(told(bear, moose).in.sure, ['asia']);
    assert.equal(told(moose).eats.is, 'animals');
    assert.deepEqual(told(lion, moose).weight, { over: null, under: 190, about: null });
    assert.equal(KINDS[kindOf(moose)], 'Mammal');
    assert.equal(kindOf(animal('lobster', 'Invertebrate', 1)), 'sea');
    assert.equal(homeOf(animal('orca', 'Mammal', 5000, 3)), 'water');
    assert.equal(homeOf(animal('crocodile', 'Reptile', 400, 23)), 'land');
});

test('a run has every animal once, the same for everybody who has its code, and today’s isn’t near', () => {
    for (let day = plan.first; day < plan.first + 40; day += 1) {
        const run = runOf(newRun(day, plan), plan);
        assert.equal(new Set(run).size, run.length);
        assert.ok(run.indexOf(hiddenOn(day, plan)) >= 15);
    }
    // A link somebody sent stays the run it was, also when more animals can hide.
    for (const order of [plan.order, [...plan.order, 'a-new-one']]) assert.deepEqual(runOf('k7m2x', { ...plan, order }).slice(0, 5), ['sea-otter', 'syrian-hamster', 'pangolin', 'stingray', 'chinchilla']);
    assert.equal(scoreOf([1, 2, TRIES]), pointsFor(1, true) + pointsFor(2, true) + pointsFor(TRIES, true));
});

test('nothing that is sent to a friend gives the animal away', () => {
    for (const slug of Object.keys(about)) {
        assert.equal(unhide(hide(slug)), slug);
        assert.ok(!hide(slug).includes(slug.slice(0, 4)), slug);
        assert.match(hide(slug), /^[a-z-]+$/);
    }
    assert.equal(unhide('<script>'), unhide('script'));
    assert.equal(signs({ end: 'loss', clues: { weight: 'heavier', kind: 'yes', in: 'part', eats: 'no' } }), '💀🔼🟩🟨⬛');
    assert.ok(FOUND);
});

test('points, pay and days in a row', () => {
    assert.deepEqual([1, 4, TRIES].map((tries) => pointsFor(tries, true)), [800, 500, 100]);
    assert.equal(pointsFor(TRIES, false), 0);
    assert.deepEqual(payFor(500, 1), { coins: 600, xp: 110, lines: [{ key: 'finish', coins: 100, xp: 60 }, { key: 'found', coins: 500, xp: 50 }] });
    const save = newSave();
    const days = addDays(save, [{ day: 5, tries: ['b', 'c'], found: true }, { day: 4, tries: ['a'], found: true }]);
    assert.deepEqual(days.map(({ day, streak }) => [day, streak]), [[4, 1], [5, 2]]);
    assert.deepEqual([save.last, save.streak, save.played, save.found, save.days], [5, 2, 2, 2, [[4, 1], [5, 2]]]);
    // The same day never pays again.
    assert.equal(addDays(save, [{ day: 5, tries: ['b', 'c'], found: true }]).length, 0);
    assert.equal(days[1].lines.at(-1).key, 'streak');
});

test('the server only takes a game that could have been played', () => {
    const day = plan.first;
    const secret = plan.order[0];
    const others = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const fighters = { land: new Map([secret, ...others].map((slug) => [slug, {}])), water: new Map([['shark', {}]]) };
    const check = (tries, when = day) => replay({ day: when, tries }, fighters);
    assert.deepEqual(check(['a', secret]), { day, tries: ['a', secret], found: true, points: 700 });
    assert.deepEqual(check(others), { day, tries: others, found: false, points: 0 });
    assert.equal(check(['a', 'b']), null); // not finished
    assert.equal(check([secret, 'a']), null); // went on after finding it
    assert.equal(check(['a', 'a', secret]), null); // the same one twice
    assert.equal(check(['shark', secret]), null); // can’t fight on land
    assert.equal(check([...others, secret]), null); // a ninth try
    assert.equal(check([secret], day - 1), null); // before the game existed
    for (const bad of [null, 'a', [], [7], [null]]) assert.equal(check(bad), null);
});

test('an account is paid once for a day, and nothing else in its save moves', async t => {
    t.mock.method(require('../lib/models/GameRound'), 'find', () => ({ lean: () => [] }));
    t.mock.method(require('../lib/models/GameRound'), 'insertMany', async () => {});
    const mongoose = require('mongoose');
    const User = require('../lib/models/User');
    const RewardClaim = require('../lib/models/RewardClaim');
    const SaveBackup = require('../lib/models/SaveBackup');
    const siteEvents = require('../lib/site-events');
    const { claimMystery } = require('../lib/rewards');
    const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
    const user = new User({ username: 'player', email: 'player@example.com', password: 'x'.repeat(12), level: 5, xp: 3, battlePoints: 900 });
    const kept = [[mongoose, 'startSession'], [User, 'findById'], [User.prototype, 'save'], [RewardClaim, 'create'], [SaveBackup, 'updateOne'], [siteEvents, 'recordSiteEvent']].map(([owner, name]) => [owner, name, owner[name]]);
    const claims = [];
    mongoose.startSession = async () => ({ withTransaction: async (work) => work(), endSession: async () => {} });
    User.findById = () => ({ session: async () => user, then: (resolve, reject) => Promise.resolve(user).then(resolve, reject) });
    User.prototype.save = async function save() { return this; };
    RewardClaim.create = async (docs) => { claims.push(...docs.map((doc) => doc.claimKey)); return docs; };
    SaveBackup.updateOne = async () => {};
    siteEvents.recordSiteEvent = async () => {};
    try {
        const day = plan.first + 9;
        const now = dayStart(day) + 5 * 3600000;
        const game = (on, tries) => ({ day: on, tries: [...tries, hiddenOn(on, plan)], found: true });
        const first = await claimMystery('one', [game(day - 1, ['moose']), game(day, ['moose', 'goose'])], now);
        // 100 + 700, then 100 + 600 and 20 for the second day in a row
        assert.equal(first.coins - first.levelCoins, 1520);
        assert.equal(user.battlePoints, 900 + first.coins);
        assert.deepEqual([user.economy.mystery.streak, user.economy.mystery.found, user.economy.mystery.days], [2, 2, [[day - 1, 2], [day, 3]]]);
        const before = user.battlePoints;
        for (const again of [game(day, []), game(day - 1, [])]) assert.deepEqual((await claimMystery('one', [again], now)).days, []);
        assert.equal(user.battlePoints, before);
        // Two days later: the day in between can still be added, the one before it can't.
        const later = await claimMystery('one', [game(day + 1, []), game(day + 2, [])], now + 2 * 86400000);
        assert.equal(later.days.length, 2);
        assert.equal(claims.length, 4);
        assert.equal(new Set(claims).size, 4);
        assert.equal(later.economy.extreme.played, 0);
    } finally { for (const [owner, name, was] of kept) owner[name] = was; }
});

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
test('Google and the rest of the site know the page', { skip: !fs.existsSync(path.join(dist, 'mystery-fighter.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = html('mystery-fighter.html');
    assert.match(page, /<title>Guess the Animal: a Daily Game Like Wordle \| Mystery Fighter<\/title>/);
    assert.ok(page.includes('<link rel="canonical" href="https://animalbattlestats.com/mystery-fighter"') && !/content="noindex/.test(page));
    const picture = /<meta property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/games\/mystery-fighter\/preview\.jpg)/.exec(page);
    assert.ok(picture && fs.existsSync(path.join(root, picture[1])));
    assert.ok(html('sitemap.xml').includes('https://animalbattlestats.com/mystery-fighter<'));
    assert.ok(html('llms.txt').includes('/mystery-fighter)'));
    for (const name of ['extreme-diff.html', 'games.html', 'animal-of-the-day.html', 'random-animal-generator.html', 'rewards.html', 'index.html', 'tier-list.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare.html']) assert.ok(html(name).includes('href="/mystery-fighter"'), name);
});

test('the endless ones have their own pages, and Google knows them', { skip: !fs.existsSync(path.join(dist, 'mystery-fighter', 'unlimited.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    for (const [game, title] of [['mystery-fighter', 'Guess the Animal Unlimited: a Free Game With No Daily Limit'], ['rare-spawn', 'Rare Spawn Unlimited: Free Animal Trivia With No Daily Limit']]) {
        const page = html(`${game}/unlimited.html`);
        assert.ok(page.includes(`<title>${title}</title>`), game);
        assert.ok(page.includes(`<link rel="canonical" href="https://animalbattlestats.com/${game}/unlimited"`) && !/content="noindex/.test(page));
        assert.ok(html('sitemap.xml').includes(`https://animalbattlestats.com/${game}/unlimited<`));
        assert.ok(html('llms.txt').includes(`/${game}/unlimited)`));
        for (const name of [`${game}.html`, 'index.html', 'stats/snow-leopard.html']) assert.ok(html(name).includes(`href="/${game}/unlimited"`), `${name} links to it`);
    }
});

test('the page says how it works and shows nothing of today', () => {
    const page = read('astro/src/pages/mystery-fighter.astro');
    const script = read('astro/src/scripts/mystery-fighter.js');
    assert.match(page, /has nothing to do with The New York Times/);
    assert.doesNotMatch(page + script, /console\.log/);
    // Whoever hides is not named before the end, not even for a screen reader.
    assert.match(script, /'\[data-tag="them"\] b'\)\.textContent = '\?\?\?'/);
});
