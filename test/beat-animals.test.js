'use strict';

// Animals I could beat in a fight (/animals-i-could-beat-in-a-fight): the lists, what the numbers say to somebody's picks, links, the poll, what the
// server pays for and what it counts.
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/beat-animals-test';

const { LISTS, PAY, POLL, SIZE, TIERS, between, isDone, judge, linkOf, readLink, says, takesOn, tierOf, verdict, worst } = require('../astro/src/lib/beat.mjs');
const beat = require('../lib/beat.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const known = new Set(require('../animal_stats.json').map((one) => one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')));

test('every list has 20 animals, nobody is in two of them, and a list that is out never changes', () => {
    const all = LISTS.flat();
    assert.ok(LISTS.length >= 5);
    for (const list of LISTS) assert.equal(list.length, SIZE);
    assert.equal(new Set(all).size, all.length);
    for (const slug of all) {
        assert.ok(known.has(slug), slug);
        assert.doesNotMatch(slug, /(^|-)(boar|hog|pig|warthog)(-|$)|megalodon|human/);
        assert.ok(says(slug).length > 2 && says(slug).length <= 44, `${slug} says something short`);
        assert.equal(says(slug), says(slug).toLowerCase().replaceAll('of me?', 'of ME?'), slug);
    }
    // People have lists by their number in their chats and pictures.
    const print = (list) => crypto.createHash('sha256').update(list.join(' ')).digest('hex').slice(0, 12);
    assert.deepEqual(LISTS.slice(0, 5).map(print), ['c0847a8e8eec', '6b429a20f8b7', '0208455f55ed', '48ec1ddc86ce', '5ae3afd4af0c']);
});

test('the numbers judge a list: brave is delusional, shy is too humble, and the numbers’ own list is neither', () => {
    const wins = [97, 38, 91, 17, 96, 61, 41, 24, 92, 56, 72, 8, 54, 17, 75, 42, 2, 1, 1, 1];
    const own = wins.map(tierOf).join('');
    assert.equal(own, '03030123021423124444');
    assert.deepEqual([100, 90, 89, 60, 59, 40, 39, 10, 9, 0].map(tierOf), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    const [honest, brave, shy] = [own, '0'.repeat(20), '4'.repeat(20)].map((picks) => judge(picks, wins));
    assert.deepEqual([honest.delusion, honest.humble, honest.said, honest.real], [0, 0, 7, 9]);
    assert.ok([...honest.over, ...honest.off].every((one) => one === 0));
    assert.deepEqual([brave.delusion, brave.humble, brave.said], [100, 0, 20]);
    assert.deepEqual([shy.delusion, shy.humble, shy.said], [0, 100, 0]);
    assert.deepEqual([honest, brave, shy].map((one) => { const { big, word } = verdict(one); return [big, word]; }), [[0, 'delusional'], [100, 'delusional'], [100, 'too humble']]);
    // Whatever somebody picks, there is a number from 0 to 100 and one line.
    for (let round = 0; round < 400; round += 1) {
        const picks = Array.from({ length: 20 }, () => crypto.randomInt(5)).join('');
        const { big, word, line } = verdict(judge(picks, wins));
        assert.ok(big >= 0 && big <= 100 && /^(delusional|too humble)$/.test(word) && line, picks);
    }
    assert.deepEqual(worst(brave, wins).map(({ index }) => wins[index]), [1, 1, 1]);
    assert.deepEqual(worst(honest, wins), []);
    // Red and blue are only for picks somebody would argue about: each tier against 97, 72, 56, 46, 24 and 1 of 100.
    const fair = [97, 72, 56, 46, 24, 1, ...Array(14).fill(50)];
    assert.deepEqual(['0', '1', '2', '3', '4'].map((tier) => judge(tier.repeat(20), fair).off.slice(0, 6).join(' ')), ['0 0 1 1 1 1', '0 0 0 1 1 1', '-1 -1 0 0 1 1', '-1 -1 -1 0 0 0', '-1 -1 -1 -1 0 0']);
    for (const over of [-4, -2, 0, 1, 4]) assert.ok(takesOn(over).length >= 4);
});

test('a link carries a list’s number and the 20 picks, and nothing else gets in', () => {
    const picks = '03130403211323113444';
    assert.equal(linkOf(1, picks), `#1-${picks}`);
    assert.deepEqual(readLink(linkOf(3, picks)), { id: 3, picks });
    assert.deepEqual(readLink('#2'), { id: 2, picks: null });
    for (const bad of ['', '#', '#0', `#${LISTS.length + 1}`, '#1-', '#1-0313', `#1-${picks}0`, '#1-53130403211323113444', '#x', null]) assert.equal(readLink(bad), null, String(bad));
    assert.ok(isDone(picks) && !isDone(picks.slice(1)) && !isDone(null) && !isDone([...picks]));
    assert.deepEqual(between(picks, picks), { same: 20, apart: [] });
    assert.deepEqual(between('0'.repeat(20), `4${'0'.repeat(18)}1`), { same: 18, apart: [0, 19] });
});

test('the poll is YouGov’s own, animal by animal', () => {
    // Read on yougov.com on December 25, 2026: "Animal fights", US adults, April 12 to 13, 2021, 1,224 people.
    assert.match(POLL.link, /^https:\/\/yougov\.com\/en-us\/articles\/35852-/);
    assert.deepEqual(POLL.said.map(({ percent, as }) => `${as} ${percent}`), ['a rat 72', 'a house cat 69', 'a goose 61', 'a medium-sized dog 49', 'an eagle 30', 'a large dog 23', 'a chimpanzee 17', 'a king cobra 15', 'a kangaroo 14', 'a wolf 12', 'a crocodile 9', 'a gorilla 8', 'an elephant 8', 'a lion 8', 'a grizzly bear 6']);
    for (const { slug } of POLL.said) assert.ok(known.has(slug), slug);
    assert.ok(POLL.said.filter(({ slug }) => LISTS[0].includes(slug)).length >= 12, 'the first list has the animals people were asked about');
});

test('the server only takes finished lists that exist, and doesn’t look at anything else', () => {
    const picks = '01234012340123401234';
    assert.deepEqual(beat.finished([{ id: 5, picks }, { id: 1, picks, score: 999 }, { id: 5, picks: '4'.repeat(20) }]), [5, 1]);
    for (const bad of [null, 7, 'x', {}, [], { id: 1 }, { id: 0, picks }, { id: LISTS.length + 1, picks }, { id: '1', picks }, { id: 1, picks: picks.slice(1) }, { id: 1, picks: '01234012340123401235' }, { id: 1, picks: [...picks] }]) assert.deepEqual(beat.finished([bad]), [], JSON.stringify(bad));
});

test('an account is paid the same for every list, once a day, and each list counts once', async () => {
    const mongoose = require('mongoose');
    const User = require('../lib/models/User');
    const RewardClaim = require('../lib/models/RewardClaim');
    const SaveBackup = require('../lib/models/SaveBackup');
    const siteEvents = require('../lib/site-events');
    const { claimBeat, claimBracket } = require('../lib/rewards');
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
        const first = await claimBeat('one', [2, 1], now);
        assert.deepEqual([first.coins - first.levelCoins, first.xp, first.beat], [PAY.coins, PAY.xp, PAY]);
        assert.deepEqual(first.economy.beat, { paid: true, done: [2, 1] });
        assert.equal(user.battlePoints, 900 + first.coins);
        const before = user.battlePoints;
        const second = await claimBeat('one', [3], now + 3600000);
        assert.deepEqual([second.beat, second.economy.beat.done], [null, [2, 1, 3]]);
        assert.equal((await claimBeat('one', [3], now + 90000000)).duplicate, true);
        assert.equal(user.battlePoints, before);
        // The bracket has a day of its own.
        const bracket = await claimBracket('one', [9], now + 3700000);
        assert.ok(bracket.bracket.coins > 0);
        assert.deepEqual(bracket.economy.beat, { paid: true, done: [2, 1, 3] });
        const next = await claimBeat('one', [4], now + 86400000);
        assert.equal(next.coins - next.levelCoins, PAY.coins);
        assert.equal(new Set(claims).size, 3);
    } finally { for (const [owner, name, was] of kept) owner[name] = was; }
});

test('everybody’s answers are only sums: who said yes to which animal, and never who it was', async () => {
    const BeatCount = require('../lib/models/BeatCount');
    const RateLimitBucket = require('../lib/models/RateLimitBucket');
    assert.deepEqual(Object.keys(BeatCount.schema.paths).sort(), ['_id', 'n', 'yes', 'yes.$*']);
    const kept = [[BeatCount, 'updateOne'], [BeatCount, 'findById'], [RateLimitBucket, 'findOneAndUpdate']].map(([owner, name]) => [owner, name, owner[name]]);
    const rows = new Map();
    let used = 0;
    BeatCount.updateOne = async ({ _id }, { $inc }) => { const row = rows.get(_id) || { n: 0, yes: {} }; for (const [key, by] of Object.entries($inc)) { if (key === 'n') row.n += by; else row.yes[key.slice(4)] = (row.yes[key.slice(4)] || 0) + by; } rows.set(_id, row); };
    BeatCount.findById = (_id) => ({ lean: async () => rows.get(_id) || null });
    RateLimitBucket.findOneAndUpdate = ({ count }) => ({ lean: async () => (used < count.$lt ? { count: (used += 1) } : null) });
    try {
        const said = await beat.count({ id: 1, picks: '01234012340123401234', address: '203.0.113.7' });
        assert.deepEqual(said, { id: 1, n: 1, yes: Array.from({ length: 20 }, (_, index) => (index % 5 < 2 ? 1 : 0)) });
        assert.equal((await beat.count({ id: 1, picks: '0'.repeat(20), address: '203.0.113.7' })).n, 2);
        assert.equal(await beat.count({ id: 1, picks: 'nope', address: '203.0.113.7' }), null);
        assert.equal(await beat.count({ id: 99, picks: '0'.repeat(20), address: '203.0.113.7' }), null);
        // One connection can't answer for a whole town.
        used = beat.LISTS_A_DAY;
        assert.equal((await beat.count({ id: 1, picks: '0'.repeat(20), address: '203.0.113.7' })).n, 2);
        assert.doesNotMatch(JSON.stringify([...rows]), /203\.0\.113/);
    } finally { for (const [owner, name, was] of kept) owner[name] = was; }
});

test('nobody is drawn, nothing is for sale, and the server gets the rules it needs', () => {
    for (const file of ['astro/src/components/BeatAnimals.astro', 'astro/src/scripts/beat-animals.js', 'astro/src/scripts/beat-picture.js', 'astro/src/pages/animals-i-could-beat-in-a-fight.astro']) assert.doesNotMatch(read(file), /human\.svg|person\.(svg|png|webp)/, file);
    assert.deepEqual(Object.keys(PAY), ['coins', 'xp']);
    assert.match(read('scripts/render/package-render.js'), /astro\/src\/lib\/beat\.mjs/);
    // Said out loud in videos and on the picture.
    for (const source of ['/beat', '/could-you-beat']) assert.deepEqual(JSON.parse(read('vercel.json')).redirects.find((one) => one.source === source), { source, destination: '/animals-i-could-beat-in-a-fight', permanent: false });
    assert.equal(TIERS.map(({ letter }) => letter).join(''), 'SABCF');
});
