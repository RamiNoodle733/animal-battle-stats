'use strict';

// The card collection (lib/collection.js, lib/rewards.js): every card is
// earned or bought by name, never random, and each change happens once.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/collection-test';

// New cards are recorded as site events; capture them here instead.
const announced = [];
const siteEventsPath = require.resolve('../lib/site-events');
require.cache[siteEventsPath] = { id: siteEventsPath, filename: siteEventsPath, loaded: true, exports: { recordSiteEvent: async (type, data) => { announced.push({ type, data }); } } };

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const Round = require('../lib/models/ExtremeRound');
const economy = require('../lib/economy');
const collection = require('../lib/collection');
const rewards = require('../lib/rewards');

const NOW = Date.UTC(2026, 9, 2, 12);
const TODAY = economy.dayIndex(NOW);

function harness(fields = {}, rows = []) {
    const user = new User({ username: 'collector', email: 'collector@example.com', password: 'x'.repeat(12), level: 1, xp: 0, battlePoints: 0, ...fields });
    const claims = new Set();
    const findRounds = Round.find;
    Round.find = ({ u }) => {
        assert.equal(String(u), String(user._id));
        return { session() { return this; }, sort() { return this; }, lean: async () => rows };
    };
    const original = { startSession: mongoose.startSession, findById: User.findById, save: User.prototype.save, create: RewardClaim.create };
    mongoose.startSession = async () => ({ withTransaction: async (work) => work(), endSession: async () => {} });
    User.findById = () => ({ session: async () => user, then: (resolve, reject) => Promise.resolve(user).then(resolve, reject) });
    User.prototype.save = async function save() { return this; };
    RewardClaim.create = async (docs) => {
        for (const doc of docs) if (claims.has(doc.claimKey)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        for (const doc of docs) claims.add(doc.claimKey);
        return docs;
    };
    return {
        user,
        restore() {
            Round.find = findRounds;
            mongoose.startSession = original.startSession;
            User.findById = original.findById;
            User.prototype.save = original.save;
            RewardClaim.create = original.create;
        }
    };
}

const owned = (user) => Object.keys(collection.normalizeCollection(user.economy).cards).sort();

test('a close win prevents a purchase and survives another purchase without becoming a saved card', async () => {
    const row = { d: 2, r: null, p: ['leopard'], o: ['elk'], h: [3], g: 'exxxxxx', s: 100 };
    const h = harness({ battlePoints: 900 }, [row]);
    try {
        await assert.rejects(rewards.buyCard(h.user._id, 'leopard', NOW),
            error => error.status === 409 && error.message === 'You already won the Leopard.');
        assert.equal(h.user.battlePoints, 900);
        const { collection: binder } = await rewards.buyCard(h.user._id, 'orca', NOW);
        assert.deepEqual(binder.cards.leopard, { from: 'extreme', hp: 3, rim: 'silver' });
        assert.equal(binder.count, 2);
        assert.deepEqual(owned(h.user), ['orca']);
    } finally {
        h.restore();
    }
});

test('a won starter stays free to choose another, a won daily pays once and gold is only wearable', async () => {
    const bears = require('../astro/src/lib/win-keep.mjs').SETS[0].animals;
    const daily = collection.dailyCard(TODAY);
    const row = { d: 2, r: 1, p: [...bears, collection.STARTERS[0], daily.slug], o: Array(7).fill('elk'), h: Array(7).fill(6), g: 'eeeeeee', s: 700 };
    const h = harness({}, [row]);
    try {
        await assert.rejects(rewards.claimStarter(h.user._id, collection.STARTERS[0], NOW), /already have/);
        const result = await rewards.claimDailyCard(h.user._id, NOW);
        assert.equal(result.added, false);
        assert.equal(result.coins, Math.round(collection.priceOf(daily) / 4));
        await assert.rejects(rewards.claimDailyCard(h.user._id, NOW), /already claimed/);
        assert.deepEqual(owned(h.user), []);
        await assert.rejects(rewards.buyItem(h.user._id, 'gold', NOW), /isn't in the shop/);
        assert.deepEqual(await rewards.pickPlace(h.user._id, 'gold'), { place: 'gold' });
        assert.equal(h.user.economy.place, 'gold');
        assert.equal(h.user.battlePoints, result.coins);
    } finally {
        h.restore();
    }
});

test('every animal is a card with a price by tier, and the starters are real cards', () => {
    assert.equal(collection.ROSTER.length, require('../animal_stats.json').length);
    for (const card of collection.ROSTER) assert.ok(collection.priceOf(card) > 0, card.slug);
    assert.equal(collection.STARTERS.length, 3);
    for (const slug of collection.STARTERS) assert.ok(collection.cardFor(slug), slug);
    assert.equal(collection.cardFor('African Lion')?.slug, 'african-lion', 'a card can be found by name');
    assert.equal(collection.cardFor('nope'), null);
});

test('the card of the day is the same for everyone', () => {
    const roster = collection.ROSTER.map((card) => card.slug);
    for (const day of [TODAY, TODAY + 1, TODAY + 400]) assert.equal(collection.dailyCard(day).slug, roster[(day * 7919) % roster.length]);
});

test('a save keeps only real cards', () => {
    const state = collection.normalizeCollection({ cards: { orca: { at: 1, from: 'daily' }, unicorn: { at: 1 }, cassowary: { at: 2, from: 'hacked' } }, starter: 'unicorn' });
    assert.deepEqual(Object.keys(state.cards).sort(), ['cassowary', 'orca']);
    assert.equal(state.cards.cassowary.from, 'shop');
    assert.equal(state.starter, null);
});

test('the one free starter is never spent on a card that is already there', async () => {
    const h = harness();
    try {
        const [first, second] = collection.STARTERS;
        h.user.economy = { ...h.user.economy, cards: { [first]: { at: 1, from: 'shop' } } };
        assert.deepEqual(collection.collectionState(h.user.economy, NOW).starters.map(({ slug }) => slug), collection.STARTERS.filter((slug) => slug !== first));
        await assert.rejects(rewards.claimStarter(h.user._id, first, NOW), /already have that card/);
        const result = await rewards.claimStarter(h.user._id, second, NOW);
        assert.equal(result.added, true);
        assert.deepEqual(result.collection.starters, []);
    } finally {
        h.restore();
    }
});

test('the starter: one of three, once', async () => {
    const h = harness();
    try {
        await assert.rejects(rewards.claimStarter(h.user._id, 'orca', NOW), /one of the three/);
        const result = await rewards.claimStarter(h.user._id, collection.STARTERS[1], NOW);
        assert.equal(result.added, true);
        assert.equal(result.card.slug, collection.STARTERS[1]);
        assert.equal(result.collection.count, 1);
        assert.deepEqual(result.collection.starters, [], 'no more starters to pick');
        await assert.rejects(rewards.claimStarter(h.user._id, collection.STARTERS[0], NOW), /already picked/);
        assert.deepEqual(owned(h.user), [collection.STARTERS[1]]);
    } finally {
        h.restore();
    }
});

test('the card of the day: free once a day; BattlePoints instead when already collected', async () => {
    const h = harness();
    try {
        const daily = collection.dailyCard(TODAY);
        const first = await rewards.claimDailyCard(h.user._id, NOW);
        assert.equal(first.card.slug, daily.slug);
        assert.equal(first.added, true);
        assert.equal(first.collection.daily.claimed, true);
        await assert.rejects(rewards.claimDailyCard(h.user._id, NOW), /already claimed/);

        // the same animal comes round again on a later day: BattlePoints instead
        let later = TODAY + 1;
        while (collection.dailyCard(later).slug !== daily.slug) later += 1;
        const again = await rewards.claimDailyCard(h.user._id, later * economy.DAY_MS + 1000);
        assert.equal(again.added, false);
        assert.equal(again.coins, Math.round(collection.priceOf(daily) / 4));
    } finally {
        h.restore();
    }
});

test('the shop: any card by name for its price, never twice, never on credit', async () => {
    const h = harness({ battlePoints: 700 });
    try {
        const orca = collection.cardFor('orca');
        const bought = await rewards.buyCard(h.user._id, 'orca', NOW);
        assert.equal(bought.added, true);
        assert.equal(bought.spent, collection.PRICES[orca.tier]);
        assert.equal(h.user.battlePoints, 700 - collection.PRICES[orca.tier]);
        await assert.rejects(rewards.buyCard(h.user._id, 'orca', NOW), /already have/);
        await assert.rejects(rewards.buyCard(h.user._id, 'megalodon', NOW), /more BattlePoints/);
        assert.equal(h.user.battlePoints, 700 - collection.PRICES[orca.tier], 'nothing taken for a refused card');
    } finally {
        h.restore();
    }
});

test('cards won by playing are added once and announced', async () => {
    const h = harness();
    announced.length = 0;
    try {
        const won = await rewards.grantCard(h.user._id, 'Siberian Tiger', 'call', NOW);
        assert.equal(won.added, true);
        assert.equal(won.card.slug, 'siberian-tiger');
        const again = await rewards.grantCard(h.user._id, 'siberian-tiger', 'tournament', NOW);
        assert.equal(again.added, false);
        assert.equal(await rewards.grantCard(h.user._id, 'Unicorn', 'call', NOW), null);
        assert.deepEqual(owned(h.user), ['siberian-tiger']);
        assert.deepEqual(announced.map((event) => [event.type, event.data.card, event.data.from]), [['card_collected', 'Siberian Tiger', 'call']]);

        const summary = collection.collectionSummary(h.user.economy);
        assert.equal(summary.count, 1);
        assert.equal(summary.tiers[collection.cardFor('siberian-tiger').tier].owned, 1);
        assert.deepEqual(summary.best.map((card) => card.slug), ['siberian-tiger']);
    } finally {
        h.restore();
    }
});
