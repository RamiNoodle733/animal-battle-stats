'use strict';

const { levelBadge } = require('./xpSystem');

const { Types } = require('mongoose');
const { randomBytes } = require('node:crypto');
const User = require('./models/User');
const Deleted = require('./models/DeletedAccount');
const Tally = require('./models/AccountTally');
const Activity = require('./models/SiteActivity');
const { nameQuery, nameCheck, startingName } = require('./names');
const saved = {
    xp: require('./models/XpClaim'),
    rewards: require('./models/RewardClaim'),
    finishes: require('./models/ExtremeFinish'),
    rounds: require('./models/ExtremeRound'),
    games: require('./models/GameRound'),
    tonRuns: require('./models/TonRun')
};
const owner = key => ['rounds', 'games', 'tonRuns'].includes(key) ? 'u' : 'userId';
const day = when => Number(new Date(when).toISOString().slice(0, 10).replaceAll('-', ''));
const methods = ['password', 'google', 'github', 'roblox', 'one tap'];
const retention = 30 * 86400000;

// Accounts from before the method was saved: the first connected sign-in, when it came with the account.
function signedUpWith(user, hasPassword = Boolean(user.password)) {
    if (user.quickAt) return 'one tap';
    const first = user.authProviders?.[0];
    return user.signupMethod || (first && (!hasPassword || Math.abs(new Date(first.linkedAt) - new Date(user.createdAt)) < 60000)
        ? first.provider : 'password');
}

function tally({ user, rounds, deletedAt }) {
    const { extreme, rounds: extras } = user.economy || {};
    const days = new Set([...rounds.map(r => r.d), ...(extreme?.days || []).map(r => r[0])]);
    return {
        joined: day(user.createdAt), left: day(deletedAt), method: Math.max(0, methods.indexOf(signedUpWith(user))),
        ...levelBadge(user), rounds: Math.max(rounds.length, (extreme?.played || 0) + (extras?.played || 0)),
        days: Math.max(days.size, extreme?.played || 0)
    };
}

async function keepCopy(id, by) {
    // The first successful snapshot owns the deadline, claims and tally across retries.
    let copy = await Deleted.findById(id).lean();
    if (!copy) {
        const user = await User.collection.findOne({ _id: id });
        if (!user) throw new Error('Account no longer available.');
        const deletedAt = new Date();
        delete user.vip;
        const snapshot = { user, deletedAt, by, expiresAt: new Date(+deletedAt + retention),
            tallyId: new Types.ObjectId(randomBytes(12)) };
        for (const [key, Model] of Object.entries(saved)) {
            snapshot[key] = await Model.find({ [owner(key)]: id }).lean();
        }
        // Only this player's entries. Restoring the rounds rebuilds the shared table.
        snapshot.held = await require('./held').heldBy(id);
        copy = await Deleted.findOneAndUpdate({ _id: id }, { $setOnInsert: snapshot },
            { upsert: true, returnDocument: 'after' }).lean();
    }
    if (copy.operation || copy.expiresAt <= new Date()) throw new Error('Copy unavailable.');
    await Tally.updateOne({ _id: copy.tallyId }, { $setOnInsert: tally(copy) }, { upsert: true });
    return copy;
}

async function deletedPage(search, start, size) {
    const query = { expiresAt: { $gt: new Date() } };
    if (search) query['user.username'] = search;
    const count = await Deleted.countDocuments(query);
    const copies = await Deleted.find(query).select('user.username deletedAt by').sort({ deletedAt: -1, _id: 1 }).skip(start).limit(size).lean();
    const total = count + (search ? 0 : await Tally.countDocuments());
    const tallies = !search && copies.length < size
        ? await Tally.find({}, '-_id').sort({ left: -1, _id: 1 }).skip(Math.max(0, start - count)).limit(size - copies.length).lean() : [];
    return { total, users: copies.map(c => ({ id: String(c._id), username: c.user.username, deletedAt: c.deletedAt, by: c.by })),
        tallies: tallies.map(t => ({ ...t, method: methods[t.method] })) };
}

const fail = (status, error, suggestion) => ({ status, error, suggestion });

async function giveBack(copy, requested, actorId) {
    const { user, _id: id } = copy;
    const name = requested || user.username;
    const taken = requested ? !(await nameCheck(User, name, user)).free : await User.exists(nameQuery(name));
    const identities = [{ email: user.email }, ...(user.authProviders || []).map(({ provider, providerUserId }) =>
        ({ authProviders: { $elemMatch: { provider, providerUserId } } }))];
    if (await User.exists({ $or: identities })) {
        return { ...fail(409, 'Another account uses this email or sign-in. It must be freed before a return.', await startingName(User, user.profileAnimal)), signInTaken: true };
    }
    if (taken) return fail(409, 'That name is taken or unavailable. Give it back with this free name?', await startingName(User, user.profileAnimal));
    if (name !== user.username) {
        const change = { oldUsername: user.username, newUsername: name, changedAt: new Date(), by: actorId };
        user.nameHistory = [...(user.nameHistory || []), change];
        if (user.displayName === user.username) user.displayName = name;
        user.username = name;
    }
    // Restore the receipts before enabling sign-in. Raw writes preserve hashes, dates and IDs.
    for (const [key, Model] of Object.entries(saved)) {
        const rows = (copy[key] || []).filter(row => key !== 'finishes' || row.expiresAt > new Date());
        if (rows.length) await Model.collection.bulkWrite(rows.map(row => ({
            updateOne: { filter: { _id: row._id, [owner(key)]: id },
                update: { $setOnInsert: row }, upsert: true }
        })));
    }
    await User.collection.insertOne(user);
    return null;
}

async function manageCopy({ accountId, op, username }, actorId) {
    if (typeof accountId !== 'string' || !/^[a-f0-9]{24}$/i.test(accountId) || !['restore', 'purge'].includes(op) ||
        (username !== undefined && typeof username !== 'string')) return fail(400, 'Choose an account and an action.');
    const id = new Types.ObjectId(String(accountId));
    const filter = { _id: id, expiresAt: { $gt: new Date() } };
    const copy = await Deleted.findOne(filter).lean();
    if (!copy) return fail(404, 'This copy is no longer available.');
    const oldName = copy.user.username;
    const existing = await User.exists({ _id: id });
    if (existing && copy.operation !== 'restore') return fail(409, 'This account is still active.');
    // Keep opposite operations out, including during retries after a partial restore.
    const locked = await Deleted.updateOne({ ...filter, tallyId: copy.tallyId, $or: [
        { operation: null }, { operation: op, operationAt: { $lt: new Date(Date.now() - 120000) } }
    ] }, { $set: { operation: op, operationAt: new Date() } });
    if (!locked.matchedCount) return fail(409, 'This copy is already being changed.');
    if (op === 'purge') {
        await Activity.deleteMany({ accountId: id, expiresAt: copy.expiresAt });
        await Deleted.deleteOne({ _id: id, operation: op });
        return { message: 'Private copy deleted.' };
    }
    if (!existing) {
        let conflict;
        try {
            conflict = await giveBack(copy, username, actorId);
        } catch (error) {
            // If an insert lost a race, no partially returned rounds should count in public.
            if (!await User.exists({ _id: id })) {
                for (const [key, Model] of Object.entries(saved)) {
                    if (copy[key]?.length) await Model.deleteMany({ [owner(key)]: id, _id: { $in: copy[key].map(row => row._id) } });
                }
                await Deleted.updateOne({ _id: id, operation: op }, { $unset: { operation: 1, operationAt: 1 } });
            }
            if (error.code !== 11000) throw error;
            return fail(409, 'The name, email or sign-in is already in use. Check again.');
        }
        if (conflict) {
            await Deleted.updateOne({ _id: id, operation: op }, { $unset: { operation: 1, operationAt: 1 } });
            return conflict;
        }
    }
    await Activity.updateMany({ accountId: id }, { $unset: { expiresAt: 1 } }, { timestamps: false });
    await Tally.deleteOne({ _id: copy.tallyId });
    await Deleted.deleteOne({ _id: id, operation: op });
    if (actorId && !existing && copy.user.username !== oldName) {
        await require('./site-events').recordSiteEvent('profile_update', {
            username: copy.user.username, oldName, newName: copy.user.username, by: 'staff'
        }, null, id);
    }
    return { message: 'Account restored. Comments, messages and votes do not come back.', username: copy.user.username };
}

module.exports = { keepCopy, manageCopy, deletedPage, signedUpWith, tally };
