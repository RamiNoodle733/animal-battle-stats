/**
 * Auth Utilities
 * JWT token verification and user authentication helpers
 */

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_ALGORITHM = 'HS256';

if (!JWT_SECRET) {
    throw new Error('Please define the JWT_SECRET environment variable inside .env.local or Vercel Environment Variables');
}

/**
 * Verify a JWT token and return the decoded user data
 * @param {string} token - JWT token to verify
 * @returns {object|null} - Decoded user data or null if invalid
 */
const LONG_SESSION_SECONDS = 400 * 86400;

function verifyToken(token) {
    return session(token, false);
}

// Only the me handler may use this, and must check the current account before renewing.
function renewalCandidate(token) {
    return session(token, true);
}

function session(token, renewing) {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            algorithms: [JWT_ALGORITHM], ignoreExpiration: renewing
        });
        // Purpose tokens (OAuth state and the like) are never sessions.
        if (!decoded || typeof decoded !== 'object' || decoded.purpose || !decoded.userId || !decoded.username) {
            return null;
        }
        if (renewing) {
            const now = Date.now();
            const age = now - decoded.iat * 1000;
            if (!Number.isFinite(decoded.exp) || decoded.exp * 1000 > now
                || !Number.isInteger(decoded.iat) || age < 0 || age > LONG_SESSION_SECONDS * 1000) return null;
        }
        return {
            id: decoded.userId,
            username: decoded.username,
            ...(decoded.connect?.until > Date.now() && { connect: decoded.connect })
        };
    } catch (_error) {
        return null;
    }
}

// How long ago a session token that verifyToken() accepted was signed, in milliseconds.
function sessionAge(token, now = Date.now()) {
    return now - (Number(jwt.decode(token)?.iat) || 0) * 1000;
}

// Whether it was signed before `date`. Older sessions only recorded whole seconds.
function signedBefore(token, date) {
    const decoded = jwt.decode(token);
    if (Number.isFinite(decoded?.signedAt)) return decoded.signedAt < +new Date(date);
    return (Number(decoded?.iat) || 0) < Math.floor(new Date(date).getTime() / 1000);
}

function signToken(payload, options = {}) {
    return jwt.sign(payload, JWT_SECRET, {
        ...options,
        algorithm: JWT_ALGORITHM
    });
}

/**
 * Verify a short-lived token signed for one purpose (e.g. 'roblox-oauth').
 * @returns {object|null} - The decoded payload, or null if invalid, expired or for another purpose
 */
function verifyPurposeToken(token, purpose) {
    if (typeof token !== 'string' || !token || !purpose) return null;
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
        return decoded && typeof decoded === 'object' && decoded.purpose === purpose ? decoded : null;
    } catch (_error) {
        return null;
    }
}

/**
 * Extract token from Authorization header
 * @param {string} authHeader - Authorization header value
 * @returns {string|null} - Token or null
 */
function extractToken(authHeader) {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return null;
    }
    return authHeader.split(' ')[1];
}

/**
 * Middleware-style auth check for API routes
 * @param {object} req - Request object
 * @returns {object|null} - User data or null if not authenticated
 */
function extractCookieToken(cookieHeader) {
    if (typeof cookieHeader !== 'string') return null;
    const cookie = cookieHeader
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith('abs_auth_token='));

    if (!cookie) {
        return null;
    }

    try {
        return decodeURIComponent(cookie.slice('abs_auth_token='.length));
    } catch (_error) {
        return null;
    }
}

function getAuthUser(req) {
    const headers = req?.headers || {};
    const token = extractToken(headers.authorization) || extractCookieToken(headers.cookie);
    
    if (!token) {
        return null;
    }
    
    return verifyToken(token);
}

// The account clock runs before the handler. Share its full result (including
// a miss) on this request only. Transactions and password checks read afresh.
const account = Symbol('account');
function fromClock(req, id, row) {
    req[account] = { id: String(id), row };
}

function cachedAccount(req, id) {
    const saved = req[account];
    if (saved?.id !== String(id)) return;
    // A missing password was deliberately excluded, not evidence the account has none.
    return saved.result ||= Promise.resolve(saved.row && require('./models/User').hydrate(saved.row, { password: 0 }));
}

function requestAccount(req, id, load) {
    const User = require('./models/User');
    if (req[account]?.id !== String(id)) {
        req[account] = { id: String(id), result: Promise.resolve(load ? load() : User.findById(id)) };
    }
    return cachedAccount(req, id);
}

async function authorizeRequest(req, allowedRoles = []) {
    const auth = getAuthUser(req);
    if (!auth) {
        return { ok: false, status: 401, error: 'Authentication required' };
    }

    const user = await requestAccount(req, auth.id);
    if (!user) {
        return { ok: false, status: 401, error: 'Authenticated user no longer exists' };
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        return { ok: false, status: 403, error: 'Insufficient permissions' };
    }

    return { ok: true, auth, user };
}

// Roblox and name-only accounts have no email. Each gets a
// unique address on the reserved .invalid TLD (RFC 2606), so nothing can ever be
// delivered to it; the API reports these accounts as having no email.
const NO_EMAIL_DOMAIN = 'no-email.invalid';

function normalizeIdentifier(value) {
    return String(value || '').trim().toLowerCase();
}

function hasRealEmail(user) {
    const address = normalizeIdentifier(user?.email).replace(/\.+$/, '');
    return Boolean(address) && !address.endsWith(`@${NO_EMAIL_DOMAIN}`) && !address.endsWith(`.${NO_EMAIL_DOMAIN}`);
}

function isValidEmail(value) {
    return typeof value === 'string'
        && value.length <= 254
        && hasRealEmail({ email: value })
        && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

module.exports = {
    NO_EMAIL_DOMAIN, normalizeIdentifier, hasRealEmail, isValidEmail,
    verifyToken, renewalCandidate, LONG_SESSION_SECONDS,
    extractToken,
    extractCookieToken,
    getAuthUser,
    authorizeRequest,
    requestAccount, fromClock, cachedAccount,
    sessionAge,
    signToken,
    signedBefore,
    verifyPurposeToken
};
