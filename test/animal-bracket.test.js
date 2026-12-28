'use strict';

// The animal bracket (/animal-bracket): every bracket there is, filling one in, links, what the server pays for, and the paper.
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/animal-bracket-test';

const engine = require('../js/battle-engine.js');
const { brackets, themes } = require('../data/animal-brackets.json');
const { FIGHTS, MOST, PAY, ROUNDS, after, before, decode, encode, factsOf, pairOf, pick, play, readLink, roundOf, score, whyOf, winnersOf } = require('../astro/src/lib/bracket.mjs');
const { fightersOf } = require('../lib/extreme.js');
const { finished } = require('../lib/bracket.js');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const lite = path.join(dist, 'data/animals-lite.json');
const built = { skip: !fs.existsSync(lite) && 'dist/ isn’t built' };
const roster = () => JSON.parse(fs.readFileSync(lite, 'utf8'));
const sixteen = Array.from({ length: 16 }, (_, index) => `a${index}`);

test('a bracket has 16 different animals, and one that was printed never changes', () => {
    const known = new Set(require('../animal_stats.json').map((one) => one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')));
    for (const [index, { theme, animals }] of brackets.entries()) {
        assert.ok(themes[theme], `No. ${index + 1}: ${theme}`);
        assert.equal(new Set(animals).size, 16, `No. ${index + 1}`);
        for (const slug of animals) assert.ok(known.has(slug), `No. ${index + 1}: ${slug}`);
    }
    for (const { face } of Object.values(themes)) assert.ok(known.has(face), face);
    assert.equal(new Set(brackets.map(({ animals }) => [...animals].sort().join())).size, brackets.length);
    // People have these on paper and in their chats. New ones go to the end of data/animal-brackets.json.
    assert.equal(crypto.createHash('sha256').update(JSON.stringify(brackets.slice(0, 61))).digest('hex').slice(0, 16), '9e7e78abe0f2642c');
});

test('who is left out: pigs, dogs people keep, and the three animals whose photo shows another one', () => {
    const inside = new Set(brackets.flatMap(({ animals }) => animals));
    for (const slug of ['great-horned-owl', 'iguana', 'anaconda']) assert.ok(!inside.has(slug), slug);
    for (const slug of inside) assert.doesNotMatch(slug, /\b(pig|hog|boar|warthog|peccary|swine)\b|shepherd|bulldog|terrier|retriever|husky|mastiff|rottweiler|doberman|hound|kangal/, slug);
});

test('everybody can fight there, nobody ever draws, and simple rules don’t fill it in', built, () => {
    const models = fightersOf(roster());
    const weight = new Map(roster().map((animal) => [animal.s, animal.w]));
    for (const [index, { theme, animals }] of brackets.entries()) {
        const { arena } = themes[theme];
        const fighters = models[arena];
        for (const slug of animals) assert.ok(fighters.has(slug), `No. ${index + 1}: ${slug}`);
        for (const a of animals) for (const b of animals) {
            if (a < b) assert.notEqual(engine.outcome(engine.compareGroups(fighters.get(a), fighters.get(b), 1, 1, { arena }).probability), 'draw', `No. ${index + 1}: ${a} and ${b}`);
        }
        const fights = play(engine, fighters, animals, arena);
        const heavier = [];
        for (let fight = 0; fight < FIGHTS; fight += 1) { const [a, b] = pairOf(animals, heavier, fight); heavier.push(weight.get(a) >= weight.get(b) ? a : b); }
        const { count } = score(heavier, fights);
        assert.ok(count >= 6 && count <= 12, `No. ${index + 1}: always taking the heavier one gets ${count} right`);
    }
});

test('where the fights lead', () => {
    assert.equal(MOST, 32);
    assert.deepEqual(ROUNDS.map(({ from, to }) => to - from), [8, 4, 2, 1]);
    assert.deepEqual([0, 7, 8, 11, 12, 13, 14].map(roundOf), [0, 0, 1, 1, 2, 2, 3]);
    for (let index = 8; index < FIGHTS; index += 1) for (const from of before(index)) assert.equal(after(from), index);
    assert.equal(after(14), null);
    // The upper one always wins: the first animal takes everything.
    const all = Array(FIGHTS).fill(0);
    assert.deepEqual(winnersOf(sixteen, all).slice(8), ['a0', 'a4', 'a8', 'a12', 'a0', 'a8', 'a0']);
    assert.deepEqual(winnersOf(sixteen, Array(FIGHTS).fill(null)), Array(FIGHTS).fill(undefined));
});

test('a changed answer throws the old winner out of every later round, and nobody else', () => {
    const all = Array(FIGHTS).fill(0);
    const next = pick(sixteen, all, 0, 1);
    assert.deepEqual([next[0], next[8], next[12], next[14]], [1, null, null, null]);
    assert.deepEqual(next.filter((side) => side === null).length, 3);
    // Out in its second fight already: only that one is open again.
    const early = pick(sixteen, all, 8, 1);
    assert.deepEqual(early.map((side, index) => (side === null ? index : null)).filter((index) => index !== null), [12, 14]);
    assert.deepEqual(pick(sixteen, early, 0, 1).filter((side) => side === null).length, 2);
    assert.deepEqual(pick(sixteen, all, 0, 0), all);
});

test('points: 1, 2, 4 and 8 for a right answer, 32 in all', () => {
    const fights = winnersOf(sixteen, Array(FIGHTS).fill(0)).map((winner) => ({ winner }));
    assert.deepEqual([score(winnersOf(sixteen, Array(FIGHTS).fill(0)), fights).points, score([], fights).points], [32, 0]);
    const first = winnersOf(sixteen, [1, ...Array(14).fill(0)]);
    // a1 instead of a0: wrong in all four rounds.
    assert.deepEqual([score(first, fights).count, score(first, fights).points], [11, 17]);
});

test('a question shows the weight and size of both animals, and speed only when it is known of both', () => {
    const lion = { w: 190, len: 250, ht: 120, v: 22.2 };
    const gorilla = { w: 195, len: 150, ht: 150, v: 11.1 };
    assert.deepEqual(factsOf([lion, gorilla]), [{ weight: '419 lb', size: '8.2 ft long', speed: '50 mph' }, { weight: '430 lb', size: '4.9 ft tall', speed: '25 mph' }]);
    assert.deepEqual(factsOf([lion, { w: 6, len: 360 }]).map(({ weight, speed }) => [weight, speed]), [['419 lb', ''], ['13 lb', '']]);
    // Two bugs are in grams, a small one next to a big animal in ounces.
    const spans = [{ w: 0.15, len: 25, labels: { length: 'Leg span' } }, { w: 0.0005, len: 9.5, labels: { length: 'Wingspan' } }];
    assert.deepEqual(factsOf(spans).map(({ size }) => size), ['9.8 in leg span', '3.7 in wingspan']);
    assert.deepEqual(factsOf([{ w: 0.15, len: 25 }, { w: 0.00007, len: 1.2 }]).map(({ weight, size }) => [weight, size]), [['150 g', '9.8 in long'], ['0.07 g', '0.5 in long']]);
    assert.equal(factsOf([{ w: 6, len: 360 }, { w: 0.004, len: 3.5 }])[1].weight, '0.14 oz');
    assert.deepEqual(factsOf([{ w: 0.03, len: 20 }, { w: 0.034, len: 7.8 }]).map(({ weight }) => weight), ['30 g', '34 g']);
});

test('every question has facts about both, and every fight says why it ended like that', built, () => {
    const models = fightersOf(roster());
    const animalOf = new Map(roster().map((animal) => [animal.s, animal]));
    for (const [index, { theme, animals }] of brackets.entries()) {
        const { arena } = themes[theme];
        for (const fight of play(engine, models[arena], animals, arena)) {
            const [left, right] = factsOf(fight.pair.map((slug) => animalOf.get(slug)));
            for (const { weight, size } of [left, right]) assert.ok(/^(0\.\d+|[1-9][\d.,]*) (lb|oz|g)$/.test(weight) && /^(0\.\d|[1-9][\d.,]*) (ft|in) (long|tall|leg span|wingspan)$/.test(size), `No. ${index + 1}: ${fight.pair}: ${weight}, ${size}`);
            assert.equal(Boolean(left.speed), Boolean(right.speed));
            const why = whyOf(engine, models[arena], fight, arena);
            assert.ok(/^[A-Z].{8,130}\.$/.test(why) && !/undefined|NaN|Infinity|It’s .* is /.test(why), `No. ${index + 1}: ${fight.pair}: ${why}`);
        }
    }
});

test('a link names the bracket and carries a friend’s answers', () => {
    for (const picks of [Array(FIGHTS).fill(0), Array(FIGHTS).fill(1), [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1, 1, 0]]) {
        assert.match(encode(picks), /^[0-7][0-9a-f]{3}$/);
        assert.deepEqual(decode(encode(picks)), picks);
        assert.deepEqual(readLink(`#7-${encode(picks)}`, 78), { id: 7, friend: picks });
    }
    assert.deepEqual(readLink('#12', 78), { id: 12, friend: null });
    for (const bad of ['', '#', '#0', '#79', '#all', '#7-', '#7-zzzz', '#-1', '#1.5', null]) assert.equal(readLink(bad, 78).id, null, String(bad));
    for (const bad of ['', 'ffff', '8000', '12', null]) assert.equal(decode(bad), null, String(bad));
});

test('the server only takes finished brackets that exist, and doesn’t look at anything else', () => {
    assert.deepEqual(finished([{ id: 5, picks: '2f0a' }, { id: 1, picks: '0000', points: 999 }, { id: 5, picks: '7fff' }]), [5, 1]);
    for (const bad of [null, 7, 'x', {}, [], { id: 5 }, { id: 0, picks: '0000' }, { id: brackets.length + 1, picks: '0000' }, { id: '5', picks: '0000' }, { id: 5, picks: 'ffff' }, { id: 5, picks: [0, 1] }, { id: 1.5, picks: '0000' }]) assert.deepEqual(finished([bad]), [], JSON.stringify(bad));
});

test('an account is paid the same for every bracket, once a day, and each bracket counts once', async () => {
    const mongoose = require('mongoose');
    const User = require('../lib/models/User');
    const RewardClaim = require('../lib/models/RewardClaim');
    const SaveBackup = require('../lib/models/SaveBackup');
    const siteEvents = require('../lib/site-events');
    const { claimBracket } = require('../lib/rewards');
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
        const now = Date.UTC(2026, 11, 28, 12);
        const first = await claimBracket('one', [3, 1], now);
        assert.deepEqual([first.coins - first.levelCoins, first.xp, first.bracket], [PAY.coins, PAY.xp, PAY]);
        assert.deepEqual(first.economy.bracket, { paid: true, done: [3, 1] });
        assert.equal(user.battlePoints, 900 + first.coins);
        const before = user.battlePoints;
        // Another one on the same day counts, but pays nothing. The same one again does nothing at all.
        const second = await claimBracket('one', [7], now + 3600000);
        assert.deepEqual([second.bracket, second.economy.bracket.done], [null, [3, 1, 7]]);
        assert.equal((await claimBracket('one', [7], now + 90000000)).duplicate, true);
        assert.equal(user.battlePoints, before);
        const next = await claimBracket('one', [8], now + 86400000);
        assert.equal(next.coins - next.levelCoins, PAY.coins);
        assert.equal(claims.length, 2);
        assert.equal(new Set(claims).size, 2);
        assert.equal(next.economy.extreme.played, 0);
        const nfl = finished([{ id: 'nfl', picks: '7fff' }]);
        const football = await claimBracket('one', nfl, now + 2 * 86400000);
        assert.deepEqual(football.bracket, PAY);
        assert.ok(football.economy.bracket.done.includes('nfl'));
        assert.equal((await claimBracket('one', [9], now + 2 * 86400000)).bracket, null);
        assert.equal((await claimBracket('one', nfl, now + 3 * 86400000)).duplicate, true);
        assert.equal(claims.length, 3);
    } finally { for (const [owner, name, was] of kept) owner[name] = was; }
});

test('a right answer never pays: it is a quiz, and nobody is asked to say what will happen for a reward', () => {
    assert.deepEqual(Object.keys(PAY), ['coins', 'xp']);
    for (const file of ['astro/src/pages/animal-bracket.astro', 'astro/src/components/AnimalBracket.astro', 'astro/src/scripts/animal-bracket.js', 'astro/src/scripts/bracket-pay.js']) assert.doesNotMatch(read(file).replace(/^\s*\/\/.*$/gm, ''), /\bpredict|\bguess (who|the|which)/i, file);
});

test('the paper is words only, and nothing on the page borrows another tournament’s name', () => {
    const paper = read('astro/src/components/BracketPaper.astro');
    assert.doesNotMatch(paper, /<img|<svg|background-image|url\(/);
    for (const file of ['astro/src/pages/animal-bracket.astro', 'astro/src/components/AnimalBracket.astro', 'astro/src/scripts/animal-bracket.js', 'astro/src/components/BracketPaper.astro']) assert.doesNotMatch(read(file), /\bmadness\b|\bpool\b|\bprize/i, file);
    assert.match(read('scripts/render/package-render.js'), /astro\/src\/lib\/bracket\.mjs/);
});

test('Google and the rest of the site know the page', { skip: !fs.existsSync(path.join(dist, 'animal-bracket.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = html('animal-bracket.html');
    assert.match(page, /<title>Animal Bracket[^<]{10,50}<\/title>/);
    assert.ok(page.includes('<link rel="canonical" href="https://animalbattlestats.com/animal-bracket"') && !/content="noindex/.test(page));
    const picture = /<meta property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/games\/animal-bracket\/preview\.jpg)/.exec(page);
    assert.ok(picture && fs.existsSync(path.join(root, picture[1])));
    // The first bracket is there without a script, on the page and on the paper.
    const names = new Map(roster().map((animal) => [animal.s, animal.n]));
    for (const slug of brackets[0].animals) assert.ok(page.split(names.get(slug)).length > 2, slug);
    for (let number = 1; number <= brackets.length; number += 1) assert.ok(page.includes(`href="#${number}"`), `No. ${number}`);
    assert.ok(html('sitemap.xml').includes('https://animalbattlestats.com/animal-bracket<'));
    assert.ok(html('llms.txt').includes('/animal-bracket)'));
    for (const name of ['tournament.html', 'games.html', 'mystery-fighter.html', 'rewards.html', 'tier-list.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare.html']) assert.ok(html(name).includes('href="/animal-bracket"'), name);
});
