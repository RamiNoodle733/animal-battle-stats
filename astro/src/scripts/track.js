// Visit analytics for the site's own event log (Community → Events), as the
// old app sent them: a "site visit" for every page view (page, referrer, screen, language,
// its place in the visit and a random visit id so the server can group them),
// the session visit counter once per visit, a presence heartbeat for "online
// now", and "left site" with the session length and pages viewed when the tab
// closes or goes to another site. The server takes the signed-in player from
// the session cookie.
//
// Event exclusions are view filters in Community; collection includes every account.
const SESSION_KEY = 'abs:session';
const UNTRACKED_KEY = 'abs:untracked';
const NAV_KEY = 'abs:nav';
const LAST_PING_KEY = 'abs:last-presence-ping';
const NOTIFY = '/api/animals?action=notify';
const PING = '/api/community?action=ping';
// The server calls somebody online for two minutes after the last one (api/community.js), and it may wait up to 25 seconds for company (together.js).
const PING_EVERY = 90 * 1000;

const automated = navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed/i.test(navigator.userAgent);
const pagePath = location.pathname.replace(/\/for\/[^/]+\/?$/, '');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

// Retire the old owner exclusion flag: event filtering now affects the view only.
try { localStorage.removeItem(UNTRACKED_KEY); } catch { /* storage blocked */ }
const untracked = document.documentElement?.hasAttribute('data-preview');

function read(key) {
    try { return sessionStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
    try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, value);
    } catch { /* storage blocked */ }
}
function readSession() {
    try { return JSON.parse(read(SESSION_KEY)); } catch { return null; }
}

// Only somebody who was away for a week waits (lib/one-tap.mjs longAway): their visit belongs to their account again once the cookie is renewed.
let away = false;
try { away = localStorage.getItem('abs:in') !== null && Date.now() - Number(localStorage.getItem('abs:seen')) > 6 * 86400000; } catch { /* storage is blocked */ }
const pending = away && document.querySelector?.('[data-player-chip]') && new Promise(resolve => {
    document.addEventListener('abs:user', resolve, { once: true });
    document.addEventListener('abs:guest', resolve, { once: true });
});

async function post(url, body) {
    if (pending) await pending;
    return fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    }).catch(() => {});
}

function duration(seconds) {
    if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
    if (seconds >= 60) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
    return `${seconds}s`;
}

function visitId() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch { /* insecure context */ }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// Counts this page in the current visit, starting a new visit when there is none
// (first page in this tab, or coming back after leaving the site).
function countPage() {
    let current = readSession();
    const fresh = !current || !Number.isFinite(current.start);
    if (fresh) current = { start: Date.now(), pages: 0 };
    if (!current.id) current.id = visitId();
    current.pages = (Number(current.pages) || 0) + 1;
    write(SESSION_KEY, JSON.stringify(current));
    return { current, fresh };
}

let session = null;

// Keep presence current while this tab is visible. Internal navigations share
// the same heartbeat budget, including when each page is a full reload.
let pingTimer = null;
async function ping() {
    if (pending) await pending;
    const now = Date.now();
    const lastPing = Number(read(LAST_PING_KEY)) || 0;
    if (lastPing && now >= lastPing && now - lastPing < PING_EVERY) return;
    write(LAST_PING_KEY, String(now));

    fetch(PING, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
            ...(window.ABS_TOKEN ? { Authorization: `Bearer ${window.ABS_TOKEN}` } : {})
        },
        body: JSON.stringify({ page: pagePath })
    }).catch(() => {});
}
function startPinging() {
    if (pingTimer || document.visibilityState !== 'visible') return;
    ping();
    pingTimer = setInterval(ping, PING_EVERY);
}
function stopPinging() {
    clearInterval(pingTimer);
    pingTimer = null;
}

// Every page view is posted, internal clicks included (each is a full page load).
// The visit counter only counts the first page of a visit.
function pageView(referrer) {
    const counted = countPage();
    session = counted.current;
    // A marker set by the previous page was for getting here; only this page's own marks count.
    write(NAV_KEY, null);
    post(NOTIFY, {
        page: pagePath,
        // Versus names its matchup in the query (?a=human&b=gorilla&na=10).
        search: location.pathname === '/compare' ? (location.search || '') : '',
        // Only a referrer from another site shows in the feed ("Came From").
        referrer,
        screenSize: `${screen.width}x${screen.height}`,
        language: navigator.language || 'Unknown',
        pages: session.pages,
        sessionId: session.id
    });
    if (counted.fresh) post('/api/community?action=visit', {});
    startPinging();
}

if (!automated && !local && !untracked) {
    pageView(document.referrer || 'Direct');

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') startPinging();
        else stopPinging();
    });

    // Moving between pages of this site is not leaving it.
    const markInternal = () => write(NAV_KEY, String(Date.now()));
    const sameOrigin = (url) => {
        try { return new URL(url, location.href).origin === location.origin; } catch { return false; }
    };
    if ('navigation' in window) {
        window.navigation.addEventListener('navigate', (event) => {
            if (sameOrigin(event.destination?.url)) markInternal();
        });
    }
    document.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[href]');
        if (!link || link.target === '_blank' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (sameOrigin(link.href)) markInternal();
    }, true);
    document.addEventListener('submit', markInternal, true);

    addEventListener('pagehide', () => {
        stopPinging();
        if (Date.now() - (Number(read(NAV_KEY)) || 0) < 5000) return;
        const current = readSession() || session;
        const seconds = Math.max(0, Math.round((Date.now() - current.start) / 1000));
        const body = JSON.stringify({
            type: 'site_leave',
            page: pagePath,
            search: location.pathname === '/compare' ? (location.search || '') : '',
            duration: duration(seconds),
            seconds,
            pages: current.pages,
            sessionId: current.id
        });
        if (navigator.sendBeacon) navigator.sendBeacon(NOTIFY, Object.assign(new Blob([body], { type: 'application/json' }), { words: body })); // together.js can't wait to read a blob
        // Coming back later in this tab starts a new visit.
        write(SESSION_KEY, null);
        write(LAST_PING_KEY, null);
    });

    // Back/forward can restore this page from the browser cache without running
    // the script again; that is a page view too (and a new visit after leaving).
    // document.referrer still names the original landing then, so it is not resent.
    addEventListener('pageshow', (event) => {
        if (event.persisted) pageView(null);
    });
}

// The session cookie still identifies the player, so call this before logging out.
export function trackLogout() {
    if (automated || local || untracked) return Promise.resolve();
    return post(NOTIFY, { type: 'logout' });
}

// A signed-in player ran a Versus fight (server rate-limits one per matchup per 5 minutes).
export function trackFight(animal1, animal2) {
    if (automated || local || untracked || !window.ABS_USER) return;
    fetch('/api/rankings?action=fight', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
            ...(window.ABS_TOKEN ? { Authorization: `Bearer ${window.ABS_TOKEN}` } : {})
        },
        body: JSON.stringify({ animal1, animal2 })
    }).catch(() => {});
}
