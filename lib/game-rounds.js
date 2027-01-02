'use strict';

const Round = require('./models/GameRound');
const User = require('./models/User');
const { games, identity, dailyRow, makeRow, addGames, valid } = require('./game-record.mjs');
const { bracketResult, listResult } = require('./game-replay.mjs');
const { dayNumber, loadFighters } = require('./extreme');
const { CODE } = require('../astro/src/lib/again.mjs');
const { runOf, unhide, hide } = require('../astro/src/lib/mystery.mjs');
const { points } = require('../astro/src/lib/wrong-size.mjs');
const { traitWord } = require('../astro/src/lib/trait-word.mjs');
const { ASKS } = require('../astro/src/lib/rare.mjs');
const { BAD, judgeBoard, rankOf, roundOf, ruleOf } = require('../astro/src/lib/common-spawn.mjs');
const plan = require('../data/mystery-fighters.json');
const clues = require('../data/animal-clues.json');
const boards = require('../data/boards.json');
const rare = require('./rare');
const mystery = require('./mystery');

const { smallRoad } = require('../astro/src/lib/rare-editions.mjs');
const { ROAD_CODE } = require('../astro/src/lib/rare-scale.mjs');
const drivePattern = new RegExp('^' + ROAD_CODE + '$');
const codePattern = new RegExp('^' + CODE + '$');
const runPattern = new RegExp('^(' + CODE + ')-(0|[1-9][0-9]{0,6})$');
const PER_DAY = 60;

function boardAnswers(id, words, others) {
    if (!Array.isArray(words)) return null;
    const board = { ...boards[id], id };
    const rule = ruleOf(id, ASKS[id] ? null : require('../data/rare/traits/' + id + '.json'));
    const found = new Set();
    const answers = [];
    for (const typed of words) {
        if (typeof typed !== 'string' || !typed || typed.length > 60 || BAD.test(typed)) return null;
        const word = traitWord(id, typed);
        const got = judgeBoard(rule, board, word, rare.bookFor(word, undefined, 'en'));
        const rank = got.is === 'yes' && rankOf(board, got);
        if (got.is !== 'yes' || found.size === 10 || found.has(rank) || BAD.test(got.name)) return null;
        if (!rank || rank > 10) { others.push([got.name, got.photo]); continue; }
        found.add(rank);
        answers.push([got.name, got.photo]);
    }
    return answers;
}

function replay(item, fighters, today) {
    const { game, d, code, id, tries, tongue, typed, factors, got, won, points: partyPoints } = item;
    if (!games.includes(game) || !Number.isSafeInteger(d) || d < 0 || d > today ||
        Buffer.byteLength(JSON.stringify(item)) > 4096) return null;
    const daily = code === undefined;
    if (!daily && typeof code !== 'string') return null;
    const round = codePattern.test(code);
    let v;
    if (game === 'mystery') {
        let hidden;
        if (!daily) {
            const run = runPattern.exec(code);
            if (run) {
                const order = runOf(run[1], plan).filter(slug => Object.hasOwn(clues, slug));
                hidden = order[Number(run[2]) % order.length];
            } else if (code.startsWith('friend-')) {
                hidden = unhide(code.slice(7));
                if (!Object.hasOwn(clues, hidden) || 'friend-' + hide(hidden) !== code) return null;
            } else return null;
        }
        if (!Array.isArray(tries) || !tries.every(slug => typeof slug === 'string' && Object.hasOwn(clues, slug))) return null;
        const checked = mystery.replay({ day: d, tries }, fighters, hidden);
        if (!checked) return null;
        v = { tries: checked.tries, found: checked.found };
    } else if (game === 'rare') {
        if (!daily && !round && !((tongue === undefined || tongue === 'en' || smallRoad(tongue)) && drivePattern.test(code))) return null;
        const checked = rare.replay({ day: d, typed, tongue }, code, true);
        if (!checked) return null;
        v = { picks: checked.picks.filter(Boolean), ...(!daily && item.untimed === true && { untimed: true }) };
    } else if (game === 'size' && round && Array.isArray(factors) && factors.length === 5 &&
        factors.every(f => Number.isFinite(f) && f >= 1 / 40 && f <= 40)) {
        v = { scores: factors.map(points), off: factors.reduce((sum, f) => sum + Math.abs(f - 1), 0) };
    } else if (game === 'common' && round && Array.isArray(typed) && typed.length === 3) {
        const others = [];
        v = { boards: roundOf(code).map((name, i) => boardAnswers(name, typed[i], others)), others };
    } else if (game === 'zoom' && round) v = { got };
    else if (game === 'lion' && /^\d{5}-[1-9]\d{0,8}$/.test(code)) v = { won, points: partyPoints };
    else if (game === 'bracket' || game === 'beat') {
        const models = new Map([...fighters.land, ...fighters.water]);
        v = game === 'beat' ? listResult(item, models) : bracketResult(item, models);
        return v && makeRow({ game, d, id }, v);
    }
    const row = makeRow({ game, d, code, tongue: game === 'rare' ? tongue : undefined }, v);
    return valid(row) ? row : null;
}

async function verify(sent, today, fighters) {
    if (!fighters && sent.some(one => ['mystery', 'bracket', 'beat'].includes(one?.game))) fighters = await loadFighters();
    const rows = [];
    for (const item of sent) {
        let row = null;
        try { row = item && replay(item, fighters, today) || null; }
        catch { /* not a round anybody could have played */ }
        rows.push(row);
        // Up to sixty rounds come at once. Everybody else gets their answer in between.
        await new Promise(setImmediate);
    }
    return rows;
}

// Daily saves belong to the day played. Codes use the day received so backdating cannot buy extra slots.
async function store(u, rows, now, session = null) {
    const today = dayNumber(now);
    const byKey = new Map();
    for (const row of rows) if (valid(row) && !byKey.has(identity(row))) byKey.set(identity(row), row);
    if (!byKey.size) return new Set();
    const dayOf = row => row.key.startsWith('d') ? row.d : today;
    const groups = [...byKey.values()].map(row => ({ game: row.game, key: row.key }));
    const prefix = row => u + ':' + row.game + ':' + dayOf(row) + ':';
    const prefixes = new Set([...byKey.values()].map(prefix));
    // Slot suffixes are two decimal digits. The next character after 9 bounds the entire range.
    const slots = [...prefixes].map(p => ({ _id: { $gte: p, $lt: p + ':' } }));
    for (let attempt = 0; ; attempt++) {
        const prior = await Round.find({ u, $or: [...groups, ...slots] }, 'game key', { session }).lean();
        const taken = new Set(prior.map(r => r._id));
        const kept = new Set(prior.map(identity));
        const docs = [];
        for (const [key, row] of byKey) {
            if (kept.has(key)) continue;
            let slot = 0;
            const p = prefix(row);
            const slotId = () => p + String(slot).padStart(2, '0');
            while (slot < PER_DAY && taken.has(slotId())) slot++;
            if (slot === PER_DAY) continue;
            taken.add(slotId());
            docs.push({ _id: slotId(), u, ...row, at: new Date(now) });
            kept.add(key);
        }
        try {
            if (docs.length) await Round.insertMany(docs, { session });
            return kept;
        } catch (error) {
            if (error.code !== 11000 || attempt >= 4) throw error;
            if (session) {
                // Retry the whole reward transaction, never treat a record race as a paid claim.
                error.recordRace = true;
                throw error;
            }
        }
    }
}

async function saveDays(u, batch, now, session) {
    const rows = [];
    for (const game of ['mystery', 'rare']) {
        for (const played of batch[game] || []) {
            if (game === 'rare' && !Array.isArray(played.picks)) continue;
            rows.push(dailyRow(game, played));
        }
    }
    return store(u, rows, now, session);
}

async function save(user, sent, now = Date.now(), best = {}) {
    await require('./indexes').waitForIndexes(Round);
    const rows = await verify(sent, dayNumber(now));
    const kept = await store(user._id, rows, now);
    const better = Object.entries(best).filter(([game, n]) => !(user.recordBests?.[game] >= n));
    // Check again after storing rounds in case the account was deleted during
    // the upload. Updating a best can give us that answer in the same command.
    const exists = better.length
        ? await User.findOneAndUpdate({ _id: user._id }, {
            $max: Object.fromEntries(better.map(([game, n]) => ['recordBests.' + game, n]))
        }, { timestamps: false }).lean()
        : await User.exists({ _id: user._id });
    if (!exists) {
        await Round.deleteMany({ u: user._id });
        return null;
    }
    const result = { kept: [], refused: [], later: [] };
    rows.forEach((row, i) => result[!row ? 'refused' : kept.has(identity(row)) ? 'kept' : 'later'].push(i));
    return result;
}

async function read(user, own, now = Date.now(), includesCalls = false) {
    const [rows, calls] = await Promise.all([
        Round.find({ u: user._id, ...(!own && { own: false }) }).sort({ at: 1, _id: 1 }).lean(),
        own && !includesCalls && User.findById(user._id).select('economy.lifetime.matchup_call economy.lifetime.call_correct economy.call').lean()
    ]);
    const economy = { ...user.economy, ...calls?.economy };
    for (const game of ['mystery', 'rare']) {
        const last = economy[game]?.game;
        if (last && Array.isArray(game === 'rare' ? last.picks : last.tries)) rows.push(dailyRow(game, last));
    }
    return addGames(rows, { economy, best: user.recordBests, publicDay: own ? undefined : dayNumber(now) });
}

module.exports = { save, read, store, verify, saveDays };
