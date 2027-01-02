// One film can bring Japan's game sixty guests a minute, and all our pages together have 100,000 requests a day at Cloudflare. So on a
// Japanese page a guest asks our server nothing until they want an account: what the page has to know stands in data/quiet-guests.mjs.
// What does have to be asked or counted goes straight to our own server, past Cloudflare's Worker, and costs nothing of that share.
// And where the crowd is, one player in ten or twenty is counted for all of them, with an account or without. Google's report gets everybody.
// It runs in the head, right after together.js and before anybody asks (layouts/Base.astro). docs/tally.md
import * as names from '../../../data/quiet-guests.mjs';
import { calendarDay } from '../../../lib/game-day.mjs';
import { nameIdea, usual } from '../lib/quiet-guest.mjs';

// Our server can't see the cookie at its own address. So it gets what a guest asks, and from an account whatever carries that account's token.
// Who somebody is, signing up, logging in and out are about the cookie and go the usual way.
const OWN = /^\/api\/auth\?action=(?:rare|rare-board|game-record|daily-games|extreme|record|world)(?:&|$)/;
const GUESTS = /^\/api\/(?:auth\?action=(?:me|providers)|community\?action=week)(?:&|$)/;

if (location.hostname === 'animalbattlestats.com' && !navigator.webdriver) {
    const ask = window.fetch.bind(window), beacon = navigator.sendBeacon?.bind(navigator);
    // Back from Google or Roblox, or making an account right here: from that moment on the server is asked about everything.
    let account = /[?&]auth_event=/.test(location.search);
    const quiet = () => { try { return !account && localStorage.getItem('abs:in') === null; } catch { return false; } };

    // Drawn once for each browser. Whoever speaks for a hundred also speaks for ten.
    const many = names.SPEAKS_FOR[location.pathname.replace(/\/$/, '')] || 1;
    let lot = Math.random();
    try { lot = Number(localStorage['abs:lot'] ||= lot.toFixed(4)); } catch { /* storage is blocked */ }
    const speaks = lot * many < 1;

    const told = (u) => /^\/api\/(?:animals\?action=notify|community\?action=(?:visit|ping))$/.test(u);
    const nothing = () => Promise.resolve(new Response(null, { status: 204 }));
    // An account's visit to one of these pages goes into the log once a day. Every further one would cost our server two answers and several commands.
    let again = false;
    const seen = (u) => {
        const key = 'abs:told' + u.slice(u.indexOf('=')) + location.pathname, day = String(Math.floor(Date.now() / 86400000));
        try { const before = localStorage[key] === day; localStorage[key] = day; return before; } catch { return false; }
    };
    // A network that lets nobody through to that address gets everything the usual way.
    let closed = false;
    const straight = (all) => {
        const [u, options] = all;
        return closed ? ask(...all) : ask(names.SERVER + u, { ...options, credentials: 'omit' }).catch((error) => {
            if (options?.signal?.aborted) throw error;
            closed = true;
            return ask(...all);
        });
    };
    // "Still here" goes out once a page, together with its first request. Repeated every minute and a half it would be most of what an account costs.
    let here = false;
    const said = (data, headers) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', ...headers } });
    // A phone's clock can be wrong (syncClock in lib/game-day.mjs). The page's own file knows the time as well, and costs nothing.
    const now = () => ask(location.pathname, { method: 'HEAD', cache: 'no-store' }).then(({ headers }) => {
        const date = headers.get('Date'), day = calendarDay(Date.parse(date));
        return Number.isInteger(day) ? { Date: date, 'X-Game-Day': String(day) } : {};
    }).catch(() => ({}));

    // Every round's end asks whether Google and Roblox can be offered. That hardly ever changes, so one answer does for half an hour, and it is
    // asked for without the headers that make a browser ask first whether it may.
    const WAYS = '/api/auth?action=providers';
    const ways = ([, { signal } = {}]) => {
        try {
            const [at, data] = JSON.parse(localStorage['abs:ways']), age = Date.now() - at;
            if (age >= 0 && age < 1800000) return Promise.resolve(said(data));
        } catch { /* not asked yet */ }
        return straight([WAYS, { signal, headers: { Accept: 'application/json' } }]).then(async (answer) => {
            try { if (answer.ok) localStorage['abs:ways'] = JSON.stringify([Date.now(), await answer.clone().json()]); } catch { /* then the next round asks again */ }
            return answer;
        });
    };

    // Send the first five seconds together. After that the oldest word sets the deadline, even if the player keeps
    // starting new rounds. A finish, a tap or a sign-up waits five seconds at most: X's own browser may close without a word.
    const early = Date.now() + 5000, bag = [], SOON = /finish|hand|sign|share|take|got_|_ans_|vip|missing/;
    let leaving = false, timer, late;
    const empty = () => {
        clearTimeout(timer);
        timer = null;
        const words = bag.splice(0).join(' ');
        return !words || beacon(closed ? '/api/tally' : names.SERVER + '/api/tally', words);
    };
    const count = (words) => {
        // Keep the finish with its names. The relay also caps a body at 1500 characters.
        if (bag.length + words.length > 24) empty();
        for (const word of words) {
            if (bag.length === 24 || bag.join(' ').length + word.length >= 1500) empty();
            bag.push(word);
        }
        if (leaving || document.visibilityState === 'hidden' || bag.length >= 20 || words.some((name) => /^(?:said|gap)_/.test(name))) return empty();
        const wait = early - Date.now(), soon = words.some((name) => SOON.test(name));
        if (soon && late) timer = clearTimeout(timer);
        if (!timer) {
            late = !soon && wait <= 0;
            timer = setTimeout(empty, wait > 0 ? wait : soon ? 5000 : 180000);
        }
        return true;
    };
    window.addEventListener('pagehide', () => { leaving = true; empty(); });
    window.addEventListener('pageshow', () => { leaving = false; });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') empty(); });

    const put = (where, name, value) => { try { Object.defineProperty(where, name, { value, configurable: true, writable: true }); } catch { /* as before */ } };
    put(window, 'fetch', (...all) => {
        const [u, { method = 'GET', headers } = {}] = all;
        if (u === '/api/community?action=ping') {
            if (here) return nothing();
            here = true;
        }
        if (typeof u !== 'string' || !u.startsWith('/api/')) return ask(...all);
        if (!quiet()) {
            if (/=(?:notify|visit)$/.test(u) && !JSON.parse(all[1]?.body || '{}').type && seen(u)) return again = true, nothing();
            return headers?.Authorization && (told(u) || OWN.test(u)) ? straight(all) : ask(...all);
        }
        if (told(u)) return speaks ? ask(...all) : nothing();
        if (method !== 'GET') {
            if (u === '/api/auth?action=world') return straight(all);
            if (u.startsWith('/api/auth?')) account = true;
            return ask(...all);
        }
        // In the daily game the answer also says what last week's best player picked.
        if (u === '/api/auth?action=me' && !document.querySelector('[data-extreme]')) return now().then((date) => said({ success: true, data: { user: null } }, date));
        if (u === '/api/auth?action=name&name=') return Promise.resolve(said({ free: false, ideas: [nameIdea(names), nameIdea(names)] }));
        // Checking a guest name needs no clock. Signed-in checks above
        // stay on our own site so they keep the account's credentials.
        if (u.startsWith('/api/auth?action=name&')) return straight([u, { signal: all[1]?.signal }]);
        if (u === WAYS) return ways(all);
        // Our stream is in English.
        if (u === '/api/live') return Promise.resolve(said({}));
        return OWN.test(u) || GUESTS.test(u) ? straight(all) : ask(...all);
    });
    if (beacon) put(navigator, 'sendBeacon', (u, data) => {
        if (told(u)) {
            if (quiet()) return !speaks || beacon(u, data);
            if (again) return true;
            if (!window.ABS_TOKEN || !data?.words) return beacon(u, data);
            straight([u, { method: 'POST', keepalive: true, headers: { 'Content-Type': data.type, Authorization: 'Bearer ' + window.ABS_TOKEN }, body: data.words }]).catch(() => {});
            return true;
        }
        // (a name Extreme Diff doesn't have is looked up by the counter itself)
        if (u !== '/api/tally' || typeof data !== 'string' || data.startsWith('miss_')) return beacon(u, data);
        const words = data.split(' ').map((name) => (many === 1 || !usual(name) ? name : speaks ? `${name}*${many}` : '')).filter(Boolean);
        return !words.length || count(words);
    });
}
