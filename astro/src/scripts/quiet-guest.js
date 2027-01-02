// One film can bring Japan's game sixty guests a minute, and all our pages together have 100,000 requests a day at Cloudflare. So on a
// Japanese page a guest asks our server nothing until they want an account: what the page has to know stands in data/quiet-guests.mjs.
// And where the crowd is, one guest in ten or twenty is counted for all of them. Nobody with an account is touched, and Google's report gets everybody.
// It runs in the head, right after together.js and before anybody asks (layouts/Base.astro). docs/tally.md
import * as names from '../../../data/quiet-guests.mjs';
import { calendarDay } from '../../../lib/game-day.mjs';
import { nameIdea, usual } from '../lib/quiet-guest.mjs';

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
    // "Still here" goes out once a page, together with its first request. Repeated every minute and a half it would be most of what an account costs.
    let here = false;
    const said = (data, headers) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', ...headers } });
    // A phone's clock can be wrong (syncClock in lib/game-day.mjs). The page's own file knows the time as well, and costs nothing.
    const now = () => ask(location.pathname, { method: 'HEAD', cache: 'no-store' }).then(({ headers }) => {
        const date = headers.get('Date'), day = calendarDay(Date.parse(date));
        return Number.isInteger(day) ? { Date: date, 'X-Game-Day': String(day) } : {};
    }).catch(() => ({}));

    const put = (where, name, value) => { try { Object.defineProperty(where, name, { value, configurable: true, writable: true }); } catch { /* as before */ } };
    put(window, 'fetch', (...all) => {
        const [u, { method = 'GET' } = {}] = all;
        if (u === '/api/community?action=ping') {
            if (here) return nothing();
            here = true;
        }
        if (typeof u !== 'string' || !u.startsWith('/api/') || !quiet()) return ask(...all);
        if (told(u)) return speaks ? ask(...all) : nothing();
        if (method !== 'GET') {
            if (u.startsWith('/api/auth?') && u !== '/api/auth?action=world') account = true;
            return ask(...all);
        }
        // In the daily game the answer also says what last week's best player picked.
        if (u === '/api/auth?action=me' && !document.querySelector('[data-extreme]')) return now().then((date) => said({ success: true, data: { user: null } }, date));
        if (u === '/api/auth?action=providers') return Promise.resolve(said({ success: true, data: names.WAYS }));
        if (u === '/api/auth?action=name&name=') return Promise.resolve(said({ free: false, ideas: [nameIdea(names), nameIdea(names)] }));
        return ask(...all);
    });
    if (beacon) put(navigator, 'sendBeacon', (u, data) => {
        if (!quiet()) return beacon(u, data);
        if (told(u)) return !speaks || beacon(u, data);
        if (many === 1 || u !== '/api/tally' || typeof data !== 'string') return beacon(u, data);
        const words = data.split(' ').map((name) => (!usual(name) ? name : speaks ? `${name}*${many}` : '')).filter(Boolean);
        return !words.length || beacon(u, words.join(' '));
    });
}
