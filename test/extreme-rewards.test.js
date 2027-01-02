'use strict';

// Getting paid for Extreme Diff (lib/extreme-pay.mjs, lib/extreme.js, lib/rewards.js): the server works the
// score out itself from the picks, pays each day once, and keeps the streak.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/extreme-rewards-test';

const mongoose = require('mongoose');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const siteEvents = require('../lib/site-events');
const economy = require('../lib/economy');
const rewards = require('../lib/rewards');
const extreme = require('../lib/extreme');
const pay = require('../lib/extreme-pay.mjs');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const rules = require('../astro/src/lib/extreme-diff.mjs');
const { canKeep, dayStart, dropRounds, keepRound, keptRounds, unsaved, markSaved, onThisDevice, roundsFor } = require('../astro/src/lib/extreme-diff-day.mjs');

const built = fs.existsSync(path.join(__dirname, '..', 'dist', 'data', 'animals-lite.json')) && { skip: false } || { skip: 'dist/ not built' };
const noon = (day) => dayStart(day) + 12 * 3600000;
const grades = (grade, count = 7) => Array.from({ length: count }, () => grade);
const game = (day, score = 400, kinds = grades('mid')) => ({ day, score, grades: kinds, picks: kinds.map((kind, index) => (kind === 'none' ? null : `animal-${index}`)) });

function harness(fields = {}) {
    const user = new User({ username: 'player', email: 'player@example.com', password: 'x'.repeat(12), level: 1, xp: 0, battlePoints: 0, ...fields });
    const claims = new Map();
    const backups = [];
    const original = { backUp: SaveBackup.updateOne, startSession: mongoose.startSession, findById: User.findById, save: User.prototype.save, create: RewardClaim.create, event: siteEvents.recordSiteEvent };
    mongoose.startSession = async () => ({ withTransaction: async (work) => work(), endSession: async () => {} });
    User.findById = () => ({ session: async () => user, then: (resolve, reject) => Promise.resolve(user).then(resolve, reject) });
    User.prototype.save = async function save() { return this; };
    siteEvents.recordSiteEvent = async () => {};
    SaveBackup.updateOne = async ({ _id }, { $setOnInsert: copy }, options) => { backups.push({ _id, copy, options }); };
    RewardClaim.create = async (docs) => {
        for (const doc of docs) {
            if (claims.has(doc.claimKey)) throw Object.assign(new Error('duplicate'), { code: 11000 });
            claims.set(doc.claimKey, doc);
        }
        return docs;
    };
    return {
        user,
        claims,
        backups,
        restore() {
            SaveBackup.updateOne = original.backUp;
            mongoose.startSession = original.startSession;
            User.findById = original.findById;
            User.prototype.save = original.save;
            RewardClaim.create = original.create;
            siteEvents.recordSiteEvent = original.event;
        }
    };
}

test('finishing pays, your score pays the same number, and each day in a row adds more', () => {
    assert.deepEqual(pay.payFor(412, 1), { coins: 612, xp: 141, lines: [{ key: 'finish', coins: 200, xp: 100 }, { key: 'score', coins: 412, xp: 41 }] });
    assert.deepEqual(pay.payFor(412, 3).lines.at(-1), { key: 'streak', coins: 40, xp: 10 });
    assert.equal(pay.payFor(700, 11).coins, 1100);
    assert.equal(pay.payFor(700, 500).coins, 1100, 'the streak stops adding after ten days');
    let before = 0;
    for (let streak = 1; streak < 20; streak += 1) {
        const { coins, xp, lines } = pay.payFor(300, streak);
        assert.ok(coins >= before);
        assert.equal(coins, lines.reduce((sum, line) => sum + line.coins, 0));
        assert.equal(xp, lines.reduce((sum, line) => sum + line.xp, 0));
        before = coins;
    }
    // The biggest payout on the site, whatever the score: more than the best login day and the quest chest.
    const login = economy.LOGIN.at(-1);
    assert.ok(pay.payFor(60, 1).coins > login.coins && pay.payFor(0, 1).xp > login.xp);
    assert.ok(pay.payFor(0, 1).coins > economy.QUEST_CHEST.coins && pay.payFor(0, 1).xp > economy.QUEST_CHEST.xp);
});

test('a streak grows a day at a time, one missed day a week is saved, two are not', () => {
    let save = pay.newSave();
    const play = (day) => pay.addGames(save, [game(day)], day)[0];
    assert.equal(play(3).streak, 1);
    assert.equal(play(4).streak, 2);
    const saved = play(6);
    assert.deepEqual([saved.streak, saved.shielded], [3, true]);
    assert.deepEqual([play(8).streak, play(9).streak], [1, 2], 'the shield needs a week');
    assert.equal(save.best, 3);
    for (let day = 10; day < 14; day += 1) play(day);
    assert.deepEqual([play(15).streak, save.shield], [7, 15], 'ready again');
    assert.deepEqual(pay.streakNow(save, 16), { streak: 7, saving: false });
    assert.deepEqual(pay.streakNow(save, 17), { streak: 0, saving: false }, 'used two days ago');
    assert.deepEqual(pay.streakNow({ ...save, shield: null }, 17), { streak: 7, saving: true });
    assert.deepEqual(pay.streakNow({ ...save, shield: null }, 18), { streak: 0, saving: false });
    assert.deepEqual(pay.streakNow(pay.newSave(), 5), { streak: 0, saving: false });
    // A streak that was lost is named for a week, so the flame doesn't just disappear.
    assert.deepEqual([16, 17, 22, 23].map((day) => pay.endedStreak(save, day)), [0, 7, 7, 0]);
    assert.equal(pay.endedStreak({ ...save, shield: null }, 17), 0, 'the shield can still save it');
    assert.equal(pay.endedStreak({ ...save, streak: 1 }, 17), 0, 'one day is no streak');
    assert.equal(pay.endedStreak(pay.newSave(), 5), 0);

    save = pay.newSave();
    assert.deepEqual(pay.addGames(save, [game(0, 0, [...grades('none', 4), ...grades('mid', 3)])], 0), [], 'three animals is not a game');
    assert.equal(save.played, 0);
    assert.equal(pay.addGames(save, [game(0, 90, [...grades('none', 3), ...grades('mid', 4)])], 0).length, 1);
});

test('records, results and the animals that won are kept, and stay small', () => {
    const save = pay.newSave();
    const kinds = ['extreme', 'high', 'mid', 'low', 'no', 'loss', 'draw'];
    for (let day = 0; day < 100; day += 1) pay.addGames(save, [game(day, 100 + day, kinds)], day);
    assert.deepEqual([save.played, save.top, save.topDay, save.first, save.last, save.streak], [100, 199, 99, 0, 99, 100]);
    assert.equal(save.total, 100 * 100 + (99 * 100) / 2);
    assert.deepEqual(save.days.map(([day]) => day), [...Array(100).keys()], 'an account keeps every day it finished');
    assert.deepEqual(save.days.at(-1), [99, 199, 'ehmlnxd']);
    assert.deepEqual(pay.unpackGrades('ehmlnxda'), [...kinds, 'none']);
    assert.deepEqual(save.wins, { 'animal-0': 100, 'animal-1': 100, 'animal-2': 100, 'animal-3': 100, 'animal-4': 100 });
});

test('the server deals the day and fights it again: a score nobody could get is refused', built, async () => {
    const fighters = await extreme.loadFighters();
    for (const day of [0, 1, 7, 40]) {
        const rounds = rules.deal(day, pools);
        const best = rules.answers(engine, fighters, rounds);
        const picks = best.map((answer) => answer.slug);
        const played = extreme.replay({ day, picks, score: 1, grades: ['none'] }, fighters);
        assert.equal(played.score, best.reduce((sum, answer) => sum + answer.points, 0), 'the picks decide, not what the browser says');
        assert.deepEqual(played.grades, best.map((answer) => answer.grade));
        assert.deepEqual(extreme.replay({ day, picks: picks.map((slug, index) => (index ? slug : null)) }, fighters).grades[0], 'none');

        const swap = (index, slug) => extreme.replay({ day, picks: picks.map((pick, at) => (at === index ? slug : pick)) }, fighters);
        assert.equal(swap(0, picks[1]), null, 'no animal twice');
        assert.equal(swap(0, rounds[0].slug), null, 'not the opponent itself');
        assert.equal(swap(2, 'cheetah'), null, 'a cheetah in the water');
        assert.equal(swap(0, 'blue-whale'), null, 'a whale on land');
        for (const wrong of ['tyrannosaurus', '', 7, undefined, {}, ['lion']]) assert.equal(swap(0, wrong), null);
        for (const wrong of [picks.slice(1), [...picks, 'lion'], 'lion', null, undefined]) assert.equal(extreme.replay({ day, picks: wrong }, fighters), null);
        for (const wrong of [-1, 0.5, '0', null, NaN, Infinity]) assert.equal(extreme.replay({ day: wrong, picks }, fighters), null);
    }
    const day = (number) => ({ day: number, picks: rules.answers(engine, fighters, rules.deal(number, pools)).map((answer) => answer.slug) });
    const old = 5 + pay.KEPT_DAYS;
    assert.deepEqual((await extreme.checkGames([day(5), day(6)], noon(old))).map((game) => game.day), [6], 'no device keeps a game that long');
    const checked = await extreme.checkGames([day(5), day(3), day(3), day(6), null, 'x', { day: 4 }], noon(5));
    assert.deepEqual(checked.map((entry) => entry.day), [3, 5], 'oldest first, each day once, nothing from tomorrow');
});

test('a finished day is paid once and saved', async () => {
    const h = harness();
    try {
        const first = await rewards.claimExtreme(h.user._id, [game(1, 412)], noon(1));
        assert.equal(first.awarded, true);
        assert.equal(first.coins, 612 + first.levelCoins);
        assert.equal(first.xp, 141);
        assert.deepEqual([h.user.battlePoints, first.wallet], [first.coins, first.coins]);
        assert.equal(first.newLevel, 6);
        assert.deepEqual(first.days.map(({ day, score, streak, coins }) => ({ day, score, streak, coins })), [{ day: 1, score: 412, streak: 1, coins: 612 }]);
        assert.deepEqual(first.unlocked.map((item) => item.name), ['Day One']);
        assert.deepEqual([first.economy.next.name, first.economy.next.price], ['Stat Card', 300]);
        const state = first.economy.extreme;
        assert.deepEqual([state.streak, state.best, state.played, state.top, state.average, state.last], [1, 1, 1, 412, 412, 1]);
        assert.deepEqual([state.game.score, state.game.coins, state.game.picks.length], [412, 612, 7]);

        const again = await rewards.claimExtreme(h.user._id, [game(1, 700)], noon(1));
        assert.deepEqual([again.awarded, again.duplicate, again.coins, again.xp, again.days], [false, true, 0, 0, []]);
        assert.equal(h.user.battlePoints, first.coins);
        assert.equal(again.economy.extreme.game.score, 412, 'the first game stands');

        const next = await rewards.claimExtreme(h.user._id, [game(2, 300)], noon(2));
        assert.deepEqual([next.days[0].streak, next.days[0].coins], [2, 520]);
        assert.equal(h.claims.size, 2);
        assert.deepEqual([...h.claims.values()].map((claim) => [claim.action, claim.sourceId, claim.bpAwarded]), [['extreme_diff', '1', 612], ['extreme_diff', '2', 520]]);

        const late = await rewards.claimExtreme(h.user._id, [game(1), game(2), game(4), game(5)], noon(6));
        assert.deepEqual(late.days.map((day) => day.day), [5], 'after the first save only today and yesterday count');
        assert.equal(economy.extremeState(economy.normalizeEconomy(h.user.economy), noon(6)).game, null, 'today is still to play');
    } finally {
        h.restore();
    }
});

const started = (number) => `extra-${number}-${'a'.repeat(24)}`;
const round = (number, score = 300, kinds = grades('mid')) => ({ round: number, start: started(number), score, grades: kinds, picks: kinds.map((kind, index) => (kind === 'none' ? null : `animal-${index}`)) });
test('extra rounds pay too: each of them once, the same whatever it scored, and the first five of a day', async () => {
    const { coins, xp, most } = pay.EXTRA;
    const at = harness({ starts: { day: 3, starts: [5, 6, 8, 20, 21].map(started) } });
    try {
        // Before the day's seven, and an account's very first save.
        let result = await rewards.claimExtreme('u1', [], noon(3), [round(5), round(5), round(6, 40), round(7, 0, [...grades('none', 4), ...grades('low', 3)])]);
        assert.deepEqual([result.awarded, result.rounds, result.coins - result.levelCoins, result.xp, result.days], [true, { rounds: [5, 6], coins: 2 * coins, xp: 2 * xp }, 2 * coins, 2 * xp, []]);
        assert.deepEqual(result.economy.extreme.extra, { left: most - 2, played: 2, top: 300 });
        assert.deepEqual([result.economy.extreme.streak, result.economy.extreme.last, result.economy.extreme.game], [0, null, null], 'the day is still to be played');
        assert.equal(at.backups.length, 1);
        // The same round again, on its own and next to a new one.
        result = await rewards.claimExtreme('u1', [], noon(3), [round(5)]);
        assert.deepEqual([result.awarded, result.coins, result.duplicate, result.rounds], [false, 0, true, null]);
        // Together with the day.
        result = await rewards.claimExtreme('u1', [game(3)], noon(3), [round(6), round(8, 512)]);
        assert.deepEqual([result.days.length, result.coins - result.levelCoins, result.xp], [1, result.days[0].coins + coins, result.days[0].xp + xp]);
        assert.deepEqual([result.economy.extreme.extra.top, result.economy.extreme.played, result.economy.extreme.top], [512, 1, 400], 'an extra round is no day');
        // Fill the last two slots. The next day starts fresh.
        result = await rewards.claimExtreme('u1', [], noon(3), Array.from({ length: 12 }, (none, index) => round(20 + index)));
        assert.deepEqual([result.rounds.rounds.length, result.rounds.coins, result.economy.extreme.extra.left], [most - 3, (most - 3) * coins, 0]);
        assert.equal((await rewards.claimExtreme('u1', [], noon(3), [round(90)])).coins, 0);
        assert.equal((await rewards.claimExtreme('u1', [], noon(4), [round(90)])).coins, 0);
        at.user.starts = { day: 4, starts: [started(90)] };
        assert.equal((await rewards.claimExtreme('u1', [], noon(4), [round(90)])).rounds.coins, coins);
        assert.equal(at.claims.size, 1 + most + 1);
        assert.equal([...at.claims.values()].reduce((sum, claim) => sum + claim.bpAwarded, 0), 400 + 200 + (most + 1) * coins);
    } finally { at.restore(); }
});

test('a page opened before the daily limit sends no start, and its rounds still pay, five a day at most', async () => {
    const early = (number) => ({ ...round(number), start: undefined });
    const at = harness({ starts: { day: 3, starts: [started(9)] } });
    try {
        const result = await rewards.claimExtreme('u1', [], noon(3), [early(1), early(2), early(3), round(9), round(10), early(4), early(5)]);
        assert.deepEqual(result.rounds.rounds, [1, 2, 3, 9, 4], 'round 10 was never started, and the sixth does not pay');
        assert.equal((await rewards.claimExtreme('u1', [], noon(3), [early(6)])).coins, 0);
    } finally { at.restore(); }
});

test('the server deals an extra round from its number and fights it again', built, async () => {
    const fighters = await extreme.loadFighters();
    const fights = rules.dealExtra(4711, pools);
    const best = rules.answers(engine, fighters, fights);
    const picks = best.map((answer) => answer.slug);
    const [checked] = await extreme.checkRounds([{ round: 4711, picks, score: 1 }, { round: 4711, picks }]);
    assert.deepEqual([checked.round, checked.score, checked.picks], [4711, best.reduce((sum, answer) => sum + answer.points, 0), picks]);
    const start = 'extra-4711-' + 'a'.repeat(24);
    assert.equal((await extreme.checkRounds([{ round: 4711, picks, start }]))[0].start, start);
    for (const change of [{ start: 'theme-4711' }, { start: start.replace('4711', '4712') }, { past: true }, { day: 4 }])
        assert.deepEqual(await extreme.checkRounds([{ round: 4711, picks, ...change }]), []);
    assert.deepEqual(await extreme.checkGames([{ day: 4, picks, start }, { day: 4, picks, past: true }], noon(4)), []);
    const nobody = picks.map(() => null);
    for (const wrong of [null, {}, 'x', { round: 4711 }, { round: 4711, picks: picks.slice(1) }, { round: 4711, picks: fights.map(({ slug }) => slug) }, ...[-1, 0.5, '3', NaN, rules.EXTRAS].map((number) => ({ round: number, picks: nobody }))]) {
        assert.deepEqual(await extreme.checkRounds([wrong]), [], JSON.stringify(wrong));
    }
    assert.equal((await extreme.checkRounds([{ round: rules.EXTRAS - 1, picks: nobody }])).length, 1);
});

test('what was played before signing up comes along: every day for the streak, the last week paid', async () => {
    const h = harness();
    try {
        const reward = await rewards.claimExtreme(h.user._id, Array.from({ length: 10 }, (_, day) => game(day, 200)), noon(9));
        assert.equal(reward.days.length, 10);
        assert.deepEqual(reward.days.map((day) => day.coins > 0), [false, false, false, true, true, true, true, true, true, true]);
        assert.equal(reward.economy.extreme.streak, 10);
        assert.equal(reward.economy.extreme.played, 10);
        assert.equal(reward.coins, reward.levelCoins + reward.days.reduce((sum, day) => sum + day.coins, 0));
        assert.ok(['Day One', 'Locked In', 'Regular'].every((name) => reward.unlocked.some((item) => item.name === name)));
    } finally {
        h.restore();
    }
});

test('a login streak from before Extreme Diff carries into the one streak, shield included', async () => {
    const today = economy.dayIndex(noon(3));
    // The last day the login reward was taken, the last day its shield was used, the run it shows before
    // today's fights, and after them.
    for (const [day, savedDay, run, streak] of [[today - 1, null, 12, 13], [today, null, 11, 12], [today - 2, null, 12, 13], [today - 2, today - 8, 12, 13], [today - 2, today - 5, 0, 1], [today - 3, null, 0, 1]]) {
        const before = harness({ economy: { login: { day, run: 12, best: 12, savedDay } } });
        try {
            const shown = economy.extremeState(economy.normalizeEconomy(before.user.economy), noon(3));
            assert.deepEqual([shown.streak, shown.saving, shown.best], [run, run > 0 && day === today - 2, 12]);
            const reward = await rewards.claimExtreme(before.user._id, [game(3, 100)], noon(3));
            assert.equal(reward.days[0].streak, streak);
            assert.equal(reward.economy.extreme.best, Math.max(12, streak));
            assert.equal(before.user.economy.login.run, 12, 'the login run itself is left alone');
        } finally {
            before.restore();
        }
    }
});

test('the first save never shows a lower streak than the login ladder, whatever it brings', () => {
    const today = 40;
    const now = economy.dayIndex(noon(today));
    const shown = (save) => pay.streakNow(save, today).streak;
    for (const ago of [0, 1, 2, 3, 9]) {
        for (const saved of [null, 0, 1, 2, 5, 6, 7, 8, 20]) {
            for (const run of [1, 5, 30]) {
                if (saved !== null && saved < ago) continue; // a shield is only used by taking a gift
                const login = { day: now - ago, step: 3, run, best: run, savedDay: saved === null ? null : now - saved };
                const ladder = economy.loginState(login, now).run;
                const said = JSON.stringify({ ago, saved, run });
                const { days } = economy.firstSave(login, [game(today)], today);
                assert.equal(days[0].streak, ladder, said);
                // Games a device still had, and nothing from today: what the page showed stays.
                const before = economy.extremeState(economy.normalizeEconomy({ login }, now), noon(today)).streak;
                for (const waiting of [[3], [3, 4], [today - 6], [today - 2], [today - 1], [3, today - 1]]) {
                    const { save, days: paid } = economy.firstSave(login, waiting.map((day) => game(day)), today);
                    assert.equal(paid.length, waiting.length);
                    assert.ok(shown(save) >= before, `${said} with ${waiting}: ${shown(save)} after ${before}`);
                }
                // An old game and today's together: the days between are the ladder's.
                assert.ok(economy.firstSave(login, [game(3), game(today)], today).days.at(-1).streak >= ladder, said);
            }
        }
    }
});

test('nothing else an account has is touched', async () => {
    const saved = { owned: ['frame_gold'], frame: 'frame_gold', title: null, cards: { lion: { at: 1, from: 'starter' } }, lifetime: { vote: 12 }, pass: { season: 'S1', xp: 900, claimed: [1, 2] }, follows: ['youtube'] };
    const h = harness({ level: 9, xp: 3, battlePoints: 777, lifetimeXp: 400, economy: saved });
    try {
        await rewards.claimExtreme(h.user._id, [game(30, 100)], noon(30));
        const eco = h.user.economy;
        assert.deepEqual([eco.frame, eco.cards, eco.follows, eco.pass.xp, eco.pass.claimed, eco.lifetime.vote], ['frame_gold', saved.cards, ['youtube'], 900, [1, 2], 12]);
        assert.ok(eco.owned.includes('frame_gold'));
        assert.equal(h.user.lifetimeXp, 510);
        assert.ok(h.user.battlePoints >= 777 + 300);
        assert.equal(eco.owned.includes('title_day_one'), false, 'too late for the first week');

        // The save from before the first payout is kept, once, in the same transaction.
        await rewards.claimExtreme(h.user._id, [game(31, 100)], noon(31));
        assert.equal(h.backups.length, 1);
        const { _id, copy, options } = h.backups[0];
        assert.equal(String(_id), String(h.user._id));
        assert.equal(options.upsert, true);
        assert.ok('session' in options);
        assert.deepEqual([copy.level, copy.xp, copy.battlePoints, copy.lifetimeXp, copy.takenAt.getTime()], [9, 3, 777, 400, noon(30)]);
        assert.deepEqual(copy.economy, saved);
    } finally {
        h.restore();
    }
});

test('a device only sends finished games no account has yet', () => {
    const kept = new Map();
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } });
    try {
        const put = (day, picks, more = {}) => kept.set(`abs-extreme-diff-${day}`, JSON.stringify({ picks, score: 1, ...more }));
        const full = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        put(2, full);
        put(3, full.slice(1));
        put(4, full);
        put(5, [null, null, null, null, 'a', 'b', 'c']);
        put(6, full);
        assert.deepEqual(unsaved(null, 6).map((entry) => entry.day), [2, 4, 6]);
        assert.deepEqual(unsaved(3, 6).map((entry) => entry.day), [6], 'an account that already has games: today and yesterday');
        assert.deepEqual(unsaved(6, 6), []);
        markSaved([{ day: 6 }]);
        assert.deepEqual(unsaved(null, 6).map((entry) => entry.day), [2, 4]);
        assert.deepEqual(JSON.parse(kept.get('abs-extreme-diff-6')), { picks: full, score: 1, saved: true });

        // What a guest sees on every page is what the score screen works out for them.
        const played = ['high', 'high', 'high', 'high', 'high', 'high', 'high'];
        const barely = ['none', 'none', 'none', 'none', 'high', 'high', 'high'];
        for (const [days, today] of [[[], 9], [[9], 9], [[8], 9], [[7], 9], [[5], 9], [[1, 2, 3, 5, 6, 7, 8, 9], 9], [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 12], [[2, 4, 6], 7]]) {
            kept.clear();
            for (const day of days) put(day, full, { score: 100 + day });
            put(today - 5, [null, null, null, null, 'a', 'b', 'c'], { score: 300 });
            const save = pay.newSave();
            const games = [...days.filter((day) => day !== today - 5).map((day) => ({ day, score: 100 + day, grades: played, picks: full })), { day: today - 5, score: 300, grades: barely, picks: [null, null, null, null, 'a', 'b', 'c'] }];
            const [coins, xp] = pay.addGames(save, games, today).reduce((sum, day) => [sum[0] + day.coins, sum[1] + day.xp], [0, 0]);
            assert.deepEqual(onThisDevice(today), { ...pay.streakNow(save, today), ended: pay.endedStreak(save, today), coins, xp, played: save.last === today }, `days ${days} on day ${today}`);
        }
        kept.clear();
        put(9, full, { score: 109, saved: true });
        assert.equal(onThisDevice(9).coins, 0, 'a game an account already has pays nothing more');
        put(8, full, { score: 108, saved: true });
        put(9, full, { score: 109 });
        assert.equal(onThisDevice(9).streak, 2, 'both days were played here');
        assert.equal(onThisDevice(9).coins, pay.payFor(109, 1).coins, 'but a new account starts at one day');
        for (const broken of ['7', '{"picks":"abcdefgh"}', '{"picks":{"length":9}}', '{oops']) {
            kept.clear();
            kept.set('abs-extreme-diff-9', broken);
            assert.deepEqual(onThisDevice(9), { streak: 0, saving: false, ended: 0, coins: 0, xp: 0, played: false });
        }
    } finally {
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original });
    }
});

test('extra rounds wait on the device until an account takes them, five at the most', () => {
    const { coins, most } = pay.EXTRA;
    const picks = ['lion', 'orca', null, 'elk', null, null, 'moose'];
    const store = {};
    const original = globalThis.localStorage;
    const storage = (value) => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
    storage({ getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value; } });
    try {
        assert.deepEqual([canKeep(), keptRounds()], [true, { top: 0, wait: [] }]);
        keepRound({ round: 1, picks, score: 312 });
        keepRound({ round: 1, picks, score: 312 });
        keepRound({ round: 2, picks: [...picks.slice(0, 3), null, null, null, null], score: 400 });
        keepRound({ round: 3, picks, score: 90 }, false);
        assert.deepEqual(keptRounds(), { top: 400, wait: [{ round: 1, picks }] }, 'each once, not with fewer than four animals, and not once an account has had its five');
        assert.equal(onThisDevice(5).coins, coins, 'and they are part of what waits');
        for (let round = 10; round < 30; round += 1) keepRound({ round, picks, score: 5 });
        assert.equal(keptRounds().wait.length, most);
        assert.deepEqual(roundsFor({ extra: { left: 2 } }).map(({ round }) => round), [1, 10]);
        assert.deepEqual([roundsFor({ extra: { left: 0 } }), roundsFor({})], [[], []], 'nor to a server that knows nothing of them');
        dropRounds([{ round: 1 }, { round: 10 }]);
        assert.deepEqual([keptRounds().wait.length, keptRounds().wait[0].round, keptRounds().top], [most - 2, 11, 400]);
        store['abs-extreme-rounds'] = '{"wait":7}';
        assert.deepEqual(keptRounds(), { top: 0, wait: [] });
        // A browser that keeps nothing still has the round that just ended.
        storage(undefined);
        keepRound({ round: 4, picks, score: 77 });
        assert.deepEqual([canKeep(), keptRounds()], [false, { top: 77, wait: [{ round: 4, picks }] }]);
        dropRounds([{ round: 4 }]);
    } finally { storage(original); }
});

test('the live server has the rules it needs to check a game', () => {
    const packaged = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'render', 'package-render.js'), 'utf8');
    const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'extreme.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'lib', 'economy.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'lib', 'rewards.js'), 'utf8');
    const needed = new Set([...source.matchAll(/require\('\.\.\/(astro\/[^']+)'\)/g)].map((match) => match[1]));
    assert.ok(needed.size >= 3);
    for (const file of needed) assert.ok(packaged.includes(`'${file}'`), `${file} goes to Render`);
});

test('a calendar replay or a sixth start cannot become a guest claim or a prize', async () => {
    const starts = { day: 8, starts: ['theme-1', ...[2, 3, 4, 5, 6].map(started)] };
    const at = harness({ starts, pastScores: { 6: 700, 7: -1 } });
    try {
        const result = await rewards.claimExtreme('u1', [game(6), game(7)], noon(8), [round(6), round(99)]);
        assert.deepEqual([result.coins, result.xp, result.days, result.rounds], [0, 0, [], null]);
        assert.equal(result.economy.extreme.streak, 0);
        assert.equal(at.claims.size, 0);
        assert.equal(at.backups.length, 0);
        const daily = await rewards.claimExtreme('u1', [game(8)], noon(8), [round(2)]);
        assert.deepEqual(daily.days.map(row => row.day), [8]);
        assert.deepEqual(daily.rounds.rounds, [2]);
    } finally { at.restore(); }
});

test('finishing over midnight pays the original slot once and preserves the new day', async () => {
    const { answer } = require('../lib/allowance.mjs');
    const at = harness();
    try {
        const start = 'extra-20-' + 'b'.repeat(24);
        const old = answer(at.user, null, start, noon(7), false, false, 'animal-0').save;
        const prior = { ...round(20), start };
        const next = answer(at.user, old, started(2), noon(8), false, false, 'animal-0');
        assert.equal(next.position, 1);
        assert.equal(answer(at.user, next.save, start, noon(8)).accepted, false);
        at.user.starts = next.save;
        const paid = await rewards.claimExtreme('u1', [], noon(8), [prior, round(2)]);
        assert.equal(paid.coins - paid.levelCoins, 2 * pay.EXTRA.coins);
        assert.equal(paid.economy.extreme.extra.left, pay.EXTRA.most - 1);
        assert.deepEqual([...at.claims.values()].map(c => c.sourceId), ['7:20', '8:2']);
        assert.equal((await rewards.claimExtreme('u1', [], noon(8), [prior])).coins, 0);
    } finally { at.restore(); }
});

test('a later day sends only the new history entry and keeps the other games untouched', async () => {
    const h = harness({ economy: { cards: { otter: { at: 1 } } } });
    try {
        await rewards.claimExtreme(h.user._id, [game(1)], noon(1));
        const previous = h.user.toObject();
        const user = User.hydrate(previous);
        User.findById = () => ({ session: async () => user });
        const saved = {};
        const result = await rewards.claimExtreme(user._id, [game(2)], noon(2), [], saved);
        assert.equal(saved.user, user);
        assert.equal(result.user, undefined);
        const change = user.$getChanges();
        const paths = Object.keys(change.$set);
        assert.ok(!paths.includes('economy') && !paths.includes('economy.extreme'));
        assert.ok(!paths.some(path => path.startsWith('economy.cards')));
        assert.deepEqual(change.$set['economy.extreme.days.1'], user.economy.extreme.days[1]);
        assert.deepEqual(user.economy.extreme.days[0], previous.economy.extreme.days[0]);
        assert.equal(user.economy.extreme.streak, 2);
        // Reapply the exact Mongo operations to the previous save, including removed fields.
        for (const [op, values] of Object.entries(change)) for (const [path, value] of Object.entries(values)) {
            if (!path.startsWith('economy.')) continue;
            const parts = path.split('.');
            const key = parts.pop();
            const parent = parts.reduce((obj, part) => obj[part], previous);
            if (op === '$unset') delete parent[key];
            else { assert.equal(op, '$set'); parent[key] = value; }
        }
        assert.deepEqual(previous.economy, user.economy);
    } finally {
        h.restore();
    }
});
