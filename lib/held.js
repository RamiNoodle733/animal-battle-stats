'use strict';

const { isDeepStrictEqual } = require('node:util');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { dateKey, startAt, utcDay } = require('./game-day.mjs');
const { addUp } = require('./extreme-record.mjs');
const { publicDay, shareable } = require('./win-sets');
const { visible } = require('./week-winner');
const { publicName } = require('./moderation');
const { publicProfileUrl, publicSigns } = require('./player-profile');
const Month = require('./models/HeldMonth');
const Notice = require('./models/Notice');
const Round = require('./models/ExtremeRound');
const User = require('./models/User');

const monthOf = now => dateKey(utcDay(now)).slice(0, 7);
const opens = d => startAt(d + 1, 720); // midnight in UTC-12
const flags = 'mutedUntil +movedTo isTest testAccount blocked isBlocked hidden isHidden isDeleted';
const fields = 'username displayName requiresUsernameChange ' + flags;
const eligible = (user, now) => visible(user, now) && !user.movedTo && !user.isTest && !user.testAccount &&
    !user.blocked && !user.isBlocked && !user.hidden && !user.isHidden && !user.isDeleted;

async function players(ids, now, show = true) {
    const select = show ? fields + ' profileAnimal vip economy.extreme.sets' : fields;
    const users = ids.size ? await User.find({ _id: { $in: [...ids] } }).select(select).lean() : [];
    return new Map(users.filter(u => eligible(u, now)).map(u => [String(u._id), u]));
}

// Only keep small winning entries while streaming the month's projected rows.
// A daily has one effective time for everybody, even if the account moved east.
async function fold(rows, now) {
    const month = monthOf(now);
    const today = publicDay({}, now);
    const wins = [];
    for await (const row of rows) {
        const { d, r, at, u } = row;
        if (!shareable(row, today)) continue;
        const when = r === null ? opens(d) : +at;
        if (!Number.isFinite(when) || when > now || monthOf(when) !== month) continue;
        const kept = addUp([row]).kept;
        if (Object.keys(kept).length) wins.push({ id: String(u), d, r, at: +at, when, kept });
    }
    const users = await players(new Set(wins.map(win => win.id)), now, false);
    // Simultaneous reveals use the original save order, then stable account/round keys.
    wins.sort((a, b) => a.when - b.when || a.at - b.at || a.id.localeCompare(b.id) || a.d - b.d || (a.r ?? -1) - (b.r ?? -1));
    const holders = {}, last = {};
    for (const { id, d, r, when, kept } of wins) {
        if (!users.has(id)) continue;
        for (const [slug, [hp]] of Object.entries(kept)) {
            const old = holders[slug];
            if (old && hp > old[1]) continue;
            holders[slug] = [id, hp, when];
            // Only needed to explain a just-finished extra. Never persist a name.
            last[slug] = { d, r, from: old?.[0] };
        }
    }
    return { month, holders, last, users };
}

function saved(now) {
    const start = new Date(monthOf(now) + '-01T00:00:00Z');
    return Round.find({ x: { $gt: 0 }, $or: [
        { r: null, d: { $gte: utcDay(start) - 1, $lt: publicDay({}, now) } },
        { r: { $gte: 0 }, at: { $gte: start, $lte: new Date(now) } }
    ] }, { _id: 0, u: 1, at: 1, d: 1, r: 1, p: 1, o: 1, g: 1, h: 1, z: 1, s: 1 }).lean().cursor({ batchSize: 128 });
}

// Read the version BEFORE the rounds. A conflicting writer (including account
// deletion) invalidates the whole calculation, not just the final update.
async function rebuild(at) {
    if (!HELD) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const _id = monthOf(at ?? Date.now());
        const doc = await Month.findById(_id).lean() || await Month.findOneAndUpdate({ _id },
            { $setOnInsert: { version: 0, holders: {} } }, { upsert: true, returnDocument: 'after' }).lean();
        const now = at ?? Date.now();
        if (monthOf(now) !== _id) continue;
        const { holders, last, users } = await fold(saved(now), now);
        const board = { month: _id, holders, last, now };
        if (isDeepStrictEqual(doc.holders, holders)) return board;
        const result = await Month.updateOne({ _id, version: doc.version }, { $set: { holders }, $inc: { version: 1 } });
        if (!result.matchedCount) continue;
        const lost = new Map();
        for (const [slug, [from, hp]] of Object.entries(holders)) {
            const old = doc.holders[slug];
            // A late daily save can be closer even though its public instant was earlier.
            if (!old || old[0] === from || !users.has(old[0]) || hp > old[1]) continue;
            const to = old[0];
            if (!lost.has(to)) lost.set(to, { to, from, slug, hp, now, animals: [] });
            lost.get(to).animals.push(slug);
        }
        for (const event of lost.values()) await require('./news').tell('held', event);
        return board;
    }
    throw new Error('Held month changed during refresh');
}

let cached, reading, dirty;
async function current(force = false) {
    if (!HELD) return null;
    if (force) dirty = true;
    if (reading) return reading;
    const now = Date.now();
    if (!dirty && cached?.month === monthOf(now) && now - cached.now < 60000 &&
        publicDay({}, now) === publicDay({}, cached.now)) return cached;
    reading = (async () => {
        do {
            dirty = false;
            cached = await rebuild();
        } while (dirty || cached.month !== monthOf(Date.now()));
        return cached;
    })().finally(() => { reading = null; });
    return reading;
}

async function afterSave(inserted) {
    if (HELD && inserted.some(row => Object.keys(addUp([row]).kept).length)) {
        try { await current(true); } catch { dirty = true; }
    }
}

function summary(slugs, month) {
    return { month, count: slugs.length, animals: slugs.slice(0, 5) };
}

// No ids, save times or daily picks leave the server. Re-read public names,
// visibility and VIP status even when the month itself is still fresh.
async function view(account, query) {
    const board = await current();
    if (!board) return null;
    const { holders, last, month } = board;
    const now = Date.now();
    const me = account && String(account);
    const person = user => ({ username: publicName(user), profileUrl: publicProfileUrl(user), ...publicSigns(user) });
    if (query.animal !== undefined) {
        const slug = query.animal;
        if (typeof slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
        const [id, hp] = Object.hasOwn(holders, slug) ? holders[slug] : [];
        const user = id && (await players(new Set([id]), now)).get(id);
        return { month, holder: user ? { ...person(user), hp, ...(id === me && { you: true }) } : null };
    }
    if (TAKE && query.lost === '1') {
        if (!me) return null;
        // Holders start fresh each month, so a loss from the month before is no longer theirs to take back.
        const since = new Date(Math.max(now - 7 * 86400000, Date.parse(month + '-01T00:00:00Z')));
        const notices = await Notice.find({ to: me, kind: 'held', createdAt: { $gte: since } }, { _id: 0, slug: 1, from: 1, animals: 1 })
            .sort({ createdAt: -1 }).limit(8).lean();
        // A notice adds each further animal of its day at the end, and only knows who took the first one.
        const gone = notices.flatMap(({ slug, from, animals }) => [...(animals?.length ? animals : [slug])].reverse()
            .filter(one => Object.hasOwn(holders, one) && holders[one][0] !== me)
            .map(one => ({ slug: one, id: holders[one][0], took: one === slug && String(from) === holders[one][0] })));
        const users = await players(new Set([me, ...gone.map(({ id }) => id)]), now, false);
        const row = users.has(me) && gone.find(({ id }) => users.has(id));
        return { month, lost: row ? { slug: row.slug, from: publicName(users.get(row.id)), took: row.took } : null };
    }
    if (query.extra !== undefined) {
        if (!me || !/^\d{1,5}$/.test(query.extra) || !/^\d{1,7}$/.test(query.day)) return null;
        const taken = Object.entries(last).filter(([slug, win]) => win.r === Number(query.extra) &&
            win.d === Number(query.day) && holders[slug][0] === me && win.from !== me);
        const ids = new Set([me, ...taken.map(([, win]) => win.from).filter(Boolean)]);
        const users = await players(ids, now);
        return { month, taken: !users.has(me) ? [] : taken.map(([slug, win]) => ({
            slug, from: users.has(win.from) ? publicName(users.get(win.from)) : null
        })) };
    }
    const groups = new Map();
    for (const [slug, [id]] of Object.entries(holders)) {
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(slug);
    }
    const ids = new Set(groups.keys());
    if (me && query.targets !== undefined) ids.add(me);
    const users = await players(ids, now, query.targets === undefined);
    if (query.targets !== undefined) {
        // The browser compares its own picks privately, even for a guest.
        if (me && !users.has(me)) return null;
        const reset = /^\d{1,7}$/.test(query.targets) && monthOf(opens(Number(query.targets))) !== month;
        const targets = {};
        if (!reset) for (const [slug, [id, hp]] of Object.entries(holders)) {
            if (users.has(id)) targets[slug] = id === me ? 0 : hp;
        }
        return { month, targets };
    }
    if (query.player !== undefined || query.mine === '1') {
        if (query.mine !== '1' && typeof query.player !== 'string') return null;
        const user = query.mine === '1' ? users.get(me)
            : [...users.values()].find(u => publicProfileUrl(u) === '/profile/' + encodeURIComponent(query.player));
        return summary(user ? groups.get(String(user._id)) : [], month);
    }
    const ranked = [...groups].filter(([id]) => users.has(id)).sort(([a, aa], [b, bb]) => bb.length - aa.length || a.localeCompare(b));
    const rows = ranked.map(([id, slugs], i) => ({
        ...person(users.get(id)), ...summary(slugs.sort(), month), rank: i + 1, you: me === id
    }));
    // taken: every held animal, so the page can offer the others.
    return { month, taken: ranked.flatMap(([, slugs]) => slugs), rows: rows.slice(0, 10), own: rows.find(row => row.you && row.rank > 10),
        count: rows.reduce((n, row) => n + row.count, 0) };
}

async function forget(id) {
    // Invalidate even an in-flight fold which has read the account's rounds.
    const entries = { $objectToArray: '$holders' };
    const account = { $arrayElemAt: ['$$this.v', 0] };
    const relevant = { $or: [{ _id: monthOf(Date.now()) },
        { $expr: { $in: [String(id), { $map: { input: entries, in: account } }] } }] };
    await Month.updateMany(relevant, [{ $set: {
        holders: { $arrayToObject: { $filter: { input: entries, cond: { $ne: [account, String(id)] } } } },
        version: { $add: ['$version', 1] }
    } }], { updatePipeline: true });
    cached = null;
    dirty = true;
}

async function heldBy(id) {
    if (!HELD) return [];
    const doc = await Month.findById(monthOf(Date.now())).lean();
    return Object.entries(doc?.holders || {}).flatMap(([slug, [who, hp, when]]) =>
        who === String(id) ? [{ month: doc._id, slug, hp, when }] : []);
}

module.exports = { afterSave, current, eligible, flags, fold, forget, heldBy, rebuild, view };
