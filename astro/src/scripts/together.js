// What a page asks our server around the same moment goes out as one request, and the Worker takes it apart (edge/together.mjs).
// Cloudflare's free share is 100,000 requests a day, and a first visit with one round made about twenty. Only the calls named in
// lib/together.mjs, only on the real site, and if the Worker doesn't know this address each call goes out by itself.
// It has to run before anybody asks, so it stands in the head of every page (layouts/Base.astro).
import { MOST, TOGETHER, toldOnly, WHERE } from '../lib/together.mjs';

// A sign that somebody is still here counts for two minutes (api/community.js) and comes every 90 seconds, so it waits for 25 at most.
// On the Japanese pages, where one film brings a crowd, whatever nobody waits for goes out with the next question or when somebody leaves.
// (Written out here and not taken from lib/beat-editions.mjs: a file that other scripts use too would take this one out of the page.)
const CROWD = /^\/(?:(?:ja|ar)(?:\/|$)|..\/could-you-beat-it)/.test(location.pathname);
const FIRST = 40, SOON = 150, SIGN = CROWD ? 600000 : 25000, LATER = CROWD ? SIGN : 90000;
// Somebody's very first page here. In the daily game nothing on it waits for who they are, so its script gets this long to put its own
// question along with the page's.
const NEW_HERE = 400;
if (TOGETHER && location.hostname === 'animalbattlestats.com' && !navigator.webdriver) {
    const ask = window.fetch.bind(window), beacon = navigator.sendBeacon?.bind(navigator);
    // Cloudflare's share of the day is used up: its own page with 429, while ours are JSON. Our backend still answers, but at its own address,
    // where it can't see this site's cookie. So whoever signs up then gets a key, and the first page after midnight UTC trades it for the
    // cookie (handleMe in api/auth.js). Until then an account from before keeps its rounds on the device, as on any day without an answer.
    const BACKEND = 'https://animal-battle-stats.onrender.com'; // also in data/quiet-guests.mjs: a file both scripts share would take this one out of the page
    const kept = (name) => { try { return localStorage.getItem(name); } catch { return null; } };
    let key = kept('abs:key'), over = 0;
    const keep = (value) => {
        key = value;
        try { if (value) localStorage.setItem('abs:key', value); else localStorage.removeItem('abs:key'); } catch { /* this page still knows */ }
    };
    const midnight = () => new Date().setUTCHours(24, 0, 0, 0);
    async function go(u, options) {
        // The Worker answers these itself.
        if (!/^\/api\/(?!(?:tally|live|remind|room|party|fight|next)\b)/.test(u)) return ask(u, options);
        const mine = () => (key ? { ...options, headers: { Authorization: 'Bearer ' + key, ...options?.headers } } : options);
        const entry = /=(signup|login)$/.test(u);
        let answer;
        if (Date.now() >= over) {
            answer = await ask(u, mine());
            if (answer.status !== 429 || !/html/.test(answer.headers.get('Content-Type'))) {
                if (key && answer.ok && /=(me|logout)$/.test(u)) keep(null);
                return answer;
            }
            over = midnight();
        }
        if (!key && !entry && kept('abs:in')) return answer || new Response(null, { status: 429 });
        answer = await ask(BACKEND + u, { ...mine(), credentials: 'omit' }).catch(() => answer || new Response(null, { status: 429 }));
        const given = entry && answer.ok && (await answer.clone().json().catch(() => ({}))).data?.token;
        if (given) keep(given);
        else if (answer.ok && /=logout$/.test(u)) keep(null);
        return answer;
    }

    let on = !key, calls = [], names = [], due = Infinity, timer, opening = false;
    // A page in another language notes that language first (pages/[tongue]/extreme-diff.astro).
    try { opening = !location.hash && Object.keys(localStorage).every((key) => key === 'abs:tongue'); } catch { /* storage is blocked */ }

    const within = (wait) => {
        const at = Date.now() + wait;
        if (at >= due) return;
        due = at;
        clearTimeout(timer);
        timer = setTimeout(send, wait);
    };
    const take = () => {
        clearTimeout(timer);
        due = Infinity;
        opening = false;
        if (names.length) calls.push({ m: 'POST', u: '/api/tally', b: names.join(' ') });
        const list = calls;
        [calls, names] = [[], []];
        return list;
    };
    const written = (list) => JSON.stringify(list.map(({ m, u, h, b }) => ({ m, u, h, b })));
    const add = (call, wait) => {
        calls.push(call);
        if (calls.length > MOST - 2) send();
        else within(wait);
    };

    async function send() {
        const list = take();
        if (!list.length) return;
        let waiting = list.filter(({ done }) => done).length;
        try {
            const answer = await ask(WHERE, { method: 'POST', credentials: 'same-origin', keepalive: true, body: written(list) });
            // The day's share is used up, or the Worker doesn't know this address or stumbles over it (a backend in trouble answers line by line).
            if (!answer.ok) {
                on = false;
                if (answer.status === 429) over = midnight();
                for (const { m, u, h, b, done, fail } of list) {
                    if (u !== '/api/tally') go(u, { method: m, headers: h, body: b, credentials: 'same-origin', keepalive: !done }).then(done, fail || (() => {}));
                    else if (!over) b.split(/ (?!(?:said|gap)_)/).forEach((name) => beacon?.(u, name));
                }
                return;
            }
            if (!waiting) return;
            // One line for each answer, as soon as it's there.
            const reader = answer.body.getReader(), words = new TextDecoder();
            for (let text = '', part; !(part = await reader.read()).done;) {
                const lines = (text + words.decode(part.value, { stream: true })).split('\n');
                text = lines.pop();
                for (const line of lines) {
                    const { i, s, h, b } = JSON.parse(line);
                    list[i].done?.(new Response(s === 204 ? null : b, { status: s, headers: h }));
                    waiting -= 1;
                }
            }
            throw new TypeError('Failed to fetch'); // for whoever got no line
        } catch (error) {
            if (waiting) on = false;
            list.forEach(({ fail }) => fail?.(error));
        }
    }
    // The page goes away or into the background, and there may be no later.
    const leave = () => {
        if (!beacon || calls.some(({ done }) => done)) return send();
        const list = take();
        if (list.length) beacon(WHERE, written(list));
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
    // After everybody else's own last words.
    window.addEventListener('load', () => window.addEventListener('pagehide', leave));

    // An add-on may have put its own in place for good. Then those calls go alone, as before.
    const put = (where, name, value) => { try { Object.defineProperty(where, name, { value, configurable: true, writable: true }); } catch { /* as before */ } };
    put(window, 'fetch', (...all) => {
        const [u, { method: m = 'GET', headers: h, body: b, signal } = {}] = all;
        const told = on && typeof u === 'string' ? toldOnly(m, u) : undefined;
        // Logging out waits for its note.
        if (told === undefined || (told && /"type":/.test(b))) return go(...all);
        if (told) {
            add({ m, u, h, b }, u.endsWith('=ping') ? SIGN : LATER);
            return Promise.resolve(new Response(null, { status: 204 }));
        }
        return new Promise((done, fail) => {
            signal?.addEventListener('abort', () => fail(signal.reason), { once: true });
            // An open offer needs its buttons even when no name suggestion will flush the batch.
            const game = document.querySelector('[data-extreme]');
            const early = game && u.endsWith('=providers') && !document.querySelector('[data-join-login]')?.href;
            add({ m, u, h, b, done, fail }, early ? LATER : game && opening ? NEW_HERE : u.endsWith('=me') ? FIRST : SOON);
        });
    });
    put(navigator, 'sendBeacon', (u, data) => {
        if (!on || !beacon) return beacon?.(u, data) || false;
        if (u === '/api/tally' && typeof data === 'string' && !data.startsWith('miss_')) {
            // A round may already carry several words. Do not join two
            // full batches if the direct connection fell back to the Worker.
            const words = data.split(' ');
            if (names.length + words.length > MOST) send();
            for (const word of words) {
                if (names.length === MOST) send();
                names.push(word);
            }
            if (document.hidden) leave();
            else if (names.length >= MOST) send();
            else within(LATER);
            return true;
        }
        if (!data?.words || !toldOnly('POST', u)) return beacon(u, data);
        calls.push({ m: 'POST', u, h: { 'Content-Type': data.type }, b: data.words });
        leave();
        return true;
    });
}
