/**
 * Site events: every tracked event (a page view, a sign-up, a vote, a comment,
 * a tournament) is stored in SiteActivity, which the owner's Events page and
 * the community statistics read.
 *
 * Events are stored and nothing else. Until 4.26 each one was also posted to a
 * Discord channel and a Slack channel; that feed was removed in 4.27.0 and no
 * event leaves the site's own database now.
 */

const { logSiteActivity, sanitizeEventData, sanitizeReferrer } = require('./activity-logger');
const { getTrackingSettings, isIgnoredAccount } = require('./tracking-settings');

/**
 * Parse user agent to get device/browser info
 */
function parseUserAgent(ua) {
    if (!ua) return { device: 'Unknown', browser: 'Unknown', os: 'Unknown' };

    // Detect device type
    let device = 'Desktop';
    if (/Mobile|Android|iPhone|iPad|iPod/i.test(ua)) {
        device = /iPad/i.test(ua) ? 'Tablet' : 'Mobile';
    }

    // Detect browser
    let browser = 'Unknown';
    if (/Chrome/i.test(ua) && !/Edg/i.test(ua)) browser = 'Chrome';
    else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
    else if (/Firefox/i.test(ua)) browser = 'Firefox';
    else if (/Edg/i.test(ua)) browser = 'Edge';
    else if (/Opera|OPR/i.test(ua)) browser = 'Opera';

    // Detect OS
    let os = 'Unknown';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';

    return { device, browser, os };
}

/**
 * Extract location info from Vercel request headers
 */
function getLocationFromRequest(req) {
    if (!req || !req.headers) return null;

    const city = req.headers['x-vercel-ip-city'] || null;
    const country = req.headers['x-vercel-ip-country'] || null;
    const region = req.headers['x-vercel-ip-country-region'] || null;

    let decodedCity = null;
    if (city) {
        try {
            decodedCity = decodeURIComponent(city);
        } catch (_error) {
            decodedCity = city;
        }
    }

    if (!decodedCity && !country) return null;

    let locationStr = '';
    if (decodedCity) locationStr += decodedCity;
    if (region) locationStr += (locationStr ? ', ' : '') + region;
    if (country) locationStr += (locationStr ? ', ' : '') + country;

    return {
        city: decodedCity,
        region,
        country,
        formatted: locationStr || 'Unknown'
    };
}

/**
 * Extract detailed request info
 */
function getRequestDetails(req) {
    if (!req || !req.headers) return {};

    const ua = req.headers['user-agent'] || '';
    const parsed = parseUserAgent(ua);
    const referer = sanitizeReferrer(req.headers['referer'] || req.headers['referrer'] || null);
    return {
        device: parsed.device,
        browser: parsed.browser,
        os: parsed.os,
        referer
    };
}

// The signed-in account behind a request (lib/auth needs its secret, so it loads here).
function requestUser(req) {
    if (!req?.headers) return null;
    try {
        return require('./auth').getAuthUser(req);
    } catch {
        return null;
    }
}

/**
 * Stores one site event. `req`, when given, adds where the request came from
 * (approximate location, device, browser) and who was signed in. `accountId` names the
 * account when the request can't: at sign-up and log-in, and for rewards. Never pass one a browser sent.
 * Never throws: a failed write is logged and reported in the result.
 */
async function recordSiteEvent(eventType, data, req = null, accountId = null) {
    try {
        // Accounts the owner left out are not tracked at all.
        const settings = await getTrackingSettings();
        const account = requestUser(req);
        const userId = accountId ? String(accountId) : account?.id;
        if (isIgnoredAccount(settings, { userId, username: data?.username || data?.user || account?.username })) {
            return { success: true, inserted: false, skipped: true, reason: 'ignored-account' };
        }

        const location = req ? getLocationFromRequest(req) : (data.location || null);
        const requestDetails = req ? getRequestDetails(req) : {};
        const safeData = sanitizeEventData(eventType, { ...data, location, ...requestDetails });

        // Persist every tracked event so community analytics can stay cumulative.
        return await logSiteActivity({ eventType, data: safeData, req, source: 'live', accountId: userId });
    } catch (error) {
        console.error('Site event was not recorded:', error.message);
        return { success: false, error: String(error?.message || error || 'Unknown error').slice(0, 500) };
    }
}

module.exports = {
    recordSiteEvent,
    getLocationFromRequest,
    getRequestDetails
};
