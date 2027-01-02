'use strict';

const User = require('./models/User');
const Deleted = require('./models/DeletedAccount');
const Activity = require('./models/SiteActivity');
const { isMachineName, standIn } = require('./names');

const fields = 'username displayName previousModeratedDisplayName startedAs createdAt nameHistory usernameChanges profileAnimal';
const key = name => String(name || '').trim().toLowerCase();
const chat = ['chat_message', 'chat_reply'];
const missing = { accountId: null, expiresAt: { $exists: false } };
const validEvents = () => ({ $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] });

function changes(user) {
    // The two arrays can record the same rename a few milliseconds apart.
    const history = user.nameHistory || [];
    const older = (user.usernameChanges || []).filter(c =>
        !history.some(h => h.oldUsername === c.oldUsername && h.newUsername === c.newUsername &&
            Math.abs(new Date(h.changedAt) - new Date(c.changedAt)) < 1000));
    return [...older, ...history].sort((a, b) => new Date(a.changedAt) - new Date(b.changedAt));
}

function spans(user) {
    const list = changes(user);
    const created = +new Date(user.createdAt);
    const end = user.deletedAt ? +new Date(user.deletedAt) : Infinity;
    const result = [];
    const add = (name, from, to) => {
        if (name && from >= created && from < to && to <= end) result.push({ name, from, to });
    };
    const first = list[0];
    // The first surviving weekly change isn't evidence of a sign-up name.
    if (first && key(first.oldUsername) === key(user.startedAs)) add(user.startedAs, created, +new Date(first.changedAt));
    for (const [i, change] of list.entries()) {
        const next = list[i + 1];
        if (key(change.newUsername) === key(next ? next.oldUsername : user.username)) {
            add(change.newUsername, +new Date(change.changedAt), next ? +new Date(next.changedAt) : end);
        }
    }
    if (!first && (!user.startedAs || key(user.startedAs) === key(user.username))) add(user.username, created, end);
    return result;
}

function accountIndex(users) {
    const ids = new Map(users.map(u => [String(u._id), u]));
    const names = new Map();
    const windows = new Map();
    for (const u of ids.values()) {
        const aliases = [u.username, u.startedAs, ...changes(u).flatMap(c => [c.oldUsername, c.newUsername])];
        for (const name of [...aliases]) if (isMachineName(name)) aliases.push(standIn({ ...u, username: name }));
        for (const name of [...aliases, u.displayName, u.previousModeratedDisplayName]) {
            if (!name || key(name) === 'anonymous') continue;
            if (!names.has(key(name))) names.set(key(name), { holders: new Set(), all: new Set(), periods: [] });
            const entry = names.get(key(name));
            entry.all.add(u);
            if (aliases.includes(name)) entry.holders.add(u);
        }
        for (const span of spans(u)) names.get(key(span.name))?.periods.push({ ...span, u });
        windows.set(u, []);
    }
    // Split at every boundary. A shared interval is never someone's by default.
    for (const [name, entry] of names) {
        const { periods, all } = entry;
        const [only] = all;
        const display = all.size === 1 && [only.displayName, only.previousModeratedDisplayName].some(n => key(n) === name);
        if (display) periods.push({ u: only, from: +new Date(only.createdAt),
            to: only.deletedAt ? +new Date(only.deletedAt) : Infinity, chatOnly: true });
        const bounds = [...new Set(periods.flatMap(p => [p.from, p.to]))].sort((a, b) => a - b);
        entry.sure = [];
        for (let i = 1; i < bounds.length; i++) {
            const from = bounds[i - 1], to = bounds[i];
            const active = periods.filter(p => p.from <= from && p.to >= to);
            if (new Set(active.map(p => p.u)).size !== 1) continue;
            const { u, chatOnly } = active[0];
            const noChat = all.size > 1 && [...all].some(a => [a.displayName, a.previousModeratedDisplayName].some(n => key(n) === name));
            const piece = { name, u, from, to, chatOnly, noChat };
            entry.sure.push(piece);
            windows.get(u).push(piece);
        }
    }
    function match(event) {
        if (event.accountId) return ids.get(String(event.accountId));
        const at = +new Date(event.occurredAt);
        const isChat = chat.includes(event.eventType);
        return names.get(key(event.username))?.sure.find(p => p.from <= at && at < p.to &&
            (isChat ? !p.noChat : !p.chatOnly))?.u;
    }
    function lookup(name, id) {
        const list = [...(names.get(key(name))?.holders || [])];
        list.sort((a, b) => Number(Boolean(a.deletedAt)) - Number(Boolean(b.deletedAt)) ||
            Number(key(b.username) === key(name)) - Number(key(a.username) === key(name)));
        const user = id ? ids.get(String(id)) : list[0];
        return { user, others: list.filter(u => u !== user) };
    }
    function query(user) {
        const parts = [{ accountId: user._id }];
        for (const p of windows.get(user) || []) {
            parts.push({ ...missing, username: exact(p.name),
                occurredAt: { $gte: new Date(p.from), ...(p.to !== Infinity && { $lt: new Date(p.to) }) },
                ...(p.chatOnly && { eventType: { $in: chat } }), ...(p.noChat && { eventType: { $nin: chat } }) });
        }
        return parts.length === 1 ? parts[0] : { $or: parts };
    }
    return { ids, names, match, lookup, query };
}

const exact = name => ({ $regex: '^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' });

async function loadAccounts() {
    const [live, copies] = await Promise.all([
        User.find({}, fields, { lean: true }),
        Deleted.find({ expiresAt: { $gt: new Date() } }, 'deletedAt by ' + fields.split(' ').map(f => 'user.' + f).join(' '), { lean: true })
    ]);
    return accountIndex([...copies.map(c => ({ ...c.user, _id: c._id, deletedAt: c.deletedAt, by: c.by })), ...live]);
}

function identity(user) {
    return { id: String(user._id), username: user.username, deletedAt: user.deletedAt, by: user.by };
}

function historyHeading(user, others) {
    const history = changes(user);
    const first = history[0];
    const startedAs = user.startedAs || (!first ? user.username : user.nameHistory?.includes(first) ? first.oldUsername : null);
    return { ...identity(user), startedAs,
        since: history.at(-1)?.changedAt || user.createdAt, others: others.map(identity) };
}

async function joinOldEvents(write, index = null, events = null) {
    index ||= await loadAccounts();
    events ||= Activity.find({ ...missing, username: { $nin: ['Anonymous', null, ''] } })
        .select('username occurredAt eventType').lean().cursor();
    const accounts = new Set(), unknown = new Set(), ops = [];
    let joinable = 0, open = 0, unknownEvents = 0;
    for await (const event of events) {
        if (event.accountId || !event.username || key(event.username) === 'anonymous') continue;
        const user = index.match(event);
        if (!user || user.deletedAt) {
            open++;
            if (!index.names.has(key(event.username))) { unknown.add(key(event.username)); unknownEvents++; }
            continue;
        }
        accounts.add(String(user._id));
        joinable++;
        if (write && ops.length < 2000) ops.push({ updateOne: {
            filter: { _id: event._id, ...missing }, update: { $set: { accountId: user._id } }
        } });
    }
    // Native writes bypass Mongoose's automatic updatedAt.
    const joined = ops.length ? (await Activity.collection.bulkWrite(ops)).modifiedCount : 0;
    return { joinable, accounts: accounts.size, open, unknownNames: unknown.size, unknownEvents, joined, more: joinable > joined };
}

module.exports = { accountIndex, loadAccounts, historyHeading, joinOldEvents, spans, validEvents };
