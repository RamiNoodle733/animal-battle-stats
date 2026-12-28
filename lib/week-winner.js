'use strict';

const Winner = require('./models/WeekWinner');
const User = require('./models/User');
const { standings } = require('./week-standings');
const { isNameHidden, publicName } = require('./moderation');
const { weekOf, weekEnd } = require('../astro/src/lib/week.mjs');
const { dayStart } = require('./game-day.mjs');

const visible = (user, now) => user && (user.displayName || user.username) && !isNameHidden(user) && !(user.mutedUntil > now);
const first = (board, now) => board.find(user => user.xp > 0 && visible(user, now));
const badge = (row, user) => row?.user && user && String(row.user) === String(user._id) && !isNameHidden(user)
    ? { wonLastWeek: true } : {};

function choices(models) {
    const { closeWins } = require('../astro/src/lib/own-round.mjs');
    const engine = require('../js/battle-engine');
    const allowed = new Map();
    for (const slug of require('../data/extreme-diff-fighters.json').land) {
        if (closeWins(engine, models, { slug, arena: 'land' }) >= 3) allowed.set(slug, models.land.get(slug).name);
    }
    return allowed;
}

let roster;
function allowed() {
    return roster ||= require('./extreme').loadFighters().then(choices).catch(error => { roster = null; throw error; });
}

async function current(now = Date.now()) {
    const n = weekOf(now) - 1;
    if (n < 1) return null;
    const existing = await Winner.findById(n).lean();
    if (existing) return existing;
    const user = first(await standings(n), now);
    if (!user) return null;
    const row = { user: user._id, xp: user.xp, at: new Date(now), by: 'profile' };
    if (user.profileAnimal) {
        const match = [...await allowed()].find(([, name]) => name.toLowerCase() === user.profileAnimal.toLowerCase());
        if (match) row.animal = match[0];
    }
    let inserted;
    try {
        inserted = (await Winner.updateOne({ _id: n }, { $setOnInsert: row }, { upsert: true })).upsertedCount;
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
    if (inserted) {
        await require('./news').tell('winner', { to: row.user, xp: row.xp, week: n, now });
        // Deletion can run between reading the standings and inserting the honor.
        if (!await User.exists({ _id: row.user })) {
            await Winner.updateOne({ _id: n }, { $unset: { user: 1 } });
            await require('./models/Notice').deleteOne({ _id: 'winner:' + n });
        }
    }
    return Winner.findById(n).lean();
}

// One lookup per table, never per player. A missing decoration must not block play.
async function medals(now = Date.now()) {
    const row = await current(now).catch(() => null);
    return user => badge(row, user);
}

async function feature(row, viewer, now = Date.now()) {
    if (!row || row._id !== weekOf(now) - 1) return null;
    const user = row.user && await User.findById(row.user).select('username displayName profileAnimal requiresUsernameChange mutedUntil vip').lean();
    const shown = visible(user, now);
    if (!shown && !row.animal) return null;
    const mine = shown && String(viewer) === String(row.user);
    return {
        xp: row.xp, animal: row.animal, picked: row.by === 'winner', ends: weekEnd(row._id + 1),
        player: shown ? { username: publicName(user), profileUrl: require('./player-profile').publicProfileUrl(user),
            profileAnimal: user.profileAnimal, ...require('./vip').sign(user), wonLastWeek: true } : null,
        ...(mine && { mine: true, ...(row.by !== 'winner' && { allowed: [...(await allowed()).keys()] }) })
    };
}

async function pick(actor, n, animal, now = Date.now()) {
    if (n < 1 || n !== weekOf(now) - 1 || !visible(actor, now) || typeof animal !== 'string') return null;
    const row = await current(now);
    if (!badge(row, actor).wonLastWeek || row.by === 'winner' || !(await allowed()).has(animal)) return null;
    return Winner.findOneAndUpdate({ _id: n, user: actor._id, by: { $ne: 'winner' } }, {
        $set: { by: 'winner', animal, ...(row.animal && { profile: row.animal }) }
    }, { returnDocument: 'after' }).lean();
}

// A record batch may span several weeks. Only the server's saved choices count.
async function permits(days) {
    const weeks = new Set(days.filter(Number.isSafeInteger).map(d => weekOf(dayStart(d))));
    const ids = [...weeks].flatMap(n => [n - 1, n - 2]).filter(n => n > 0);
    const rows = ids.length ? await Winner.find({ _id: { $in: ids } }).lean() : [];
    return (d, animal) => {
        const n = weekOf(dayStart(d));
        return typeof animal === 'string' && rows.some(row => (row._id === n - 1 || row._id === n - 2) &&
            (animal === row.animal || animal === row.profile));
    };
}

module.exports = { first, badge, choices, current, medals, feature, pick, permits };
