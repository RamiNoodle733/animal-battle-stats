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
function verifyToken(token) {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            algorithms: [JWT_ALGORITHM]
        });
        // Purpose tokens (OAuth state and the like) are never sessions.
        if (!decoded || typeof decoded !== 'object' || decoded.purpose || !decoded.userId || !decoded.username) {
            return null;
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

// Whether it was signed before `date`. Tokens count in whole seconds.
function signedBefore(token, date) {
    return (Number(jwt.decode(token)?.iat) || 0) < Math.floor(new Date(date).getTime() / 1000);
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

async function authorizeRequest(req, allowedRoles = []) {
    const auth = getAuthUser(req);
    if (!auth) {
        return { ok: false, status: 401, error: 'Authentication required' };
    }

    const User = require('./models/User');
    const user = await User.findById(auth.id);
    if (!user) {
        return { ok: false, status: 401, error: 'Authenticated user no longer exists' };
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        return { ok: false, status: 403, error: 'Insufficient permissions' };
    }

    return { ok: true, auth, user };
}

module.exports = {
    verifyToken,
    extractToken,
    extractCookieToken,
    getAuthUser,
    authorizeRequest,
    sessionAge,
    signToken,
    signedBefore,
    verifyPurposeToken
};
