'use strict';

// Site owner and admin tools (the /admin page, through /api/auth?action=admin).
//
// The owner's account is recognised by its username together with the exact
// moment it was created, which nobody else can have; it becomes an admin the
// next time it loads any page (handleMe). More owner accounts can be named by
// id in ABS_OWNER_USER_IDS (comma-separated).
//
// Admins and moderators can list players, censor or restore a name, and mute
// or unmute chat and comments. Only admins can rename a player or change roles,
// and only the owner can make someone an admin or give VIP for free. Nobody can act on an admin.

const User = require('./models/User');
const SiteActivity = require('./models/SiteActivity');
const { describePage } = require('./page-labels');
const { needsPublicName } = require('./player-profile');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { emailConfigured, normalizeNotificationPreferences, buildUnsubscribeUrl, sendEmail } = require('./email');
const { findBlockedName, publicName, isNameHidden, validatePublicName } = require('./moderation');

const OWNER_ACCOUNTS = Object.freeze([
    Object.freeze({ username: 'raminoodle733', createdAt: '2025-12-03T04:21:20.083Z' })
]);

function ownerIds() {
    return String(process.env.ABS_OWNER_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean);
}

function isOwnerAccount(user) {
    if (!user) return false;
    if (ownerIds().includes(String(user._id || user.id))) return true;
    const created = user.createdAt ? new Date(user.createdAt).toISOString() : null;
    const name = String(user.username || '').toLowerCase();
    return OWNER_ACCOUNTS.some((owner) => owner.username === name && owner.createdAt === created);
}

// Staff play like everybody else, but take no place and no number (lib/world.js, lib/player-numbers.js).
const isStaff = (user) => ['admin', 'moderator'].includes(user.role) || isOwnerAccount(user);

// Promotes the owner's account to admin once. Returns true when it changed.
async function ensureOwnerRole(user) {
    if (!isOwnerAccount(user) || user.role === 'admin') return false;
    user.role = 'admin';
    await user.save({ validateModifiedOnly: true });
    return true;
}

// Flags a player whose name breaks the name rules so their profile asks them to
// rename (their name is already hidden from everyone else). Returns true when it changed.
async function flagBrokenName(user) {
    if (!user || user.requiresUsernameChange || user.role === 'admin' || isOwnerAccount(user)) return false;
    const term = findBlockedName(user.username) || findBlockedName(user.displayName || '');
    if (!term) return false;
    user.requiresUsernameChange = true;
    user.moderationReason = 'Your name breaks the site\'s name rules. Pick a new one and it shows again.';
    user.moderatedAt = new Date();
    user.moderatedBy = 'auto';
    user.previousModeratedUsername = findBlockedName(user.username) ? user.username : null;
    user.previousModeratedDisplayName = findBlockedName(user.displayName || '') ? user.displayName : null;
    await user.save({ validateModifiedOnly: true });
    return true;
}

class AdminError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const { isMachineName, nameQuery, standInTaken } = require('./names');
const { signedUpWith } = require('./account-copy');
const { needsPassword } = require('./one-tap');
const { LEVEL_FIELDS, levelBadge, progressOf } = require('./xpSystem');
const vip = require('./vip');
const LIST_FIELDS = `_id profileAnimal username displayName role ${LEVEL_FIELDS} createdAt lastLogin requiresUsernameChange moderationReason moderatedAt moderatedBy previousModeratedUsername previousModeratedDisplayName mutedUntil mutedReason roblox.userId authProviders.provider`;

function adminView(user) {
    const nameTerm = findBlockedName(user.username) || findBlockedName(user.displayName || '');
    return {
        id: String(user._id),
        username: user.username,
        displayName: user.displayName || null,
        shownAs: publicName(user),
        hidden: isNameHidden(user),
        brokenRule: nameTerm ? nameTerm.category : null,
        censored: Boolean(user.requiresUsernameChange),
        reason: user.moderationReason || null,
        censoredAt: user.moderatedAt || null,
        censoredBy: user.moderatedBy ? String(user.moderatedBy) : null,
        mutedUntil: user.mutedUntil && new Date(user.mutedUntil) > new Date() ? user.mutedUntil : null,
        mutedReason: user.mutedReason || null,
        role: user.role || 'user',
        owner: isOwnerAccount(user),
        ...levelBadge(user),
        createdAt: user.createdAt || null,
        lastLogin: user.lastLogin || null,
        roblox: Boolean(user.roblox?.userId),
        google: (user.authProviders || []).some((provider) => provider.provider === 'google')
    };
}

// The directory gets a small status and a location. Only the exact profile
// lookup selects an address for display. Never return the raw user document.
const OWNER_FIELDS = 'email emailVerified emailNotifications publicNameChosen';
const TOPICS = ['newFeatures', ...(require('../data/sunday-mail.json').on ? ['sundayPlace'] : []), 'tournamentUpdates'];
const { loadAccounts, validEvents } = require('./event-accounts');
const verified = { emailVerified: true, email: { $type: 'string', $regex: /@/, $not: /\.invalid$/i } };
function subscribed(topic) {
    return { ...verified, 'emailNotifications.enabled': true, 'emailNotifications.unsubscribedAt': null, [`emailNotifications.${topic}`]: true };
}

function contactStatus(user) {
    const prefs = normalizeNotificationPreferences(user.emailNotifications || {});
    const hasAddress = Boolean(user.email?.includes('@') && !/\.invalid$/i.test(user.email));
    const topics = prefs.enabled && !prefs.unsubscribedAt ? TOPICS.filter((key) => prefs[key]) : [];
    const status = !hasAddress ? 'No email' : prefs.unsubscribedAt ? 'Unsubscribed' : !user.emailVerified ? 'Unverified'
        : !topics.length ? 'Email off' : 'Opted in';
    return { hasAddress, status, topics, verified: hasAddress && Boolean(user.emailVerified), unsubscribedAt: prefs.unsubscribedAt };
}

function eventSummary(event) {
    if (!event) return null;
    return {
        at: event.occurredAt,
        username: event.username,
        type: event.eventType,
        page: event.page ? describePage(event.page, event.metadata?.search).label : null,
        place: [event.city, event.region, event.country].filter(Boolean).join(', ') || null,
        device: [event.device, event.browser].filter(Boolean).join(' ') || null
    };
}

const hasLocation = { $or: ['country', 'region', 'city'].map((key) => ({ [key]: { $type: 'string', $ne: '' } })) };
const eventFields = 'username eventType occurredAt page city region country device browser metadata.search';
const eventOrder = { occurredAt: -1, _id: -1 };
const originFields = 'visitorHash occurredAt page metadata.referrer metadata.search';

// Where somebody's first visit came from: another site, one of our own short links, or straight here.
function origin(event) {
    if (!event) return null;
    let from = null;
    try { from = new URL(event.metadata?.referrer).hostname.replace(/^www\./, ''); } catch { from = null; }
    if (!from || /(^|\.)animalbattlestats\.com$/.test(from)) from = new URLSearchParams(event.metadata?.search || '').get('utm_source');
    return { at: event.occurredAt, from: from || null, page: event.page ? describePage(event.page, event.metadata?.search).label : null };
}

async function directoryRows(users, owner) {
    if (!owner || !users.length) return users.map(adminView);
    const ids = users.map(user => user._id);
    // Two batched lookups per page, independent of the number of players.
    const latest = async (match) => {
        const rows = await SiteActivity.aggregate([
            { $match: { accountId: { $in: ids }, expiresAt: { $exists: false }, ...match } },
            { $sort: { accountId: 1, ...eventOrder } },
            { $group: { _id: '$accountId', entry: { $first: {
                username: '$username', occurredAt: '$occurredAt', eventType: '$eventType', page: '$page', city: '$city', region: '$region', country: '$country'
            } } } }
        ]);
        return new Map(rows.map((row) => [String(row._id), row.entry]));
    };
    const [activity, locations] = await Promise.all([latest({}), latest(hasLocation)]);
    // Until the owner joins old events, fold in only the certain name windows for this page.
    const accounts = await loadAccounts();
    const legacy = ids.flatMap(id => {
        const user = accounts.ids.get(String(id));
        return user ? accounts.query(user).$or?.slice(1) || [] : [];
    });
    if (legacy.length) {
        const rows = SiteActivity.find({ $or: legacy }).select(eventFields).sort(eventOrder).lean().cursor();
        for await (const row of rows) {
            const id = String(accounts.match(row)?._id);
            if (!activity.has(id) || row.occurredAt > activity.get(id).occurredAt) activity.set(id, row);
            if ((row.city || row.region || row.country) && (!locations.has(id) || row.occurredAt > locations.get(id).occurredAt)) locations.set(id, row);
        }
    }
    return users.map((user) => {
        const id = String(user._id);
        return {
            ...adminView(user), latest: eventSummary(activity.get(id)), location: eventSummary(locations.get(id))?.place || null,
            contact: contactStatus(user).status, needsPublicName: needsPublicName(user)
        };
    });
}

async function playerDetails(actor, name, accountId) {
    if (!['admin', 'moderator'].includes(actor?.role)) throw new AdminError(403, 'Staff only');
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(name)) throw new AdminError(400, 'Choose a player.');
    const owner = isOwnerAccount(actor) && actor.role === 'admin';
    if (accountId && (!owner || !/^[a-f0-9]{24}$/i.test(accountId))) throw new AdminError(403, 'Owner only.');
    const accounts = owner && await loadAccounts();
    const target = accounts && accounts.lookup(name, accountId).user;
    if (owner && target) return ownerView(target, accounts);
    const user = await User.findOne(accountId ? { _id: accountId } : nameQuery(name)).select(owner ? PERSON_FIELDS : LIST_FIELDS).lean();
    if (!user) throw new AdminError(404, 'Player not found.');
    return owner ? ownerView(user, accounts, user) : adminView(user);
}

// Everything the owner sees about one person: the private box on a profile and the card on top of their events.
// `target` comes from loadAccounts() and may be a deleted account whose copy is still kept.
const PERSON_FIELDS = `${LIST_FIELDS} ${OWNER_FIELDS} signupMethod authProviders.linkedAt vip battlePoints economy.call economy.login economy.run economy.extreme economy.rounds economy.mystery economy.rare quickAt passwordChangedAt`;
const ORIGIN_DAYS = 30;
// The way back from a sign-in page. It says nothing about where somebody came from.
const SIGN_IN_PAGE = /^https:\/\/(accounts\.google|(apis|authorize)\.roblox)\.com(\/|$)/;

async function ownerView(target, accounts, loaded = null) {
    const user = loaded || (target.deletedAt
        ? (await require('./models/DeletedAccount').findOne({ _id: target._id, expiresAt: { $gt: new Date() } }).lean())?.user
        : await User.findOne({ _id: target._id }).select(PERSON_FIELDS).lean());
    if (!user) throw new AdminError(404, 'Player not found.');
    const view = adminView(user);
    if (target.deletedAt) Object.assign(view, { deletedAt: target.deletedAt, by: target.by });
    const query = { $and: [accounts.query(target), validEvents()] };
    const [events, located, began, days, hasPassword] = await Promise.all([
        SiteActivity.find(query).sort(eventOrder).limit(8).select(eventFields).lean(),
        SiteActivity.findOne({ ...query, ...hasLocation }).sort(eventOrder).select(eventFields).lean(),
        SiteActivity.findOne(query).sort({ occurredAt: 1, _id: 1 }).select(originFields).lean(),
        SiteActivity.aggregate([
            { $match: query },
            { $group: { _id: { $dateToString: { date: '$occurredAt', format: '%Y-%m-%d', timezone: 'America/Chicago' } } } },
            { $count: 'n' }
        ]),
        // Only asked for accounts that never saved how they were made. The hash itself is never read.
        user.signupMethod ? null : target.deletedAt ? Boolean(user.password) : User.exists({ _id: target._id, password: { $nin: [null, ''] } })
    ]);
    // Before the account there was a guest: the same browser's first visit says where they came from.
    const landed = began?.visitorHash ? await SiteActivity.findOne({
        visitorHash: began.visitorHash, eventType: 'site_visit', 'metadata.referrer': { $not: SIGN_IN_PAGE },
        occurredAt: { $lte: began.occurredAt, $gte: new Date(+new Date(began.occurredAt) - ORIGIN_DAYS * 86400000) }, ...validEvents()
    }).sort({ occurredAt: 1, _id: 1 }).select(originFields).lean() : null;
    const contact = contactStatus(user);
    const { normalizeEconomy, extremeState } = require('./economy');
    const daily = extremeState(normalizeEconomy(user.economy));
    Object.assign(view, { ...levelBadge(user), animal: user.profileAnimal || null }, vip.sign(user));
    view.private = {
        ...contact, emailConfigured: emailConfigured(), email: contact.hasAddress ? user.email : null, needsPublicName: needsPublicName(user),
        linked: (user.authProviders || []).map((entry) => entry.provider).filter((key) => ['google', 'github', 'roblox'].includes(key)),
        xp: progressOf(user).xp, lifetimeXp: user.lifetimeXp || 0, bp: user.battlePoints || 0, prestige: user.prestige || 0,
        bestCalls: user.economy?.call?.best || 0, bestDays: daily.best, days: daily.streak,
        needsPassword: needsPassword(user), gift: vip.vipSettings() ? vip.giftFor(user) : null,
        method: signedUpWith(user, Boolean(hasPassword)), first: origin(landed), seen: events[0]?.occurredAt || null, daysHere: days[0]?.n || 0,
        extreme: { rounds: daily.played + daily.extra.played, days: daily.played, average: daily.average, best: Math.max(daily.top, daily.extra.top) },
        located: eventSummary(located), recent: events.map(eventSummary)
    };
    return view;
}

async function listUsers({ q = '', filter = 'all', page = 1, sort = 'newest', topic = '' } = {}, actor) {
    const owner = actor?.role === 'admin' && isOwnerAccount(actor);
    const size = 40;
    const pageNumber = Math.max(1, Math.trunc(Number(page) || 1));
    if (!Number.isSafeInteger(pageNumber * size)) throw new AdminError(400, 'Invalid page.');
    const query = {};
    const search = String(q || '').trim().slice(0, 40);
    if (filter === 'deleted') {
        if (!owner) throw new AdminError(403, 'Owner only.');
        const result = await require('./account-copy').deletedPage(search && new RegExp(escapeRegex(search), 'i'), (pageNumber - 1) * size, size);
        return { ...result, page: pageNumber, pageSize: size };
    }
    if (search) {
        const pattern = new RegExp(escapeRegex(search), 'i');
        query.$or = [{ username: pattern }, { displayName: pattern }, ...(nameQuery(search).$or || [])];
    }
    if (filter === 'muted') query.mutedUntil = { $gt: new Date() };
    if (filter === 'recent') query.createdAt = { $gte: new Date(Date.now() - 7 * 86400000) };
    if (filter === 'staff') query.role = { $in: ['admin', 'moderator'] };
    if (filter === 'outreach') {
        if (!owner) throw new AdminError(403, 'Owner only.');
        Object.assign(query, subscribed(TOPICS.includes(topic) ? topic : 'newFeatures'));
    }
    const order = sort === 'login' ? { lastLogin: -1, _id: -1 } : sort === 'level' ? { level: -1, xp: -1, lifetimeXp: -1, _id: 1 }
        : sort === 'name' ? { username: 1 } : { createdAt: -1, _id: -1 };
    const fields = owner ? `${LIST_FIELDS} ${OWNER_FIELDS}` : LIST_FIELDS;
    const start = (pageNumber - 1) * size;
    let users;
    let total;
    if (filter === 'names') {
        // Stream this exceptional filter so a complete rule check never holds
        // the entire database in memory. Keep only the requested page.
        users = [];
        total = 0;
        for await (const user of User.find(query).select(fields).sort(order).lean().cursor()) {
            if (!user.requiresUsernameChange && !findBlockedName(user.username) && !findBlockedName(user.displayName || '')) continue;
            if (total >= start && users.length < size) users.push(user);
            total++;
        }
    } else {
        [total, users] = await Promise.all([
            User.countDocuments(query),
            User.find(query).select(fields).sort(order).skip(start).limit(size).lean()
        ]);
    }
    return { total, page: pageNumber, pageSize: size, users: await directoryRows(users, owner) };
}

async function outreachSummary() {
    const counts = await Promise.all([verified, ...TOPICS.map(subscribed)].map((query) => User.countDocuments(query)));
    return { configured: emailConfigured(), verified: counts[0], ...Object.fromEntries(TOPICS.map((key, i) => [key, counts[i + 1]])) };
}

// A single deliberate message, never a campaign. Re-check both consent and
// the recipient at send time. The client cannot supply a destination address.
async function sendPlayerUpdate(actor, body) {
    if (actor?.role !== 'admin' || !isOwnerAccount(actor)) throw new AdminError(403, 'Owner only.');
    if (!emailConfigured()) throw new AdminError(503, 'Email is not configured.');
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (body.confirm !== true || !/^[a-f0-9]{24}$/i.test(String(body.userId)) || typeof body.userId !== 'string'
        || !subject || /[\r\n]/.test(subject) || subject.length > 120 || !message || message.length > 3000) {
        throw new AdminError(400, 'Confirm the player and enter a subject and message.');
    }
    const target = await User.findOne({ _id: body.userId, ...subscribed('newFeatures') }).select('email username').lean();
    if (!target || target.username !== body.username) throw new AdminError(409, 'This account changed or no longer accepts updates. Refresh the profile.');
    const budget = await consumeRateLimit({ scope: 'player-update', identity: body.userId, max: 1, windowMs: 86400000 });
    if (!budget.allowed) throw new AdminError(429, 'An update has already been attempted for this player today.');
    const unsubscribe = buildUnsubscribeUrl('https://animalbattlestats.com', target);
    const text = `${message}\n\nAnimal Battle Stats · You chose to receive new features and game updates.\nManage preferences: https://animalbattlestats.com/profile?tab=account\nUnsubscribe: ${unsubscribe}`;
    try {
        const result = await sendEmail({ to: target.email, subject, text, headers: { 'List-Unsubscribe': `<${unsubscribe}>` } });
        if (result.queued) return { queued: true };
    } catch { /* Do not log the address, message, or provider response. */ }
    throw new AdminError(502, 'The provider did not confirm the request. Check delivery before retrying.');
}

async function summary(actor) {
    const now = new Date();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [players, newThisWeek, censored, muted, staff] = await Promise.all([
        User.countDocuments({}),
        User.countDocuments({ createdAt: { $gte: weekAgo } }),
        User.countDocuments({ requiresUsernameChange: true }),
        User.countDocuments({ mutedUntil: { $gt: now } }),
        User.countDocuments({ role: { $in: ['admin', 'moderator'] } })
    ]);
    const outreach = actor?.role === 'admin' && isOwnerAccount(actor) ? await outreachSummary() : undefined;
    return { players, newThisWeek, censored, muted, staff, outreach };
}

async function loadTarget(actor, userId) {
    if (!/^[a-f0-9]{24}$/i.test(String(userId || ''))) throw new AdminError(400, 'Pick a player.');
    const target = await User.findById(userId);
    if (!target) throw new AdminError(404, 'That player no longer exists.');
    if (String(target._id) === String(actor._id)) throw new AdminError(400, 'You can\'t use this on your own account.');
    if (target.role === 'admin' || isOwnerAccount(target)) throw new AdminError(403, 'Admins can\'t be moderated.');
    return target;
}

function cleanReason(value, fallback) {
    const text = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    return text || fallback;
}

// POST ops. `actor` is the signed-in admin or moderator (a User document).
async function runAction(actor, body = {}) {
    const op = String(body.op || '');
    const adminOnly = new Set(['rename', 'role']);
    if (adminOnly.has(op) && actor.role !== 'admin') throw new AdminError(403, 'Only admins can do that.');

    if (op === 'censor') {
        const target = await loadTarget(actor, body.userId);
        const which = ['username', 'displayName', 'both'].includes(body.target) ? body.target : 'both';
        target.requiresUsernameChange = true;
        target.moderationReason = cleanReason(body.reason, 'An admin hid your name. Pick a new one and it shows again.');
        target.moderatedAt = new Date();
        target.moderatedBy = actor._id;
        target.previousModeratedUsername = which === 'displayName' ? null : target.username;
        target.previousModeratedDisplayName = which === 'username' ? null : (target.displayName || target.username);
        await target.save({ validateModifiedOnly: true });
        return adminView(target);
    }

    if (op === 'restore') {
        const target = await loadTarget(actor, body.userId);
        target.requiresUsernameChange = false;
        target.moderationReason = null;
        target.moderatedAt = null;
        target.moderatedBy = null;
        target.previousModeratedUsername = null;
        target.previousModeratedDisplayName = null;
        await target.save({ validateModifiedOnly: true });
        return adminView(target);
    }

    if (op === 'mute' || op === 'unmute') {
        const target = await loadTarget(actor, body.userId);
        if (op === 'mute') {
            const hours = Number(body.hours);
            // 0 or missing hours = until unmuted (100 years).
            const ms = Number.isFinite(hours) && hours > 0 ? Math.min(hours, 24 * 365) * 60 * 60 * 1000 : 100 * 365 * 24 * 60 * 60 * 1000;
            target.mutedUntil = new Date(Date.now() + ms);
            target.mutedReason = cleanReason(body.reason, 'Muted by an admin');
        } else {
            target.mutedUntil = null;
            target.mutedReason = null;
        }
        await target.save({ validateModifiedOnly: true });
        return adminView(target);
    }

    if (op === 'rename') {
        const target = await loadTarget(actor, body.userId);
        const oldName = target.username;
        if (body.username !== undefined) {
            const username = String(body.username || '').trim();
            if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new AdminError(400, 'Usernames are 3 to 20 letters, numbers or underscores.');
            if (!validatePublicName(username, { newName: true }).valid) throw new AdminError(400, 'That username breaks the name rules.');
            const taken = await User.findOne({ ...nameQuery(username), _id: { $ne: target._id } }).select('_id').lean();
            if (taken) throw new AdminError(409, 'That username is taken.');
            if (username !== target.username) {
                if (isMachineName(target.username)) target.startedAs = target.username;
                target.usernameChanges = [...(target.usernameChanges || []), { oldUsername: target.username, newUsername: username, changedAt: new Date() }].slice(-20);
                target.nameHistory = [...(target.nameHistory || []), { oldUsername: target.username, newUsername: username, changedAt: new Date(), by: actor._id }];
                target.username = username;
            }
        }
        if (body.displayName !== undefined) {
            const displayName = String(body.displayName || '').trim();
            if (!displayName || displayName.length > 30) throw new AdminError(400, 'Display names are 1 to 30 characters.');
            if (!validatePublicName(displayName, { newName: true }).valid) throw new AdminError(400, 'That display name breaks the name rules.');
            if (displayName !== target.username && await standInTaken(User, displayName, target._id)) throw new AdminError(409, 'That name is taken.');
            target.displayName = displayName;
        }
        // A clean name set by an admin clears the censor.
        if (validatePublicName(target.username).valid && validatePublicName(target.displayName || target.username).valid) {
            target.requiresUsernameChange = false;
            target.moderationReason = null;
            target.moderatedAt = null;
            target.moderatedBy = null;
            target.previousModeratedUsername = null;
            target.previousModeratedDisplayName = null;
        }
        try {
            await target.save({ validateModifiedOnly: true });
        } catch (error) {
            if (error?.code === 11000) throw new AdminError(409, 'That username is taken.');
            throw error;
        }
        if (target.username !== oldName) {
            await require('./site-events').recordSiteEvent('profile_update', { username: target.username, oldName, newName: target.username, by: 'staff' }, null, target._id);
        }
        return adminView(target);
    }

    if (op === 'role') {
        const target = await loadTarget(actor, body.userId);
        const role = String(body.role || '');
        const allowed = isOwnerAccount(actor) ? ['user', 'moderator', 'admin'] : ['user', 'moderator'];
        if (!allowed.includes(role)) throw new AdminError(403, role === 'admin' ? 'Only the owner can make someone an admin.' : 'Unknown role.');
        target.role = role;
        await target.save({ validateModifiedOnly: true });
        return adminView(target);
    }

    // The owner's gift, for any account and their own too.
    if (op === 'vip') {
        if (actor.role !== 'admin' || !isOwnerAccount(actor)) throw new AdminError(403, 'Owner only.');
        const id = String(body.userId || '');
        if (!/^[a-f0-9]{24}$/i.test(id)) throw new AdminError(400, 'Pick a player.');
        if (!vip.vipSettings()) throw new AdminError(503, 'VIP is switched off.');
        const on = body.on !== false;
        if (!await vip.give(id, String(actor._id), on)) {
            throw new AdminError(409, on ? 'This player already has VIP forever or no longer exists.' : 'Only a VIP you gave can be taken back.');
        }
        const target = await User.findById(id);
        return { ...adminView(target), ...vip.sign(target), gift: vip.giftFor(target) };
    }

    throw new AdminError(400, 'Unknown admin action.');
}

// Whether a player may post in chat and comments now.
function isMuted(user) {
    return Boolean(user?.mutedUntil && new Date(user.mutedUntil) > new Date());
}

module.exports = {
    AdminError,
    adminView,
    ownerView,
    ensureOwnerRole,
    flagBrokenName,
    isMuted,
    isOwnerAccount,
    ownerFilter: () => ({ $or: [{ _id: { $in: ownerIds().filter(id => /^[a-f0-9]{24}$/i.test(id)) } }, ...OWNER_ACCOUNTS.map(({ createdAt }) => ({ createdAt }))] }),
    isStaff,
    listUsers,
    contactStatus,
    playerDetails,
    sendPlayerUpdate,
    runAction,
    summary
};
