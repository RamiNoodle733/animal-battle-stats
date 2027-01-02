
const { TITLE } = require('../astro/src/lib/heard.mjs');
/**
 * API Route: /api/community
 * Handles community features: leaderboard, presence, site stats
 * 
 * GET /api/community?action=leaderboard - Get weekly or all-time XP rankings
 * GET /api/community?action=week - Get a player’s place this week
 * GET /api/community?action=presence - Get online users list
 * GET /api/community?action=stats - Get site statistics
 * GET /api/community?action=admin-analytics - Get owner-only detailed analytics
 * GET /api/community?action=admin-overview - Owner: who is online where, today's numbers
 * GET|POST /api/community?action=admin-settings - Owner: accounts hidden from Events, Roblox link status
 * ALL /api/community?action=gone - Return 410 for removed sensitive exports
 * POST /api/community?action=ping - Update user presence (heartbeat)
 * POST /api/community?action=visit - Increment site visit counter
 */

const { connectToDatabase } = require('../lib/mongodb');
const { getAuthUser, extractToken, extractCookieToken, signedBefore, isValidEmail } = require('../lib/auth');
const { setCorsHeaders } = require('../lib/cors');
const { sanitizeEventData, pseudonymize } = require('../lib/activity-logger');
const { consumeRateLimit, requestIdentity } = require('../lib/distributed-rate-limit');
const { enforceRequestSecurity } = require('../lib/request-security');
const { began, weekOf, weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const { placeOf } = require('../lib/grounds');
const { LEVEL_FIELDS, levelBadge, progressOf } = require('../lib/xpSystem');
const { waitUntil } = require('@vercel/functions');
const { robloxSnapshot } = require('../lib/roblox-game');
const { ITEM_BY_ID } = require('../lib/economy');
const { publicName } = require('../lib/moderation');
const { staffRows } = require('../lib/community-serializer');
const { publicProfileUrl } = require('../lib/player-profile');
const { readGlobeVisitors } = require('../lib/globe-visitors');
const { describePage } = require('../lib/page-labels');

// Guest rows still expire after two minutes. Keep the last account ping
// through its five-minute interval without changing the Mongo TTL index.
const PRESENCE_WINDOW_MS = 2 * 60 * 1000;
const ACCOUNT_PING_MS = 5 * 60 * 1000;
const lastPing = new Map();
const PUBLIC_LOCATION_MINIMUM = 1;
// Every page view is a site_visit; the first page of a visit (metadata.pages 1,
// or no count on events from before counts were sent) is the visit itself.
const IS_PAGE_VIEW = { $eq: ['$eventType', 'site_visit'] };
const IS_LANDING = { $and: [IS_PAGE_VIEW, { $lte: [{ $ifNull: ['$metadata.pages', 1] }, 1] }] };
const PUBLIC_GLOBE_SCHEMA_VERSION = 2;
const INVALID_PUBLIC_COORDINATE_SOURCES = new Set(['world-center', 'world-hash', 'country-hash', 'unresolved']);

const ACTION_LABELS = Object.freeze({
    site_visit: 'Page Views',
    site_leave: 'Site Exits',
    fight: 'Animal Fights',
    vote: 'Votes Cast',
    vote_removed: 'Votes Removed',
    tournament_complete: 'Tournaments Completed',
    tournament_start: 'Tournaments Started',
    chat_message: 'Chat Messages',
    chat_reply: 'Chat Replies',
    comment: 'Comments',
    comment_reply: 'Comment Replies',
    profile_view: 'Profile Views',
    profile_update: 'Profile Updates'
});

const PAGE_LABELS = Object.freeze({
    '/': 'Home',
    '/stats': 'Stats Landing',
    '/stats/:animal': 'Animal Profiles',
    '/compare': 'Compare',
    '/compare/:pair': 'Matchups',
    '/tier-list': 'Tier List',
    '/extreme-diff': 'Extreme Diff',
    '/mystery-fighter': 'Mystery Fighter',
    '/rare-spawn': TITLE,
    '/animal-bracket': 'Animal Bracket',
    '/animals-i-could-beat-in-a-fight': 'Animals I could beat',
    '/vote': 'Vote',
    '/collection': 'Animal Cards',
    '/games': 'Games',
    '/shows': 'Shows',
    '/roblox': 'Roblox Game',
    '/rewards': 'Rewards',
    '/rankings': 'Rankings',
    '/community': 'Community',
    '/community/:tab': 'Community Tabs',
    '/tournament': 'Tournament',
    '/battlepoints': 'Battle Points Shop',
    '/about': 'About',
    '/profile': 'Profile',
    '/profile/:user': 'Public Profiles',
    '/login': 'Login',
    '/signup': 'Signup'
});

function presenceCutoff() {
    return new Date(Date.now() - PRESENCE_WINDOW_MS);
}

function expirePings(now) {
    for (const [id, row] of lastPing) {
        if (now - row.lastSeen < ACCOUNT_PING_MS) break;
        lastPing.delete(id);
    }
}

// Only fill the gap after the database query's cutoff. A row can never count twice.
function betweenPings(cutoff) {
    expirePings(+cutoff + PRESENCE_WINDOW_MS);
    const rows = [];
    for (const row of lastPing.values()) {
        if (row.lastSeen >= cutoff) break;
        rows.push(row);
    }
    return rows.reverse();
}

async function countOnline() {
    const Presence = require('../lib/models/Presence');
    const cutoff = presenceCutoff();
    const older = betweenPings(cutoff).length;
    return older + await Presence.countDocuments({ lastSeen: { $gte: cutoff } });
}

function titleCase(rawValue) {
    const text = String(rawValue || '').trim();
    if (!text) return 'Unknown';

    return text
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizePagePath(rawPath) {
    const input = String(rawPath || '').trim();
    if (!input) return null;

    let path = input;
    try {
        path = new URL(input, 'https://animalbattlestats.com').pathname;
    } catch {
        path = input.split('?')[0].split('#')[0];
    }

    if (!path.startsWith('/')) {
        path = `/${path}`;
    }

    path = path.replace(/\/+/g, '/');
    if (path.length > 1) {
        path = path.replace(/\/+$/, '');
    }

    if (path.startsWith('/stats/')) return '/stats/:animal';
    if (path.startsWith('/compare/')) return '/compare/:pair';
    if (path.startsWith('/profile/')) return '/profile/:user';
    if (/^\/(beat|score|league)\//.test(path)) return '/extreme-diff';
    if (path.startsWith('/community/')) return '/community/:tab';

    return path;
}

// What everyone may see about where somebody is: one of the pages above, or nothing. The path comes from their
// browser, so it could be any words at all.
function publicPage(path) {
    const page = normalizePagePath(path);
    return Object.hasOwn(PAGE_LABELS, page) ? page : null;
}

function cleanActionBuckets(items, minimumCohortSize = PUBLIC_LOCATION_MINIMUM) {
    const grouped = new Map();

    (Array.isArray(items) ? items : []).forEach((item) => {
        const rawKey = String(item?.key || '').trim().toLowerCase() || 'unknown_action';
        const label = ACTION_LABELS[rawKey] || titleCase(rawKey);
        const count = Number(item?.count) || 0;

        grouped.set(label, (grouped.get(label) || 0) + count);
    });

    return Array.from(grouped.entries())
        .map(([key, count]) => ({ key, count }))
        .filter((item) => item.count >= minimumCohortSize)
        .sort((a, b) => b.count - a.count);
}

function cleanPageBuckets(items, limit = 8, minimumCohortSize = PUBLIC_LOCATION_MINIMUM) {
    const grouped = new Map();

    (Array.isArray(items) ? items : []).forEach((item) => {
        const normalizedPath = normalizePagePath(item?.key);
        if (!normalizedPath) return;

        const label = PAGE_LABELS[normalizedPath] || titleCase(normalizedPath.replace(/^\//, ''));
        const count = Number(item?.count) || 0;

        grouped.set(label, (grouped.get(label) || 0) + count);
    });

    return Array.from(grouped.entries())
        .map(([key, count]) => ({ key, count }))
        .filter((item) => item.count >= minimumCohortSize)
        .sort((a, b) => b.count - a.count)
        .slice(0, Math.max(1, Number(limit) || 8));
}

function toPublicDay(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return null;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())).toISOString();
}

function escapeRegex(value) {
    return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getPublicGranularity(location = {}) {
    if (location.city) return 'city';
    if (location.region) return 'region';
    if (location.country) return 'country';
    return 'unknown';
}

function buildPublicLocationLabel(location = {}) {
    return [location.city, location.region, location.country].filter(Boolean).join(', ') || 'Unknown location';
}

function isValidPublicPoint(point = {}) {
    const lat = Number(point.lat);
    const lng = Number(point.lng);
    const source = String(point.coordinateSource || '').trim();
    const granularity = getPublicGranularity(point);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
    if (Math.abs(lat) < 0.00001 && Math.abs(lng) < 0.00001) return false;
    if (INVALID_PUBLIC_COORDINATE_SOURCES.has(source)) return false;
    if ((granularity === 'city' || granularity === 'region') && source === 'country-center') return false;
    return true;
}

function toPublicPoint(point = {}) {
    return {
        key: point.key,
        label: buildPublicLocationLabel(point),
        city: point.city || null,
        region: point.region || null,
        country: point.country || null,
        granularity: getPublicGranularity(point),
        coordinateQuality: ['geocode-city', 'verified-city-centroid'].includes(point.coordinateSource) ? 'high' : 'medium',
        lat: Number(Number(point.lat).toFixed(1)),
        lng: Number(Number(point.lng).toFixed(1)),
        totalEvents: Number(point.totalEvents) || 0,
        totalVisits: Number(point.totalVisits) || 0,
        pageViews: Number(point.pageViews) || 0,
        uniqueVisitors: Number(point.uniqueVisitors) || 0,
        lastSeen: toPublicDay(point.lastSeen)
    };
}

function scheduleGeolocationRepair(limit = 5) {
    const { repairGeolocationBatch } = require('../lib/geolocation-repair');
    const work = repairGeolocationBatch({ limit }).catch((error) => {
        console.error('Background geolocation repair failed:', String(error?.message || error).slice(0, 500));
    });

    try {
        waitUntil(work);
    } catch {
        // The promise has already started and has its own error handler. This
        // fallback is used by local/test runtimes without a Vercel request context.
    }
}

function handleGone(_req, res) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(410).json({
        success: false,
        error: 'Gone'
    });
}

function buildOwnerEventDetails(event) {
    const safe = sanitizeEventData(event.eventType, {
        ...(event.metadata || {}),
        username: event.username,
        page: event.page,
        location: {
            city: event.city,
            region: event.region,
            country: event.country
        },
        device: event.device,
        browser: event.browser,
        os: event.os,
        screenSize: event.screenSize,
        language: event.language
    });

    const details = { ...safe };
    [
        'username',
        'user',
        'page',
        'search',
        'path',
        'visitor',
        'route',
        'location',
        'device',
        'browser',
        'os',
        'screenSize',
        'language',
        'referrer',
        'sessionHash'
    ].forEach((field) => delete details[field]);

    const place = safe.page ? describePage(safe.page, safe.search) : null;
    const pathLabel = (entry) => {
        const [page, search] = String(entry).split('?');
        return describePage(page, search ? `?${search}` : '').label;
    };
    return {
        id: String(event._id),
        occurredAt: event.occurredAt,
        eventType: event.eventType,
        username: safe.username || safe.user || 'Anonymous',
        visitorPseudonym: event.visitorHash || null,
        visitor: event.visitorHash ? String(event.visitorHash).slice(0, 6) : null,
        page: safe.page || null,
        search: safe.search || null,
        pageLabel: place?.label || null,
        pageKind: place?.kind || null,
        pageUrl: place?.url || null,
        path: Array.isArray(safe.path) ? safe.path.map(pathLabel) : null,
        location: safe.location || null,
        coordinates: event.coordinates || null,
        device: safe.device || null,
        browser: safe.browser || null,
        os: safe.os || null,
        referrer: safe.referrer || null,
        screenSize: safe.screenSize || null,
        language: safe.language || null,
        sessionPseudonym: safe.sessionHash || null,
        locationKey: event.locationKey || null,
        details
    };
}

const { loadAccounts, historyHeading, validEvents } = require('../lib/event-accounts');

// Only enrich the owner's visible page. Never put contact data in the shared name index.
async function ownerEventAccounts(matches) {
    const live = new Set(), archived = new Set();
    for (const user of matches) {
        if (user) (user.deletedAt ? archived : live).add(user._id);
    }
    const [users, copies] = await Promise.all([
        live.size ? require('../lib/models/User').find({ _id: { $in: [...live] } }, 'email quickAt', { lean: true }) : [],
        archived.size ? require('../lib/models/DeletedAccount').find(
            { _id: { $in: [...archived] }, expiresAt: { $gt: new Date() } }, 'user.email user.quickAt', { lean: true }) : []
    ]);
    const summaries = new Map();
    function add(id, user) {
        if (!user) return;
        const email = isValidEmail(user.email) && !/\.invalid\.*$/i.test(user.email) ? user.email : null;
        // quickAt records creation even after a later password change.
        summaries.set(String(id), { email, oneTap: Boolean(user.quickAt) });
    }
    for (const user of users) add(user._id, user);
    for (const copy of copies) add(copy._id, copy.user);
    return summaries;
}

async function handleAdminAnalytics(req, res) {
    const mongoose = require('mongoose');
    const SiteActivity = require('../lib/models/SiteActivity');
    const defaultLimit = 50;
    const maxLimit = 100;

    setCorsHeaders(req, res, {
        methods: 'GET, OPTIONS',
        credentials: true
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie, Origin');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET, OPTIONS');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    const owner = await requireAdministrator(req, res);
    if (!owner) return null;
    const accounts = await loadAccounts();

    const key = typeof req.query.key === 'string' ? req.query.key.trim().slice(0, 320) : '';
    const visitor = typeof req.query.visitor === 'string' ? req.query.visitor.trim().toLowerCase() : '';
    const pageFilter = typeof req.query.page === 'string' ? req.query.page.trim().slice(0, 200) : '';
    const hideViews = req.query.hideViews === '1';
    const eventType = typeof req.query.eventType === 'string' ? req.query.eventType.trim().slice(0, 64) : '';
    const username = typeof req.query.user === 'string' ? req.query.user.trim().slice(0, 100) : '';
    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : null;
    const to = typeof req.query.to === 'string' ? new Date(req.query.to) : null;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Math.min(Math.max(requestedLimit || defaultLimit, 1), maxLimit);
    const query = {};

    if (key) query.locationKey = key;
    if (eventType) query.eventType = eventType;
    else if (hideViews) query.eventType = { $nin: ['site_visit', 'site_leave'] };
    if (visitor) {
        if (!/^[a-f0-9]{6,32}$/.test(visitor)) return res.status(400).json({ success: false, error: 'Invalid visitor' });
        query.visitorHash = { $regex: `^${visitor}` };
    }
    // A path ("/stats/cassowary", prefix match) or words from one ("cassowary", "lion vs tiger").
    if (pageFilter) {
        query.page = pageFilter.startsWith('/')
            ? { $regex: `^${escapeRegex(pageFilter)}` }
            : { $regex: escapeRegex(pageFilter.toLowerCase().replace(/\s+/g, '-')) };
    }
    if (username) {
        const ids = [...accounts.ids.values()].filter(u => u.username.toLowerCase().includes(username.toLowerCase())).map(u => u._id);
        query.$or = [{ username: { $regex: escapeRegex(username), $options: 'i' } }, { accountId: { $in: ids } }];
    }
    if (from || to) {
        query.occurredAt = {};
        if (from) {
            if (Number.isNaN(from.getTime())) return res.status(400).json({ success: false, error: 'Invalid from date' });
            query.occurredAt.$gte = from;
        }
        if (to) {
            if (Number.isNaN(to.getTime())) return res.status(400).json({ success: false, error: 'Invalid to date' });
            query.occurredAt.$lte = to;
        }
    }
    let viewFilters;
    try {
        viewFilters = require('../lib/event-view-filters').applyEventViewFilters(query, req.query, owner.username, accounts);
    } catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
    // Count before the pagination cursor, so this describes all matching events.
    if (req.query.options === '1') {
        const { eventFilterOptionsPipeline } = require('../lib/event-view-filters');
        const [options] = await SiteActivity.aggregate([{ $match: validEvents() }, ...eventFilterOptionsPipeline(viewFilters)]);
        if (options?.accounts) options.accounts = options.accounts.map(row => {
            const user = accounts.ids.get(String(row._id));
            return user ? { ...row, _id: user.username, accountId: String(user._id), deleted: Boolean(user.deletedAt) } : { ...row, open: true };
        });
        return res.status(200).json({ success: true, data: { options: options || {}, limit: 500 } });
    }
    const { account, accountId } = viewFilters;
    const personal = Boolean(account || accountId);
    const oldest = req.query.order === 'oldest';
    const { user, others } = accounts.lookup(account, accountId);
    let person;
    if (!viewFilters.open && user && !cursor) {
        // An account deleted in this very moment still has its events.
        const about = await require('../lib/admin').ownerView(user, accounts).catch(() => null);
        person = { ...about, ...historyHeading(user, others) };
    }
    query.$and = [...(query.$and || []), validEvents()];
    const total = !cursor ? await SiteActivity.countDocuments(query) : null;
    if (cursor) {
        const [id, ms] = cursor.split('.');
        if (!mongoose.isObjectIdOrHexString(id) || (personal && (!/^\d+$/.test(ms) || !Number.isFinite(+new Date(Number(ms)))))) {
            return res.status(400).json({ success: false, error: 'Invalid cursor' });
        }
        if (personal) {
            const at = new Date(Number(ms)), next = oldest ? '$gt' : '$lt';
            query.$and.push({ $or: [{ occurredAt: { [next]: at } }, { occurredAt: at, _id: { [next]: id } }] });
        } else query._id = { $lt: id };
    }

    const events = await SiteActivity.find(query)
        .sort(personal ? { occurredAt: oldest ? 1 : -1, _id: oldest ? 1 : -1 } : { _id: -1 })
        .limit(limit + 1)
        .select('accountId occurredAt eventType username visitorHash page locationKey locationRaw city region country coordinates device browser os screenSize language metadata')
        .lean();

    const hasMore = events.length > limit;
    const page = hasMore ? events.slice(0, limit) : events;
    const matches = page.map(event => accounts.match(event));
    const summaries = await ownerEventAccounts(matches);

    return res.status(200).json({
        success: true,
        data: {
            person,
            events: page.map((event, i) => {
                const current = matches[i];
                const ownerAccount = current && summaries.get(String(current._id));
                return { ...buildOwnerEventDetails(event), accountId: current ? String(current._id) : event.accountId,
                    ...(ownerAccount && { ownerAccount }),
                    currentName: current?.username, shownAs: current && publicName(current) };
            }),
            total,
            nextCursor: hasMore ? String(page.at(-1)._id) + (personal ? '.' + (+new Date(page.at(-1).occurredAt)) : '') : null,
            filters: {
                key: key || null,
                eventType: eventType || null,
                user: username || null,
                visitor: visitor || null,
                page: pageFilter || null,
                hideViews,
                ...viewFilters,
                from: from && !Number.isNaN(from.getTime()) ? from.toISOString() : null,
                to: to && !Number.isNaN(to.getTime()) ? to.toISOString() : null
            }
        }
    });
}

async function requireAdministrator(req, res) {
    const User = require('../lib/models/User');
    const authUser = getAuthUser(req);
    if (!authUser?.id) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return null;
    }

    await connectToDatabase();
    const owner = await User.findById(authUser.id).select('role username createdAt').lean();
    if (owner?.role !== 'admin' || !require('../lib/admin').isOwnerAccount(owner)) {
        res.status(403).json({ success: false, error: 'Administrator access required' });
        return null;
    }
    return owner;
}

async function handleHistory(req, res, joining) {
    setCorsHeaders(req, res, { methods: 'GET, POST, OPTIONS', credentials: true });
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (!(joining && req.method === 'GET') && req.method !== 'POST') return res.status(405).json({ success: false });
    if (req.method === 'POST' && !enforceRequestSecurity(req, res, { maxBodyBytes: 16384 })) return null;
    const owner = await requireAdministrator(req, res);
    if (!owner) return null;
    const data = joining ? await require('../lib/event-accounts').joinOldEvents(req.method === 'POST')
        : await require('../lib/account-copy').manageCopy(req.body || {}, owner._id);
    if (data.error) return res.status(data.status).json({ success: false, error: data.error, suggestion: data.suggestion, signInTaken: data.signInTaken });
    return res.status(200).json({ success: true, data });
}

// Owner: who is on the site right now and on which page, the last 24 hours in
// numbers, the most viewed pages and where visitors came from this week.
async function handleAdminOverview(req, res) {
    const SiteActivity = require('../lib/models/SiteActivity');
    const Presence = require('../lib/models/Presence');
    const User = require('../lib/models/User');
    const { getTrackingSettings, isIgnoredAccount } = require('../lib/tracking-settings');
    setCorsHeaders(req, res, { methods: 'GET, OPTIONS', credentials: true });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie, Origin');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
    if (!await requireAdministrator(req, res)) return null;

    const now = Date.now();
    const day = new Date(now - 24 * 60 * 60 * 1000);
    const week = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const settings = await getTrackingSettings();

    const cutoff = presenceCutoff();
    const older = betweenPings(cutoff);
    const [present, byType, visitors, landings, pages, referrers, players] = await Promise.all([
        Presence.find({ lastSeen: { $gte: cutoff } }).sort({ lastSeen: -1 }).limit(60).lean(),
        SiteActivity.aggregate([{ $match: { occurredAt: { $gte: day } } }, { $group: { _id: '$eventType', count: { $sum: 1 } } }]),
        SiteActivity.distinct('visitorHash', { eventType: 'site_visit', occurredAt: { $gte: day } }),
        SiteActivity.countDocuments({ eventType: 'site_visit', occurredAt: { $gte: day }, 'metadata.pages': { $not: { $gt: 1 } } }),
        SiteActivity.aggregate([
            { $match: { eventType: 'site_visit', occurredAt: { $gte: day } } },
            { $group: { _id: { page: '$page', search: '$metadata.search' }, count: { $sum: 1 }, visitors: { $addToSet: '$visitorHash' } } },
            { $project: { count: 1, visitors: { $size: '$visitors' } } },
            { $sort: { count: -1 } },
            { $limit: 12 }
        ]),
        SiteActivity.aggregate([
            { $match: { eventType: 'site_visit', occurredAt: { $gte: week }, 'metadata.referrer': { $nin: [null, 'Direct'] } } },
            { $group: { _id: '$metadata.referrer', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 200 }
        ]),
        SiteActivity.aggregate([
            { $match: { occurredAt: { $gte: day }, username: { $nin: ['Anonymous', null] } } },
            { $match: validEvents() },
            { $sort: { occurredAt: -1, _id: -1 } },
            { $group: { _id: { $ifNull: ['$accountId', '$username'] }, username: { $first: '$username' },
                accountId: { $first: '$accountId' }, count: { $sum: 1 }, last: { $max: '$occurredAt' } } },
            { $sort: { last: -1 } },
            { $limit: 12 }
        ])
    ]);

    present.push(...older.slice(0, 60 - present.length));
    const ids = present.map((row) => row.userId).filter(Boolean);
    ids.push(...players.map(row => row.accountId).filter(Boolean));
    const people = ids.length ? await User.find({ _id: { $in: ids } }).select('username displayName profileAnimal').lean() : [];
    const names = new Map(people.map((user) => [String(user._id), user.username]));
    const shown = new Map(people.map((user) => [String(user._id), publicName(user)]));
    const missing = players.map(row => row.accountId).filter(id => id && !names.has(String(id)));
    if (missing.length) {
        const copies = await require('../lib/models/DeletedAccount').find({ _id: { $in: missing }, expiresAt: { $gt: now } }).select('user.username').lean();
        for (const copy of copies) names.set(String(copy._id), copy.user.username);
    }
    const online = present.map((row) => {
        const username = row.userId ? names.get(String(row.userId)) || 'Player' : null;
        const place = row.page ? describePage(row.page) : null;
        return {
            who: username || `Guest ${String(row._id).replace(/^visitor:/, '').slice(0, 6)}`,
            player: Boolean(username),
            accountId: username ? String(row.userId) : null,
            untracked: Boolean(username) && isIgnoredAccount(settings, { userId: row.userId, username }),
            page: row.page || null,
            pageLabel: place?.label || null,
            pageUrl: place?.url || null,
            lastSeen: row.lastSeen
        };
    });

    const hosts = new Map();
    for (const row of referrers) {
        let host = null;
        try { host = new URL(row._id).hostname.replace(/^www\./, ''); } catch { host = null; }
        if (!host || host.endsWith('animalbattlestats.com')) continue;
        hosts.set(host, (hosts.get(host) || 0) + row.count);
    }

    const counts = Object.fromEntries(byType.map((row) => [row._id, row.count]));
    return res.status(200).json({
        success: true,
        data: {
            online: await staffRows(online, 'who'),
            today: {
                pageViews: counts.site_visit || 0,
                visits: landings,
                visitors: visitors.filter(Boolean).length,
                signups: counts.signup || 0,
                logins: counts.login || 0,
                fights: counts.fight || 0,
                votes: (counts.vote || 0) + (counts.vote_changed || 0),
                comments: (counts.comment || 0) + (counts.comment_reply || 0),
                chat: (counts.chat_message || 0) + (counts.chat_reply || 0),
                tournaments: counts.tournament_complete || 0,
                events: byType.reduce((sum, row) => sum + row.count, 0)
            },
            topPages: pages.map((row) => {
                const place = describePage(row._id.page, row._id.search || '');
                return { page: row._id.page, search: row._id.search || null, label: place.label, kind: place.kind, url: place.url, views: row.count, visitors: row.visitors };
            }),
            referrers: [...hosts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([host, count]) => ({ host, count })),
            players: players.map(row => ({ username: row.username || row._id, events: row.count, last: row.last,
                accountId: row.accountId, currentName: names.get(String(row.accountId)), shownAs: shown.get(String(row.accountId)) }))
        }
    });
}

// Owner: whether the site can read the Roblox game's saves (lib/roblox-save.js), and how many
// players have linked their Roblox account and had their progress brought over.
async function robloxLinkStatus(User) {
    const { checkAccess } = require('../lib/roblox-save');
    const [saves, linked, synced] = await Promise.all([
        checkAccess(),
        User.countDocuments({ 'roblox.userId': { $exists: true, $ne: null } }),
        User.countDocuments({ 'robloxGame.snapshot': { $ne: null }, 'robloxGame.robloxId': { $exists: true } })
    ]);
    return { saves, linked, synced };
}

// Owner: the tracking settings (lib/tracking-settings.js). POST ops:
//   exclude { username }   hide an account from the Events view
//   include { username }   show it again; collection is never suppressed
async function handleAdminSettings(req, res) {
    const User = require('../lib/models/User');
    const tracking = require('../lib/tracking-settings');
    setCorsHeaders(req, res, { methods: 'GET, POST, OPTIONS', credentials: true });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie, Origin');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ success: false, error: 'Method not allowed' });
    if (req.method === 'POST' && !enforceRequestSecurity(req, res, { maxBodyBytes: 16 * 1024 })) return null;
    if (!await requireAdministrator(req, res)) return null;
    const actor = getAuthUser(req);

    const { nameQuery } = require('../lib/names');
    const payload = async (settings, extra = {}) => ({
        success: true,
        data: {
            ignored: [],
            excludedAccounts: await staffRows(settings.excludedAccounts),
            roblox: req.method === 'GET' && req.query.preferencesOnly !== '1' ? await robloxLinkStatus(User) : undefined,
            ...extra
        }
    });

    let settings = await tracking.getTrackingSettings();
    const ids = settings.excludedAccounts.map(entry => entry.userId).filter(Boolean);
    if (ids.length) {
        const users = await User.find({ _id: { $in: ids } }).select('username').lean();
        const current = new Map(users.map(user => [String(user._id), user.username]));
        settings = { ...settings, excludedAccounts: settings.excludedAccounts.map(entry =>
            ({ ...entry, username: current.get(entry.userId) || entry.username })) };
    }
    if (req.method === 'GET') return res.status(200).json(await payload(settings));

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const op = String(body.op || '');
    const by = actor?.username || null;

    if (op === 'exclude' || op === 'include') {
        const username = tracking.cleanUsername(body.username);
        if (!username) return res.status(400).json({ success: false, error: 'Type a username' });
        const listed = settings.excludedAccounts.find((entry) => entry.username.toLowerCase() === username.toLowerCase());

        if (op === 'exclude') {
            if (listed) return res.status(200).json(await payload(settings, { message: `${listed.username} is already left out.` }));
            const user = await User.findOne(nameQuery(username)).select('username').lean();
            if (!user) return res.status(404).json({ success: false, error: `No player is called ${username}` });
            settings = await tracking.saveTrackingSettings({
                ...settings,
                excludedAccounts: [...settings.excludedAccounts, { username: user.username, userId: String(user._id), addedAt: new Date().toISOString() }]
            }, by);
            return res.status(200).json(await payload(settings, { message: `${user.username} is hidden in Events. Their activity is still tracked.` }));
        }
        if (op === 'include') {
            if (!listed) return res.status(200).json(await payload(settings));
            settings = await tracking.saveTrackingSettings({
                ...settings,
                excludedAccounts: settings.excludedAccounts.filter((entry) => entry !== listed)
            }, by);
            return res.status(200).json(await payload(settings, { message: `${listed.username} is visible in Events again.` }));
        }
    }

    return res.status(400).json({ success: false, error: 'Unknown settings change' });
}

// The daily job (vercel.json "crons"): places stored visits on the map when
// their first lookup failed. It retried Discord and Slack posts too until the
// feed was removed in 4.27.0.
async function handleGeolocationRepairCron(req, res) {
    const { repairGeolocationBatch } = require('../lib/geolocation-repair');
    const expected = String(process.env.CRON_SECRET || '');
    const authorization = String(req.headers.authorization || '');
    res.setHeader('Cache-Control', 'private, no-store');

    if (!expected || authorization !== `Bearer ${expected}`) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });

    const geolocations = await repairGeolocationBatch({ limit: 25 });
    return res.status(200).json({ success: true, data: { geolocations } });
}

module.exports = async function handler(req, res) {
    const requestedActions = Array.isArray(req.query?.action)
        ? req.query.action
        : [req.query?.action];

    // These rewritten compatibility routes have distinct cache/auth behavior and
    // must run before the shared community headers and database connection.
    if (requestedActions.includes('gone')) {
        return handleGone(req, res);
    }
    if (requestedActions.includes('admin-old-events')) return handleHistory(req, res, true);
    if (requestedActions.includes('admin-account-copy')) return handleHistory(req, res, false);
    if (requestedActions.includes('admin-analytics')) {
        return handleAdminAnalytics(req, res);
    }
    if (requestedActions.includes('admin-overview')) {
        return handleAdminOverview(req, res);
    }
    if (requestedActions.includes('admin-settings')) {
        return handleAdminSettings(req, res);
    }
    if (requestedActions.includes('geolocation-repair-cron')) {
        return handleGeolocationRepairCron(req, res);
    }

    setCorsHeaders(req, res, {
        methods: 'GET, POST, OPTIONS',
        credentials: true
    });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const [action] = requestedActions;
    if (action === 'week' || action === 'leaderboard') res.setHeader('Cache-Control', 'private, no-store');

    // Roblox game numbers: public, database-free and cached at the edge.
    if (action === 'roblox') {
        if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
        try {
            const data = await robloxSnapshot();
            res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
            return res.status(200).json({ success: true, data });
        } catch (error) {
            console.error('Roblox stats error:', error);
            return res.status(200).json({ success: true, data: { live: false } });
        }
    }

    if (!enforceRequestSecurity(req, res, {
        maxBodyBytes: 16 * 1024,
        allowUnauthenticated: action === 'ping' || action === 'visit',
        requireAllowedOrigin: action === 'ping' || action === 'visit'
    })) return;

    try {
        await connectToDatabase();

        switch (action) {
            case 'held': {
                res.setHeader('Cache-Control', 'private, no-store');
                if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
                const data = await require('../lib/held').view(getAuthUser(req)?.id, req.query);
                return data ? res.status(200).json({ success: true, data }) : res.status(404).json({ success: false });
            }
            case 'ton': {
                res.setHeader('Cache-Control', 'private, no-store');
                if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
                const data = await require('../lib/one-ton').table(getAuthUser(req)?.id, req.query);
                return res.status(200).json({ success: true, data });
            }
            case 'week':
                if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleWeek(req, res);
            case 'leaderboard':
                return await handleLeaderboard(req, res);
            case 'presence':
                return await handleGetPresence(req, res);
            case 'stats':
                return await handleStats(req, res);
            case 'globe':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGlobe(req, res);
            case 'globe-point':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGlobePoint(req, res);
            case 'ping':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handlePing(req, res);
            case 'visit':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleVisit(req, res);
            default:
                return res.status(400).json({ success: false, error: 'Invalid action' });
        }
    } catch (error) {
        console.error('Community API Error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
};

const RANK_FIELDS = `vip username displayName profileAnimal ${LEVEL_FIELDS} economy.place economy.extreme.sets economy.title requiresUsernameChange`;
const WEEK_ORDER = { 'week.xp': -1, 'week.at': 1, _id: 1 };
const REVERSE_WEEK = { 'week.xp': 1, 'week.at': -1, _id: -1 };
const thisWeek = (n) => ({ 'week.n': n, 'week.xp': { $gt: 0 } });

function weekInfo(now) {
    const n = Math.max(1, weekOf(now));
    return { n, starts: weekStart(n), ends: weekEnd(n), began: began(now) };
}

function rankedRow(user, rank, rankedXp, winner) {
    return {
        rank,
        ...require('../lib/week-winner').badge(winner, user),
        ...require('../lib/player-profile').publicSigns(user),
        username: user ? publicName(user) : null,
        profileUrl: publicProfileUrl(user),
        profileAnimal: user?.profileAnimal || null,
        ...levelBadge(user || { lifetimeXp: rankedXp }),
        place: placeOf(user || { lifetimeXp: rankedXp }),
        title: ITEM_BY_ID.get(user?.economy?.title)?.name || null,
        rankedXp
    };
}

async function handleLeaderboard(req, res) {
    const User = require('../lib/models/User');
    const { limit, offset, board = 'all' } = req.query;
    if (board !== 'week' && board !== 'all') {
        return res.status(400).json({ success: false, error: 'Invalid leaderboard' });
    }
    const size = req.query.full === 'true' ? 100 : Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 30));
    const start = offset === undefined ? 0 : Number(offset);
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(start + size)) {
        return res.status(400).json({ success: false, error: 'Invalid leaderboard offset' });
    }
    const week = weekInfo(Date.now());
    const weekly = board === 'week';
    if (weekly && !week.began) {
        return res.status(200).json({ success: true, board, week, count: 0, nextOffset: null, data: [] });
    }
    const page = User.find(weekly ? thisWeek(week.n) : { movedTo: { $exists: false } })
        .select(`${RANK_FIELDS} ${weekly ? 'week.xp' : 'createdAt'}`)
        .sort(weekly ? WEEK_ORDER : { lifetimeXp: -1, _id: 1 });
    if (start) page.skip(start);
    const users = await page.limit(size + 1).lean();
    const more = users.length > size;
    if (more) users.pop();

    const honors = require('../lib/week-winner');
    // The table stands without last week's winner, too, when the list of animals can't be read right now.
    const winner = await honors.current().catch(() => null);
    const feature = !start && winner && await honors.feature(winner, getAuthUser(req)?.id).catch(() => null);
    const data = users.map((user, index) => {
        const rank = start + index + 1;
        if (weekly) return rankedRow(user, rank, user.week.xp, winner);
        const { xp, xpToNext: needed } = progressOf(user);
        const lifetimeXp = user.lifetimeXp || 0;
        return {
            ...rankedRow(user, rank, lifetimeXp, winner),
            xp,
            xpForNextLevel: Number.isFinite(needed) ? needed : null,
            xpProgress: Number.isFinite(needed) ? Math.min(100, Math.round(xp / needed * 100)) : 100,
            lifetimeXp,
            joinedAt: user.createdAt
        };
    });
    return res.status(200).json({ success: true, board, week, ...(feature && { winner: feature }), count: data.length, nextOffset: more ? start + size : null, data });
}

function sideOf(n, user, xp, ahead) {
    if (!user) return { 'week.n': n, 'week.xp': ahead ? { $gte: xp } : { $gt: 0, $lt: xp } };
    const earlier = ahead ? '$lt' : '$gt';
    const at = user.week.at;
    return {
        ...thisWeek(n),
        $or: [
            { 'week.xp': ahead ? { $gt: xp } : { $lt: xp } },
            { 'week.xp': xp, 'week.at': { [earlier]: at } },
            { 'week.xp': xp, 'week.at': at, _id: { [earlier]: user._id } }
        ]
    };
}

async function handleWeek(req, res) {
    const User = require('../lib/models/User');
    const week = weekInfo(Date.now());
    const data = { week, players: 0, place: null, xp: 0, missing: null, next: null, rows: [] };
    const send = () => res.status(200).json({ success: true, data });
    if (!week.began) return send();
    const winner = await require('../lib/week-winner').current().catch(() => null);

    const auth = getAuthUser(req);
    let user = auth && require('mongoose').isValidObjectId(auth.id)
        ? await User.findById(auth.id).select(`${RANK_FIELDS} week passwordChangedAt`).lean() : null;
    if (user?.passwordChangedAt && signedBefore(extractToken(req.headers.authorization) || extractCookieToken(req.headers.cookie), user.passwordChangedAt)) {
        user = null;
    }
    const value = req.query.xp;
    const guestXp = typeof value === 'string' && /^\d+$/.test(value) && Number(value) <= 20000 ? Number(value) : 0;
    const xp = user ? (user.week?.n === week.n ? user.week.xp : 0) : guestXp;
    const near = (filter, order, limit) => User.find(filter).select(`${RANK_FIELDS} week.xp`).sort(order).limit(limit).lean();
    data.players = await User.countDocuments(thisWeek(week.n));
    if (!(xp > 0)) return send(); // an account can have no points yet

    const ahead = sideOf(week.n, user, xp, true);
    const place = 1 + await User.countDocuments(ahead);
    const last = place === data.players + (user ? 0 : 1);
    const [before, after] = await Promise.all([
        place === 1 ? [] : near(ahead, REVERSE_WEEK, last ? 2 : 1),
        last ? [] : near(sideOf(week.n, user, xp, false), WEEK_ORDER, place === 1 ? 2 : 1)
    ]);
    const rows = [...before.reverse(), user, ...after].map((player, i) => {
        const you = i === before.length;
        return { ...rankedRow(player, place - before.length + i, you ? xp : player.week.xp, winner), you };
    });
    const next = rows[before.length - 1];
    if (next) {
        const { username, profileUrl, profileAnimal, level, prestige, rankedXp } = next;
        data.next = { username, profileUrl, profileAnimal, level, ...(prestige && { prestige }), place: next.place, ...(next.set && { set: next.set }), ...(next.vip && { vip: true, vipNumber: next.vipNumber }), xp: rankedXp };
        data.missing = rankedXp - xp + 1;
    }
    Object.assign(data, { xp, place, rows });
    return send();
}

/**
 * GET /api/community?action=presence
 * Returns how many tabs are online and which signed-in players they belong to.
 * Guests are only counted.
 */
async function handleGetPresence(req, res) {
    const Presence = require('../lib/models/Presence');
    const User = require('../lib/models/User');
    const cutoff = presenceCutoff();

    const older = betweenPings(cutoff);
    const [count, guests, members] = await Promise.all([
        Presence.countDocuments({ lastSeen: { $gte: cutoff } }),
        Presence.countDocuments({ lastSeen: { $gte: cutoff }, userId: null }),
        Presence.find({ lastSeen: { $gte: cutoff }, userId: { $ne: null } })
            .sort({ lastSeen: -1 })
            .limit(100)
            .select('userId page')
            .lean()
    ]);

    members.push(...older.slice(0, 100 - members.length));
    const users = members.length
        ? await User.find({ _id: { $in: members.map((row) => row.userId) } })
            .select(`vip username displayName profileAnimal requiresUsernameChange ${LEVEL_FIELDS} economy.place economy.extreme.sets`)
            .lean()
        : [];
    const usersById = new Map(users.map((user) => [String(user._id), user]));
    const medal = await require('../lib/week-winner').medals();
    const onlineUsers = [];
    for (const row of members) {
        const user = usersById.get(String(row.userId));
        if (!user) continue;
        onlineUsers.push({
            ...medal(user),
            ...require('../lib/player-profile').publicSigns(user),
            username: publicName(user),
            profileUrl: publicProfileUrl(user),
            profileAnimal: user.profileAnimal || null,
            ...levelBadge(user), place: placeOf(user),
            page: publicPage(row.page)
        });
    }

    return res.status(200).json({
        success: true,
        count: count + older.length,
        guests,
        data: onlineUsers
    });
}

/**
 * POST /api/community?action=ping
 * Presence heartbeat from any open page, signed in or not.
 */
async function handlePing(req, res) {
    const mongoose = require('mongoose');
    const Presence = require('../lib/models/Presence');
    const authUser = getAuthUser(req);
    const userId = authUser && mongoose.isValidObjectId(authUser.id) ? String(authUser.id) : null;
    const identity = requestIdentity(req, userId);

    // A tab pings on load and every 45 to 90 seconds while visible. This leaves room
    // for fast browsing and several tabs while capping writes per visitor.
    const budget = await consumeRateLimit({
        scope: 'community-presence-ping',
        identity,
        max: 60,
        windowMs: 5 * 60 * 1000
    });
    if (!budget.allowed) {
        return res.status(200).json({ success: true, tracked: false });
    }

    const { page } = req.body || {};
    const safePage = sanitizeEventData('ping', { page }).page || null;
    // Guests are keyed by a keyed hash of network + browser, never the raw values.
    const key = userId ? `user:${userId}` : `visitor:${pseudonymize(identity)}`;

    const now = Date.now();
    const row = { userId, page: safePage, lastSeen: new Date(now) };
    if (userId) {
        expirePings(now);
        if (lastPing.has(userId) || lastPing.size >= 50000) return res.status(200).json({ success: true, tracked: false });
        lastPing.set(userId, row);
    }

    try {
        await Presence.updateOne(
            { _id: key },
            { $set: row },
            { upsert: true }
        );
    } catch (error) {
        if (lastPing.get(userId) === row) lastPing.delete(userId);
        throw error;
    }

    return res.status(200).json({ success: true, tracked: true });
}

/**
 * GET /api/community?action=stats
 * Returns site-wide statistics
 */
async function handleStats(req, res) {
    const User = require('../lib/models/User');
    const Vote = require('../lib/models/Vote');
    const Comment = require('../lib/models/Comment');
    const ChatMessage = require('../lib/models/ChatMessage');
    const BattleStats = require('../lib/models/BattleStats');
    const SiteStats = require('../lib/models/SiteStats');

    // Get or create site stats document
    let siteStats = await SiteStats.findOne({ key: 'global' });
    if (!siteStats) {
        siteStats = await SiteStats.create({ 
            key: 'global',
            totalVisits: 0,
            totalComparisons: 0,
            totalTournaments: 0
        });
    }

    // Count various stats from existing collections
    const [
        totalUsers,
        totalVotes,
        totalComments,
        totalChatMessages,
        battleStatsAgg,
        onlineNow
    ] = await Promise.all([
        User.countDocuments({}),
        Vote.countDocuments({}),
        Comment.countDocuments({ isHidden: false, targetType: { $ne: 'game' } }),
        ChatMessage.countDocuments({ isDeleted: { $ne: true } }),
        // Sum up all tournament battles (matches)
        BattleStats.aggregate([
            { $group: { _id: null, totalMatches: { $sum: '$tournamentBattles' } } }
        ]).then(r => r[0]?.totalMatches || 0),
        // Tabs (guests and players) that pinged in the presence window
        countOnline()
    ]);

    // Total matches is sum of all tournamentBattles
    const totalMatches = battleStatsAgg;
    return res.status(200).json({
        success: true,
        data: {
            totalUsers,
            totalVotes,
            totalComments: totalComments + totalChatMessages,
            totalMatches,
            totalComparisons: siteStats.totalComparisons || 0,
            totalTournaments: siteStats.totalTournaments || 0,
            totalVisits: siteStats.totalVisits || 0,
            onlineNow
        }
    });
}

/**
 * POST /api/community?action=visit
 * Increment site visit counter once per anonymous browser/network window.
 * Returns the new total visits count
 */
async function handleVisit(req, res) {
    const SiteStats = require('../lib/models/SiteStats');
    const { getTrackingSettings, isIgnoredAccount, reservePage } = require('../lib/tracking-settings');
    let retry;
    try {
        // Accounts the owner left out of tracking do not count as visits.
        const account = getAuthUser(req);
        if (account && isIgnoredAccount(await getTrackingSettings(), { userId: account.id, username: account.username })) {
            return res.status(200).json({ success: true, counted: false });
        }

        const budget = await consumeRateLimit({
            scope: 'community-visit',
            identity: requestIdentity(req),
            max: 1,
            windowMs: 30 * 60 * 1000
        });
        if (!budget.allowed) {
            const current = await SiteStats.findOne({ key: 'global' }).select('totalVisits').lean();
            return res.status(200).json({
                success: true,
                counted: false,
                totalVisits: current?.totalVisits || 0
            });
        }

        retry = reservePage(account?.id, 'visit', req.body?.page);
        if (!retry) return res.status(200).json({ success: true, counted: false });

        // Atomically increment the visit counter
        const result = await SiteStats.findOneAndUpdate(
            { key: 'global' },
            { 
                $inc: { totalVisits: 1 },
                $setOnInsert: { 
                    totalComparisons: 0,
                    totalTournaments: 0
                }
            },
            { 
                upsert: true, 
                returnDocument: 'after',
                setDefaultsOnInsert: true
            }
        );
        
        return res.status(200).json({
            success: true,
            counted: true,
            totalVisits: result.totalVisits || 1
        });
    } catch (error) {
        retry?.();
        console.error('Error incrementing visit count:', error);
        // Return success anyway - visit counting is not critical
        return res.status(200).json({
            success: true,
            totalVisits: null // Indicate we couldn't get the count
        });
    }
}

/**
 * GET /api/community?action=globe
 * Returns all-time cumulative analytics summary + weighted location points.
 */
async function handleGlobe(req, res) {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    const asked = String(req.query.range || 'all').trim().toLowerCase();
    const body = await globeBody('all', buildGlobe, GLOBE_FRESH_MS, globeStore);
    return res.status(200).json(globeFor(body, GLOBE_RANGES.has(asked) ? asked : 'all'));
}

// The answer reads the whole visit log, and the database may move only so many bytes a
// week. So one answer serves every range and is kept twice: in memory, and as one row in
// the database, where a restarted server finds it. A copy younger than GLOBE_FRESH_MS is
// served as it is. An older one is served at once while a new one is built behind it.
const GLOBE_FRESH_MS = 6 * 60 * 60 * 1000;
const GLOBE_RANGES = new Map([['14d', 14], ['30d', 30], ['90d', 90], ['365d', 365], ['all', null]]);
const globeCache = new Map();
const globeStore = {
    async load() {
        const row = await require('../lib/models/SiteSetting').findById('globe').lean();
        const { at, body } = row?.value || {};
        return body?.schemaVersion === PUBLIC_GLOBE_SCHEMA_VERSION && Number.isFinite(at) ? { at, body } : null;
    },
    save: value => require('../lib/models/SiteSetting').updateOne({ _id: 'globe' }, { $set: { value } }, { upsert: true })
};

// Only the chart depends on the range.
function globeFor(body, range, now = Date.now()) {
    const days = GLOBE_RANGES.get(range);
    if (!days) return body;
    const first = new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { ...body, data: { ...body.data, trend: body.data.trend.filter(row => row.day >= first), trendRange: range } };
}

async function globeBody(name, build = buildGlobe, freshMs = GLOBE_FRESH_MS, store = null) {
    const entry = globeCache.get(name) || {};
    globeCache.set(name, entry);
    const refresh = () => {
        // One build at a time, however many visitors ask.
        if (!entry.pending) {
            entry.pending = Promise.resolve()
                .then(() => build(name))
                .then((body) => {
                    entry.body = body;
                    entry.at = Date.now();
                    store?.save({ at: entry.at, body }).catch((error) => console.error('Globe save error:', error && error.message));
                    return body;
                })
                .finally(() => { entry.pending = null; });
        }
        return entry.pending;
    };
    if (!entry.body && store) {
        entry.stored ||= store.load()
            .then((row) => { if (row && !entry.body) Object.assign(entry, row); })
            .catch((error) => console.error('Globe load error:', error && error.message));
        await entry.stored;
    }
    if (!entry.body) return refresh();
    if (Date.now() - entry.at >= freshMs) {
        // A failed rebuild keeps the copy in hand; the next visitor tries again.
        refresh().catch((error) => console.error('Globe refresh error:', error && error.message));
    }
    return entry.body;
}

async function buildGlobe() {
    const SiteActivity = require('../lib/models/SiteActivity');
    const now = Date.now();
    const activityWindow = (days) => ([
        { $match: { occurredAt: { $gte: new Date(now - days * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: null, count: { $sum: 1 } } },
        { $project: { _id: 0, count: 1 } }
    ]);

    // The log is read once for all the sums together and once for the visitors, never side by side.
    const [sums = {}] = await SiteActivity.aggregate([
        { $match: { expiresAt: { $exists: false } } },
        {
            $facet: {
                summary: [
                    {
                        $group: {
                            _id: null,
                            totalEvents: { $sum: 1 },
                            totalVisits: { $sum: { $cond: [IS_LANDING, 1, 0] } },
                            pageViews: { $sum: { $cond: [IS_PAGE_VIEW, 1, 0] } }
                        }
                    },
                    { $project: { _id: 0 } }
                ],
                points: [
                    {
                        $match: {
                            locationKey: { $ne: null },
                            'coordinates.lat': { $ne: null },
                            'coordinates.lng': { $ne: null }
                        }
                    },
                    {
                        $group: {
                            _id: '$locationKey',
                            city: { $first: '$city' },
                            region: { $first: '$region' },
                            country: { $first: '$country' },
                            locationRaw: { $first: '$locationRaw' },
                            lat: { $avg: '$coordinates.lat' },
                            lng: { $avg: '$coordinates.lng' },
                            coordinateSource: { $first: '$coordinates.source' },
                            totalEvents: { $sum: 1 },
                            totalVisits: { $sum: { $cond: [IS_LANDING, 1, 0] } },
                            pageViews: { $sum: { $cond: [IS_PAGE_VIEW, 1, 0] } },
                            lastSeen: { $max: '$occurredAt' }
                        }
                    },
                    {
                        $project: {
                            _id: 0,
                            key: '$_id',
                            city: 1,
                            region: 1,
                            country: 1,
                            locationRaw: 1,
                            coordinateSource: 1,
                            lat: { $round: ['$lat', 5] },
                            lng: { $round: ['$lng', 5] },
                            totalEvents: 1,
                            totalVisits: 1,
                            pageViews: 1,
                            lastSeen: 1
                        }
                    },
                    { $sort: { totalEvents: -1, key: 1 } },
                    { $limit: 1000 }
                ],
                actions: [
                    { $group: { _id: '$eventType', count: { $sum: 1 } } },
                    { $project: { _id: 0, key: '$_id', count: 1 } },
                    { $sort: { count: -1 } }
                ],
                pages: [
                    { $match: { page: { $ne: null } } },
                    { $group: { _id: '$page', count: { $sum: 1 } } },
                    { $project: { _id: 0, key: '$_id', count: 1 } },
                    { $sort: { count: -1, key: 1 } },
                    // Raw paths: animal and matchup pages share one bucket after cleanPageBuckets.
                    { $limit: 2000 }
                ],
                trend: [
                    {
                        $group: {
                            _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } },
                            events: { $sum: 1 },
                            visits: { $sum: { $cond: [IS_LANDING, 1, 0] } },
                            pageViews: { $sum: { $cond: [IS_PAGE_VIEW, 1, 0] } }
                        }
                    },
                    { $sort: { _id: 1 } },
                    { $project: { _id: 0, day: '$_id', events: 1, visits: 1, pageViews: 1 } }
                ],
                last24h: activityWindow(1),
                last7d: activityWindow(7),
                last30d: activityWindow(30)
            }
        }
    ]);
    const { summary: summaryAgg = [], points: pointsAgg = [], actions: actionsAgg = [], pages: pagesAgg = [], trend: trendAgg = [] } = sums;
    const visitors = await readGlobeVisitors(SiteActivity);
    if (summaryAgg[0]) summaryAgg[0].uniqueVisitors = visitors.total;
    pointsAgg.forEach((row) => { row.uniqueVisitors = visitors.locations.get(row.key) || 0; });
    actionsAgg.forEach((row) => { row.cohortSize = visitors.actions.get(row.key) || 0; });
    pagesAgg.forEach((row) => { row.cohortSize = visitors.pages.get(row.key) || 0; });
    trendAgg.forEach((row) => { row.cohortSize = visitors.days.get(row.day) || 0; });
    const last24h = sums.last24h?.[0]?.count || 0;
    const last7d = sums.last7d?.[0]?.count || 0;
    const last30d = sums.last30d?.[0]?.count || 0;

    const cleanedActions = cleanActionBuckets(actionsAgg);
    const cleanedPages = cleanPageBuckets(pagesAgg, 8);
    const publicPoints = pointsAgg
        .filter(isValidPublicPoint)
        .map(toPublicPoint);
    scheduleGeolocationRepair(20);

    return {
        success: true,
        schemaVersion: PUBLIC_GLOBE_SCHEMA_VERSION,
        privacy: {
            minimumLocationCount: PUBLIC_LOCATION_MINIMUM,
            detailLevel: 'anonymous-location-aggregate',
            coordinatePrecision: 'approximate-city'
        },
        data: {
            schemaVersion: PUBLIC_GLOBE_SCHEMA_VERSION,
            summary: summaryAgg[0] || { totalEvents: 0, totalVisits: 0, pageViews: 0, uniqueVisitors: 0 },
            windows: {
                last24h,
                last7d,
                last30d
            },
            points: publicPoints,
            actions: cleanedActions,
            pages: cleanedPages,
            trend: trendAgg,
            trendRange: 'all'
        }
    };
}

/**
 * GET /api/community?action=globe-point&key=<locationKey>
 * Returns cohort-safe aggregate analytics for a single location hotspot.
 */
async function handleGlobePoint(req, res) {
    const SiteActivity = require('../lib/models/SiteActivity');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    const key = typeof req.query.key === 'string' ? req.query.key.trim().slice(0, 320) : '';

    if (!key) {
        return res.status(400).json({ success: false, error: 'Location key is required' });
    }

    const [summaryAgg, pagesAgg, actionsAgg, devicesAgg] = await Promise.all([
        SiteActivity.aggregate([
            { $match: { expiresAt: { $exists: false } } },
            { $match: { locationKey: key } },
            {
                $group: {
                    _id: '$locationKey',
                    city: { $first: '$city' },
                    region: { $first: '$region' },
                    country: { $first: '$country' },
                    locationRaw: { $first: '$locationRaw' },
                    totalEvents: { $sum: 1 },
                    totalVisits: { $sum: { $cond: [IS_LANDING, 1, 0] } },
                    pageViews: { $sum: { $cond: [IS_PAGE_VIEW, 1, 0] } },
                    uniqueVisitors: { $addToSet: '$visitorHash' },
                    firstSeen: { $min: '$occurredAt' },
                    lastSeen: { $max: '$occurredAt' }
                }
            },
            {
                $project: {
                    _id: 0,
                    key: key,
                    city: 1,
                    region: 1,
                    country: 1,
                    locationRaw: 1,
                    totalEvents: 1,
                    totalVisits: 1,
                    pageViews: 1,
                    uniqueVisitors: {
                        $size: {
                            $setDifference: ['$uniqueVisitors', [null, '']]
                        }
                    },
                    firstSeen: 1,
                    lastSeen: 1
                }
            },
        ]),
        SiteActivity.aggregate([
            { $match: { expiresAt: { $exists: false } } },
            { $match: { locationKey: key, page: { $ne: null } } },
            {
                $group: {
                    _id: '$page',
                    count: { $sum: 1 },
                    visitors: { $addToSet: '$visitorHash' }
                }
            },
            {
                $project: {
                    _id: 0,
                    key: '$_id',
                    count: 1,
                    cohortSize: { $size: { $setDifference: ['$visitors', [null, '']] } }
                }
            },
            { $sort: { count: -1 } },
            { $limit: 15 }
        ]),
        SiteActivity.aggregate([
            { $match: { expiresAt: { $exists: false } } },
            { $match: { locationKey: key } },
            {
                $group: {
                    _id: '$eventType',
                    count: { $sum: 1 },
                    visitors: { $addToSet: '$visitorHash' }
                }
            },
            {
                $project: {
                    _id: 0,
                    key: '$_id',
                    count: 1,
                    cohortSize: { $size: { $setDifference: ['$visitors', [null, '']] } }
                }
            },
            { $sort: { count: -1 } }
        ]),
        SiteActivity.aggregate([
            { $match: { expiresAt: { $exists: false } } },
            { $match: { locationKey: key, device: { $ne: null } } },
            {
                $group: {
                    _id: {
                        device: '$device',
                        browser: '$browser',
                        os: '$os'
                    },
                    count: { $sum: 1 },
                    visitors: { $addToSet: '$visitorHash' }
                }
            },
            {
                $project: {
                    _id: 0,
                    device: '$_id.device',
                    browser: '$_id.browser',
                    os: '$_id.os',
                    count: 1,
                    cohortSize: { $size: { $setDifference: ['$visitors', [null, '']] } }
                }
            },
            { $sort: { count: -1 } },
            { $limit: 12 }
        ])
    ]);

    if (!summaryAgg[0]) {
        return res.status(404).json({ success: false, error: 'Location not found' });
    }

    const cleanedActions = cleanActionBuckets(actionsAgg);
    const cleanedPages = cleanPageBuckets(pagesAgg, 15);
    const summary = summaryAgg[0];

    return res.status(200).json({
        success: true,
        schemaVersion: PUBLIC_GLOBE_SCHEMA_VERSION,
        privacy: {
            minimumLocationCount: PUBLIC_LOCATION_MINIMUM,
            detailLevel: 'anonymous-location-aggregate',
            coordinatePrecision: 'approximate-city'
        },
        data: {
            summary: {
                key: summary.key,
                label: buildPublicLocationLabel(summary),
                city: summary.city || null,
                region: summary.region || null,
                country: summary.country || null,
                granularity: getPublicGranularity(summary),
                totalEvents: Number(summary.totalEvents) || 0,
                totalVisits: Number(summary.totalVisits) || 0,
                pageViews: Number(summary.pageViews) || 0,
                uniqueVisitors: Number(summary.uniqueVisitors) || 0,
                firstSeen: toPublicDay(summary.firstSeen),
                lastSeen: toPublicDay(summary.lastSeen)
            },
            pages: cleanedPages,
            actions: cleanedActions,
            devices: devicesAgg
        }
    });
}

module.exports._test = {
    buildPublicLocationLabel,
    cleanActionBuckets,
    cleanPageBuckets,
    getPublicGranularity,
    buildGlobe,
    globeBody,
    globeCache,
    globeFor,
    globeStore,
    isValidPublicPoint,
    toPublicPoint
};
