'use strict';

// The website's economy; docs/ECONOMY.md has all of it on one page. BattlePoints and XP for
// playing, most of all the daily Extreme Diff (lib/extreme-pay.mjs), three quests a day dealt from
// the player’s date with a chest for finishing them, a small daily gift, fight calls with a
// streak, and a shop of looks. Season 1 of the pass has ended; its looks can still be claimed.
//
// Owner rules carried over from the game: nothing is random (a called fight goes
// to the side the odds favour, like every Versus fight), nothing is sold for
// money, nothing changes an animal's stats, and the server decides every reward.
// The site and the game keep separate wallets: Roblox does not allow in-game
// rewards for things done off the platform.
//
// Everything here is pure (no database); lib/economy-service.js applies it.

const crypto = require('crypto');
const { EPISODE_BY_ID, FOLLOW_PLATFORMS, SHOWS } = require('./shows');
const { addGames, newRounds, newSave, nextStreak, roundsLeft, streakNow } = require('./extreme-pay.mjs');
const { games, cardGames, restoreRun, runState } = require('./daily-run.mjs');
const { dayNumber, dayStart, FIRST_DAY: FIRST_GAME_DAY, dayIndex } = require('./game-day.mjs');
const { newSave: newMystery } = require('../astro/src/lib/mystery.mjs');
const { newSave: newRare } = require('../astro/src/lib/rare-day.mjs');
const { validGuess } = require('./next-guess');
const { GAMES: LION_GAMES, newSave: newLion } = require('./lion-pay.mjs');
const { newSave: newBracket } = require('../astro/src/lib/bracket.mjs');
const { newSave: newBeat } = require('../astro/src/lib/beat.mjs');

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKeyOf(day) {
    return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

// Paid actions: BattlePoints, XP and pass XP each time, for the first `cap` times per local
// day. Past the cap an action still counts toward quests and titles.
const ACTIONS = Object.freeze({
    // The same right or wrong: a prize for saying right who wins isn't allowed (docs/ECONOMY.md).
    matchup_call: Object.freeze({ coins: 25, xp: 10, pass: 8, cap: 25, label: 'Fight call' }),
    vote: Object.freeze({ coins: 3, xp: 5, pass: 3, cap: 30, label: 'Animal vote' }),
    comment: Object.freeze({ coins: 10, xp: 10, pass: 8, cap: 10, label: 'Comment' }),
    reply: Object.freeze({ coins: 5, xp: 5, pass: 4, cap: 10, label: 'Reply' }),
    tournament_participate: Object.freeze({ coins: 30, xp: 25, pass: 20, cap: 3, label: 'Ranked tournament' }),
    // ABS Originals (/shows): once per episode and once per social account, ever.
    episode_watch: Object.freeze({ coins: 25, xp: 20, pass: 15, cap: 40, label: 'Episode watched' }),
    social_follow: Object.freeze({ coins: 30, xp: 15, pass: 10, cap: 10, label: 'Followed Animal Battle Stats' })
});

// Which daily counter each action feeds (comments and replies both count as talk).
const COUNTER_FOR = Object.freeze({
    matchup_call: 'matchup_call',
    vote: 'vote',
    comment: 'talk',
    reply: 'talk',
    tournament_participate: 'tournament',
    episode_watch: 'watch',
    social_follow: 'follow'
});

// Replying to somebody else on this many days earns the Debate Club title.
const DEBATE_DAYS = 5;

// What counts as a real reply: check the actual stored parent and moderated text. Never trust a flag from the client.
function qualifiesForReplyGoal(parent, userId, text) {
    if (!parent?.authorId || !userId || String(parent.authorId) === String(userId)) return false;
    const words = String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    return new Set(words).size >= 3 && words.join(' ').length >= 20;
}

// ---------------------------------------------------------------- login streak

// Day N of the streak (repeats after day 7), like the game's LOGIN table.
const LOGIN = Object.freeze([
    { coins: 20, xp: 10 },
    { coins: 30, xp: 10 },
    { coins: 45, xp: 15 },
    { coins: 60, xp: 15 },
    { coins: 80, xp: 20 },
    { coins: 110, xp: 25 },
    { coins: 250, xp: 50 }
].map(Object.freeze));
const LOGIN_PASS_XP = 10;
// One missed day is saved, at most once every SHIELD_EVERY days.
const SHIELD_EVERY = 7;

// login = { day, step, run, savedDay } from the save (all optional).
function loginState(login = {}, today = dayIndex()) {
    const last = Number(login.day);
    const step = Number(login.step) || 0;
    const run = Number(login.run) || 0;
    const savedDay = Number.isFinite(Number(login.savedDay)) ? Number(login.savedDay) : -99;
    const claimedToday = last >= today;
    const shieldReady = today - savedDay >= SHIELD_EVERY;
    let next;
    let nextRun;
    let shielded = false;
    if (claimedToday) {
        next = step;
        nextRun = run;
    } else if (last === today - 1) {
        next = (step % LOGIN.length) + 1;
        nextRun = run + 1;
    } else if (last === today - 2 && shieldReady && step > 0) {
        // The streak shield saves one missed day.
        next = (step % LOGIN.length) + 1;
        nextRun = run + 1;
        shielded = true;
    } else {
        next = 1;
        nextRun = 1;
    }
    return {
        claimable: !claimedToday,
        step: next,
        run: nextRun,
        shielded,
        shieldIn: Math.max(0, SHIELD_EVERY - (today - savedDay)),
        rewards: LOGIN.map((reward, index) => ({ day: index + 1, coins: reward.coins, xp: reward.xp })),
        reward: LOGIN[next - 1]
    };
}

// ---------------------------------------------------------------- Extreme Diff

// The daily gift's run was the only day streak before Extreme Diff had one. It carries into an account's
// first save, with the shield it had left, so nobody starts over. This is that run as it stood before the
// fights of `day`, in game days and in the shape nextStreak and streakNow read.
function runBefore(login, day) {
    const run = Number(login?.run) || 0;
    const last = Number(login?.day ?? NaN) - FIRST_GAME_DAY;
    if (!run || !Number.isInteger(last)) return {};
    const shield = Number.isInteger(login.savedDay) ? login.savedDay - FIRST_GAME_DAY : null;
    // Gifts taken on `day` or later don't count yet. A day the shield stood in for never did.
    const later = Math.max(0, last - day + 1) - (shield !== null && shield > day && shield <= last ? 1 : 0);
    return { streak: Math.max(0, run - later), last: Math.min(last, day - 1), shield };
}

const startExtreme = (login, day) => ({ ...newSave(), best: Math.max(Number(login?.best) || 0, Number(login?.run) || 0), ...runBefore(login, day) });

// An account's first save. The gift's run also stands in for days between and after the games it brings, so
// saving one never shows a lower streak than the page did just before.
function firstSave(login, games, today) {
    const save = startExtreme(login, games[0].day);
    const days = games.flatMap((game) => {
        const run = runBefore(login, game.day);
        if (nextStreak(run, game.day).streak > nextStreak(save, game.day).streak) Object.assign(save, run);
        return addGames(save, [game], today);
    });
    const run = runBefore(login, today);
    if (streakNow(run, today).streak > streakNow(save, today).streak) Object.assign(save, run);
    return { save, days };
}

function shared(eco, today) {
    // A historical view may predate the first game. Only carry gifts up to that date.
    if (!eco.run || (eco.today?.day > today + FIRST_GAME_DAY && !games.some(name => eco[name]))) {
        return runState(restoreRun({ ...eco, run: null }, today, runBefore(eco.login, today)), today);
    }
    return runState(eco.run, today);
}

function receipt(save, today, streak) {
    return save.game?.day === today ? { ...save.game, streak } : null;
}

// What a page needs to know: the streak, the records, and today's game once it is saved.
function extremeState(eco, now = Date.now()) {
    const today = dayNumber(now);
    const save = eco.extreme || startExtreme(eco.login, today);
    const run = shared(eco, today);
    return {
        day: today,
        ...run,
        played: save.played,
        top: save.top,
        average: save.played ? Math.round(save.total / save.played) : 0,
        last: eco.extreme ? save.last : null,
        game: receipt(save, today, run.streak),
        extra: { left: roundsLeft(eco.rounds, today), played: eco.rounds?.played || 0, top: eco.rounds?.top || 0 }
    };
}

// The same for the second daily game, Mystery Fighter.
function mysteryState(eco, now = Date.now()) {
    const today = dayNumber(now);
    const save = eco.mystery || newMystery();
    const run = shared(eco, today);
    return { day: today, ...run, played: save.played, found: save.found, last: save.last, game: receipt(save, today, run.streak) };
}

// And for the third, Rare Spawn.
// Parties of Don't Wake the Lion: how many were played, and how many still pay today.
const lionState = (eco, now = Date.now()) => ({ played: eco.lion?.played || 0, won: eco.lion?.won || 0, left: Math.max(0, LION_GAMES - (eco.lion?.days[dayIndex(now)] || 0)) });
function rareState(eco, now = Date.now()) {
    const today = dayNumber(now);
    const save = eco.rare || newRare();
    const run = shared(eco, today);
    return {
        day: today, ...run, played: save.played, top: save.top,
        average: save.played ? Math.round(save.total / save.played) : 0, rarest: save.rarest, last: save.last, game: receipt(save, today, run.streak)
    };
}

// The animal bracket: whether today's payment is out, and which brackets are done.
function bracketState(eco, now = Date.now()) {
    const { last, done } = eco.bracket || newBracket();
    return { paid: last === dayNumber(now), done };
}
// The same for the lists of animals somebody could beat.
function beatState(eco, now = Date.now()) {
    const { last, done } = eco.beat || newBeat();
    return { paid: last === dayNumber(now), done };
}

// ---------------------------------------------------------------- daily quests

// Dealt from the date, identical for everyone. Slot 1 is always a fight-call quest.
const QUEST_POOL = Object.freeze([
    { kind: 'matchup_call', text: 'Call %d fights today', min: 6, max: 8, coins: 80, xp: 35, pass: 60 },
    { kind: 'vote', text: 'Vote on %d animals in the rankings', min: 3, max: 6, coins: 50, xp: 25, pass: 50 },
    { kind: 'talk', text: 'Post %d comment%s or repl%y', min: 1, max: 2, coins: 60, xp: 30, pass: 50 },
    { kind: 'tournament', text: 'Finish a ranked tournament', min: 1, max: 1, coins: 70, xp: 35, pass: 60 },
    { kind: 'matchup_call', text: 'Call %d fights today', min: 10, max: 12, coins: 90, xp: 40, pass: 60 }
].map(Object.freeze));
// December 25, 2026 began with "Call 2 or 3 fights right" where the first quest of the pool is now. For the rest of that
// day it asks for as many calls, right or wrong, so whoever had finished it still has.
const CHANGED_DAY = Date.UTC(2026, 11, 25) / DAY_MS;
const QUEST_FIRST = Object.freeze({ kind: 'matchup_call', text: 'Call %d fights in Who Would Win?', min: 3, max: 5, coins: 90, xp: 80, pass: 60 });
const QUEST_CHEST = Object.freeze({ coins: 150, xp: 90, pass: 80 });

function hashInt(text) {
    return crypto.createHash('sha256').update(String(text)).digest().readUInt32BE(0);
}

function questText(def, goal) {
    return def.text
        .replace('%d', String(goal))
        .replace('%s', goal === 1 ? '' : 's')
        .replace('%y', goal === 1 ? 'y' : 'ies');
}

function questsFor(day) {
    const order = QUEST_POOL
        .map((def, index) => ({ def, rank: hashInt(`quest:${day}:${index}`) }))
        .sort((a, b) => a.rank - b.rank)
        .map((entry) => entry.def);
    // The first quest is always a fight-call one; the bigger call quest can join it.
    const defs = [QUEST_FIRST, order[0], order[1]].map((def) => (day === CHANGED_DAY && def === QUEST_POOL[0] ? { ...def, min: 2, max: 3 } : def));
    return defs.map((def, slot) => {
        const goal = def.min + (hashInt(`goal:${day}:${slot}`) % (def.max - def.min + 1));
        return { slot, kind: def.kind, goal, text: questText(def, goal), coins: def.coins, xp: def.xp, pass: def.pass };
    });
}

// ---------------------------------------------------------------- season pass

// SEASON 1, the same season as the game's Trainer Pass (Config/TrainerPass):
// 30 free tiers, pass XP from playing, ends 2026-12-01 00:00 UTC.
const PASS = Object.freeze({
    season: 'S1',
    name: 'Season 1: Call of the Wild',
    tiers: 30,
    endsAt: Date.UTC(2026, 11, 1)
});

function passNeed(tier) {
    return 100 + 10 * (tier - 1);
}

function passXpFor(tier) {
    let total = 0;
    for (let t = 1; t <= Math.min(tier, PASS.tiers); t += 1) total += passNeed(t);
    return total;
}

function passTierFor(xp) {
    let tier = 0;
    while (tier < PASS.tiers && xp >= passXpFor(tier + 1)) tier += 1;
    return tier;
}

function passActive(now = Date.now()) {
    return now < PASS.endsAt;
}

// BattlePoints on every tier; looks at 5, 10, 20, 25 and 30 (like the game's free track).
const PASS_LOOKS = Object.freeze({ 5: 'frame_sunrise', 10: 'title_trailblazer', 20: 'title_s1_explorer', 25: 'frame_season1', 30: 'title_s1_legend' });

function passReward(tier) {
    return { tier, coins: 30 + tier * 10, item: PASS_LOOKS[tier] || null };
}

// ---------------------------------------------------------------- looks

// The looks for finishing each show, and all of them.
function showLooks() {
    const names = { breakout: 'Escape Artist', deduction: 'Case Closed', fastest: 'Photo Finish' };
    const looks = SHOWS.filter((show) => show.episodes > 0).map((show) => ({
        id: `title_show_${show.slug}`,
        kind: 'title',
        name: names[show.slug] || `${show.name} Fan`,
        earn: { what: `show:${show.slug}`, value: show.episodes },
        desc: `Watch all ${show.episodes} episodes of ${show.name} on the Shows page.`
    }));
    const total = SHOWS.reduce((sum, show) => sum + show.episodes, 0);
    if (total) looks.push({ id: 'frame_originals', kind: 'frame', name: 'ABS Originals', earn: { what: 'watched', value: total }, desc: `Watch all ${total} ABS Originals episodes on the Shows page.` });
    return looks;
}

// Profile card frames and titles. Bought by name with BattlePoints or earned; never random.
const ITEMS = Object.freeze([
    { id: 'title_rookie', kind: 'title', name: 'Rookie Trainer', free: true },
    // Shop
    { id: 'frame_statcard', kind: 'frame', name: 'Stat Card', price: 300, desc: 'Brushed steel with cyan and orange trim.' },
    { id: 'frame_gold', kind: 'frame', name: 'Gold Foil', price: 800, desc: 'Midnight blue and gold foil.' },
    { id: 'frame_frost', kind: 'frame', name: 'Frost Glass', price: 1200, desc: 'Frosted ice glass.' },
    { id: 'frame_lava', kind: 'frame', name: 'Lava Core', price: 1500, desc: 'Hot lava between black rocks.' },
    { id: 'frame_aurora', kind: 'frame', name: 'Northern Lights', price: 2000, desc: 'Dark stone with a green and blue shimmer.' },
    { id: 'frame_prism', kind: 'frame', name: 'Prism', price: 3000, desc: 'Cut crystal in every colour.' },
    { id: 'title_wildcard', kind: 'title', name: 'Wild Card', price: 600 },
    { id: 'title_beasttamer', kind: 'title', name: 'Beast Tamer', price: 900 },
    { id: 'title_apex', kind: 'title', name: 'Apex Trainer', price: 1500 },
    // Earned
    { id: 'title_sharpeye', kind: 'title', name: 'Sharp Eye', earn: { what: 'calls', value: 5 }, desc: 'Call 5 fights.' },
    { id: 'title_oracle', kind: 'title', name: 'Sure Shot', earn: { what: 'calls', value: 25 }, desc: 'Call 25 fights.' },
    { id: 'frame_oracle', kind: 'frame', name: 'Eagle Eye', earn: { what: 'calls', value: 50 }, desc: 'Call 50 fights.' },
    { id: 'title_caller', kind: 'title', name: 'Fight Caller', earn: { what: 'calls', value: 100 }, desc: 'Call 100 fights.' },
    { id: 'title_pollster', kind: 'title', name: 'Pollster', earn: { what: 'votes', value: 100 }, desc: 'Vote on 100 animals.' },
    { id: 'title_regular', kind: 'title', name: 'Regular', earn: { what: 'dayRun', value: 7 }, desc: 'Come back 7 days in a row.' },
    { id: 'frame_lowhp', kind: 'frame', name: 'Low HP', earn: { what: 'dayRun', value: 7 }, desc: 'Come back 7 days in a row.' },
    { id: 'frame_streak', kind: 'frame', name: 'Streak Sparks', earn: { what: 'dayRun', value: 14 }, desc: 'Come back 14 days in a row.' },
    { id: 'frame_loyal', kind: 'frame', name: 'Loyal Pack', earn: { what: 'dayRun', value: 30 }, desc: 'Come back 30 days in a row.' },
    // Extreme Diff
    { id: 'title_day_one', kind: 'title', name: 'Day One', earn: { what: 'extremeFirstWeek', value: 1 }, desc: 'Finish Extreme Diff in its first week, up to December 28, 2026.' },
    { id: 'title_locked_in', kind: 'title', name: 'Locked In', earn: { what: 'dayRun', value: 3 }, desc: 'Come back 3 days in a row.' },
    { id: 'frame_clutch', kind: 'frame', name: 'Clutch', earn: { what: 'extremeTop', value: 450 }, desc: 'Score 450 in one day of Extreme Diff.' },
    { id: 'title_powerscaler', kind: 'title', name: 'Certified Powerscaler', earn: { what: 'extremeTop', value: 520 }, desc: 'Score 520 in one day of Extreme Diff.' },
    { id: 'title_one_hp', kind: 'title', name: '1 HP Menace', earn: { what: 'extremeTop', value: 620 }, desc: 'Score 620 in one day of Extreme Diff.' },
    // ABS Originals: watch every episode of a show on the site (the count grows with new seasons;
    // a look once earned is kept).
    ...showLooks(),
    { id: 'title_insider', kind: 'title', name: 'ABS Insider', earn: { what: 'follows', value: 3 }, desc: 'Follow Animal Battle Stats on 3 social accounts from the Shows page.' },
    // Season 1 pass
    { id: 'frame_sunrise', kind: 'frame', name: 'Sunrise', earn: { what: 'pass', value: 5 }, desc: 'Season 1 Pass, tier 5.' },
    { id: 'title_trailblazer', kind: 'title', name: 'Trailblazer', earn: { what: 'pass', value: 10 }, desc: 'Season 1 Pass, tier 10.' },
    { id: 'title_s1_explorer', kind: 'title', name: 'Season 1 Explorer', earn: { what: 'pass', value: 20 }, desc: 'Season 1 Pass, tier 20.' },
    { id: 'frame_season1', kind: 'frame', name: 'Season 1', earn: { what: 'pass', value: 25 }, desc: 'Season 1 Pass, tier 25.' },
    { id: 'title_debate_club', kind: 'title', name: 'Debate Club', earn: { what: 'replyDays', value: DEBATE_DAYS }, desc: `Reply to other players on ${DEBATE_DAYS} different days.` },
    { id: 'title_s1_legend', kind: 'title', name: 'Season 1 Legend', earn: { what: 'pass', value: 30 }, desc: 'Season 1 Pass, tier 30.' }
].map(Object.freeze));
const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
// Keep the paid ID valid for saved outfits, outside the shop and without a purchase price.
const retiredTitle = Object.freeze({ id: 'title_bigcat', kind: 'title', name: 'Lion Tracker', retired: true });
ITEM_BY_ID.set(retiredTitle.id, retiredTitle);

// How far along every kind of milestone is.
function milestones(eco) {
    const have = {
        calls: Math.max(Number(eco.lifetime?.matchup_call) || 0, Number(eco.call?.best) || 0),
        replyDays: Number(eco.lifetime?.replyDays) || 0,
        votes: Number(eco.lifetime?.vote) || 0,
        dayRun: eco.run.best,
        extremeTop: Number(eco.extreme?.top) || 0,
        extremeFirstWeek: Number.isInteger(eco.extreme?.first) && eco.extreme.first < 7 ? 1 : 0,
        watched: Array.isArray(eco.watched) ? eco.watched.length : 0,
        follows: Array.isArray(eco.follows) ? eco.follows.length : 0
    };
    for (const show of SHOWS) have[`show:${show.slug}`] = (eco.watched || []).filter((id) => EPISODE_BY_ID.get(id)?.show === show.slug).length;
    return have;
}

// Looks earned by milestones (pass looks are claimed from the pass instead).
function earnedItems(eco) {
    const have = milestones(eco);
    return ITEMS.filter((item) => item.earn && item.earn.what !== 'pass' && have[item.earn.what] >= item.earn.value).map((item) => item.id);
}

// Titles that take doing something, the daily game's first and the hardest of each kind on top. A title
// bought in the shop shows only when it is worn.
const TITLE_ORDER = Object.freeze(['extremeTop', 'dayRun', 'extremeFirstWeek', 'calls', 'votes', 'replyDays', 'show', 'follows', 'pass']);
const titlePlace = (item) => TITLE_ORDER.indexOf(item.earn.what.split(':')[0]);
const EARNED_TITLES = Object.freeze(ITEMS.filter((item) => item.kind === 'title' && item.earn)
    .sort((a, b) => titlePlace(a) - titlePlace(b) || b.earn.value - a.earn.value));
const titleCard = ({ id, name, desc }) => ({ id, name, desc });

function earnedTitles(eco) {
    return EARNED_TITLES.filter((item) => eco.owned.includes(item.id)).map(titleCard);
}

// The title closest to being earned by playing. With nothing started yet, the quickest one to get.
function nextTitle(eco, now = Date.now()) {
    const have = milestones(eco);
    const share = ({ earn }) => Math.min(1, have[earn.what] / earn.value);
    const open = ({ id, earn }) => !eco.owned.includes(id) && !/^(pass|follows|show:)/.test(earn.what) && (earn.what !== 'extremeFirstWeek' || dayNumber(now) < 7);
    const next = EARNED_TITLES
        .filter(open)
        .sort((a, b) => share(b) - share(a) || a.earn.value - b.earn.value)[0];
    return next ? { ...titleCard(next), have: have[next.earn.what], need: next.earn.value } : null;
}

// ---------------------------------------------------------------- save shape

// The economy part of a user's save, normalized and rolled over to `today`.
function normalizeEconomy(raw, today = dayIndex()) {
    const eco = raw && typeof raw === 'object' ? JSON.parse(JSON.stringify(raw)) : {};
    if (!eco.today || eco.today.day !== today) eco.today = { day: today, n: {} };
    eco.today.n = eco.today.n && typeof eco.today.n === 'object' ? eco.today.n : {};
    eco.lifetime = eco.lifetime && typeof eco.lifetime === 'object' ? eco.lifetime : {};
    // Saves from before a best was kept still know the run they were on. It counts, or the next claim would lose it.
    eco.call = { streak: Number(eco.call?.streak) || 0, best: Math.max(Number(eco.call?.best) || 0, Number(eco.call?.streak) || 0) };
    eco.login = eco.login && typeof eco.login === 'object' ? eco.login : {};
    if (Number(eco.login.run) > (Number(eco.login.best) || 0)) eco.login.best = Number(eco.login.run);
    if (eco.extreme && typeof eco.extreme === 'object' && !Array.isArray(eco.extreme)) eco.extreme = { ...newSave(), ...eco.extreme };
    else delete eco.extreme;
    if (eco.rounds && typeof eco.rounds === 'object' && !Array.isArray(eco.rounds)) eco.rounds = { ...newRounds(), ...eco.rounds, rounds: Array.isArray(eco.rounds.rounds) ? [...eco.rounds.rounds] : [] };
    else delete eco.rounds;
    if (eco.mystery && typeof eco.mystery === 'object' && !Array.isArray(eco.mystery)) eco.mystery = { ...newMystery(), ...eco.mystery };
    else delete eco.mystery;
    if (eco.rare && typeof eco.rare === 'object' && !Array.isArray(eco.rare)) eco.rare = { ...newRare(), ...eco.rare };
    else delete eco.rare;
    for (const code of cardGames) {
        const save = eco[code];
        if (save && typeof save === 'object' && !Array.isArray(save)) eco[code] = { ...require('./game-day.js').newSave(), ...save };
        else delete eco[code];
    }
    if (eco.ton && typeof eco.ton === 'object' && !Array.isArray(eco.ton)) {
        eco.ton = { ...eco.ton, days: Array.isArray(eco.ton.days) ? [...eco.ton.days] : [] };
    } else delete eco.ton;
    for (const name of games) {
        const save = eco[name];
        if (!save) continue;
        if (!Array.isArray(save.days)) save.days = [];
        if (!Number.isSafeInteger(save.last)) save.last = null;
        if (!Number.isSafeInteger(save.shield)) save.shield = null;
        for (const field of ['streak', 'best']) save[field] = Number.isSafeInteger(Number(save[field])) ? Math.max(0, Number(save[field])) : 0;
    }
    if (eco.extreme && (!eco.extreme.wins || typeof eco.extreme.wins !== 'object')) eco.extreme.wins = {};
    const gameDay = today - FIRST_GAME_DAY;
    eco.run = restoreRun(eco, gameDay, runBefore(eco.login, gameDay));
    if (eco.next && typeof eco.next === 'object' && !Array.isArray(eco.next)) {
        const day = gameDay;
        const pending = (one) => validGuess(one) && one.day >= day - 7 && one.day <= day + 1;
        if (!pending(eco.next.guess)) eco.next.guess = null;
        if (Array.isArray(eco.next.earlier)) eco.next.earlier = eco.next.earlier.filter(pending);
        else delete eco.next.earlier;
    } else delete eco.next;
    if (eco.bracket && typeof eco.bracket === 'object' && !Array.isArray(eco.bracket)) eco.bracket = { ...newBracket(), ...eco.bracket, done: Array.isArray(eco.bracket.done) ? [...eco.bracket.done] : [] };
    else delete eco.bracket;
    if (eco.beat && typeof eco.beat === 'object' && !Array.isArray(eco.beat)) eco.beat = { ...newBeat(), ...eco.beat, done: Array.isArray(eco.beat.done) ? [...eco.beat.done] : [] };
    else delete eco.beat;
    if (eco.lion && typeof eco.lion === 'object' && !Array.isArray(eco.lion)) eco.lion = { ...newLion(), ...eco.lion, days: { ...eco.lion.days } };
    else delete eco.lion;
    if (!eco.quests || eco.quests.day !== today) eco.quests = { day: today, claimed: [], chest: false };
    eco.quests.claimed = Array.isArray(eco.quests.claimed) ? eco.quests.claimed : [];
    if (!eco.pass || eco.pass.season !== PASS.season) eco.pass = { season: PASS.season, xp: 0, claimed: [] };
    eco.pass.claimed = Array.isArray(eco.pass.claimed) ? eco.pass.claimed : [];
    eco.pass.xp = Number(eco.pass.xp) || 0;
    eco.watched = Array.isArray(eco.watched) ? [...new Set(eco.watched.filter((id) => EPISODE_BY_ID.has(id)))] : [];
    eco.follows = Array.isArray(eco.follows) ? [...new Set(eco.follows.filter((id) => FOLLOW_PLATFORMS.includes(id)))] : [];
    eco.owned = Array.isArray(eco.owned) ? eco.owned.filter((id) => ITEM_BY_ID.has(id)) : [];
    for (const id of earnedItems(eco)) if (!eco.owned.includes(id)) eco.owned.push(id);
    if (eco.frame && !eco.owned.includes(eco.frame)) eco.frame = null;
    if (eco.title && eco.title !== 'title_rookie' && !eco.owned.includes(eco.title)) eco.title = null;
    return eco;
}

function questBoard(eco, today = dayIndex()) {
    return questsFor(today).map((quest) => {
        const progress = Math.min(quest.goal, Number(eco.today?.n?.[quest.kind]) || 0);
        return { ...quest, progress, done: progress >= quest.goal, claimed: eco.quests.claimed.includes(quest.slot) };
    });
}

function passState(eco, now = Date.now()) {
    const tier = passTierFor(eco.pass.xp);
    const into = eco.pass.xp - passXpFor(tier);
    const need = tier < PASS.tiers ? passNeed(tier + 1) : 0;
    return {
        season: PASS.season,
        name: PASS.name,
        endsAt: new Date(PASS.endsAt).toISOString(),
        active: passActive(now),
        xp: eco.pass.xp,
        tier,
        into,
        need,
        tiers: Array.from({ length: PASS.tiers }, (_, index) => {
            const reward = passReward(index + 1);
            return { ...reward, reached: index + 1 <= tier, claimed: eco.pass.claimed.includes(index + 1) };
        })
    };
}

// What the Rewards screen shows, and how many things are ready to claim.
function economyState(eco, now = Date.now()) {
    const today = dayIndex(now);
    const login = loginState(eco.login, today);
    const quests = questBoard(eco, today);
    const pass = passState(eco, now);
    const chestReady = quests.every((quest) => quest.claimed) && !eco.quests.chest;
    const questsReady = quests.filter((quest) => quest.done && !quest.claimed).length;
    const passReady = pass.tiers.filter((tier) => tier.reached && !tier.claimed).length;
    return {
        day: today,
        resetsAt: new Date(dayStart(today - FIRST_GAME_DAY + 1)).toISOString(),
        run: eco.run,
        login: { ...login, best: Number(eco.login.best) || 0 },
        quests,
        chest: { ready: chestReady, opened: Boolean(eco.quests.chest), ...QUEST_CHEST },
        pass,
        extreme: extremeState(eco, now),
        mystery: mysteryState(eco, now),
        rare: rareState(eco, now),
        ...Object.fromEntries(cardGames.map(code => {
            const save = eco[code] || require('./game-day.js').newSave();
            const { played, top, extremes, last } = save;
            const day = dayNumber(now);
            const { streak } = shared(eco, day);
            return [code, { day, streak, played, top, extremes, last,
                average: played ? Math.round(save.total / played) : 0, game: receipt(save, day, streak) }];
        })),
        nextGuess: eco.next?.guess || null,
        lion: lionState(eco, now),
        bracket: bracketState(eco, now),
        beat: beatState(eco, now),
        call: eco.call,
        have: milestones(eco),
        today: eco.today.n,
        caps: Object.fromEntries(Object.entries(ACTIONS).map(([action, def]) => [action, { ...def, used: Math.min(def.cap, Number(eco.today.n[`paid:${action}`]) || 0) }])),
        lifetime: eco.lifetime,
        items: (eco.owned.includes(retiredTitle.id) ? [...ITEMS, retiredTitle] : ITEMS)
            .map((item) => ({ ...item, owned: item.free || eco.owned.includes(item.id) })),
        frame: eco.frame || null,
        title: eco.title || null,
        ready: (login.claimable ? 1 : 0) + questsReady + (chestReady ? 1 : 0) + (passReady ? 1 : 0)
    };
}

// The cheapest look still in the shop, so there is always something to play for.
function nextLook(eco) {
    const item = ITEMS.filter((look) => look.price && !eco.owned.includes(look.id)).sort((a, b) => a.price - b.price)[0];
    return item ? { id: item.id, kind: item.kind, name: item.name, price: item.price } : null;
}

// The small part every page gets with the signed-in user (HUD badge, profile card).
function economySummary(eco, now = Date.now()) {
    const state = economyState(eco, now);
    return {
        ready: state.ready,
        run: eco.run,
        callStreak: eco.call.streak,
        callQuest: state.quests[0],
        extreme: state.extreme,
        mystery: state.mystery,
        rare: state.rare,
        ...Object.fromEntries(cardGames.map(code => [code, state[code]])),
        ton: eco.ton && { last: eco.ton.last, runs: eco.ton.runs, best: eco.ton.best, game: eco.ton.game?.day === dayNumber(now) ? eco.ton.game : null },
        lion: state.lion,
        bracket: state.bracket,
        beat: state.beat,
        nextGuess: state.nextGuess,
        next: nextLook(eco),
        frame: state.frame,
        title: state.title ? ITEM_BY_ID.get(state.title)?.name || null : null
    };
}

module.exports = {
    ACTIONS,
    COUNTER_FOR,
    DEBATE_DAYS,
    qualifiesForReplyGoal,
    DAY_MS,
    ITEMS,
    ITEM_BY_ID,
    LOGIN,
    LOGIN_PASS_XP,
    PASS,
    QUEST_CHEST,
    SHIELD_EVERY,
    dayIndex,
    dayKeyOf,
    earnedItems,
    earnedTitles,
    economyState,
    extremeState,
    economySummary,
    firstSave,
    loginState,
    nextTitle,
    normalizeEconomy,
    passActive,
    passNeed,
    passReward,
    passState,
    passTierFor,
    passXpFor,
    questBoard,
    questsFor
};
