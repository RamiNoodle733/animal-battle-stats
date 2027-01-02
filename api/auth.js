/**
 * Consolidated Auth API Route
 * Handles: login, signup, me, profile, rewards, and prestige
 * 
 * POST /api/auth?action=login - Authenticate user
 * POST /api/auth?action=signup - Create new user
 * GET /api/auth?action=me - Get current user from token
 * GET /api/auth?action=rewards - Read progression; verified actions award rewards
 * POST /api/auth?action=prestige - Prestige at level 100
 * POST /api/auth?action=flag-rename - Admin-only: require a user to rename
 * GET /api/auth?action=google-start - Begin Google OAuth sign in
 * GET /api/auth?action=google-callback - Complete Google OAuth sign in
 * GET /api/auth?action=link-google - Begin linking Google to the current user
 * POST /api/auth?action=unlink-google - Unlink Google from the current user
 * GET /api/auth?action=roblox-start - Begin Roblox OAuth sign in (PKCE)
 * GET /api/auth?action=roblox-callback - Complete Roblox OAuth sign in or linking
 * GET /api/auth?action=link-roblox - Begin linking Roblox to the current user
 * POST /api/auth?action=unlink-roblox - Unlink Roblox from the current user
 * GET /api/auth?action=roblox-player - The current user's linked Roblox account and in-game progress (&sync=1: read the save now)
 * POST /api/auth?action=roblox-settings - { showPublic }: whether the public profile names the Roblox account
 * GET /api/auth?action=hub - BattlePoints, quests, the daily gift and looks (lib/economy.js)
 * POST /api/auth?action=claim - Claim { what: daily | quest (slot) | chest | pass }
 * POST /api/auth?action=buy - Buy a look with BattlePoints { item }
 * POST /api/auth?action=place - Stand in an open place { slug }
 * POST /api/auth?action=equip - Wear a frame or title { kind, item }
 * POST /api/auth?action=extreme - Save finished Extreme Diff games { games: [{ day, picks }], rounds: [{ round, picks }] } and get paid for them
 * GET/POST /api/auth?action=extreme-review - Read own saved rounds or choose the one free review { key }
 * GET / POST /api/auth?action=record - Lifetime Extreme Diff stats (?username=) or record { rounds: [{ d, r, p }] }
 * GET /api/auth?action=rare-board&day=N&tongue=ja - An account's place after finishing the day
 * POST /api/auth?action=rare - Save finished Rare Spawn games { games: [{ day, typed }] } and get paid for them
 * POST /api/auth?action=mystery - Save finished Mystery Fighter games { games: [{ day, tries }] } and get paid for them
 * POST /api/auth?action=next-guess - Lock in tomorrow’s guess { day, animal }
 * POST /api/auth?action=next-open - Open saved guesses and guest receipts { guesses: [{ day, animal, receipt }] }
 * POST /api/auth?action=bracket - Save finished animal brackets { brackets: [{ id, picks }] }; the first of a day pays
 * POST /api/auth?action=beat - Save finished lists of animals somebody could beat { lists: [{ id, picks }] }; the first of a day pays
 * POST /api/auth?action=beat-count - Count one finished list { id, picks }, a guest's too, and get what everybody said
 * GET /api/auth?action=world - How many finished today's Extreme Diff, and the ten best. POST { day, picks, token }: where you finished, guests too
 * POST /api/auth?action=league - Friends' leagues in Extreme Diff, or with kind: 'rare' in Rare Spawn { key, codes, game, look }: the tables somebody is in, guests too. do: start { title, name, animal }, join { code, name, animal }, leave { code }, out { code, id }
 * GET/POST /api/auth?action=rivals - The players you want to beat and how they did today; { name, on } adds or removes one
 * GET/PUT /api/auth?action=notification-preferences - Manage email notification settings
 * GET /api/auth?action=unsubscribe - Public signed-token email unsubscribe
 */

const { connectToDatabase } = require('../lib/mongodb');
const User = require('../lib/models/User');
const { canonicalProfileAnimal, randomNamedAnimal, randomProfileAnimal } = require('../lib/profile-animals');
const crypto = require('crypto');
const { recordSiteEvent } = require('../lib/site-events');
const sunday = require('../data/sunday-mail.json');
const { needsPassword } = require('../lib/one-tap');
const { NO_EMAIL_DOMAIN, normalizeIdentifier, hasRealEmail, isValidEmail,
    requestAccount, cachedAccount, verifyToken, renewalCandidate, LONG_SESSION_SECONDS, sessionAge, signToken, signedBefore, verifyPurposeToken } = require('../lib/auth');
const accountLink = require('../lib/connect-account');
const { robloxPlayerCard } = require('../lib/roblox-game');
const { OWN_MAX_AGE, PUBLIC_MAX_AGE, publicRoblox, syncPlayer } = require('../lib/roblox-sync');
const { canPick, placeOf } = require('../lib/grounds');
const { RewardError, pickPlace, awardUserReward, buyCard, buyItem, claimBeat, claimBracket, claimChest, claimDaily, claimDailyCard, claimExtreme, claimGames, claimMystery, claimNext, claimRare, claimLion, claimPass, claimQuest, claimStarter, collectionForUser, economyForUser, equipItem, keepNext, showsForUser } = require('../lib/rewards');
const { collectionSummary, normalizeCollection } = require('../lib/collection');
const { keptFor, goldOpen, setMark } = require('../lib/win-sets');
const { ensureProfileCard } = require('../lib/profile-card');
const { economySummary, normalizeEconomy } = require('../lib/economy');
const { checkGames, checkRounds, dayNumber } = require('../lib/extreme');
const { BATCH, countKept, keepPlayed, readRecord, saveRecord } = require('../lib/extreme-rounds');
const { validGuess, signGuess } = require('../lib/next-guess');
const { nextOpponent } = require('../lib/next-opponent.mjs');
const { checkMysteries } = require('../lib/mystery');
const { checkRares } = require('../lib/rare');
const { readGame } = require('../lib/lion');
const { finished } = require('../lib/bracket');
const beat = require('../lib/beat');
const { EXTRA, KEPT_DAYS } = require('../lib/extreme-pay.mjs');
const world = require('../lib/world');
const { giveNumber, playerNumbers } = require('../lib/player-numbers');
const { setCorsHeaders } = require('../lib/cors');
const { enforceRequestSecurity } = require('../lib/request-security');
const { consumeRateLimit, clearRateLimit, clientAddress } = require('../lib/distributed-rate-limit');
const { isMachineName, nameCheck, nameQuery, standInTaken, startingName } = require('../lib/names');
const { hiddenName, isNameHidden, publicName, publicUsername, validatePublicName } = require('../lib/moderation');
const { AdminError, ensureOwnerRole, flagBrokenName, isMuted, isOwnerAccount, listUsers, playerDetails, sendPlayerUpdate, runAction, summary: adminSummary } = require('../lib/admin');
const { ownerInbox, openPacket, receiverInbox } = require('../lib/owner-inbox');
const { EPISODE_BY_ID, FOLLOW_PLATFORMS, minWatchSeconds } = require('../lib/shows');
const { needsPublicName, publicLooks, showcase } = require('../lib/player-profile');
const { RivalError, betweenUs, listRivals, setRival } = require('../lib/rivals');
const leagues = require('../lib/leagues');
const { contactIn, nameWarning } = require('../astro/src/lib/contact.mjs');
const vip = require('../lib/vip');
const access = require('../lib/round-access');
const { deleteAccount } = require('../lib/account-deletion');
const {
    emailConfigured,
    normalizeNotificationPreferences,
    sendEmail,
    addressTag, verifyUnsubscribeToken
} = require('../lib/email');
const { 
    progressOf, totalXpForLevel,
    processPrestige,
    buildProgressionPayload 
} = require('../lib/xpSystem');

const PASSWORD_MIN_LENGTH = 8;
const AUTH_COOKIE_NAME = 'abs_auth_token';
const TOKEN_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const TOKEN_RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
const VERIFICATION_TOKEN_HOURS = 24;
const RESET_TOKEN_MINUTES = 60;
const LOGIN_LIMIT = { windowMs: 15 * 60 * 1000, ipMax: 30, identifierMax: 6 };
const SIGNUP_LIMIT = { windowMs: 60 * 60 * 1000, ipMax: 10, identifierMax: 5 };
const GENERIC_AUTH_ERROR = 'Unable to complete this request. Please check your details and try again later.';
const INVALID_LOGIN_ERROR = 'That name, email or password is wrong. If you use Google sign-in, Roblox sign-in or GitHub sign-in, continue with that button.';
const GOOGLE_PROVIDER = 'google';
const GOOGLE_OAUTH_SCOPES = ['openid'];
const GOOGLE_STATE_COOKIE = 'abs_google_oauth_state';
const GOOGLE_STATE_MAX_AGE_SECONDS = 10 * 60;
const ROBLOX_PROVIDER = 'roblox';
const ROBLOX_OAUTH_SCOPES = ['openid', 'profile'];
const ROBLOX_STATE_COOKIE = 'abs_roblox_oauth';
const ROBLOX_STATE_MAX_AGE_SECONDS = 10 * 60;
const ROBLOX_OAUTH_BASE = 'https://apis.roblox.com/oauth/v1';

function placeholder(kind) {
    return `${kind}-${crypto.randomBytes(12).toString('hex')}@${NO_EMAIL_DOMAIN}`;
}

function authAttemptPolicies(kind, req, identifier, config) {
    return [
        { scope: `${kind}-attempt-ip`, identity: clientAddress(req), max: config.ipMax, windowMs: config.windowMs },
        { scope: `${kind}-attempt-id`, identity: normalizeIdentifier(identifier) || 'unknown', max: config.identifierMax, windowMs: config.windowMs }
    ];
}

async function consumeAuthAttempt(kind, req, identifier, config) {
    const results = await Promise.all(authAttemptPolicies(kind, req, identifier, config).map(consumeRateLimit));
    return results.every((result) => result.allowed);
}

async function clearAuthAttempt(kind, req, identifier, config) {
    const [, identifierPolicy] = authAttemptPolicies(kind, req, identifier, config);
    await clearRateLimit(identifierPolicy);
}

function validatePasswordPolicy(password) {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
        return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
    }
    return null;
}

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

function createOneTimeToken() {
    const token = crypto.randomBytes(32).toString('hex');
    return { token, tokenHash: hashToken(token) };
}

function getBaseUrl(req) {
    // Production links (emails, OAuth redirects) must use the site's own domain:
    // VERCEL_URL is the per-deployment *.vercel.app address, which can sit
    // behind Vercel's login wall and does not share the site's auth cookie.
    const production = process.env.VERCEL_ENV === 'production'
        ? (process.env.VERCEL_PROJECT_PRODUCTION_URL || 'animalbattlestats.com')
        : null;
    const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || production || process.env.VERCEL_URL;
    if (configured) {
        return configured.startsWith('http') ? configured.replace(/\/$/, '') : `https://${configured.replace(/\/$/, '')}`;
    }
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    return `${protocol}://${req.headers.host}`;
}

async function sendVerificationEmail(req, user, token) {
    const url = `${getBaseUrl(req)}/api/auth?action=verify-email&token=${encodeURIComponent(token)}`;
    await sendEmail({
        to: user.email,
        subject: 'Verify your Animal Battle Stats email',
        text: `Verify your email by opening this link: ${url}`,
        html: `<p>Welcome to Animal Battle Stats.</p><p><a href="${url}">Verify your email</a></p>`
    });
}

async function sendPasswordResetEmail(req, user, token) {
    const url = `${getBaseUrl(req)}/reset-password?token=${encodeURIComponent(token)}`;
    await sendEmail({
        to: user.email,
        subject: 'Reset your Animal Battle Stats password',
        text: `Reset your password by opening this link: ${url}. This link expires in ${RESET_TOKEN_MINUTES} minutes.`,
        html: `<p>Reset your Animal Battle Stats password.</p><p><a href="${url}">Reset password</a></p>`
    });
}

const { safeReturnPath: getSafeReturnPath } = require('../lib/auth-return');

function buildRedirectUrl(req, path, params = {}) {
    const url = new URL(path, getBaseUrl(req));
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            url.searchParams.set(key, String(value));
        }
    });
    return url.toString();
}

function redirectTo(res, location) {
    res.statusCode = 302;
    res.setHeader('Location', location);
    return res.end();
}

function parseCookies(req) {
    return String(req.headers.cookie || '').split(';').reduce((cookies, pair) => {
        const index = pair.indexOf('=');
        if (index > -1) {
            // Another cookie of this site may hold anything, so one that can't be read is left out.
            try { cookies[pair.slice(0, index).trim()] = decodeURIComponent(pair.slice(index + 1).trim()); } catch { /* not ours */ }
        }
        return cookies;
    }, {});
}

function getRequestToken(req) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        return authHeader.split(' ')[1];
    }
    return parseCookies(req)[AUTH_COOKIE_NAME] || null;
}

function appendSetCookie(res, cookie) {
    const existing = res.getHeader('Set-Cookie');
    if (!existing) {
        res.setHeader('Set-Cookie', cookie);
    } else if (Array.isArray(existing)) {
        res.setHeader('Set-Cookie', [...existing, cookie]);
    } else {
        res.setHeader('Set-Cookie', [existing, cookie]);
    }
}

function longSession(user) {
    return user && user.role !== 'admin' && !hasRealEmail(user);
}

function setAuthCookie(res, token, user) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Max-Age=${longSession(user) ? LONG_SESSION_SECONDS : TOKEN_MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function clearAuthCookie(res) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${AUTH_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function setGoogleStateCookie(res, state) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${GOOGLE_STATE_COOKIE}=${encodeURIComponent(state)}; Max-Age=${GOOGLE_STATE_MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function clearGoogleStateCookie(res) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${GOOGLE_STATE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function signSessionToken(user, connect) {
    return signToken(
        { userId: user._id, username: user.username, signedAt: Date.now(), ...(connect && { connect }) },
        { expiresIn: '7d' }
    );
}

function robloxAccountPayload(user) {
    const account = user?.roblox;
    if (!account?.userId) return null;
    return {
        userId: account.userId,
        username: account.username || null,
        displayName: account.displayName || account.username || null,
        profileUrl: `https://www.roblox.com/users/${account.userId}/profile`,
        linkedAt: account.linkedAt || null,
        showPublic: Boolean(account.showPublic)
    };
}

function buildUserPayload(user, kept) {
    const authProviders = (user.authProviders || []).map((provider) => ({
        provider: provider.provider,
        email: hasRealEmail(provider) ? provider.email : null,
        linkedAt: provider.linkedAt
    }));
    const roblox = robloxAccountPayload(user);

    return {
        id: user._id,
        username: publicUsername(user),
        hasStandIn: isMachineName(user.username),
        ...vip.sign(user), ...setMark(user, kept), allowance: access.state(user),
        email: hasRealEmail(user) ? user.email : null,
        hasEmail: hasRealEmail(user),
        ...(needsPassword(user) && { needsPassword: true }),
        // Only where the password was loaded (the account's own profile): never the hash, just whether there is one.
        ...(typeof user.isSelected === 'function' && user.isSelected('password') ? { hasPassword: Boolean(user.password) } : {}),
        emailVerified: Boolean(user.emailVerified),
        ...(sunday.on && { sundayMail: true, sundayOffer: canOfferSunday(user) }),
        emailNotifications: normalizeNotificationPreferences(user.emailNotifications || {}),
        authProviders,
        needsPublicName: needsPublicName(user),
        googleLinked: authProviders.some((provider) => provider.provider === GOOGLE_PROVIDER),
        githubLinked: authProviders.some((provider) => provider.provider === 'github'),
        robloxLinked: Boolean(roblox),
        roblox,
        coins: user.battlePoints || 0,
        economy: { ...economySummary(normalizeEconomy(user.economy)), place: placeOf(user, kept), pickedPlace: canPick(user, user.economy?.place, kept),
            ...(goldOpen(user, kept) && { gold: true }) },
        ownedProfileAnimals: Object.keys(normalizeCollection(user.economy, kept).cards),
        displayName: publicName(user),
        avatar: user.avatar,
        role: user.role,
        owner: user.role === 'admin' && isOwnerAccount(user),
        requiresUsernameChange: Boolean(user.requiresUsernameChange),
        moderationReason: user.requiresUsernameChange ? user.moderationReason || null : null,
        mutedUntil: isMuted(user) ? user.mutedUntil : null,
        ...buildProgressionPayload(user),
        profileAnimal: user.profileAnimal || null,
        createdAt: user.createdAt,
        lastLogin: user.lastLogin
    };
}


module.exports = async function handler(req, res) {
    if (req.query?.action === 'owner-inbox' || req.query?.action === 'admin') {
        res.setHeader('Cache-Control', 'private, no-store');
    }
    if (req.query?.action === 'extreme-review') res.setHeader('Cache-Control', 'private, no-store');
    if (req.query?.action === 'google-tap') return res.status(410).end();
    setCorsHeaders(req, res, {
        methods: 'GET, POST, PUT, OPTIONS',
        headers: 'Content-Type, Authorization',
        credentials: true
    });

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const settings = req.query?.action === 'vip' && vip.vipSettings();
    const publicMutationActions = new Set([
        'dare',
        'login', 'signup', 'verify-email', 'forgot-password', 'reset-password', 'unsubscribe', 'world', 'league', 'own-round', 'beat-count', 'next-guess', 'report', 'unreport'
    ]);
    if (!enforceRequestSecurity(req, res, {
        maxBodyBytes: 32 * 1024,
        allowUnauthenticated: publicMutationActions.has(req.query?.action) || (Boolean(settings) && !req.query.take && !req.query.calendar),
        // A guest who finished today's fights is only counted from our own pages.
        requireAllowedOrigin: ['dare', 'world', 'league', 'own-round', 'beat-count', 'next-guess'].includes(req.query?.action)
            || (req.query?.action === 'admin' && req.body?.op === 'codex')
    })) return;

    const action = req.query.action;
    if (action === 'dare' && (!require('../lib/allowance.mjs').DARE || !vip.vipSettings()))
        return res.status(400).json({ success: false, error: 'Invalid action' });
    if (action === 'vip' && !settings) return res.status(400).json({ success: false, error: 'Invalid action' });
    if (action === 'extreme-review' && !vip.vipSettings()) return res.status(400).json({ success: false, error: 'Invalid action' });

    // Only public choices. A sign-in can still use the original name.
    const body = req.body || {};
    const names = action === 'name' ? [req.query.name] :
        action === 'signup' ? [body.username] :
        (action === 'profile' || (action === 'admin' && body.op === 'rename')) && ['POST', 'PUT'].includes(req.method) ? [body.username, body.displayName] :
        action === 'league' || action === 'own-round' ? [body.title, body.name] : [];
    if (names.some(value => contactIn(value, { name: true }))) {
        return res.status(400).json({ success: false, free: false, ideas: [], why: 'name', error: nameWarning });
    }

    // Which sign-in providers are set up, so the login page only offers working ones,
    // and whether email goes out (password resets and verification links).
    if (action === 'providers') {
        if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
        // They send people back through Cloudflare. While it lets nobody through they aren't offered (server/standalone.js, server/tally-relay.js).
        const back = !req.abs_closed;
        // This offer has no sales tier. Only its display price travels with the sign-up choices.
        const month = back && vip.vipSettings()?.offers.month.price;
        res.setHeader('Cache-Control', 'abs_closed' in req ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=3600');
        const google = getGoogleConfig(req);
        return res.status(200).json({ success: true, data: { google: back && Boolean(google), roblox: back && Boolean(getRobloxConfig(req)), github: back && Boolean(getGithubConfig(req)), email: emailConfigured(), ...(sunday.on && { sundayMail: true }),
            ...(month && { vipMonth: month }), ...(!back && { closed: true }) } });
    }

    try {
        if (action === 'rare-board') {
            res.setHeader('Cache-Control', 'private, no-store');
            if (req.method !== 'GET') return res.status(405).json({ success: false });
            const user = getAuthenticatedUserFromRequest(req);
            if (!user) return res.status(401).json({ success: false });
            const { day, tongue } = req.query;
            const board = require('../lib/rare-board');
            const now = Date.now();
            if (typeof day !== 'string' || !/^\d+$/.test(day) || !board.eligible(Number(day), tongue, now)) {
                return res.status(400).json({ success: false });
            }
            await connectToDatabase();
            const data = await board.read(user.id, Number(day), tongue, now, await cachedAccount(req, user.id));
            return res.status(200).json({ success: true, data });
        }
        if (action === 'owner-inbox') {
            if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
            const packet = openPacket(req);
            if (!packet) return res.status(401).json({ success: false, error: 'Receiver signature required' });
            await connectToDatabase();
            try {
                return res.status(200).json({ success: true, data: await receiverInbox(packet) });
            } catch (error) {
                if (error instanceof AdminError) return res.status(error.status).json({ success: false, error: error.message });
                throw error;
            }
        }
        if (action === 'me') {
            if (req.method !== 'GET') {
                return res.status(405).json({ success: false, error: 'Method not allowed' });
            }
            return await handleMe(req, res);
        }

        await connectToDatabase();

        if (['signup', 'add-email', 'google-callback', 'github-callback', 'roblox-callback'].includes(action)
            || (action === 'profile' && ['PUT', 'POST'].includes(req.method))) {
            await require('../lib/indexes').waitForIndexes(User);
        }

        switch (action) {
            case 'report':
            case 'unreport':
            case 'reported':
            case 'review':
            case 'week-pick':
            case 'news': {
                res.setHeader('Cache-Control', 'private, no-store');
                const token = getRequestToken(req);
                const decoded = token && verifyToken(token);
                const actor = decoded && await requestAccount(req, decoded.id);
                if ((!['report', 'unreport'].includes(action) && !actor) || (token && (!actor || (actor.passwordChangedAt && signedBefore(token, actor.passwordChangedAt))))) {
                    return res.status(401).json({ success: false, error: 'Log in again.' });
                }
                if (action === 'week-pick') {
                    if (req.method !== 'POST') return res.status(405).json({ success: false });
                    const winner = require('../lib/week-winner');
                    const row = await winner.pick(actor, req.body?.week, req.body?.animal);
                    if (!row) return res.status(400).json({ success: false, error: 'That pick is unavailable. Reload to see the current pick.' });
                    return res.status(200).json({ success: true, data: await winner.feature(row, actor._id) });
                }
                if (action !== 'news') return await require('../lib/reports').handle(req, res, actor);
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return res.status(200).json({ success: true, data: await require('../lib/news').openNews(actor) });
            }
            case 'assign-profile-animals': {
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                const actor = getAuthenticatedUserFromRequest(req);
                const owner = actor && await requestAccount(req, actor.id, () => User.findById(actor.id).select('role'));
                if (owner?.role !== 'admin') return res.status(403).json({ success: false, error: 'Admin access required' });
                const users = await User.find({ profileAnimal: null }).select('_id').limit(500).lean();
                const result = users.length ? await User.bulkWrite(users.map((user) => ({ updateOne: {
                    // Preserve a choice made concurrently with this backfill.
                    filter: { _id: user._id, profileAnimal: null }, update: { $set: { profileAnimal: randomProfileAnimal() } }
                } }))) : { modifiedCount: 0 };
                const remaining = await User.countDocuments({ profileAnimal: null });
                return res.status(200).json({ success: true, data: { assigned: result.modifiedCount, remaining } });
            }
            case 'github-start':
            case 'link-github':
                if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return handleGithubStart(req, res, action === 'link-github' ? 'link' : 'login');
            case 'github-callback':
                if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleGithubCallback(req, res);
            case 'unlink-github':
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleUnlinkGithub(req, res);
            case 'password':
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handlePassword(req, res);
            case 'login':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleLogin(req, res);
            
            case 'allow-email': {
                if (req.method !== 'POST') return res.status(405).end();
                const actor = getAuthenticatedRequestUser(req);
                if (!actor || req.body?.emailAllowed !== true) return res.status(403).end();
                const user = await requestAccount(req, actor.id);
                if (!user || (user.passwordChangedAt && signedBefore(getRequestToken(req), user.passwordChangedAt))) return res.status(401).end();
                await User.updateOne({ _id: user._id }, { $set: { emailAllowed: true } });
                return res.status(200).json({ success: true });
            }
            case 'remove-email': {
                if (req.method !== 'POST') return res.status(405).end();
                const actor = getAuthenticatedRequestUser(req);
                const current = actor && await requestAccount(req, actor.id);
                if (!current || !hasRealEmail(current) || (current.passwordChangedAt && signedBefore(getRequestToken(req), current.passwordChangedAt))) {
                    return res.status(403).json({ success: false });
                }
                const email = placeholder('name');
                const saved = await User.updateOne({ _id: current._id, email: current.email }, {
                    $set: { email, emailVerified: false, 'emailNotifications.enabled': false },
                    $unset: { ...oldEmailFields(current), emailVerificationTokenHash: 1, emailVerificationExpiresAt: 1 }
                });
                if (saved.modifiedCount) setAuthCookie(res, signSessionToken(current), { email, role: current.role });
                return res.status(saved.modifiedCount ? 200 : 409).json({ success: Boolean(saved.modifiedCount) });
            }
            case 'add-email':
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleAddEmail(req, res);

            case 'name': {
                res.setHeader('Cache-Control', 'private, no-store');
                if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
                const budget = await consumeRateLimit({ scope: 'name', identity: clientAddress(req), max: 60, windowMs: 60000 });
                if (!budget.allowed) return res.status(429).json({ free: false, ideas: [], error: 'Too many checks. Try again in a minute.' });
                const actor = getAuthenticatedUserFromRequest(req);
                const user = actor && await requestAccount(req, actor.id, () => User.findById(actor.id).select('username profileAnimal').lean());
                const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 21) : '';
                return res.status(200).json(await nameCheck(User, name, user));
            }
            case 'signup':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleSignup(req, res);
            
            case 'google-start':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGoogleStart(req, res, 'login');

            case 'google-callback':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGoogleCallback(req, res);

            case 'link-google':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGoogleStart(req, res, 'link');

            case 'unlink-google':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleUnlinkGoogle(req, res);

            case 'roblox-start':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return handleRobloxStart(req, res, 'login');

            case 'link-roblox':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return handleRobloxStart(req, res, 'link');

            case 'roblox-callback':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleRobloxCallback(req, res);

            case 'unlink-roblox':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleUnlinkRoblox(req, res);

            case 'roblox-player':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleRobloxPlayer(req, res);

            case 'roblox-settings':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleRobloxSettings(req, res);

            case 'hub':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleHub(req, res);

            case 'claim':
            case 'buy':
            case 'place':
            case 'equip':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleEconomyAction(req, res, action);

            case 'record':
            case 'game-record':
                return await handleRecord(req, res, action === 'game-record');

            case 'record-check':
                return await handleRecordCheck(req, res);

            case 'daily-games':
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleDailyGames(req, res);

            case 'vip':
                return await require('../lib/vip-api').handleVip(req, res, getAuthenticatedUserFromRequest(req), settings);
            case 'dare':
                return await require('../lib/dare').handleDare(req, res, getAuthenticatedUserFromRequest(req)?.id);
            case 'allowance': {
                const actor = getAuthenticatedUserFromRequest(req);
                if (!actor) return res.status(401).json({ success: false });
                res.setHeader('Cache-Control', 'private, no-store');
                if (req.method === 'GET') {
                    const user = await requestAccount(req, actor.id);
                    if (!user) return res.status(401).json({ success: false });
                    const data = access.state(user);
                    if (data.used && user.starts.animals) data.animals = user.starts.animals;
                    return res.status(200).json({ success: true, data });
                }
                if (req.method !== 'POST' || typeof req.body?.round !== 'string' || !/^(extra|theme|ton)-\d{1,5}-[a-f0-9]{24}$/.test(req.body.round)
                    || !Number.isSafeInteger(req.body.day) || typeof req.body.first !== 'string' || !/^[a-z0-9_-]{1,100}$/.test(req.body.first))
                    return res.status(400).json({ success: false });
                const data = await access.spend(actor.id, req.body.round, req.body.day, req.body.first, req.body.animal);
                return res.status(data ? 200 : 401).json({ success: Boolean(data), data });
            }
            case 'ton':
            case 'ton-extra': {
                res.setHeader('Cache-Control', 'private, no-store');
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                const actor = getAuthenticatedUserFromRequest(req);
                if (!actor) return res.status(401).json({ success: false, error: 'Log in to save your run.' });
                try {
                    const data = await require('../lib/rewards').ton(actor.id, action, req.body);
                    return res.status(200).json({ success: true, data });
                } catch (error) {
                    if (error instanceof RewardError) return res.status(error.status).json({ success: false, error: error.message });
                    throw error;
                }
            }

            case 'extreme-review':
                return await require('../lib/extreme-review').handleReview(req, res, getRequestToken(req));
            case 'extreme':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleExtreme(req, res);

            case 'next-guess':
            case 'next-open':
                if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
                return await handleNext(req, res, action);

            case 'mystery':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleMystery(req, res);

            case 'rare':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleRare(req, res);

            case 'lion':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleLion(req, res);

            case 'bracket':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleBracket(req, res);

            case 'beat':
            case 'beat-count':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await (action === 'beat' ? handleBeat : handleBeatCount)(req, res);

            case 'world':
                if (req.method !== 'GET' && req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleWorld(req, res);

            case 'own-round':
            case 'league':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleLeague(req, res, action === 'own-round' ? require('../lib/own-round') : leagues);

            case 'rivals':
                if (req.method !== 'GET' && req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleRivals(req, res);

            case 'verify-email':
                if (req.method !== 'GET' && req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleVerifyEmail(req, res);

            case 'forgot-password':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleForgotPassword(req, res);

            case 'reset-password':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleResetPassword(req, res);

            case 'delete-account':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleDeleteAccount(req, res);

            case 'logout':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                clearAuthCookie(res);
                return res.status(200).json({ success: true, message: 'Logged out' });

            case 'profile':
                if (req.method === 'GET') {
                    return await handleGetProfile(req, res);
                } else if (req.method === 'PUT' || req.method === 'POST') {
                    return await handleUpdateProfile(req, res);
                }
                return res.status(405).json({ success: false, error: 'Method not allowed' });

            case 'notification-preferences':
                if (req.method === 'GET') {
                    return await handleGetNotificationPreferences(req, res);
                } else if (req.method === 'PUT') {
                    return await handleUpdateNotificationPreferences(req, res);
                }
                return res.status(405).json({ success: false, error: 'Method not allowed' });

            case 'unsubscribe':
                if (req.method !== 'GET' && req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleUnsubscribe(req, res);
            
            case 'rewards':
                return await handleRewards(req, res);
            
            case 'prestige':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handlePrestige(req, res);

            case 'flag-rename':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleFlagRename(req, res);

            case 'admin':
                if (req.method !== 'GET' && req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleAdmin(req, res);

            case 'shows':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleShows(req, res);

            case 'watch-start':
            case 'watch':
            case 'follow':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleShowReward(req, res, action);
            
            case 'user':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleGetPublicProfile(req, res);

            // The card collection (lib/collection.js): read yours or anyone's, and collect.
            case 'collection':
                if (req.method !== 'GET') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleCollection(req, res);
            case 'collect':
                if (req.method !== 'POST') {
                    return res.status(405).json({ success: false, error: 'Method not allowed' });
                }
                return await handleCollect(req, res);
            
            default:
                return res.status(400).json({ success: false, error: 'Invalid action' });
        }
    } catch (error) {
        console.error('Auth error:', error?.code || error?.name);
        res.status(500).json({ success: false, error: 'Server error. Please try again.' });
    }
};


function getGoogleConfig(req) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${getBaseUrl(req)}/api/auth?action=google-callback`;

    if (!clientId || !clientSecret) {
        return null;
    }

    return { clientId, clientSecret, redirectUri };
}

function encodeGoogleState(payload) {
    return signToken({ ...payload, purpose: 'google-oauth' }, { expiresIn: GOOGLE_STATE_MAX_AGE_SECONDS });
}

function decodeGoogleState(value) {
    return verifyPurposeToken(String(value || ''), 'google-oauth');
}

function getAuthenticatedUserFromRequest(req) {
    const token = getRequestToken(req);
    if (!token) return null;
    return verifyToken(token);
}

function findLinkedProvider(user, provider = GOOGLE_PROVIDER) {
    return (user.authProviders || []).find((authProvider) => authProvider.provider === provider);
}

function addOrUpdateGoogleProvider(user, googleProfile) {
    if (!user.authProviders) user.authProviders = [];

    const linkedProvider = findLinkedProvider(user);
    if (linkedProvider) {
        linkedProvider.providerUserId = googleProfile.sub;
        linkedProvider.linkedAt = linkedProvider.linkedAt || new Date();
        return;
    }

    user.authProviders.push({
        provider: GOOGLE_PROVIDER,
        providerUserId: googleProfile.sub,
        linkedAt: new Date()
    });
}

// Never the name from Google, GitHub or Roblox: nobody sees that before its owner has tapped it in the name box.
async function firstIdentity() {
    const profileAnimal = randomNamedAnimal();
    const username = await startingName(User, profileAnimal);
    return { profileAnimal, username, displayName: username, publicNameChosen: false };
}

async function fetchGoogleProfile(req, code) {
    const googleConfig = getGoogleConfig(req);
    if (!googleConfig) {
        throw new Error('Google OAuth is not configured.');
    }

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            code,
            client_id: googleConfig.clientId,
            client_secret: googleConfig.clientSecret,
            redirect_uri: googleConfig.redirectUri,
            grant_type: 'authorization_code'
        })
    });

    if (!tokenResponse.ok) {
        throw new Error('Google token exchange failed.');
    }

    const tokenPayload = await tokenResponse.json();
    const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    });

    if (!profileResponse.ok) {
        throw new Error('Google profile fetch failed.');
    }

    const profile = await profileResponse.json();
    if (typeof profile.sub !== 'string' || !profile.sub) throw new Error('Missing Google id');
    return { sub: profile.sub };
}

async function handleGoogleStart(req, res, mode = 'login') {
    const googleConfig = getGoogleConfig(req);
    const returnTo = getSafeReturnPath(req.query.returnTo || req.headers.referer);

    if (!googleConfig) {
        return redirectTo(res, buildRedirectUrl(req, mode === 'link' ? '/profile' : '/login', {
            google_error: 'not_configured',
            message: 'Google sign-in is not configured yet.',
            tab: mode === 'link' ? 'account' : undefined,
            returnTo: mode === 'link' ? '/profile?tab=account' : returnTo
        }));
    }

    const authUser = getAuthenticatedUserFromRequest(req);
    if (mode === 'link' && !authUser) {
        return redirectTo(res, buildRedirectUrl(req, '/login', {
            google_error: 'login_required',
            message: 'Log in before linking a Google account.',
            returnTo: '/profile'
        }));
    }

    const nonce = crypto.randomBytes(24).toString('hex');
    const state = encodeGoogleState({
        nonce,
        mode,
        returnTo: mode === 'link' ? '/profile?tab=account' : returnTo,
        userId: mode === 'link' ? authUser.id : null,
        connect: mode === 'link' && req.query.connect === '1',
        createdAt: Date.now()
    });
    setGoogleStateCookie(res, nonce);

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', googleConfig.clientId);
    authUrl.searchParams.set('redirect_uri', googleConfig.redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', GOOGLE_OAUTH_SCOPES.join(' '));
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('prompt', 'select_account');

    return redirectTo(res, authUrl.toString());
}

function googleErrorAddress(req, state, code, message) {
    const destination = state?.mode === 'link' ? '/profile' : '/login';
    return buildRedirectUrl(req, destination, {
        google_error: code,
        message,
        tab: state?.mode === 'link' ? 'account' : undefined,
        returnTo: getSafeReturnPath(state?.returnTo)
    });
}

async function handleGoogleCallback(req, res) {
    const state = decodeGoogleState(req.query.state);
    const expectedNonce = parseCookies(req)[GOOGLE_STATE_COOKIE];
    clearGoogleStateCookie(res);

    if (req.query.error) {
        return redirectTo(res, googleErrorAddress(req, state, 'cancelled', 'Google sign-in was cancelled.'));
    }

    if (!state || !expectedNonce || state.nonce !== expectedNonce || Date.now() - Number(state.createdAt || 0) > GOOGLE_STATE_MAX_AGE_SECONDS * 1000) {
        return redirectTo(res, googleErrorAddress(req, state, 'invalid_state', 'Google sign-in expired. Please try again.'));
    }

    try {
        return redirectTo(res, await useGoogleProfile(req, res, state, await fetchGoogleProfile(req, String(req.query.code || ''))));
    } catch (error) {
        console.error('Google OAuth callback error:', error?.code || error?.name);
        return redirectTo(res, googleErrorAddress(req, state, 'oauth_failed', 'Google sign-in failed. Please try again.'));
    }
}

// Signs the Google account in, makes an account for it or links it to the one that is open, and says which page comes next.
async function useGoogleProfile(req, res, state, googleProfile) {
    const alreadyLinkedUser = await User.findOne({
        authProviders: {
            $elemMatch: {
                provider: GOOGLE_PROVIDER,
                providerUserId: googleProfile.sub
            }
        }
    });

    if (state.mode === 'link') {
        const authUser = getAuthenticatedUserFromRequest(req);
        if (!authUser || String(authUser.id) !== String(state.userId)) {
            return googleErrorAddress(req, state, 'login_required', 'Log in before linking a Google account.');
        }

        if (state.connect) {
            if (await accountLink.connect(authUser, 'google', googleProfile.sub, user => addOrUpdateGoogleProvider(user, googleProfile))) {
                return buildRedirectUrl(req, state.returnTo, { google_linked: '1' });
            }
            return googleErrorAddress(req, state, 'already_linked', 'That Google account is already linked to another Animal Battle Stats account.');
        }
        const currentUser = await User.findById(state.userId);
        if (!currentUser) {
            return googleErrorAddress(req, state, 'login_required', 'Log in before linking a Google account.');
        }

        if (alreadyLinkedUser && String(alreadyLinkedUser._id) !== String(currentUser._id)) {
            return googleErrorAddress(req, state, 'already_linked', 'That Google account is already linked to another Animal Battle Stats account.');
        }

        const previous = findLinkedProvider(currentUser, GOOGLE_PROVIDER);
        if (previous && previous.providerUserId !== googleProfile.sub) return googleErrorAddress(req, state, 'already_linked', 'Disconnect your existing Google account first.');
        addOrUpdateGoogleProvider(currentUser, googleProfile);
        await currentUser.save();

        const token = signSessionToken(currentUser);
        setAuthCookie(res, token, currentUser);
        return buildRedirectUrl(req, state.returnTo || '/profile', { google_linked: '1' });
    }

    if (alreadyLinkedUser) {
        alreadyLinkedUser.lastLogin = new Date();
        await alreadyLinkedUser.save();
        const token = signSessionToken(alreadyLinkedUser);
        setAuthCookie(res, token, alreadyLinkedUser);
        await recordSiteEvent('login', { username: alreadyLinkedUser.username }, req, alreadyLinkedUser._id);
        return buildRedirectUrl(req, getSafeReturnPath(state.returnTo), { auth_event: 'login', auth_method: 'google' });
    }

    const user = new User({
        ...await firstIdentity(),
        email: placeholder('google'),
        authProviders: [{
            provider: GOOGLE_PROVIDER,
            providerUserId: googleProfile.sub,
            linkedAt: new Date()
        }]
    });

    await user.save();
    const token = signSessionToken(user);
    setAuthCookie(res, token, user);
    await recordSiteEvent('signup', { username: user.username }, req, user._id);
    return buildRedirectUrl(req, getSafeReturnPath(state.returnTo), { auth_event: 'sign_up', auth_method: 'google' });
}

// Deleting your own account (profile → Account → Delete account). It asks for the password, or,
// for an account that signs in only with Google or Roblox, the username typed out. The owner's
// account can't be deleted this way. lib/account-deletion.js says what goes.
async function handleDeleteAccount(req, res) {
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const budget = await consumeRateLimit({ scope: 'delete-account', identity: String(authUser.id), max: 6, windowMs: 60 * 60 * 1000 });
    if (!budget.allowed) {
        return res.status(429).json({ success: false, error: 'Too many attempts. Try again in an hour.' });
    }

    const user = await User.findById(authUser.id).select('+password');
    if (!user) {
        clearAuthCookie(res);
        return res.status(404).json({ success: false, error: 'Account not found' });
    }
    if (isOwnerAccount(user)) {
        return res.status(403).json({ success: false, error: "The site owner's account can't be deleted here." });
    }

    if (user.password) {
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        if (!password || !(await user.comparePassword(password))) {
            return res.status(400).json({ success: false, error: 'That password is not right.' });
        }
    } else {
        const typed = String(req.body?.confirm || '').trim().toLowerCase();
        if (typed !== String(publicUsername(user)).toLowerCase()) {
            return res.status(400).json({ success: false, error: 'Type your username to confirm.' });
        }
    }

    const copy = req.body?.copy === true;
    await deleteAccount(user._id, { copy });
    clearAuthCookie(res);
    return res.status(200).json({ success: true, message: copy ? 'Account deleted. A private copy stays for 30 days.' : 'Your account and its data are deleted.' });
}

async function handleUnlinkGoogle(req, res) {
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const user = await User.findById(authUser.id).select('+password');
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    const hasPassword = Boolean(user.password) || (user.authProviders || []).some((provider) => provider.provider !== GOOGLE_PROVIDER);
    if (!hasPassword) {
        return res.status(400).json({
            success: false,
            error: 'Add a password or another sign-in method before unlinking Google.'
        });
    }

    const originalCount = (user.authProviders || []).length;
    user.authProviders = (user.authProviders || []).filter((provider) => provider.provider !== GOOGLE_PROVIDER);

    if (user.authProviders.length === originalCount) {
        return res.status(400).json({ success: false, error: 'No Google account is linked.' });
    }

    await user.save();
    return res.status(200).json({
        success: true,
        message: 'Google account unlinked.',
        data: { user: buildUserPayload(user) }
    });
}

// GitHub sign-in needs only the public account id.
// PKCE and a purpose-signed HttpOnly cookie bind the callback to its browser and account.
function getGithubConfig(req) {
    if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) return null;
    return { clientId: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET,
        redirectUri: process.env.GITHUB_REDIRECT_URI || `${getBaseUrl(req)}/api/auth?action=github-callback` };
}

function githubCookie(res, value = '') {
    appendSetCookie(res, `abs_github_oauth=${encodeURIComponent(value)}; Max-Age=${value ? 600 : 0}; Path=/api/auth; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

function githubError(req, res, state, code, message) {
    return redirectTo(res, buildRedirectUrl(req, state?.mode === 'link' ? '/profile' : '/login', {
        github_error: code, message, tab: state?.mode === 'link' ? 'account' : undefined,
        returnTo: getSafeReturnPath(state?.returnTo)
    }));
}

function handleGithubStart(req, res, mode) {
    const config = getGithubConfig(req);
    if (!config) return githubError(req, res, { mode, returnTo: getSafeReturnPath(req.query.returnTo) }, 'not_configured', 'GitHub sign-in is not available yet.');
    const actor = getAuthenticatedUserFromRequest(req);
    if (mode === 'link' && !actor) return githubError(req, res, null, 'login_required', 'Log in before linking GitHub.');
    const nonce = crypto.randomBytes(24).toString('hex');
    const verifier = crypto.randomBytes(32).toString('base64url');
    githubCookie(res, signToken({ purpose: 'github-oauth', nonce, verifier, mode, connect: mode === 'link' && req.query.connect === '1',
        returnTo: mode === 'link' ? '/profile?tab=account' : getSafeReturnPath(req.query.returnTo), userId: mode === 'link' ? actor.id : null }, { expiresIn: 600 }));
    const url = new URL('https://github.com/login/oauth/authorize');
    Object.entries({ client_id: config.clientId, redirect_uri: config.redirectUri, state: nonce,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' })
        .forEach(([key, value]) => url.searchParams.set(key, value));
    return redirectTo(res, url.href);
}

async function handleGithubCallback(req, res) {
    const state = verifyPurposeToken(parseCookies(req).abs_github_oauth || '', 'github-oauth');
    githubCookie(res);
    if (!state || !state.nonce || req.query.state !== state.nonce || !['login', 'link'].includes(state.mode)) {
        return githubError(req, res, state, 'invalid_state', 'GitHub sign-in expired. Please try again.');
    }
    if (req.query.error) return githubError(req, res, state, 'cancelled', 'GitHub sign-in was cancelled.');
    if (state.mode === 'link') {
        const actor = getAuthenticatedUserFromRequest(req);
        if (!actor || String(actor.id) !== String(state.userId)) return githubError(req, res, state, 'login_required', 'Log in to the same account before linking GitHub.');
    }
    try {
        const config = getGithubConfig(req);
        if (!config || typeof req.query.code !== 'string' || !req.query.code) throw new Error('Missing OAuth configuration or code');
        const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
            method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, code: req.query.code, code_verifier: state.verifier }),
            signal: AbortSignal.timeout(10000)
        });
        const token = await tokenResponse.json();
        if (!tokenResponse.ok || !token.access_token || token.error) throw new Error('GitHub rejected the authorization code');
        const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token.access_token}`, 'User-Agent': 'AnimalBattleStats' };
        const profileResponse = await fetch('https://api.github.com/user', { headers, signal: AbortSignal.timeout(10000) });
        if (!profileResponse.ok) throw new Error('GitHub identity lookup failed');
        const { id } = await profileResponse.json();
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Missing GitHub id');
        const identity = String(id);
        const linked = await User.findOne({ authProviders: { $elemMatch: { provider: 'github', providerUserId: identity } } });
        let user;
        let created = false;
        if (state.mode === 'link') {
            if (state.connect) {
                const moved = await accountLink.connect(getAuthenticatedUserFromRequest(req), 'github', identity, target => {
                    target.authProviders.push({ provider: 'github', providerUserId: identity, linkedAt: new Date() });
                });
                if (moved) return redirectTo(res, buildRedirectUrl(req, state.returnTo, { github_linked: '1' }));
                return githubError(req, res, state, 'already_linked', 'That GitHub account belongs to another ABS account.');
            }
            user = await User.findById(state.userId);
            if (!user) return githubError(req, res, state, 'login_required', 'Log in before linking GitHub.');
            if (linked && String(linked._id) !== String(user._id)) return githubError(req, res, state, 'already_linked', 'That GitHub account belongs to another ABS account.');
            const previous = findLinkedProvider(user, 'github');
            if (previous && previous.providerUserId !== identity) return githubError(req, res, state, 'already_linked', 'Disconnect your existing GitHub account first.');
        } else if (linked) {
            user = linked;
        } else {
            user = new User({ ...await firstIdentity(), email: placeholder('github') });
            created = true;
        }
        if (!findLinkedProvider(user, 'github')) user.authProviders.push({ provider: 'github', providerUserId: identity, linkedAt: new Date() });
        user.lastLogin = new Date();
        await user.save();
        setAuthCookie(res, signSessionToken(user), user);
        if (state.mode !== 'link') await recordSiteEvent(created ? 'signup' : 'login', { username: user.username }, req, user._id);
        const target = getSafeReturnPath(state.returnTo);
        return redirectTo(res, buildRedirectUrl(req, target, state.mode === 'link' ? { github_linked: '1' } : { auth_event: created ? 'sign_up' : 'login', auth_method: 'github' }));
    } catch (error) {
        // Avoid logging OAuth response bodies or access tokens.
        console.error('GitHub OAuth callback failed:', error?.code || error?.name || 'Error');
        return githubError(req, res, state, 'oauth_failed', 'GitHub sign-in failed. Please try again.');
    }
}

async function handleUnlinkGithub(req, res) {
    const actor = getAuthenticatedUserFromRequest(req);
    if (!actor) return res.status(401).json({ success: false, error: 'Authentication required' });
    const user = await User.findById(actor.id).select('+password');
    if (!user) return res.status(404).json({ success: false, error: 'Account not found' });
    if (!findLinkedProvider(user, 'github')) return res.status(400).json({ success: false, error: 'No GitHub account is linked.' });
    if (!user.password && !user.authProviders.some((provider) => provider.provider !== 'github')) {
        return res.status(400).json({ success: false, error: 'Add a password or another sign-in method before disconnecting GitHub.' });
    }
    user.authProviders = user.authProviders.filter((provider) => provider.provider !== 'github');
    await user.save();
    return res.status(200).json({ success: true, data: { user: buildUserPayload(user) } });
}

async function handlePassword(req, res) {
    const actor = getAuthenticatedUserFromRequest(req);
    if (!actor) return res.status(401).json({ success: false, error: 'Authentication required' });
    const budget = await consumeRateLimit({ scope: 'account-password', identity: String(actor.id), max: 6, windowMs: 60 * 60 * 1000 });
    if (!budget.allowed) return res.status(429).json({ success: false, error: 'Too many attempts. Try again later.' });
    const error = validatePasswordPolicy(req.body?.password);
    if (error) return res.status(400).json({ success: false, error });
    const user = await User.findById(actor.id).select('+password');
    if (!user) return res.status(404).json({ success: false, error: 'Account not found' });
    if (user.password && !await user.comparePassword(String(req.body?.currentPassword || ''))) return res.status(400).json({ success: false, error: 'Your current password is not right.' });
    user.password = req.body.password;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save();
    // Everywhere else is signed out now (action=me). This browser goes on with a new session.
    const token = signSessionToken(user);
    setAuthCookie(res, token, user);
    return res.status(200).json({ success: true, data: { user: buildUserPayload(user), token }, message: 'Password saved.' });
}

// ==================== ROBLOX SIGN-IN ====================
// Authorization code flow with PKCE and the client secret. The code verifier,
// nonce and mode live in a short-lived signed HttpOnly cookie scoped to this API;
// Roblox only ever sees the nonce (as `state`) and the S256 challenge.

function getRobloxConfig(req) {
    const clientId = process.env.ROBLOX_CLIENT_ID;
    const clientSecret = process.env.ROBLOX_CLIENT_SECRET;
    const redirectUri = process.env.ROBLOX_REDIRECT_URI || `${getBaseUrl(req)}/api/auth?action=roblox-callback`;

    if (!clientId || !clientSecret) {
        return null;
    }

    return { clientId, clientSecret, redirectUri };
}

function setRobloxStateCookie(res, value) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${ROBLOX_STATE_COOKIE}=${encodeURIComponent(value)}; Max-Age=${ROBLOX_STATE_MAX_AGE_SECONDS}; Path=/api/auth; HttpOnly; SameSite=Lax${secure}`);
}

function clearRobloxStateCookie(res) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    appendSetCookie(res, `${ROBLOX_STATE_COOKIE}=; Max-Age=0; Path=/api/auth; HttpOnly; SameSite=Lax${secure}`);
}

function sameSecret(a, b) {
    const left = Buffer.from(String(a || ''));
    const right = Buffer.from(String(b || ''));
    return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function robloxRedirect(req, res, mode, path, params) {
    return redirectTo(res, buildRedirectUrl(req, path || (mode === 'link' ? '/profile' : '/login'), params));
}

function robloxErrorRedirect(req, res, state, code, message) {
    const link = state?.mode === 'link';
    return robloxRedirect(req, res, state?.mode, link ? '/profile' : '/login', {
        roblox_error: code,
        message,
        tab: link ? 'roblox' : undefined,
        returnTo: getSafeReturnPath(state?.returnTo)
    });
}

function handleRobloxStart(req, res, mode = 'login') {
    const robloxConfig = getRobloxConfig(req);
    const returnTo = getSafeReturnPath(req.query.returnTo);

    if (!robloxConfig) {
        return robloxRedirect(req, res, mode, null, {
            roblox_error: 'not_configured',
            message: 'Roblox sign-in is not switched on yet.',
            tab: mode === 'link' ? 'roblox' : undefined,
            returnTo
        });
    }

    const authUser = getAuthenticatedUserFromRequest(req);
    if (mode === 'link' && !authUser) {
        return redirectTo(res, buildRedirectUrl(req, '/login', {
            roblox_error: 'login_required',
            message: 'Log in before connecting a Roblox account.',
            returnTo: returnTo === '/' ? '/profile?tab=roblox' : returnTo
        }));
    }

    const nonce = crypto.randomBytes(24).toString('hex');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    setRobloxStateCookie(res, signToken({
        purpose: 'roblox-oauth',
        nonce,
        verifier,
        mode,
        returnTo: mode === 'link' && returnTo === '/' ? '/profile?tab=roblox' : returnTo,
        connect: mode === 'link' && req.query.connect === '1',
        linkUserId: mode === 'link' ? String(authUser.id) : null
    }, { expiresIn: ROBLOX_STATE_MAX_AGE_SECONDS }));

    const authUrl = new URL(`${ROBLOX_OAUTH_BASE}/authorize`);
    authUrl.searchParams.set('client_id', robloxConfig.clientId);
    authUrl.searchParams.set('redirect_uri', robloxConfig.redirectUri);
    authUrl.searchParams.set('scope', ROBLOX_OAUTH_SCOPES.join(' '));
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('state', nonce);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return redirectTo(res, authUrl.toString());
}

async function fetchRobloxProfile(req, code, verifier) {
    const robloxConfig = getRobloxConfig(req);
    if (!robloxConfig) {
        throw new Error('Roblox OAuth is not configured.');
    }

    const tokenResponse = await fetch(`${ROBLOX_OAUTH_BASE}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            code_verifier: verifier,
            client_id: robloxConfig.clientId,
            client_secret: robloxConfig.clientSecret,
            redirect_uri: robloxConfig.redirectUri
        }),
        signal: AbortSignal.timeout(8000)
    });

    if (!tokenResponse.ok) {
        // Roblox answers 401 for a bad code and for a bad secret alike: its error word tells which (invalid_grant, invalid_client).
        const { error } = await tokenResponse.json().catch(() => ({}));
        throw new Error(`Roblox token exchange failed (${tokenResponse.status}${/^[a-z_]{1,40}$/.test(error) ? ' ' + error : ''}).`);
    }

    const tokenPayload = await tokenResponse.json();
    if (!tokenPayload?.access_token) {
        throw new Error('Roblox did not return an access token.');
    }

    const profileResponse = await fetch(`${ROBLOX_OAUTH_BASE}/userinfo`, {
        headers: { Authorization: `Bearer ${tokenPayload.access_token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
    });

    if (!profileResponse.ok) {
        throw new Error(`Roblox profile fetch failed (${profileResponse.status}).`);
    }

    // sub is the Roblox user id; usernames and display names can change.
    const profile = await profileResponse.json();
    const sub = String(profile?.sub || '');
    if (!/^\d{1,20}$/.test(sub)) {
        throw new Error('Roblox did not return a user id.');
    }

    const username = String(profile.preferred_username || profile.name || '').slice(0, 40);
    return {
        sub,
        username,
        displayName: String(profile.nickname || username).slice(0, 40)
    };
}

function applyRobloxLink(user, robloxProfile) {
    if (!user.authProviders) user.authProviders = [];
    const linkedAt = user.roblox?.userId === robloxProfile.sub ? user.roblox.linkedAt : new Date();

    const linkedProvider = findLinkedProvider(user, ROBLOX_PROVIDER);
    if (linkedProvider) {
        linkedProvider.providerUserId = robloxProfile.sub;
        linkedProvider.linkedAt = linkedAt;
    } else {
        user.authProviders.push({ provider: ROBLOX_PROVIDER, providerUserId: robloxProfile.sub, linkedAt });
    }

    user.roblox = {
        userId: robloxProfile.sub,
        username: robloxProfile.username,
        displayName: robloxProfile.displayName,
        linkedAt
    };
}

async function handleRobloxCallback(req, res) {
    const state = verifyPurposeToken(parseCookies(req)[ROBLOX_STATE_COOKIE], 'roblox-oauth');
    clearRobloxStateCookie(res);

    if (req.query.error) {
        return robloxErrorRedirect(req, res, state, 'cancelled', 'Roblox sign-in was cancelled.');
    }

    if (!state || !sameSecret(req.query.state, state.nonce) || !req.query.code) {
        return robloxErrorRedirect(req, res, state, 'invalid_state', 'Roblox sign-in expired. Please try again.');
    }

    try {
        const robloxProfile = await fetchRobloxProfile(req, String(req.query.code), state.verifier);
        const alreadyLinkedUser = await User.findOne({
            authProviders: {
                $elemMatch: {
                    provider: ROBLOX_PROVIDER,
                    providerUserId: robloxProfile.sub
                }
            }
        });

        if (state.mode === 'link') {
            const authUser = getAuthenticatedUserFromRequest(req);
            if (!authUser || String(authUser.id) !== String(state.linkUserId)) {
                return robloxErrorRedirect(req, res, state, 'login_required', 'Log in before connecting a Roblox account.');
            }

            if (state.connect) {
                if (await accountLink.connect(authUser, 'roblox', robloxProfile.sub, user => applyRobloxLink(user, robloxProfile))) {
                    return redirectTo(res, buildRedirectUrl(req, state.returnTo, { roblox_linked: '1' }));
                }
                return robloxErrorRedirect(req, res, state, 'already_linked', 'That Roblox account is already connected to another Animal Battle Stats account.');
            }
            const currentUser = await User.findById(state.linkUserId);
            if (!currentUser) {
                return robloxErrorRedirect(req, res, state, 'login_required', 'Log in before connecting a Roblox account.');
            }

            if (alreadyLinkedUser && String(alreadyLinkedUser._id) !== String(currentUser._id)) {
                return robloxErrorRedirect(req, res, state, 'already_linked', 'That Roblox account is already connected to another Animal Battle Stats account.');
            }

            applyRobloxLink(currentUser, robloxProfile);
            await currentUser.save();
            return redirectTo(res, buildRedirectUrl(req, getSafeReturnPath(state.returnTo), { roblox_linked: '1' }));
        }

        if (alreadyLinkedUser) {
            applyRobloxLink(alreadyLinkedUser, robloxProfile);
            alreadyLinkedUser.lastLogin = new Date();
            await alreadyLinkedUser.save();
            setAuthCookie(res, signSessionToken(alreadyLinkedUser), alreadyLinkedUser);
            await recordSiteEvent('login', { username: alreadyLinkedUser.username }, req, alreadyLinkedUser._id);
            return redirectTo(res, buildRedirectUrl(req, getSafeReturnPath(state.returnTo), { auth_event: 'login', auth_method: 'roblox' }));
        }

        // First Roblox sign-in. The name box offers the Roblox name.
        const user = new User({
            ...await firstIdentity(),
            email: `roblox-${robloxProfile.sub}@${NO_EMAIL_DOMAIN}`,
            emailVerified: false
        });
        applyRobloxLink(user, robloxProfile);

        await user.save();
        setAuthCookie(res, signSessionToken(user), user);
        await recordSiteEvent('signup', { username: user.username }, req, user._id);
        const destination = getSafeReturnPath(state.returnTo);
        return redirectTo(res, buildRedirectUrl(req, destination === '/' ? '/profile' : destination, {
            roblox_welcome: destination === '/' ? '1' : undefined, auth_event: 'sign_up', auth_method: 'roblox'
        }));
    } catch (error) {
        console.error('Roblox OAuth callback error:', error?.code || error?.name);
        return robloxErrorRedirect(req, res, state, 'oauth_failed', 'Roblox sign-in failed. Please try again.');
    }
}

async function handleUnlinkRoblox(req, res) {
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const user = await User.findById(authUser.id).select('+password');
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    if (!user.roblox?.userId && !findLinkedProvider(user, ROBLOX_PROVIDER)) {
        return res.status(400).json({ success: false, error: 'No Roblox account is connected.' });
    }

    const otherSignIn = Boolean(user.password) || (user.authProviders || []).some((provider) => provider.provider !== ROBLOX_PROVIDER);
    if (!otherSignIn) {
        return res.status(400).json({
            success: false,
            error: 'Roblox is the only way to sign in to this account, so it cannot be disconnected.'
        });
    }

    user.authProviders = (user.authProviders || []).filter((provider) => provider.provider !== ROBLOX_PROVIDER);
    user.roblox = null;
    // The game progress goes with the account; cards it brought over stay in the collection.
    user.robloxGame = undefined;
    await user.save();
    return res.status(200).json({
        success: true,
        message: 'Roblox account disconnected.',
        data: { user: buildUserPayload(user) }
    });
}

async function handleRobloxPlayer(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const user = await requestAccount(req, authUser.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    const account = robloxAccountPayload(user);
    if (!account) {
        return res.status(200).json({ success: true, data: { linked: false } });
    }

    const [card, game] = await Promise.all([
        robloxPlayerCard(account.userId).catch(() => null),
        syncPlayer(user, { maxAge: OWN_MAX_AGE, force: req.query.sync === '1' })
    ]);
    return res.status(200).json({
        success: true,
        data: {
            linked: true,
            account,
            headshot: card?.headshot || null,
            stats: card?.stats || null,
            live: Boolean(card?.live),
            game: { snapshot: game.snapshot, at: game.at, error: game.error, added: game.added }
        }
    });
}

// POST ?action=roblox-settings { showPublic }: whether the public profile names the Roblox account.
async function handleRobloxSettings(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) return res.status(401).json({ success: false, error: 'Authentication required' });
    const showPublic = req.body?.showPublic === true;
    const result = await User.updateOne({ _id: authUser.id, 'roblox.userId': { $exists: true } }, { $set: { 'roblox.showPublic': showPublic } });
    if (!result.matchedCount) return res.status(400).json({ success: false, error: 'No Roblox account is connected.' });
    return res.status(200).json({ success: true, data: { showPublic } });
}

// ==================== ECONOMY ====================
// The Rewards screen: BattlePoints, quests, the daily gift and looks.

async function handleHub(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const user = await requestAccount(req, authUser.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    const kept = goldOpen(user) ? undefined : await keptFor(user, true);
    return res.status(200).json({ success: true, data: economyForUser(user, Date.now(), kept) });
}

// Extreme Diff (/extreme-diff): the picks from finished games on this device. lib/extreme.js fights them
// again, so only a score the server worked out itself is ever paid, once for each day. `rounds`: extra rounds.
async function handleExtreme(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to save your score.' });
    }
    const sent = Array.isArray(req.body?.games) ? req.body.games.slice(-KEPT_DAYS) : [];
    const games = sent.length ? await checkGames(sent) : [];
    const more = Array.isArray(req.body?.rounds) ? req.body.rounds.slice(0, EXTRA.most) : [];
    const starts = more.some(row => row?.animal !== undefined || row?.start)
        ? (await requestAccount(req, authUser.id))?.starts : null;
    const rounds = more.length ? await checkRounds(more, starts) : [];
    if (!games.length && !rounds.length) {
        return res.status(400).json({ success: false, error: 'Those picks don’t match the day’s fights.' });
    }
    try {
        const saved = {};
        const data = await claimExtreme(authUser.id, games, Date.now(), rounds, saved);
        // The score is saved by now, so nothing that goes wrong here may look like it isn't.
        const [number, record] = await Promise.all([
            games.length ? giveNumber(authUser.id, saved.user).catch((error) => { console.warn('Player number:', error.message); return null; }) : null,
            keepPlayed(authUser.id, games, rounds, Date.now(), saved.user).catch((error) => console.warn('Rounds not kept yet:', error.message))
        ]);
        const recorded = record?.kept.filter(key => key.startsWith('D'));
        return res.status(200).json({ success: true, data: { ...data, number, ...(recorded?.length && { recorded }) } });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// Two numbers for the check after a release (docs/extreme-record.md), counted at most once a minute.
let lastCount = null;
async function handleRecordCheck(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (!lastCount || Date.now() - lastCount.at > 60000) lastCount = { at: Date.now(), data: await countKept() };
    return res.status(200).json({ success: true, data: lastCount.data });
}

async function handleRecord(req, res, games) {
    res.setHeader('Cache-Control', 'private, no-store');
    const fail = (status, error) => res.status(status).json({ success: false, error });
    if (!['GET', 'POST'].includes(req.method)) return fail(405, 'Method not allowed');
    const actor = getAuthenticatedUserFromRequest(req);
    const username = req.method === 'GET' && typeof req.query.username === 'string' && req.query.username.trim().slice(0, 40);
    if (!actor && !username) return fail(401, 'Log in to see your record.');
    if (games && req.method === 'POST' && (req.query.username || req.body?.username || req.body?.userId)) return fail(400, 'Only your own rounds can be saved.');
    const rounds = req.body?.rounds;
    const best = games && req.method === 'POST' ? require('../lib/game-record.mjs').oldBests(req.body?.best) : {};
    if (req.method === 'POST' && (!Array.isArray(rounds) || (!rounds.length && !Object.keys(best).length) || rounds.length > BATCH)) {
        return fail(400, 'Send 1 to 60 rounds.');
    }
    const identity = actor ? `user:${actor.id}` : `net:${clientAddress(req)}`;
    const windowMs = actor ? 3600000 : 86400000;
    const budget = await consumeRateLimit({ scope: (games ? 'game-record-' : 'record-') + req.method, identity, max: actor ? (games ? 240 : 60) : 300, windowMs });
    if (!budget.allowed) {
        res.setHeader('Retry-After', String(windowMs / 1000));
        return fail(429, 'Too many requests. Try again later.');
    }
    const player = query => query.select(games ? '+recordBests' : 'economy.extreme economy.rounds.top').lean();
    const user = username ? await player(findPublicPlayer(username))
        : await requestAccount(req, actor.id, () => player(User.findById(actor.id)));
    if (!user) return fail(404, 'User not found');
    const own = String(user._id) === actor?.id;
    const records = games ? require('../lib/game-rounds') : { save: saveRecord, read: readRecord };
    const data = req.method === 'POST' ? await records.save(user, rounds, Date.now(), best) : await records.read(user, own, Date.now(), true);
    if (username && !own) {
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Vary', 'Cookie, Authorization');
    }
    if (!data) return fail(404, 'User not found');
    return res.status(200).json({ success: true, data });
}

// The animal bracket (/animal-bracket): the brackets finished on this device.
async function handleBracket(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to save your bracket.' });
    }
    const sent = Array.isArray(req.body?.brackets) ? req.body.brackets.slice(0, 200) : [];
    const ids = finished(sent);
    if (!ids.length) {
        return res.status(400).json({ success: false, error: 'That isn’t a finished bracket.' });
    }
    try {
        return res.status(200).json({ success: true, data: await claimBracket(authUser.id, ids, Date.now(), sent) });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// Animals I could beat in a fight (/animals-i-could-beat-in-a-fight): the lists finished on this device.
async function handleBeat(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) return res.status(401).json({ success: false, error: 'Log in to save your list.' });
    const ids = beat.finished(Array.isArray(req.body?.lists) ? req.body.lists.slice(0, 200) : []);
    if (!ids.length) return res.status(400).json({ success: false, error: 'That isn’t a finished list.' });
    try {
        return res.status(200).json({ success: true, data: await claimBeat(authUser.id, ids) });
    } catch (error) {
        if (error instanceof RewardError) return res.status(error.status).json({ success: false, error: error.message });
        throw error;
    }
}
async function handleBeatCount(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const { id, picks } = req.body || {};
    const data = await beat.count({ id, picks, address: clientAddress(req) });
    if (!data) return res.status(400).json({ success: false, error: 'That isn’t a finished list.' });
    return res.status(200).json({ success: true, data });
}

async function handleNext(req, res, action) {
    res.setHeader('Cache-Control', 'private, no-store');
    const user = getAuthenticatedUserFromRequest(req);
    const fail = (status, message, extra) => res.status(status).json({ success: false, error: message, message, ...extra });
    if (action === 'next-open' && !user) return fail(401, 'Log in to open your guesses.');
    const identity = user ? `user:${user.id}` : `net:${clientAddress(req)}`;
    const windowMs = user ? 3600000 : 86400000;
    const budget = await consumeRateLimit({ scope: action, identity, max: user ? 60 : 300, windowMs });
    if (!budget.allowed) {
        res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
        return fail(429, 'Too many requests. Try again later.');
    }
    const now = Date.now();
    try {
        if (action === 'next-open') {
            const guesses = req.body?.guesses ?? [];
            if (!Array.isArray(guesses)) return fail(400, 'Send a list of guesses.');
            return res.status(200).json({ success: true, data: await claimNext(user.id, guesses.slice(0, 10), now) });
        }
        const { day, animal } = req.body || {};
        const today = require('../lib/game-day.mjs').calendarDay(now);
        if (Number.isSafeInteger(day) && day >= 0 && day <= today) {
            return fail(409, 'That day has already begun.', { began: true });
        }
        if (day !== today + 1 || !validGuess({ day, animal }) || !nextOpponent(day)) {
            return fail(400, 'Choose an animal for tomorrow’s fights.');
        }
        const data = user ? { guess: await keepNext(user.id, { day, animal }, now) } : { receipt: signGuess({ day, animal }) };
        return res.status(200).json({ success: true, data });
    } catch (error) {
        if (error instanceof RewardError) return fail(error.status, error.message);
        throw error;
    }
}

// Guest history must be replayed together, before any game earns its bonus. Ignore client totals and runs.
async function handleDailyGames(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const user = getAuthenticatedUserFromRequest(req);
    if (!user) return res.status(401).json({ success: false, error: 'Log in to save your game.' });
    const now = Date.now();
    const batch = {};
    const { cardGames } = require('../lib/daily-run.mjs');
    for (const code of cardGames) {
        const sent = req.body?.[code];
        if (Array.isArray(sent) && sent.length) batch[code] = require('../lib/game-day.js').checkDays(code, sent.slice(-KEPT_DAYS), now, KEPT_DAYS);
    }
    for (const [name, check] of Object.entries({ extreme: checkGames, mystery: checkMysteries, rare: checkRares, ton: require('../lib/one-ton').checkDays })) {
        const sent = req.body?.[name];
        if (Array.isArray(sent) && sent.length) batch[name] = await check(sent.slice(-KEPT_DAYS), now, KEPT_DAYS);
    }
    if (!Object.values(batch).some(games => games.length)) return res.status(400).json({ success: false, error: 'No finished games.' });
    const saved = {};
    const data = await claimGames(user.id, batch, now, [], undefined, saved);
    const number = batch.extreme?.length ? await giveNumber(user.id, saved.user).catch(() => null) : null;
    return res.status(200).json({ success: true, data: { ...data, number } });
}

// Mystery Fighter (/mystery-fighter): the animals sent in finished games on this device. lib/mystery.js looks up who was hiding.
async function handleMystery(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to save your game.' });
    }
    const sent = Array.isArray(req.body?.games) ? req.body.games.slice(-7) : [];
    const games = sent.length ? await checkMysteries(sent) : [];
    if (!games.length) {
        return res.status(400).json({ success: false, error: 'Those animals don’t match the day’s game.' });
    }
    try {
        return res.status(200).json({ success: true, data: await claimMystery(authUser.id, games) });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// Rare Spawn (/rare-spawn): what somebody typed in finished games on this device. lib/rare.js judges every answer again.
async function handleRare(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to save your game.' });
    }
    const now = Date.now();
    const games = checkRares(Array.isArray(req.body?.games) ? req.body.games.slice(-7) : [], now);
    if (!games.length) {
        return res.status(400).json({ success: false, error: 'Those answers don’t match the day’s questions.' });
    }
    try {
        return res.status(200).json({ success: true, data: await claimRare(authUser.id, games, now) });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// A party of Don't Wake the Lion that this player finished. The room signed what they did (lib/lion.js).
async function handleLion(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to save your game.' });
    }
    const sent = Array.isArray(req.body?.games) ? req.body.games.slice(-12) : [];
    const games = sent.map((token) => readGame(token, process.env.ABS_EDGE_SECRET)).filter(Boolean).sort((a, b) => a.at - b.at);
    if (!games.length) {
        return res.status(400).json({ success: false, error: 'That game didn’t come from one of our parties.' });
    }
    try {
        return res.status(200).json({ success: true, data: await claimLion(authUser.id, games) });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// GET: how many people have finished today and the ten best. POST { day, picks, token }: counts whoever finished, with
// an account or without one, and says where they stand (lib/world.js).
async function handleWorld(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method === 'GET') return res.status(200).json({ success: true, data: await world.today() });
    const { day, picks, token } = req.body || {};
    const userId = getAuthenticatedUserFromRequest(req)?.id;
    const data = await world.finish({ userId, day, picks, token, address: clientAddress(req) }, Date.now(), userId && await cachedAccount(req, userId));
    if (!data) return res.status(400).json({ success: false, error: 'That day is over.' });
    return res.status(200).json({ success: true, data });
}

// The tables of friends who play Extreme Diff together, with an account or without one (lib/leagues.js). `why` is what the
// page has its own words for.
async function handleLeague(req, res, game) {
    res.setHeader('Cache-Control', 'private, no-store');
    const { do: what = 'see', ...sent } = req.body || {};
    if (!Object.hasOwn(game.ACTIONS, what)) return res.status(400).json({ success: false, error: 'Unknown action.' });
    try {
        const data = await game.ACTIONS[what]({ ...sent, userId: getAuthenticatedUserFromRequest(req)?.id, address: clientAddress(req) });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        if (error instanceof leagues.LeagueError || (game.ErrorType && error instanceof game.ErrorType)) return res.status(error.status).json({ success: false, error: error.message, why: error.why });
        throw error;
    }
}

// GET: your rivals and how they did today. POST { name, on }: put somebody on the list or take them off.
async function handleRivals(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to have rivals.' });
    }
    try {
        if (req.method === 'GET') return res.status(200).json({ success: true, data: await listRivals(authUser.id, Date.now(), await cachedAccount(req, authUser.id)) });
        const budget = await consumeRateLimit({ scope: 'rivals', identity: String(authUser.id), max: 60, windowMs: 60 * 60 * 1000 });
        if (!budget.allowed) return res.status(429).json({ success: false, error: 'That’s a lot of changes. Try again in an hour.' });
        return res.status(200).json({ success: true, data: await setRival(authUser.id, req.body?.name, req.body?.on !== false) });
    } catch (error) {
        if (error instanceof RivalError) return res.status(error.status).json({ success: false, error: error.message });
        throw error;
    }
}

async function handleEconomyAction(req, res, action) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const body = req.body || {};
    try {
        let result;
        if (action === 'buy') {
            result = await buyItem(authUser.id, body.item);
        } else if (action === 'place') {
            result = await pickPlace(authUser.id, body.slug);
        } else if (action === 'equip') {
            result = await equipItem(authUser.id, body.kind, body.item || null);
        } else if (body.what === 'daily') {
            result = await claimDaily(authUser.id);
        } else if (body.what === 'quest' && Number.isInteger(body.slot)) {
            result = await claimQuest(authUser.id, body.slot);
        } else if (body.what === 'chest') {
            result = await claimChest(authUser.id);
        } else if (body.what === 'pass') {
            result = await claimPass(authUser.id);
        } else {
            return res.status(400).json({ success: false, error: 'Unknown claim' });
        }
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        if (error?.code === 11000) {
            return res.status(409).json({ success: false, error: 'Already claimed.' });
        }
        throw error;
    }
}

// ==================== LOGIN ====================
async function handleLogin(req, res) {
    const { login, password } = req.body || {};
    const normalizedLogin = normalizeIdentifier(login);

    if (!await consumeAuthAttempt('login', req, normalizedLogin, LOGIN_LIMIT)) {
        res.setHeader('Retry-After', String(Math.ceil(LOGIN_LIMIT.windowMs / 1000)));
        return res.status(429).json({ success: false, error: GENERIC_AUTH_ERROR });
    }

    if (typeof login !== 'string' || !normalizedLogin || typeof password !== 'string' || !password) {
        return res.status(400).json({
            success: false,
            error: 'Please provide email/username and password'
        });
    }

    if (!hasRealEmail({ email: normalizedLogin })) return res.status(401).json({ success: false, error: INVALID_LOGIN_ERROR });
    const user = await User.findOne({
        $or: [
            { email: normalizedLogin },
            nameQuery(login.trim())
        ]
    }).select('+password');

    if (!user) {
        return res.status(401).json({ success: false, error: INVALID_LOGIN_ERROR });
    }

    if (!user.password) {
        return res.status(401).json({ success: false, error: INVALID_LOGIN_ERROR });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
        return res.status(401).json({ success: false, error: INVALID_LOGIN_ERROR });
    }

    const from = getAuthenticatedUserFromRequest(req)?.id;
    const provider = req.body?.connect;
    const connect = from && ['google', 'github', 'roblox'].includes(provider)
        ? { from: String(from), provider, until: Date.now() + accountLink.CONNECT_MS } : null;
    await clearAuthAttempt('login', req, normalizedLogin, LOGIN_LIMIT);
    user.lastLogin = new Date();
    await user.save();

    const token = signSessionToken(user, connect);
    setAuthCookie(res, token, user);

    await recordSiteEvent('login', { username: user.username }, req, user._id);

    res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
            user: buildUserPayload(user),
            token
        }
    });
}

// ==================== SIGNUP ====================
const signingUp = new Set();

async function handleSignup(req, res) {
    const { username, password } = req.body || {};
    const quick = req.body?.quick === true && password === undefined;
    const signupIdentifier = username;

    if (!await consumeAuthAttempt('signup', req, signupIdentifier, SIGNUP_LIMIT)) {
        res.setHeader('Retry-After', String(Math.ceil(SIGNUP_LIMIT.windowMs / 1000)));
        return res.status(429).json({ success: false, error: GENERIC_AUTH_ERROR });
    }

    if (typeof username !== 'string' || !username.trim()
        || (!quick && (typeof password !== 'string' || !password))) {
        return res.status(400).json({
            success: false,
            error: 'Please provide a username and password'
        });
    }

    const passwordError = !quick && validatePasswordPolicy(password);
    if (passwordError) {
        return res.status(400).json({ success: false, error: passwordError });
    }

    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
        return res.status(400).json({ success: false, error: 'Usernames are 3 to 20 letters, numbers or underscores.' });
    }
    const usernameModeration = validatePublicName(username, { newName: true });
    if (!usernameModeration.valid) {
        return res.status(400).json({ success: false, error: usernameModeration.error });
    }

    // Close the local check/save race even while the index is being made.
    // Lookups ignore capitals. The unique index covers other server processes.
    const name = username.toLowerCase();
    const taken = () => res.status(400).json({ success: false, error: 'An account with this username already exists' });
    if (signingUp.has(name)) return taken();
    signingUp.add(name);
    let user;
    try {
        if (await User.findOne({ $or: [nameQuery(username)] })) return taken();
        user = new User({
            signupDay: dayNumber(Date.now()),
            username,
            email: `name-${crypto.randomBytes(8).toString('hex')}@${NO_EMAIL_DOMAIN}`,
            publicNameChosen: true,
            ...(quick ? { quickAt: new Date() } : { password }),
            emailVerified: false
        });
        await user.save();
    } catch (error) {
        if (error?.code !== 11000 || !error.keyPattern?.username) throw error;
        return taken();
    } finally {
        signingUp.delete(name);
    }
    await clearAuthAttempt('signup', req, signupIdentifier, SIGNUP_LIMIT);

    const token = signSessionToken(user);
    setAuthCookie(res, token, user);

    await recordSiteEvent('signup', { username: user.username }, req, user._id);

    res.status(201).json({
        success: true,
        message: 'Account created successfully.',
        data: {
            user: buildUserPayload(user),
            token,
            mailed: false
        }
    });
}

function newVerification() {
    const { token, tokenHash } = createOneTimeToken();
    return { token, fields: {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_HOURS * 60 * 60 * 1000)
    } };
}

async function mailVerification(req, user, verificationToken) {
    // The account exists from here on, so a mail service that fails or hangs must not turn this into an error.
    let patience;
    const mailed = await Promise.race([
        sendVerificationEmail(req, user, verificationToken).then(() => true),
        new Promise((resolve) => { patience = setTimeout(resolve, 6000, false); })
    ]).catch((error) => { console.error('Verification email not sent:', error?.code || error?.name); return false; });
    clearTimeout(patience);
    return mailed;
}

// An explicit edit also retires old reset links and the address copied by earlier provider sign-ins.
function oldEmailFields(user) {
    return { passwordResetTokenHash: 1, passwordResetExpiresAt: 1,
        ...(user.authProviders?.length && { 'authProviders.$[].email': 1 }) };
}

async function handleAddEmail(req, res) {
    const auth = getAuthenticatedRequestUser(req);
    if (!auth) return res.status(401).json({ success: false, error: 'Authentication required' });
    const email = normalizeIdentifier(req.body?.email);
    if (!await consumeAuthAttempt('signup', req, email || auth.id, SIGNUP_LIMIT)) {
        res.setHeader('Retry-After', String(Math.ceil(SIGNUP_LIMIT.windowMs / 1000)));
        return res.status(429).json({ success: false, error: GENERIC_AUTH_ERROR });
    }
    if (typeof req.body?.email !== 'string' || !isValidEmail(email)) {
        return res.status(400).json({ success: false, error: 'Please provide a valid email address' });
    }
    const current = await requestAccount(req, auth.id);
    if (!current || (current.passwordChangedAt && signedBefore(getRequestToken(req), current.passwordChangedAt))) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    if (!hasRealEmail(current) && !current.emailAllowed) return res.status(403).json({ success: false });
    const already = () => res.status(409).json({ success: false, error: 'You already have an email.' });
    if (sunday.on && req.body.resend === true && current.email === email && !current.emailVerified && emailConfigured()) {
        const { token, fields } = newVerification();
        const saved = await User.updateOne({ _id: current._id, email, emailVerified: false }, { $set: fields });
        const mailed = Boolean(saved.modifiedCount) && await mailVerification(req, current, token);
        return res.status(200).json({ success: true, data: { mailed } });
    }
    const replacing = hasRealEmail(current);
    if (replacing && (req.body.replace !== true || current.email === email)) return already();
    const taken = () => res.status(400).json({ success: false, error: 'An account with this email already exists' });
    if (await User.exists({ email })) return taken();
    const { token, fields } = newVerification();
    // Match the original placeholder too: only one of two simultaneous requests can win.
    let user;
    try {
        user = await User.findOneAndUpdate({ _id: current._id, email: current.email, ...(!replacing && { emailAllowed: true }) },
            { $set: { email, emailVerified: false, ...fields }, ...(replacing && { $unset: oldEmailFields(current) }) }, { returnDocument: 'after', runValidators: true });
    } catch (error) {
        if (error.code === 11000) return taken();
        throw error;
    }
    if (!user) return already();
    setAuthCookie(res, signSessionToken(user), user);
    await clearAuthAttempt('signup', req, email, SIGNUP_LIMIT);
    const mailed = await mailVerification(req, user, token);
    return res.status(200).json({ success: true, data: { email, mailed } });
}

// ==================== EMAIL VERIFICATION ====================
async function handleVerifyEmail(req, res) {
    const source = req.method === 'GET' ? req.query : req.body;
    const token = String(source.token || '');

    if (!token) {
        return res.status(400).json({ success: false, error: 'Verification link is invalid or expired.' });
    }

    const user = await User.findOne({
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: { $gt: new Date() }
    });

    if (!user) {
        return res.status(400).json({ success: false, error: 'Verification link is invalid or expired.' });
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    await user.save();

    if (req.method === 'GET') {
        res.statusCode = 302;
        res.setHeader('Location', '/login?verified=1');
        return res.end();
    }

    return res.status(200).json({ success: true, message: 'Email verified.' });
}

// ==================== FORGOT PASSWORD ====================
async function handleForgotPassword(req, res) {
    const name = typeof req.body?.username === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(req.body.username) ? req.body.username : '';
    const email = normalizeIdentifier(req.body?.email || req.body?.login);
    const genericResponse = {
        success: true,
        message: 'If an account matches that email, a password reset link has been sent.'
    };

    if (!name && !hasRealEmail({ email })) {
        return res.status(200).json(genericResponse);
    }

    // Use independent distributed buckets so neither rotating email addresses
    // from one client nor distributed clients targeting one inbox can spam mail.
    const [ipBudget, emailBudget] = await Promise.all([
        consumeRateLimit({
            scope: 'forgot-password-ip',
            identity: clientAddress(req),
            max: 6,
            windowMs: 60 * 60 * 1000
        }),
        consumeRateLimit({
            scope: 'forgot-password-email',
            identity: name.toLowerCase() || email,
            max: 3,
            windowMs: 60 * 60 * 1000
        })
    ]);
    if (!ipBudget.allowed || !emailBudget.allowed) {
        return res.status(200).json(genericResponse);
    }

    const user = await User.findOne(name ? nameQuery(name) : { email });
    if (user && hasRealEmail(user)) {
        const { token, tokenHash } = createOneTimeToken();
        user.passwordResetTokenHash = tokenHash;
        user.passwordResetExpiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000);
        await user.save();
        await sendPasswordResetEmail(req, user, token);
    }

    return res.status(200).json(genericResponse);
}

// ==================== RESET PASSWORD ====================
async function handleResetPassword(req, res) {
    const token = String(req.body?.token || '');
    const password = req.body?.password;

    const passwordError = validatePasswordPolicy(password);
    if (passwordError) {
        return res.status(400).json({ success: false, error: passwordError });
    }

    if (!token) {
        return res.status(400).json({ success: false, error: 'Reset link is invalid or expired.' });
    }

    const user = await User.findOne({
        passwordResetTokenHash: hashToken(token),
        passwordResetExpiresAt: { $gt: new Date() }
    }).select('+password');

    if (!user) {
        return res.status(400).json({ success: false, error: 'Reset link is invalid or expired.' });
    }

    user.password = password;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save();

    return res.status(200).json({ success: true, message: 'Password reset successfully. Please sign in with your new password.' });
}


function getAuthenticatedRequestUser(req) {
    const token = getRequestToken(req);
    if (!token) return null;
    return verifyToken(token);
}

function initialTopics(body) {
    const picked = sunday.on && body.sundayPlace === true;
    if (!picked && body.updates !== true) return {};
    return {
        emailNotifications: { enabled: true, newFeatures: body.updates === true, ...(picked && { sundayPlace: true }) },
        ...(picked && { sundayClosed: true })
    };
}

function canOfferSunday(user) {
    const prefs = user.emailNotifications;
    return Boolean(user.emailVerified && isValidEmail(user.email) && !user.sundayClosed &&
        !prefs?.unsubscribedAt && !prefs?.sundayPlace && !(user.sundayAskedAt > Date.now() - 7 * 86400000));
}

function anyTopic(prefs) {
    return Boolean(prefs.sundayPlace || prefs.newFeatures || prefs.commentReplies || prefs.tournamentUpdates);
}

function pickNotificationPreferenceUpdates(body = {}) {
    const allowedKeys = ['enabled', 'newFeatures', 'commentReplies', 'tournamentUpdates'];
    const updates = {};
    if (sunday.on && typeof body.sundayPlace === 'boolean') updates.sundayPlace = body.sundayPlace;

    allowedKeys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(body, key)) {
            updates[key] = Boolean(body[key]);
        }
    });

    return updates;
}

// ==================== NOTIFICATION PREFERENCES ====================
async function handleGetNotificationPreferences(req, res) {
    const authUser = getAuthenticatedRequestUser(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const user = await requestAccount(req, authUser.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    return res.status(200).json({
        success: true,
        data: {
            emailNotifications: normalizeNotificationPreferences(user.emailNotifications || {})
        }
    });
}

async function handleUpdateNotificationPreferences(req, res) {
    const authUser = getAuthenticatedRequestUser(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const user = await requestAccount(req, authUser.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    if (user.passwordChangedAt && signedBefore(getRequestToken(req), user.passwordChangedAt)) {
        return res.status(401).json({ success: false, error: 'Log in again.' });
    }
    if (sunday.on && req.body?.sundayPrompt === 'show') {
        const shown = canOfferSunday(user) && await User.updateOne({
            _id: user._id, emailVerified: true, sundayClosed: { $ne: true },
            'emailNotifications.unsubscribedAt': null, 'emailNotifications.sundayPlace': { $ne: true },
            $or: [{ sundayAskedAt: null }, { sundayAskedAt: { $lte: new Date(Date.now() - 7 * 86400000) } }]
        }, { $set: { sundayAskedAt: new Date() } });
        return res.status(200).json({ success: true, data: { show: Boolean(shown.modifiedCount) } });
    }
    const current = user.emailNotifications?.toObject() || {};
    const updates = pickNotificationPreferenceUpdates(req.body || {});
    if (updates.sundayPlace && (!user.emailVerified || !isValidEmail(user.email))) {
        return res.status(400).json({ success: false, error: 'Confirm your email first' });
    }
    if (current.unsubscribedAt || updates.enabled === false || 'sundayPlace' in updates ||
        (sunday.on && req.body?.sundayPrompt === 'dismiss')) user.sundayClosed = true;
    if (updates.sundayPlace) {
        // Switching on just this topic cannot revive older, paused subscriptions.
        if (!current.enabled || current.unsubscribedAt) {
            for (const key of ['newFeatures', 'commentReplies', 'tournamentUpdates']) updates[key] ??= false;
        }
        updates.enabled = true;
    }
    if (updates.enabled === false && user.emailNotifications?.sundayPlace) updates.sundayPlace = false;
    if ('enabled' in updates) {
        updates.unsubscribedAt = updates.enabled ? null : (current.unsubscribedAt || new Date());
    } else if (Object.keys(updates).length && !anyTopic({ ...current, ...updates })) {
        updates.enabled = false;
    }
    for (const [key, value] of Object.entries(updates)) user.set('emailNotifications.' + key, value);
    if (user.isModified()) await user.save();

    return res.status(200).json({
        success: true,
        message: 'Notification preferences updated',
        data: {
            emailNotifications: normalizeNotificationPreferences(user.emailNotifications || {})
        }
    });
}

// ==================== PUBLIC UNSUBSCRIBE ====================
async function handleUnsubscribe(req, res) {
    const token = String(req.query.token || req.body?.token || '');
    const payload = verifyUnsubscribeToken(token);

    if (!payload?.userId || (!payload.email && !payload.addressTag)) {
        return res.status(400).json({ success: false, error: 'Unsubscribe link is invalid.' });
    }

    const user = await User.findOne({ _id: payload.userId });
    if (!user || (payload.addressTag ? addressTag(user.email) !== payload.addressTag : user.email !== normalizeIdentifier(payload.email))) {
        return res.status(404).json({ success: false, error: 'User not found.' });
    }

    const onlyPlace = payload.scope === 'sundayPlace';
    user.sundayClosed = true;
    user.set('emailNotifications.sundayPlace', false);
    if (!onlyPlace) {
        for (const key of ['newFeatures', 'commentReplies', 'tournamentUpdates']) user.set('emailNotifications.' + key, false);
        user.set('emailNotifications.unsubscribedAt', new Date());
    }
    if (!anyTopic(user.emailNotifications)) user.set('emailNotifications.enabled', false);
    await user.save();

    const message = onlyPlace ? 'Your Sunday place emails have stopped.' : 'You have been unsubscribed from notification emails.';
    if (req.method === 'GET' && !(req.headers.accept || '').includes('application/json')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send('<!doctype html><html><head><title>Unsubscribed</title></head><body><h1>You are unsubscribed</h1><p>' + message + '</p><p>You can opt back in from your profile settings.</p></body></html>');
    }
    return res.status(200).json({ success: true, message });
}

// ==================== ME ====================
async function weekForPage(req, user) {
    const game = req.headers['x-extreme'] === '1';
    if ((!game && !user) || require('../astro/src/lib/week.mjs').weekOf(Date.now()) < 2) return {};
    try {
        if (!user) await connectToDatabase();
        const winner = require('../lib/week-winner');
        const row = await winner.current();
        const flag = winner.badge(row, user);
        if (!game || !row?.animal) return flag;
        const featured = await winner.feature(row);
        if (!featured) return flag;
        return { ...flag, weekFight: { animal: row.animal, name: featured.player?.username, picked: featured.picked, ends: featured.ends } };
    } catch { return {}; }
}

async function handleMe(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const token = getRequestToken(req);
    // Every page asks "who am I?" on load. A visitor with no session is a normal answer, not an
    // error: 200 with no user, so guests' browsers do not log a failed request on every page.
    if (!token) {
        return res.status(200).json({ success: true, data: { user: null, ...await weekForPage(req) } });
    }

    const active = verifyToken(token);
    const decoded = active || renewalCandidate(token);
    const expired = () => res.status(401).json({ success: false, error: 'Invalid or expired token' });
    if (!decoded) return expired();

    await connectToDatabase();
    const user = await requestAccount(req, decoded.id);
    if (!active && (!longSession(user) || (user.passwordChangedAt && signedBefore(token, user.passwordChangedAt)))) return expired();
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    // A new password ends every session from before it.
    if (user.passwordChangedAt && signedBefore(token, user.passwordChangedAt)) {
        clearAuthCookie(res);
        return res.status(200).json({ success: true, data: { user: null } });
    }

    // The owner's account becomes an admin; a name that breaks the name rules
    // asks its player to rename. Neither may break the page load.
    try {
        await ensureProfileCard(User, user);
        await ensureOwnerRole(user);
        await flagBrokenName(user);
    } catch (error) {
        console.warn('me: moderation update failed:', error.message);
    }

    if (!active && !longSession(user)) return expired();

    // An account the owner left out of tracking tells its browser, so that
    // browser stops sending page views even when logged out later.
    let untracked = false;
    try {
        const { getTrackingSettings, isIgnoredAccount } = require('../lib/tracking-settings');
        untracked = isIgnoredAccount(await getTrackingSettings(), { userId: user._id, username: user.username });
    } catch (error) {
        console.warn('me: tracking settings unavailable:', error.message);
    }

    // The seven days start over with each day's visit, so someone who plays every day is never signed out
    // in the middle of a streak. Somebody who signed up past the Worker comes with a key and has no cookie yet (scripts/together.js).
    let session = token;
    if (sessionAge(token) > TOKEN_RENEW_AFTER_MS || !parseCookies(req)[AUTH_COOKIE_NAME]) {
        session = signSessionToken(user);
        setAuthCookie(res, session, user);
    }

    res.status(200).json({
        success: true,
        data: {
            user: { ...buildUserPayload(user), connectProvider: await accountLink.offer(user), ...await weekForPage(req, user), untracked, unseen: await require('../lib/news').unseen(user) },
            token: session
        }
    });
}

// ==================== GET PROFILE ====================
// "Player 37", or null. A profile never fails over it.
const numberOf = (userId) => playerNumbers().then(({ of }) => of(userId)).catch(() => null);

async function handleGetProfile(req, res) {
    const token = getRequestToken(req);
    if (!token) {
        return res.status(401).json({ success: false, error: 'No token provided' });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    }

    // The password is loaded only to say whether there is one (Delete account asks for it, or for the username).
    const user = await User.findById(decoded.id).select('+password');
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    await ensureProfileCard(User, user);

    // New XP system: xp is already progress toward next level
    const { xp: xpProgress, xpToNext: xpNeeded } = progressOf(user);
    const kept = await keptFor(user, true);

    res.status(200).json({
        success: true,
        data: {
            user: {
                ...buildUserPayload(user, kept),
                ...showcase(user.economy, { own: true, kept }),
                number: await numberOf(user._id),
                xpToNext: xpNeeded,
                xpProgress,
                xpNeeded,
                xpPercentage: xpNeeded === Infinity ? 100 : Math.min(100, Math.round((xpProgress / xpNeeded) * 100))
            }
        }
    });
}

// ==================== UPDATE PROFILE ====================
async function handleUpdateProfile(req, res) {
    const token = getRequestToken(req);
    if (!token) {
        return res.status(401).json({ success: false, error: 'No token provided' });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    }

    const user = await requestAccount(req, decoded.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    const { displayName, username, profileAnimal } = req.body || {};
    const choosingName = needsPublicName(user);
    const originalUsername = user.username;
    if (req.body?.firstChoice === true && !choosingName) {
        return res.status(409).json({ success: false, code: 'already_chosen', error: 'Your name has already been saved.' });
    }
    if (req.body?.firstChoice === true && (typeof username !== 'string' || isMachineName(username.trim()))) {
        return res.status(400).json({ success: false, error: 'Pick a public username.' });
    }
    if (!choosingName) await ensureProfileCard(User, user);
    let publicNameChanged = false;

    if (username !== undefined && typeof username !== 'string') {
        return res.status(400).json({ success: false, error: 'Username must be text' });
    }
    if (displayName !== undefined && typeof displayName !== 'string') {
        return res.status(400).json({ success: false, error: 'Display name must be text' });
    }

    // Handle username change (login credential) - 3/week limit
    if (username !== undefined && username.trim() !== user.username) {
        const newUsername = username.trim();
        
        // Validate username format
        if (newUsername.length < 3) {
            return res.status(400).json({ success: false, error: 'Username must be at least 3 characters' });
        }
        if (newUsername.length > 20) {
            return res.status(400).json({ success: false, error: 'Username cannot exceed 20 characters' });
        }
        if (!/^[a-zA-Z0-9_]+$/.test(newUsername)) {
            return res.status(400).json({ success: false, error: 'Username can only contain letters, numbers, and underscores' });
        }

        const usernameModeration = validatePublicName(newUsername, { newName: !isOwnerAccount(user) });
        if (!usernameModeration.valid) {
            return res.status(400).json({ success: false, error: usernameModeration.error });
        }

        // Check if username is already taken (by another user)
        const existingUser = await User.findOne({ ...nameQuery(newUsername), _id: { $ne: user._id } });
        if (existingUser) {
            return res.status(400).json({ success: false, error: 'Username is already taken' });
        }

        // Check weekly change limit (3 per week). Moderation-required renames must not
        // trap a user in a blocked state, so they bypass this self-service limit.
        const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const recentChanges = (user.usernameChanges || []).filter(
            change => new Date(change.changedAt) > oneWeekAgo
        );
        
        if (!choosingName && !isNameHidden(user) && recentChanges.length >= 3) {
            const oldestChange = recentChanges[0];
            const resetDate = new Date(new Date(oldestChange.changedAt).getTime() + 7 * 24 * 60 * 60 * 1000);
            return res.status(400).json({ 
                success: false, 
                error: `You can only change your username 3 times per week. Try again ${resetDate.toLocaleDateString()}.`,
                usernameChangesRemaining: 0,
                resetDate: resetDate.toISOString()
            });
        }

        if (isMachineName(originalUsername)) user.startedAs = originalUsername;
        user.nameHistory = [...(user.nameHistory || []), { oldUsername: originalUsername, newUsername, changedAt: new Date() }];
        if (!choosingName) {
            user.usernameChanges = recentChanges;
            user.usernameChanges.push({ oldUsername: user.username, newUsername, changedAt: new Date() });
        }

        // Update username
        if (displayName === undefined && contactIn(user.displayName, { name: true })) user.displayName = newUsername;
        user.username = newUsername;
        publicNameChanged = true;
    }

    // Handle display name change - unlimited
    if (displayName !== undefined && displayName !== user.displayName) {
        const newDisplayName = displayName.trim();
        
        // Basic validation for display name
        if (newDisplayName.length < 1) {
            return res.status(400).json({ success: false, error: 'Display name cannot be empty' });
        }
        if (newDisplayName.length > 30) {
            return res.status(400).json({ success: false, error: 'Display name cannot exceed 30 characters' });
        }

        const displayNameModeration = validatePublicName(newDisplayName, { newName: !isOwnerAccount(user) });
        if (!displayNameModeration.valid) {
            return res.status(400).json({ success: false, error: displayNameModeration.error });
        }
        if (newDisplayName !== user.username && await standInTaken(User, newDisplayName, user._id)) {
            return res.status(400).json({ success: false, error: 'That name is already taken.' });
        }
        
        user.displayName = newDisplayName;
        publicNameChanged = true;
    }

    // Clear forced rename moderation once the user has successfully saved allowed
    // public names. This only updates moderation metadata and keeps account history,
    // XP, votes, comments, and other linked records intact.
    // An admin's censor clears only once each censored name has actually changed.
    if (user.requiresUsernameChange && publicNameChanged) {
        const usernameModeration = validatePublicName(user.username);
        const displayNameModeration = validatePublicName(user.displayName || user.username);
        const usernameChanged = !user.previousModeratedUsername || user.username !== user.previousModeratedUsername;
        const displayNameChanged = !user.previousModeratedDisplayName || (user.displayName || user.username) !== user.previousModeratedDisplayName;

        if (usernameModeration.valid && displayNameModeration.valid && usernameChanged && displayNameChanged) {
            user.requiresUsernameChange = false;
            user.moderationReason = null;
            user.moderatedAt = null;
            user.moderatedBy = null;
            user.previousModeratedUsername = null;
            user.previousModeratedDisplayName = null;
        }
    }

    if (choosingName && username !== undefined && !isMachineName(user.username)) {
        user.displayName = user.username;
        user.$where = { username: originalUsername, publicNameChosen: user.publicNameChosen ?? { $exists: false }, requiresUsernameChange: { $ne: true } };
        user.publicNameChosen = true;
        // Only an explicit, unchecked-by-default choice can subscribe a new player.
        if (hasRealEmail(user) && !user.emailNotifications?.unsubscribedAt) {
            const topics = initialTopics(req.body || {});
            if (topics.emailNotifications) {
                user.set('emailNotifications.enabled', true);
                if (topics.emailNotifications.newFeatures) user.set('emailNotifications.newFeatures', true);
                if (topics.sundayClosed) {
                    user.set('emailNotifications.sundayPlace', true);
                    user.sundayClosed = true;
                }
            }
        }
    }

    // Update profile animal
    if (profileAnimal !== undefined) {
        if (profileAnimal !== null && (typeof profileAnimal !== 'string' || !profileAnimal.trim() || profileAnimal.length > 100)) {
            return res.status(400).json({ success: false, error: 'Invalid profile animal' });
        }
        if (profileAnimal === null) {
            user.profileAnimal = null;
        } else {
            const canonicalAnimal = canonicalProfileAnimal(profileAnimal.trim());
            if (!canonicalAnimal) return res.status(400).json({ success: false, error: 'Unknown profile animal' });
            const { cardFor } = require('../lib/collection');
            const slug = cardFor(canonicalAnimal).slug;
            if (!normalizeCollection(user.economy).cards[slug] && !(await keptFor(user, true))[slug]) {
                return res.status(403).json({ success: false, error: 'Collect this animal’s card before using it as your profile picture.', code: 'card_required' });
            }
            user.profileAnimal = canonicalAnimal;
        }
    }

    try {
        await user.save();
    } catch (error) {
        if (choosingName && error.name === 'DocumentNotFoundError') return res.status(409).json({ success: false, code: 'already_chosen' });
        if (error?.code === 11000) return res.status(409).json({ success: false, error: 'Username is already taken' });
        throw error;
    }

    // Refresh the cookie as well as the in-page token so events use the new name immediately.
    const refreshedToken = user.username !== originalUsername ? signSessionToken(user) : null;
    if (refreshedToken) {
        setAuthCookie(res, refreshedToken, user);
        await recordSiteEvent('profile_update', { username: user.username, oldName: originalUsername, newName: user.username }, req, user._id);
    }
    res.setHeader('Cache-Control', 'private, no-store');

    // Calculate username changes remaining this week
    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentChanges = (user.usernameChanges || []).filter(
        change => new Date(change.changedAt) > oneWeekAgo
    );
    const usernameChangesRemaining = Math.max(0, 3 - recentChanges.length);

    // New XP system: xp is already progress toward next level
    const { xp: xpProgress, xpToNext: xpNeeded } = progressOf(user);

    res.status(200).json({
        success: true,
        message: 'Profile updated successfully',
        data: {
            ...(refreshedToken ? { token: refreshedToken } : {}),
            user: {
                ...buildUserPayload(user),
                xpToNext: xpNeeded,
                usernameChangesRemaining,
                xpProgress,
                xpNeeded,
                xpPercentage: xpNeeded === Infinity ? 100 : Math.min(100, Math.round((xpProgress / xpNeeded) * 100))
            }
        }
    });
}


// ==================== ADMIN FLAG RENAME ====================
async function handleFlagRename(req, res) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];

    const decoded = verifyToken(token);
    if (!decoded) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    }

    const adminUser = await requestAccount(req, decoded.id);
    if (!adminUser) {
        return res.status(401).json({ success: false, error: 'Admin user not found' });
    }

    if (adminUser.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Admin access required' });
    }

    const { userId, username, reason } = req.body || {};
    if (!userId && !username) {
        return res.status(400).json({ success: false, error: 'Provide userId or username to flag' });
    }

    const targetQuery = userId
        ? { _id: userId }
        : nameQuery(username);

    const targetUser = await User.findOne(targetQuery);
    if (!targetUser) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    targetUser.requiresUsernameChange = true;
    targetUser.moderationReason = String(reason || 'Public name requires moderation review').trim();
    targetUser.moderatedAt = new Date();
    targetUser.moderatedBy = adminUser._id;
    targetUser.previousModeratedUsername = targetUser.username;
    targetUser.previousModeratedDisplayName = targetUser.displayName || targetUser.username;

    await targetUser.save();

    return res.status(200).json({
        success: true,
        message: 'User flagged for required rename',
        data: {
            user: {
                id: targetUser._id,
                username: targetUser.username,
                displayName: targetUser.displayName || targetUser.username,
                role: targetUser.role,
                requiresUsernameChange: Boolean(targetUser.requiresUsernameChange),
                moderationReason: targetUser.moderationReason,
                moderatedAt: targetUser.moderatedAt,
                moderatedBy: targetUser.moderatedBy,
                previousModeratedUsername: targetUser.previousModeratedUsername
            }
        }
    });
}

// ==================== REWARDS ====================
async function handleRewards(req, res) {
    // Verify authentication
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const user = verifyToken(token);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    if (req.method === 'GET') {
        // Get user's current progression
        const dbUser = await requestAccount(req, user.id);
        
        if (!dbUser) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }

        return res.status(200).json({
            success: true,
            data: buildProgressionPayload(dbUser)
        });
    }

    if (req.method === 'POST') {
        return res.status(410).json({
            success: false,
            error: 'Rewards are granted by verified action endpoints and cannot be claimed directly.'
        });
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });
}

// ==================== PRESTIGE ====================
async function handlePrestige(req, res) {
    // Verify authentication
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const user = verifyToken(token);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    // Get current user
    const dbUser = await requestAccount(req, user.id);
    if (!dbUser) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }

    const next = processPrestige(dbUser);
    if (!next) return res.status(400).json({ success: false, error: 'Prestige is not ready.' });
    // Two tabs can show the same badge even when several full climbs are banked.
    if (req.body?.expectedPrestige != null && req.body.expectedPrestige !== next.prestige) {
        return res.status(409).json({ success: false, error: 'Prestige state changed. Refresh your profile and try again.' });
    }
    const coins = next.bonus + next.levelCoins;

    // Apply prestige only if the exact eligibility state we inspected is still
    // current. Concurrent requests can otherwise each award the prestige BP.
    // A missing counter matches zero. A missing climb start is distinct from zero.
    const same = (value) => value || { $in: [0, null] };
    const updatedUser = await User.findOneAndUpdate(
        {
            _id: user.id,
            level: dbUser.level,
            prestige: same(dbUser.prestige),
            xp: same(dbUser.xp),
            lifetimeXp: same(dbUser.lifetimeXp),
            prestigeFrom: dbUser.prestigeFrom ?? null
        },
        {
            $set: {
                level: next.level,
                xp: next.xp,
                prestigeAt: (dbUser.lifetimeXp || 0) + totalXpForLevel(100),
                prestigeFrom: next.prestigeFrom,
                prestige: next.prestige
            },
            $inc: {
                battlePoints: coins
            }
        },
        { returnDocument: 'after' }
    );

    if (!updatedUser) {
        return res.status(409).json({
            success: false,
            error: 'Prestige state changed. Refresh your profile and try again.'
        });
    }

    await recordSiteEvent('prestige', { 
        username: updatedUser.username, 
        prestige: updatedUser.prestige 
    }, req);

    return res.status(200).json({
        success: true,
        data: buildProgressionPayload(updatedUser),
        coins,
        message: `Prestige ${updatedUser.prestige}. You earned ${coins} BP.`
    });
}

// ==================== GET PUBLIC PROFILE ====================
// A shown name like Megalodon2314 leads to its player as well.
function findPublicPlayer(username) {
    return User.findOne(nameQuery(username));
}

async function handleGetPublicProfile(req, res) {
    const username = typeof req.query.username === 'string' ? req.query.username.trim().slice(0, 40) : '';

    if (!username) {
        return res.status(400).json({ success: false, error: 'Username is required' });
    }

    const user = await findPublicPlayer(username);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    if (user.roblox?.userId) await syncPlayer(user, { maxAge: PUBLIC_MAX_AGE });

    // XP calculations
    const { level, xp: xpProgress, xpToNext: xpNeeded } = progressOf(user);
    // A censored name, or one that breaks the name rules, is never shown.
    const hidden = isNameHidden(user);
    const viewer = getAuthenticatedUserFromRequest(req);
    res.setHeader('Cache-Control', 'private, no-store');

    // Return public profile data (no sensitive info like email)
    res.status(200).json({
        success: true,
        data: {
            user: {
                username: hidden ? hiddenName(user).replace(' ', '_').toLowerCase() : publicUsername(user),
                displayName: publicName(user),
                hidden,
                profileAnimal: user.profileAnimal || null,
                level,
                ...(user.prestige > 0 && { prestige: user.prestige }),
                xp: xpProgress,
                xpToNext: xpNeeded,
                xpProgress,
                xpNeeded,
                xpPercentage: xpNeeded === Infinity ? 100 : Math.min(100, Math.round((xpProgress / xpNeeded) * 100)),
                role: user.role,
                // Whether a Roblox account is connected and its game progress; its name only if
                // the player chose to show it (never its id or avatar).
                robloxLinked: Boolean(user.roblox?.userId),
                roblox: publicRoblox(user),
                ...publicLooks(user),
                ...(await require('../lib/week-winner').medals())(user),
                // Extreme Diff, earned titles, and the card collection
                ...showcase(user.economy, { kept: await keptFor(user, false) }),
                number: await numberOf(user._id),
                // Only for the player looking: is this one of their rivals, and who is ahead.
                you: viewer && !hidden ? await betweenUs(viewer.id, user, await cachedAccount(req, viewer.id)) : null,
                createdAt: user.createdAt
            }
        }
    });
}

// ==================== CARD COLLECTION ====================
// GET ?action=collection              the signed-in player's collection (starter, card of the day, prices)
// GET ?action=collection&username=x   anyone's collection: which cards they have
async function handleCollection(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const username = typeof req.query.username === 'string' ? req.query.username.trim().slice(0, 40) : '';
    if (username) {
        const fields = 'username displayName profileAnimal economy gameDay roblox robloxGame censoredAt requiresUsernameChange moderationReason censoredBy';
        let user = await User.findOne(nameQuery(username)).select(fields).lean();
        if (!user) return res.status(404).json({ success: false, error: 'Player not found' });
        // A stale game card is refreshed first, so cards from the game show up here too.
        if (user.roblox?.userId && (await syncPlayer(user, { maxAge: PUBLIC_MAX_AGE })).added?.length) {
            user = await User.findById(user._id).select(fields).lean();
        }
        const hidden = isNameHidden(user);
        const kept = await keptFor(user, false);
        const { cards } = normalizeCollection(user.economy, kept);
        return res.status(200).json({
            success: true,
            data: {
                player: publicName(user),
                username: hidden ? null : publicUsername(user),
                ...collectionSummary(user.economy, { kept }),
                cards: Object.fromEntries(Object.entries(cards).map(([slug, { from, hp, rim }]) => [slug, { from, ...(rim && { hp, rim }) }])),
                roblox: robloxBinder(user)
            }
        });
    }
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) return res.status(401).json({ success: false, error: 'Log in to collect cards' });
    let user = await requestAccount(req, authUser.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });
    await ensureProfileCard(User, user);
    const game = user.roblox?.userId ? await syncPlayer(user, { maxAge: OWN_MAX_AGE }) : null;
    if (game?.added?.length) user = await User.findById(authUser.id);
    return res.status(200).json({ success: true, data: { ...collectionForUser(user, Date.now(), await keptFor(user, true)), roblox: robloxBinder(user, game) } });
}

// What the binder shows from the Roblox game: each animal's level, stars and ascensions there, and
// the cards just brought over.
function robloxBinder(user, game = null) {
    if (!user?.roblox?.userId) return { linked: false };
    const snapshot = user.robloxGame?.robloxId === user.roblox.userId ? user.robloxGame.snapshot : null;
    return {
        linked: true,
        levels: snapshot?.animals || {},
        count: snapshot?.count || 0,
        total: snapshot?.total || 0,
        playing: Boolean(snapshot?.playing),
        at: user.robloxGame?.at || null,
        added: (game?.added || []).map((card) => card.slug),
        error: game?.error || null
    };
}

// POST ?action=collect { op: 'starter', slug } | { op: 'daily' } | { op: 'buy', slug }
async function handleCollect(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) return res.status(401).json({ success: false, error: 'Log in to collect cards' });
    const body = req.body || {};
    const slug = typeof body.slug === 'string' ? body.slug.trim().slice(0, 80) : '';
    try {
        let result;
        if (body.op === 'starter') result = await claimStarter(authUser.id, slug);
        else if (body.op === 'daily') result = await claimDailyCard(authUser.id);
        else if (body.op === 'buy') result = await buyCard(authUser.id, slug);
        else return res.status(400).json({ success: false, error: 'Unknown card action' });
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        if (error instanceof RewardError) return res.status(error.status).json({ success: false, error: error.message });
        if (error?.code === 11000) return res.status(409).json({ success: false, error: 'Already claimed.' });
        throw error;
    }
}

// ==================== ADMIN (/admin) ====================
// GET  ?action=admin&op=summary|users&filter=&q=&page=  players and name checks
// POST ?action=admin { op: censor|restore|mute|unmute|rename|role, userId, ... }
// Admins and moderators only (lib/admin.js says who can do what).
async function handleAdmin(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const actor = await requestAccount(req, authUser.id);
    if (!actor || (actor.passwordChangedAt && signedBefore(getRequestToken(req), actor.passwordChangedAt))) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    await ensureOwnerRole(actor);
    if (actor.role !== 'admin' && actor.role !== 'moderator') {
        return res.status(403).json({ success: false, error: 'Admins only' });
    }

    try {
        if (req.method === 'GET') {
            const op = String(req.query.op || 'users');
            if (op === 'codex') {
                return res.status(200).json({ success: true, data: await ownerInbox(actor) });
            }
            if (op === 'summary') {
                return res.status(200).json({ success: true, data: { ...(await adminSummary(actor)), you: { role: actor.role, owner: isOwnerAccount(actor) } } });
            }
            if (op === 'player') {
                return res.status(200).json({ success: true, data: await playerDetails(actor, req.query.name, req.query.accountId) });
            }
            if (op === 'check') {
                // Try a name against the name rules without saving anything.
                const name = String(req.query.name || '').slice(0, 40);
                const asNew = validatePublicName(name, { newName: true });
                const asExisting = validatePublicName(name);
                return res.status(200).json({ success: true, data: { name, allowed: asNew.valid, category: asNew.category || null, reservedOnly: !asNew.valid && asExisting.valid } });
            }
            const data = await listUsers({ q: req.query.q, filter: String(req.query.filter || 'all'), page: req.query.page, sort: req.query.sort, topic: req.query.topic }, actor);
            return res.status(200).json({ success: true, data });
        }

        const budget = await consumeRateLimit({ scope: 'admin-action', identity: String(actor._id), max: 120, windowMs: 60 * 1000 });
        if (!budget.allowed) {
            return res.status(429).json({ success: false, error: 'Too many changes at once. Wait a minute.' });
        }
        if (req.body?.op === 'codex') {
            return res.status(200).json({ success: true, data: await ownerInbox(actor, req.body) });
        }
        if (req.body?.op === 'send-update') {
            return res.status(200).json({ success: true, data: await sendPlayerUpdate(actor, req.body) });
        }
        const user = await runAction(actor, req.body || {});
        console.log(`admin: ${actor.username} ${String(req.body?.op || '')} ${user.username}`);
        return res.status(200).json({ success: true, data: { user } });
    } catch (error) {
        if (error instanceof AdminError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}

// ==================== ABS ORIGINALS (/shows) ====================
// What the signed-in player has watched and followed.
async function handleShows(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const user = await requestAccount(req, authUser.id);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    return res.status(200).json({ success: true, data: showsForUser(user) });
}

const WATCH_PURPOSE = 'episode-watch';

// watch-start { episode } -> a signed ticket; watch { ticket } pays once the
// episode has had time to play (most of its length); follow { platform } pays
// once per social account.
async function handleShowReward(req, res, action) {
    res.setHeader('Cache-Control', 'private, no-store');
    const authUser = getAuthenticatedUserFromRequest(req);
    if (!authUser) {
        return res.status(401).json({ success: false, error: 'Log in to earn BattlePoints.' });
    }
    const body = req.body || {};

    try {
        if (action === 'watch-start') {
            const episode = EPISODE_BY_ID.get(String(body.episode || ''));
            if (!episode) return res.status(400).json({ success: false, error: 'Unknown episode' });
            const ticket = signToken({ purpose: WATCH_PURPOSE, uid: String(authUser.id), ep: episode.id, at: Date.now() }, { expiresIn: '6h' });
            return res.status(200).json({ success: true, data: { ticket, minSeconds: minWatchSeconds(episode) } });
        }

        if (action === 'watch') {
            const ticket = verifyPurposeToken(body.ticket, WATCH_PURPOSE);
            const episode = ticket ? EPISODE_BY_ID.get(ticket.ep) : null;
            if (!ticket || !episode || ticket.uid !== String(authUser.id)) {
                return res.status(400).json({ success: false, error: 'Play the episode to earn its reward.' });
            }
            const waited = (Date.now() - Number(ticket.at)) / 1000;
            if (!(waited >= minWatchSeconds(episode))) {
                return res.status(409).json({ success: false, error: 'Watch the episode to the end to earn its reward.' });
            }
            const result = await awardUserReward({ userId: authUser.id, action: 'episode_watch', sourceId: episode.id });
            return res.status(200).json({ success: true, data: { ...result, episode: episode.id } });
        }

        const platform = String(body.platform || '');
        if (!FOLLOW_PLATFORMS.includes(platform)) {
            return res.status(400).json({ success: false, error: 'Unknown account' });
        }
        const result = await awardUserReward({ userId: authUser.id, action: 'social_follow', sourceId: platform });
        return res.status(200).json({ success: true, data: { ...result, platform } });
    } catch (error) {
        if (error instanceof RewardError) {
            return res.status(error.status).json({ success: false, error: error.message });
        }
        throw error;
    }
}
