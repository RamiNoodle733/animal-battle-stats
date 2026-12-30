'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/economy-test';

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const economy = require('../lib/economy');
const rewards = require('../lib/rewards');

// The site economy (lib/economy.js, lib/rewards.js, docs/ECONOMY.md): quests, the daily gift,
// Season 1 and looks, decided on the server.

test('each frame picture has four cuts inside the actual WebP', async () => {
    const fs = require('node:fs');
    const folder = require('node:path').join(__dirname, '../images/ui/frames');
    const frames = require('../images/ui/frames/frames.json');
    const sharp = require('sharp');
    assert.deepEqual(fs.readdirSync(folder).filter(file => file.endsWith('.webp')).sort(),
        Object.keys(frames).map(name => name + '.webp').sort());
    for (const [name, { size, slice, repeat }] of Object.entries(frames)) {
        assert.equal(economy.ITEM_BY_ID.get('frame_' + name)?.kind, 'frame', name);
        const { width, height } = await sharp(folder + '/' + name + '.webp').metadata();
        assert.deepEqual([width, height], [size, size], name);
        assert.equal(slice.length, 4);
        assert.ok(slice.every(n => Number.isInteger(n) && n > 0), name);
        const [top, right, bottom, left] = slice;
        assert.ok(top + bottom < height && left + right < width, name);
        assert.equal(repeat, name === 'loyal' ? 'round' : 'stretch', name);
    }
});

test('every shop frame has artwork or a season style', () => {
    const frames = require('../images/ui/frames/frames.json');
    const css = require('node:fs').readFileSync(require.resolve('../astro/src/styles/abs.css'), 'utf8');
    for (const { id, kind } of economy.ITEMS) {
        if (kind !== 'frame') continue;
        if (id === 'frame_sunrise' || id === 'frame_season1') assert.ok(css.includes('.look-frame.' + id + ' { --frame-art:'), id);
        else assert.ok(frames[id.slice(6)], id);
    }
});

const NOW = Date.UTC(2026, 9, 1, 12);
const TODAY = economy.dayIndex(NOW);

test('a save from before a best was kept does not lose it with the next claim', () => {
    const eco = economy.normalizeEconomy({ login: { day: TODAY - 4, step: 7, run: 14 }, call: { streak: 6 } }, TODAY);
    assert.deepEqual([eco.login.best, eco.call.best], [14, 6]);
    assert.equal(economy.normalizeEconomy({ login: { day: TODAY, step: 1, run: 1, best: 14 } }, TODAY).login.best, 14);
    assert.deepEqual(economy.normalizeEconomy({}, TODAY).login, {}, 'a new save stays as it was');
});

test('quests are dealt from the date: the same for everyone, a fight-call quest first', () => {
    for (let day = TODAY; day < TODAY + 30; day += 1) {
        const quests = economy.questsFor(day);
        assert.deepEqual(quests, economy.questsFor(day));
        assert.equal(quests.length, 3);
        assert.equal(quests[0].kind, 'matchup_call');
        assert.ok(quests[0].goal >= 3 && quests[0].goal <= 5);
        assert.notEqual(quests[1].text, quests[2].text);
        for (const quest of quests) assert.doesNotMatch(quest.text, /%/);
    }
});

test('the login streak climbs a 7-day ladder, wraps, and the shield saves one missed day a week', () => {
    assert.equal(economy.loginState({}, TODAY).step, 1);
    const yesterday = { day: TODAY - 1, step: 3, run: 3, savedDay: -99 };
    assert.deepEqual([economy.loginState(yesterday, TODAY).step, economy.loginState(yesterday, TODAY).run], [4, 4]);
    assert.equal(economy.loginState({ day: TODAY, step: 4, run: 4 }, TODAY).claimable, false);
    assert.equal(economy.loginState({ day: TODAY - 1, step: 7, run: 13 }, TODAY).step, 1, 'day 8 starts the ladder again');
    const missed = economy.loginState({ day: TODAY - 2, step: 3, run: 3, savedDay: -99 }, TODAY);
    assert.deepEqual([missed.step, missed.shielded], [4, true]);
    const shieldUsed = economy.loginState({ day: TODAY - 2, step: 3, run: 3, savedDay: TODAY - 3 }, TODAY);
    assert.deepEqual([shieldUsed.step, shieldUsed.run], [1, 1]);
    assert.equal(economy.loginState({ day: TODAY - 3, step: 3 }, TODAY).step, 1);
});

test('the Season Pass matches the game: 30 tiers, 7,350 XP, looks at 5, 10, 20, 25 and 30', () => {
    assert.equal(economy.passXpFor(30), 7350);
    assert.equal(economy.passTierFor(99), 0);
    assert.equal(economy.passTierFor(100), 1);
    assert.equal(economy.passTierFor(7350), 30);
    assert.deepEqual([5, 10, 20, 25, 30].map((tier) => Boolean(economy.passReward(tier).item)), [true, true, true, true, true]);
    assert.equal(economy.passReward(7).item, null);
    assert.equal(economy.passActive(Date.UTC(2026, 10, 30)), true);
    assert.equal(economy.passActive(Date.UTC(2026, 11, 1)), false);
});

test('the save rolls over each UTC day and hands out milestone looks', () => {
    const eco = economy.normalizeEconomy({
        today: { day: TODAY - 1, n: { matchup_call: 9 } },
        lifetime: { matchup_call: 30 },
        owned: ['frame_gold', 'not_a_real_item'],
        frame: 'frame_prism'
    }, TODAY);
    assert.deepEqual(eco.today, { day: TODAY, n: {} });
    assert.ok(eco.owned.includes('title_sharpeye') && eco.owned.includes('title_oracle'));
    assert.ok(!eco.owned.includes('not_a_real_item'));
    assert.equal(eco.frame, null, 'an unowned frame is taken off');
});

// ---------------------------------------------------------------- transactions

function harness(fields = {}) {
    const user = new User({ username: 'caller', email: 'caller@example.com', password: 'x'.repeat(12), level: 1, xp: 0, battlePoints: 0, ...fields });
    const claims = new Set();
    const saved = [];
    const original = { startSession: mongoose.startSession, findById: User.findById, save: User.prototype.save, create: RewardClaim.create, claimInsert: RewardClaim.collection.insertOne };
    mongoose.startSession = async () => ({ withTransaction: async (work) => work(), endSession: async () => {} });
    User.findById = () => ({ session: async () => user, then: (resolve, reject) => Promise.resolve(user).then(resolve, reject) });
    User.prototype.save = async function save() { saved.push(this.toObject()); return this; };
    RewardClaim.collection.insertOne = async (doc) => ({ acknowledged: true, insertedId: doc._id });
    RewardClaim.create = async (docs, options) => {
        assert.ok(options.session, 'reward claims stay inside the user transaction');
        if (docs.length > 1) assert.equal(options.ordered, true, 'Mongoose requires ordered writes for multiple claims in a session');
        for (const doc of docs) {
            if (claims.has(doc.claimKey)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        }
        // Keep Mongoose's actual create/session checks; only the storage is stubbed.
        const result = await original.create.call(RewardClaim, docs, options);
        for (const doc of docs) claims.add(doc.claimKey);
        return result;
    };
    return {
        user,
        claims,
        saved,
        restore() {
            mongoose.startSession = original.startSession;
            User.findById = original.findById;
            User.prototype.save = original.save;
            RewardClaim.create = original.create;
            RewardClaim.collection.insertOne = original.claimInsert;
        }
    };
}

test('waiting picks replay through battles in order, including a failed send and an unpaid run', async t => {
    const h = harness({ level: 60 });
    t.after(h.restore);
    t.mock.method(User, 'aggregate', () => ({ option: async () => [] })); // no other players in this harness
    const { recordCall, readCalls, keepReason } = require('../astro/src/lib/call-streak.mjs');
    const { flushPendingVotes, rememberVote, keptPicks } = require('../astro/src/scripts/votes.js');
    const names = [...require('../lib/canonical-animals').listAnimals()].sort((a, b) => a.rank - b.rank).map(a => a.name);
    const map = new Map();
    for (const [name, value] of Object.entries({
        window: { ABS_USER: {} }, document: new EventTarget(),
        localStorage: { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }
    })) {
        const before = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { configurable: true, value });
        t.after(() => { if (before) Object.defineProperty(globalThis, name, before); else delete globalThis[name]; });
    }
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    t.mock.method(require('../lib/request-security'), 'enforceRequestSecurity', () => true);
    t.mock.method(require('../lib/auth'), 'getAuthUser', () => ({ id: String(h.user._id) }));
    t.mock.method(require('../lib/distributed-rate-limit'), 'enforceRateLimit', async () => true);
    t.mock.method(require('../lib/site-events'), 'recordSiteEvent', async () => {});
    t.mock.method(rewards, 'grantCard', async () => null);
    t.mock.method(require('../lib/models/MatchupVoteBallot'), 'create', async value => value);
    t.mock.method(require('../lib/models/MatchupVote'), 'findOneAndUpdate', async () => null);
    const handler = require('../api/battles');
    t.after(() => { delete require.cache[require.resolve('../api/battles')]; });
    const paid = [];
    let offline = true;
    const sent = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        const body = JSON.parse(options.body);
        sent.push(body);
        if (offline && body.animal1 === names[24]) throw new Error('offline');
        const res = {
            setHeader() {}, getHeader() {}, status(n) { this.code = n; return this; },
            json(data) { return Response.json(data, { status: this.code }); }
        };
        return handler({ method: 'POST', query: { action: 'matchup_votes' }, headers: {}, body }, res);
    });
    for (let i = 0; i < 30; i++) {
        const a = names[i], b = names.at(-1 - i);
        const correct = i !== 24;
        const { number } = recordCall(a, b, correct);
        rememberVote({ kind: 'fight', a, b, pick: correct ? a : b, number, correct });
    }
    assert.equal(keepReason(true, readCalls(), keptPicks()), 'Make a free account to keep them, and your streak of 5.');
    const collect = ({ reward }) => paid.push(reward);
    assert.equal(await flushPendingVotes(null, collect), 24);
    assert.deepEqual(keptPicks().map(p => p.number), [25, 26, 27, 28, 29, 30]);
    offline = false;
    assert.equal(await flushPendingVotes(null, collect), 6);
    assert.deepEqual(keptPicks(), []);
    assert.ok(sent.every(body => Object.keys(body).join() === 'animal1,animal2,votedFor'));
    assert.deepEqual(h.user.economy.call, { streak: 5, best: 24 });
    assert.equal(h.user.economy.lifetime.matchup_call, 30);
    assert.equal(h.user.economy.lifetime.call_correct, 29);
    assert.deepEqual(paid[24].call, { correct: false, previous: 24, newBest: false, streak: 0, best: 24 });
    assert.ok(paid.slice(25).every(r => r.coins === 0 && r.xp === 0));
    assert.deepEqual(paid.slice(25).map(r => r.call.streak), [1, 2, 3, 4, 5]);
});

test('a fight call pays the same right or wrong: BattlePoints, XP, quests and looks', async () => {
    const saves = [];
    for (const correct of [true, false]) {
        const h = harness({ level: 60 }); // high enough that 52 calls don't bring a level, which would be told to a database
        try {
            const paid = [];
            for (let index = 0; index < 52; index += 1) {
                const call = await rewards.awardUserReward({ userId: h.user._id, action: 'matchup_call', sourceId: `M${index}`, call: { correct }, now: NOW });
                paid.push([call.coins, call.xp, call.pass, call.unlocked.map(({ id }) => id)]);
                assert.deepEqual(call.call, { correct, streak: correct ? index + 1 : 0, best: correct ? index + 1 : 0,
                    previous: correct ? index : 0, newBest: correct });
            }
            const { call: _call, today, lifetime, ...eco } = h.user.economy;
            delete today.n.call_correct;
            delete lifetime.call_correct;
            saves.push({ paid, bp: h.user.battlePoints, xp: h.user.xp, level: h.user.level, today, lifetime, eco });
        } finally {
            h.restore();
        }
    }
    assert.deepEqual(saves[0], saves[1]);
    assert.deepEqual(saves[1].paid.flatMap(([, , , looks], index) => looks.map((id) => [index + 1, id])), [[5, 'title_sharpeye'], [25, 'title_oracle'], [50, 'frame_oracle']]);
    // No quest and no look asks for a right call, on any day.
    for (let day = TODAY; day < TODAY + 400; day += 1) assert.ok(economy.questsFor(day).every(({ kind, text }) => ['matchup_call', 'vote', 'talk', 'tournament'].includes(kind) && !/right/i.test(text)));
    assert.ok(economy.ITEMS.every(({ earn, desc }) => !/^callStreak|correct/.test(earn?.what || '') && !/right/i.test(desc || '')));
});

test('the day the quest for right calls became one for all calls takes nothing from whoever had finished it', () => {
    const day = Date.UTC(2026, 11, 25) / economy.DAY_MS;
    const slot = economy.questsFor(day).findIndex(({ text }) => /^Call [23] fights today$/.test(text));
    assert.ok(slot > 0, 'it is dealt on that day, with the small number of that morning');
    const { goal } = economy.questsFor(day)[slot];
    const eco = economy.normalizeEconomy({ today: { day, n: { matchup_call: goal, call_correct: goal } } }, day);
    assert.equal(economy.questBoard(eco, day)[slot].done, true);
    for (let next = day + 1; next < day + 60; next += 1) assert.ok(economy.questsFor(next).every(({ text, goal: many }) => !/fights today/.test(text) || many > 5));
});

test('looks from the time when right calls in a row counted stay with whoever had them', () => {
    const eco = economy.normalizeEconomy({ owned: ['title_sharpeye', 'title_oracle', 'frame_oracle'], title: 'title_oracle', frame: 'frame_oracle', call: { streak: 2, best: 15 }, lifetime: { matchup_call: 16 } }, TODAY);
    assert.deepEqual(eco.owned, ['title_sharpeye', 'title_oracle', 'frame_oracle']);
    assert.deepEqual([eco.title, eco.frame, eco.call], ['title_oracle', 'frame_oracle', { streak: 2, best: 15 }]);
});

test('fight calls pay BattlePoints, XP and pass XP up to the daily cap, and right calls are counted', async () => {
    const h = harness({ level: 60 });
    try {
        const first = await rewards.awardUserReward({ userId: h.user._id, action: 'matchup_call', sourceId: 'A::B:2026-10-01', call: { correct: true }, now: NOW });
        assert.deepEqual([first.coins, first.xp, first.pass], [25, 10, 8]);
        assert.equal(first.call.streak, 1);

        const repeat = await rewards.awardUserReward({ userId: h.user._id, action: 'matchup_call', sourceId: 'A::B:2026-10-01', call: { correct: true }, now: NOW });
        assert.equal(repeat.duplicate, true, 'one reward per matchup per day');
        assert.equal(repeat.coins, 0);

        let last;
        for (let index = 0; index < 30; index += 1) {
            last = await rewards.awardUserReward({ userId: h.user._id, action: 'matchup_call', sourceId: `M${index}`, call: { correct: false }, now: NOW });
        }
        assert.equal(last.capped, true);
        assert.equal(last.coins, 0);
        assert.equal(last.call.streak, 0, 'a wrong call ends the streak');
        assert.equal(h.user.economy.today.n.matchup_call, 31, 'capped calls still count toward quests');
        assert.equal(h.user.economy.today.n['paid:matchup_call'], economy.ACTIONS.matchup_call.cap);
    } finally {
        h.restore();
    }
});

test('the daily reward, quests, the chest and the pass are each claimable once, when ready', async () => {
    const h = harness();
    try {
        const daily = await rewards.claimDaily(h.user._id, NOW);
        assert.equal(daily.coins, economy.LOGIN[0].coins);
        await assert.rejects(rewards.claimDaily(h.user._id, NOW), { status: 409 });

        await assert.rejects(rewards.claimQuest(h.user._id, 0, NOW), { status: 409 }, 'an unfinished quest');
        const board = economy.questsFor(TODAY);
        h.user.economy.today.n = { matchup_call: 20, vote: 10, talk: 5, tournament: 1 };
        for (const quest of board) await rewards.claimQuest(h.user._id, quest.slot, NOW);
        await assert.rejects(rewards.claimQuest(h.user._id, 0, NOW), { status: 409 });
        const chest = await rewards.claimChest(h.user._id, NOW);
        assert.equal(chest.coins >= economy.QUEST_CHEST.coins, true);
        await assert.rejects(rewards.claimChest(h.user._id, NOW), { status: 409 });

        h.user.economy.pass.xp = economy.passXpFor(5);
        const pass = await rewards.claimPass(h.user._id, NOW);
        assert.deepEqual(pass.tiers, [1, 2, 3, 4, 5]);
        assert.deepEqual(pass.unlocked.map((item) => item.id), ['frame_sunrise']);
        await assert.rejects(rewards.claimPass(h.user._id, NOW), { status: 409 });
    } finally {
        h.restore();
    }
});

test('looks cost BattlePoints, are bought by name once, and only owned looks can be worn', async () => {
    const h = harness({ battlePoints: 500 });
    try {
        await assert.rejects(rewards.buyItem(h.user._id, 'frame_gold', NOW), { status: 409 }, 'not enough Coins');
        await assert.rejects(rewards.buyItem(h.user._id, 'title_oracle', NOW), { status: 400 }, 'earned looks are not for sale');
        const bought = await rewards.buyItem(h.user._id, 'frame_statcard', NOW);
        assert.equal(bought.wallet, 200);
        assert.equal(h.user.economy.frame, 'frame_statcard', 'a new look is worn straight away');
        await assert.rejects(rewards.buyItem(h.user._id, 'frame_statcard', NOW), { status: 409 });
        await assert.rejects(rewards.equipItem(h.user._id, 'title', 'title_apex', NOW), { status: 409 });
        await rewards.equipItem(h.user._id, 'frame', null, NOW);
        assert.equal(h.user.economy.frame, null);
    } finally {
        h.restore();
    }
});

test('the retired title is absent from the shop and cannot be bought or worn by a non-owner', async () => {
    const id = 'title_bigcat';
    const h = harness({ battlePoints: 1000, economy: { title: id } });
    try {
        await assert.rejects(rewards.buyItem(h.user._id, id, NOW), { status: 400 });
        await assert.rejects(rewards.equipItem(h.user._id, 'title', id, NOW), { status: 409 });
        assert.equal(h.saved.length, 0);
        assert.equal(h.user.battlePoints, 1000);
        assert.ok(!economy.ITEMS.some(item => item.id === id));
        const hub = rewards.economyForUser(h.user, NOW);
        assert.ok(!hub.items.some(item => item.id === id));
        assert.equal(hub.title, null, 'a title ID alone is not proof of ownership');
        const eco = economy.normalizeEconomy({ owned: ['frame_statcard'] }, TODAY);
        assert.notEqual(economy.economySummary(eco, NOW).next?.id, id);
    } finally {
        h.restore();
    }
});

test('a retired title stays equipped and can be worn again under its new name at no cost', async () => {
    const id = 'title_bigcat';
    const h = harness({ battlePoints: 777, economy: { owned: [id, 'title_wildcard'], title: id } });
    const { publicLooks } = require('../lib/player-profile');
    try {
        const hub = rewards.economyForUser(h.user, NOW);
        assert.equal(hub.title, id);
        const kept = hub.items.find(item => item.id === id);
        assert.equal(kept.name, 'Lion Tracker');
        assert.ok(kept.owned && !kept.price && !kept.free);
        assert.equal(publicLooks(h.user).title, kept.name);
        await assert.rejects(rewards.buyItem(h.user._id, id, NOW), { status: 400 });
        assert.equal(h.saved.length, 0);
        for (const title of [null, 'title_wildcard', id]) {
            await rewards.equipItem(h.user._id, 'title', title, NOW);
            const saved = h.saved.at(-1);
            assert.equal(saved.economy.title, title);
            assert.deepEqual(saved.economy.owned, [id, 'title_wildcard']);
            assert.equal(saved.battlePoints, 777);
            assert.ok(rewards.economyForUser(saved, NOW).items.some(item => item.id === id && item.owned));
        }
        assert.equal(economy.economySummary(economy.normalizeEconomy(h.user.economy, TODAY), NOW).title, kept.name);
    } finally {
        h.restore();
    }
});

test('a legacy grant lifts the save once without replaying old unlocks or changing the choice', async t => {
    const { totalXpForLevel, getBpForLevelUp } = require('../lib/xpSystem');
    const lifetimeXp = totalXpForLevel(8) + 2;
    const h = harness({ level: 2, xp: 4, lifetimeXp, battlePoints: 77, economy: { owned: ['frame_statcard'], frame: 'frame_statcard' } });
    t.after(h.restore);
    t.mock.method(require('../lib/site-events'), 'recordSiteEvent', async () => {});
    const before = h.user.toObject();
    await assert.rejects(rewards.pickPlace(h.user._id, 'jungle'), { status: 400 });
    assert.deepEqual(h.user.toObject(), before);
    await rewards.pickPlace(h.user._id, 'forest');
    assert.equal(h.user.level, 2);
    assert.deepEqual(h.user.economy, { ...before.economy, place: 'forest' });
    const reward = await rewards.claimDaily(h.user._id, NOW);
    const bonus = [3, 4, 5, 6, 7, 8].reduce((sum, level) => sum + getBpForLevelUp(level), 0);
    assert.equal(reward.levelCoins, bonus);
    assert.deepEqual(reward.levelsGained, []);
    assert.equal(reward.newLevel, 8);
    assert.equal(h.user.battlePoints, 77 + bonus + 20);
    assert.equal(h.user.lifetimeXp, lifetimeXp + 10);
    assert.equal(h.user.xp, 12);
    const second = await rewards.awardUserReward({ userId: h.user._id, action: 'vote', sourceId: 'Lion', now: NOW });
    assert.equal(second.levelCoins, 0);
    assert.equal(second.economy.place, 'forest');
    assert.equal(second.economy.pickedPlace, true);
    assert.equal(h.user.economy.frame, 'frame_statcard');
});

test('a level-up is recorded as a site event once, after the reward commits', async () => {
    const siteEvents = require('../lib/site-events');
    const original = siteEvents.recordSiteEvent;
    const posts = [];
    siteEvents.recordSiteEvent = async (type, data) => { posts.push([type, data]); };
    // Level 1 needs 25 XP; the first daily reward pays 10.
    const h = harness({ xp: 20, level: 1 });
    try {
        const daily = await rewards.claimDaily(h.user._id, NOW);
        assert.equal(daily.leveledUp, true);
        assert.deepEqual(posts, [['level_up', { username: 'caller', level: 2 }]]);

        posts.length = 0;
        h.user.xp = 0;
        const quiet = await rewards.awardUserReward({ userId: h.user._id, action: 'vote', sourceId: 'Lion', now: NOW });
        assert.equal(quiet.leveledUp, false);
        assert.equal(posts.length, 0, 'no level, no post');
    } finally {
        siteEvents.recordSiteEvent = original;
        h.restore();
    }
});

test('calls, votes and replies pay only for themselves: what the old daily goals paid is in the quests', async () => {
    const h = harness({ level: 73, xp: 0 });
    const act = (action, sourceId, more = {}) => rewards.awardUserReward({ userId: h.user._id, action, sourceId, now: NOW, ...more });
    try {
        for (const sourceId of ['A', 'B', 'C', 'D']) {
            const paid = await act('matchup_call', sourceId, { call: { correct: false } });
            assert.deepEqual([paid.coins, paid.xp], [25, 10]);
        }
        assert.equal((await act('vote', 'otter')).coins, 3);
        assert.equal((await act('vote', 'otter')).duplicate, true);
        for (const sourceId of ['orca', 'wolf', 'fox']) assert.equal((await act('vote', sourceId)).coins, 3);
        assert.equal((await act('reply', 'arena:0', { qualifyingReply: true })).coins, 5);
        // 60 BP and 80 XP a day moved into the first quest and the chest, so a full day pays the same as before.
        const { chest, quests } = economy.economyState(h.user.economy, NOW);
        assert.deepEqual([quests[0].coins, quests[0].xp, chest.coins, chest.xp], [90, 80, 150, 90]);
    } finally { h.restore(); }
});

test('every page can show how far along the first quest is', async () => {
    const h = harness({ level: 73, xp: 0 });
    const call = (sourceId, now = NOW) => rewards.awardUserReward({ userId: h.user._id, action: 'matchup_call', sourceId, call: { correct: false }, now });
    const { goal, coins } = economy.questsFor(TODAY)[0];
    try {
        let quest;
        for (let i = 1; i <= goal; i += 1) {
            ({ callQuest: quest } = (await call(`fight ${i}`)).economy);
            assert.deepEqual([quest.progress, quest.goal, quest.done, quest.claimed], [i, goal, i === goal, false]);
        }
        const claimed = await rewards.claimQuest(h.user._id, 0, NOW);
        assert.equal(claimed.coins, coins);
        assert.equal(claimed.economy.callQuest.claimed, true);
        assert.equal((await call('tomorrow', NOW + economy.DAY_MS)).economy.callQuest.progress, 1, 'a new day starts again');
    } finally { h.restore(); }
});

test('a real reply counts once a day, wherever it was posted, toward a five-day title', async () => {
    const h = harness({ level: 73 });
    const reply = (sourceId, qualifyingReply, day = 0) => rewards.awardUserReward({
        userId: h.user._id, action: 'reply', sourceId, qualifyingReply, now: NOW + day * economy.DAY_MS
    });
    const counted = () => h.user.economy.lifetime.replyDays || 0;
    try {
        const eligible = economy.qualifiesForReplyGoal;
        const reason = 'The orca has more agility in water.';
        const parent = { authorId: 'other' };
        assert.equal(eligible(null, 'me', reason), false);
        assert.equal(eligible(parent, 'other', reason), false);
        assert.equal(eligible(parent, 'me', 'I agree!'), false);
        assert.equal(eligible(parent, 'me', 'win '.repeat(25)), false);
        assert.equal(eligible(parent, 'me', reason), true);
        await reply('short', false);
        assert.equal(counted(), 0);
        await reply('arena:0', true);
        assert.equal(counted(), 1);
        assert.equal((await reply('arena:0', true)).duplicate, true);
        await reply('comment', true);
        assert.equal(counted(), 1);
        for (let day = 1; day <= 4; day++) {
            const result = await reply('thread:' + day, true, day);
            assert.equal(counted(), day + 1);
            assert.equal(result.unlocked.some((item) => item.id === 'title_debate_club'), day === 4);
        }
    } finally { h.restore(); }
});

test('Extreme Diff earns frames people can see: 7 days in a row, and 450 in a day', () => {
    const played = (streak, top) => economy.normalizeEconomy({ extreme: { last: 9, streak, best: streak, played: streak, total: top, top, days: [] } }, TODAY);
    assert.equal(played(6, 449).owned.some((id) => ['frame_lowhp', 'frame_clutch'].includes(id)), false);
    assert.ok(played(7, 100).owned.includes('frame_lowhp'));
    assert.ok(played(1, 450).owned.includes('frame_clutch'));
    // The Rewards page shows how far along each one is.
    const { have } = economy.economyState(economy.normalizeEconomy({ extreme: { last: 9, streak: 3, best: 4, played: 6, total: 2000, top: 421, days: [] } }, TODAY), NOW);
    assert.deepEqual([have.dayRun, have.extremeTop], [4, 421]);
});

test('Season 1 is one thing to tap, however many tiers are left', () => {
    const { ready, login } = economy.economyState(economy.normalizeEconomy({ pass: { season: economy.PASS.season, xp: 7350, claimed: [] } }, TODAY), NOW);
    assert.equal(ready, (login.claimable ? 1 : 0) + 1);
});
