// Animal Battle Stats at the edge: a Cloudflare Worker with static assets.
//
// Cloudflare serves the built site (dist/) by itself. A request reaches this
// script only when no built file matches it (not_found_handling "none" in
// wrangler.jsonc), or when its path is /clip-quiz, under /api/, ends in .html or ends in a
// slash (run_worker_first). The script then does what server/standalone.js
// does for the same request, from the same vercel.json rules: redirect it,
// hand it to the backend, serve a built page under another address, or answer
// with the 404 page.
//
// Settings (wrangler.jsonc "vars", and one secret):
//   ABS_ORIGIN        address of the backend, the standalone Node host
//   ABS_MEDIA_ORIGIN  the picture host. Video and sound are redirected there,
//                     because Cloudflare's static files cannot be read in
//                     pieces (edge/media.cjs)
//   ABS_EDGE_SECRET   secret shared with the backend (its ABS_EDGE_SECRET). With
//                     it the backend takes the visitor's address and location
//                     from this script. Without it the backend sees every
//                     visitor as one Cloudflare address, so set it.
//
// Docs: docs/cloudflare-edge.md

import router from './routing.cjs';
import media from './media.cjs';
import { finish, mediaRedirect } from './responses.mjs';
import preview from '../server/challenge-preview.js';
import clips from '../server/clip-preview.js';
import players from '../server/player-links.js';
import { chatFight } from './chat-fight.mjs';
import { together } from './together.mjs';
import { dateAt, offsetOf } from '../lib/game-day.mjs';
import { nextOpponent } from '../lib/next-opponent.mjs';
import { LOOK } from '../astro/src/lib/next-pay.mjs';
import { fileOf } from '../astro/src/lib/zoom.mjs';
import { calendarFile, FILE as CALENDAR } from '../astro/src/lib/reminder.mjs';
import { WHERE as TOGETHER } from '../astro/src/lib/together.mjs';

const OWN_HEADER_PREFIX = 'x-abs-';
const REVALIDATE = 'public, max-age=0, must-revalidate';

function isRead(method) {
    return method === 'GET' || method === 'HEAD';
}

// A redirect target on this site. "//host/path" would be read by a browser as
// another site, so a run of leading slashes becomes one.
export function localPath(location) {
    return location.replace(/^\/{2,}/, '/');
}

// Vercel passes the original query along with a redirect; keys the destination
// sets itself win. A fragment stays at the end.
export function withQuery(destination, search) {
    const hashAt = destination.indexOf('#');
    const fragment = hashAt === -1 ? '' : destination.slice(hashAt);
    const base = hashAt === -1 ? destination : destination.slice(0, hashAt);
    const queryAt = base.indexOf('?');
    const target = queryAt === -1 ? base : base.slice(0, queryAt);
    const merged = new URLSearchParams(search);
    const own = new URLSearchParams(queryAt === -1 ? '' : base.slice(queryAt + 1));
    for (const key of new Set(own.keys())) merged.delete(key);
    for (const [key, value] of own) merged.append(key, value);
    const query = merged.toString();
    return `${target}${query ? `?${query}` : ''}${fragment}`;
}

function redirect(url, status, location) {
    return finish(new Response(`Redirecting to ${location}`, {
        status,
        headers: { Location: location, 'Content-Type': 'text/plain; charset=utf-8' }
    }), url);
}

function unavailable(status, message) {
    return new Response(JSON.stringify({ success: false, error: message }), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'Retry-After': '30'
        }
    });
}

// The request as the backend should see it: the visitor's own headers, minus
// any X-ABS-* a client sent, plus who the visitor is according to Cloudflare.
export function backendHeaders(request, env) {
    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) {
        if (name.toLowerCase().startsWith(OWN_HEADER_PREFIX)) headers.delete(name);
    }
    headers.delete('host');

    const secret = String(env.ABS_EDGE_SECRET || '');
    if (!secret) return headers;
    headers.set('x-abs-edge-secret', secret);
    const address = String(request.headers.get('cf-connecting-ip') || '').trim();
    if (address) headers.set('x-abs-client-ip', address);
    const cf = request.cf || {};
    if (cf.country) headers.set('x-abs-client-country', String(cf.country));
    if (cf.regionCode) headers.set('x-abs-client-region', String(cf.regionCode));
    // Encoded the way Vercel sent the city, so names outside ASCII survive a header.
    if (cf.city) headers.set('x-abs-client-city', encodeURIComponent(String(cf.city)));
    return headers;
}

async function toBackend(request, env, url, signal) {
    const origin = String(env.ABS_ORIGIN || '').replace(/\/+$/, '');
    if (!/^https?:\/\/[^/]+$/.test(origin)) {
        console.error('[edge] ABS_ORIGIN is not set to an http(s) address');
        return unavailable(503, 'The site is being set up. Try again in a minute.');
    }
    const init = { method: request.method, headers: backendHeaders(request, env), redirect: 'manual' };
    if (signal) init.signal = signal;
    if (!isRead(request.method) && request.body) {
        init.body = request.body;
        init.duplex = 'half';
    }
    try {
        // Answered as the backend answers: its status, headers, cookies and redirects.
        return await fetch(`${origin}${url.pathname}${url.search}`, init);
    } catch (error) {
        console.error(`[edge] backend ${request.method} ${url.pathname}: ${error && error.message}`);
        return unavailable(502, 'The server did not answer. Try again in a minute.');
    }
}

async function liveRound(request, env, url) {
    const controller = new AbortController();
    let timer, code;
    try {
        const timeout = new Promise(resolve => {
            timer = setTimeout(() => { controller.abort(); resolve(); }, 2500);
        });
        const reply = await Promise.race([toBackend(request, env, url, controller.signal), timeout]);
        const location = reply?.headers.get('Location');
        if (reply?.status === 302 && location?.startsWith('/round/')) code = location.slice(7).split('?')[0];
    } catch { /* The daily game is always available from the edge. */ }
    finally { clearTimeout(timer); }
    return new Response(null, { status: 302, headers: {
        Location: players.liveLocation(code), 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'
    } });
}

function assetRequest(request, url, pathname) {
    const target = new URL(url);
    target.pathname = pathname;
    return new Request(target, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: request.headers });
}

// The site's own 404 page, answered as "not found" for the address asked for.
// It is never cached under that address: /images/* is cached for a year, and a
// picture that is missing today must not stay missing for a year.
async function notFound(request, env, url) {
    const page = await env.ASSETS.fetch(new Request(new URL('/404', url)));
    const found = page.status === 200;
    const headers = new Headers({ 'Content-Type': (found && page.headers.get('content-type')) || 'text/plain; charset=utf-8' });
    const body = request.method === 'HEAD' ? null : (found ? page.body : 'Not found');
    return finish(new Response(body, { status: 404, headers }), url, { cacheControl: REVALIDATE });
}

// Keep the playable page on the edge even when the image renderer is cold.
// Fetch complete assets, never a conditional 304 or a range from the visitor.
const rosters = new WeakMap();
// (A fight somebody sends: /vs?a=…&b=… shows both animals and their picture in a chat. /compare is a plain file and never comes here.)
async function sharedFight(request, env, url) {
    const input = preview.compareRequest(url.search);
    if (!input) return redirect(url, 307, '/compare' + url.search);
    if (input.redirect) return redirect(url, 307, input.redirect);
    const asset = path => env.ASSETS.fetch(new Request(new URL(path, url)));
    const page = await asset('/compare');
    if (!page.ok) return finish(page, url);
    let html = null;
    if (request.method !== 'HEAD') {
        html = await page.text();
        try {
            let roster = rosters.get(env.ASSETS);
            if (!roster) {
                roster = preview.previewRoster(await (await asset('/data/animals-lite.json')).json());
                rosters.set(env.ASSETS, roster);
            }
            html = preview.challengePreview(html, input.params, roster);
        } catch (error) {
            console.error('[edge] compare preview:', error.message);
        }
    }
    return finish(new Response(html, { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, follow'
    } }), url, { cacheControl: 'private, no-store' });
}

async function fromPictures(request, env) {
    if (!env.PICTURES || request.headers.has('x-abs-picture')) return null;
    try {
        return await env.PICTURES.fetch(request);
    } catch {
        return null;
    }
}

// Internal reads also need the split files. A missed size probe must
// never start another search for a replacement photo.
async function pictureAsset(url, method, env) {
    const request = new Request(url, { method, redirect: 'manual' });
    const local = await env.ASSETS.fetch(request);
    if (local.status !== 404) return local;
    request.headers.set('x-abs-picture-probe', '1');
    return await fromPictures(request, env) || local;
}

// A photo's address holds a piece of its hash, so a page that somebody kept asks for photos that have been replaced since. It gets today's
// photo of the same animal instead of nothing.
const photos = new WeakMap();
async function photoNow(env, url) {
    const [, slug, width] = /^\/images\/animals\/v\/([a-z0-9-]+)-[0-9a-f]{10}-(\d+)\.webp$/.exec(url.pathname) || [];
    if (!slug) return null;
    let now = photos.get(env.ASSETS);
    if (!now) {
        const answer = await env.ASSETS.fetch(new Request(new URL('/data/animals-lite.json', url)));
        if (!answer.ok) return null;
        now = new Map((await answer.json()).map(({ s, i, m }) => [s, [i, m]]));
        photos.set(env.ASSETS, now);
    }
    const [small, middle] = now.get(slug) || [];
    if (!small) return null;
    // Not every photo comes in every size.
    for (const path of [small.replace(/-\d+\.webp$/, `-${width}.webp`), middle]) {
        if (path && path !== url.pathname && (await pictureAsset(new URL(path, url), 'HEAD', env)).ok) return path;
    }
    return null;
}

async function nextPhoto(request, env, url) {
    const missing = () => finish(new Response(null, { status: 404 }), url, { cacheControl: 'no-store' });
    const match = /^\/api\/next\/(0|[1-9]\d*)(?:\/([1-6])\.webp)?$/.exec(url.pathname);
    if (!isRead(request.method) || !match) return missing();
    const day = Number(match[1]);
    const look = match[2];
    // Image requests cannot set custom headers, so they carry the same offset in the query.
    const today = dateAt(Date.now(), offsetOf(request.headers.get('X-Clock') ?? (look ? url.searchParams.get('clock') : null)));
    if (day > today + 1 || (!look && day < today - 14) || (day > today && look && look !== '1' && look !== String(LOOK))) return missing();
    const opponent = nextOpponent(day);
    if (!opponent) return missing();
    const head = request.method === 'HEAD';
    if (!look) {
        const { slug, at, arena, x, y, r } = opponent;
        const answer = day > today ? { day, began: false } : { day, began: true, animal: slug, at, arena, x, y, r };
        return finish(new Response(head ? null : JSON.stringify(answer), {
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
        }), url, { cacheControl: 'no-store' });
    }
    const asset = new URL(fileOf(opponent, look), url);
    const photo = await pictureAsset(asset, request.method, env);
    if (photo.status !== 200) return missing();
    // Asset redirects, validators and other headers could identify the original.
    return finish(new Response(head ? null : photo.body, { headers: { 'Content-Type': 'image/webp' } }),
        url, { cacheControl: 'private, no-store' });
}

// The free plan takes 100,000 requests a day for all our Workers together, and how many there were only stands on Cloudflare's dashboard. So
// every copy of this Worker counts what it takes, by what was asked, and tells our counter whenever it has twenty (edge/tally.mjs: asked_<day>
// and asked_<day>_<kind>). From one Worker to another that costs nothing of the share.
let taken = {}, sum = 0;
const ENOUGH = 20;
const OURS = /^\/api\/(tally|together|live|room|party|remind|next|fight|backup)(?:\/|$)/;
const ACTIONS = /^(?:me|world|providers|name|signup|login|logout|google|roblox|rare|rare-board|game-record|daily-games|extreme|record|mystery|bracket|week|ping|visit|notify|health)$/;
export function kindOf({ pathname, searchParams }) {
    if (!pathname.startsWith('/api/')) return /^\/(?:matchup|player|score|league|round|take)-card\//.test(pathname) ? 'card' : pathname === '/vs' ? 'vs' : 'page';
    const action = searchParams.get('action') || '';
    return OURS.exec(pathname)?.[1] || (ACTIONS.test(action) ? action : 'api');
}
function note(request, env, ctx) {
    const kind = kindOf(new URL(request.url));
    taken[kind] = (taken[kind] || 0) + 1;
    sum += 1;
    if (sum < ENOUGH || !env.PARTY) return;
    const told = new URLSearchParams(taken).toString();
    [taken, sum] = [{}, 0];
    ctx?.waitUntil?.(Promise.resolve(env.PARTY.fetch(new Request('https://animalbattlestats.com/api/tally', { method: 'POST', headers: { 'X-Taken': told } }))).catch(() => {}));
}
// Nobody else can say how much it was.
function untold(request) {
    const headers = new Headers(request.headers);
    headers.delete('X-Taken');
    return new Request(request, { headers });
}

export async function handle(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname, search } = url;
    const read = isRead(request.method);
    if (pathname === TOGETHER) return together(request, env, ctx, handle);
    if (/^\/api\/sunday-mail(\/|$)/.test(pathname)) return new Response(null, { status: 404 });
    if (pathname === '/api/backup-stream' || pathname.startsWith('/api/backup-stream/')) {
        return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    if (/^\/api\/backup(\/|$)/.test(pathname)) {
        return env.BACKUP ? env.BACKUP.fetch(request) : unavailable(503, 'Backups are unavailable.');
    }
    if (pathname === '/api/next' || pathname.startsWith('/api/next/')) return nextPhoto(request, env, url);

    // The backend's health check. /healthz?edge=1 shows whether the backend
    // accepted this script's secret, and the visitor it was told about.
    if (pathname === '/healthz') return toBackend(request, env, url);
    if (read && (pathname === '/live' || pathname === '/live/')) return liveRound(request, env, url);

    const configured = router.redirectFor(pathname);
    if (configured) return redirect(url, configured.status, withQuery(configured.destination, search));

    // Rooms for You vs. your chat (rooms.mjs). They never reach the backend, so a full one can't slow it down.
    if (/^\/api\/room(\/|$)/.test(pathname)) return env.ROOMS ? env.ROOMS.fetch(request) : unavailable(503, 'Rooms aren’t open right now.');
    // The daily reminder of Extreme Diff (remind.mjs).
    if (pathname === '/api/remind') return env.REMIND ? env.REMIND.fetch(request) : unavailable(503, 'Reminders can’t be set right now.');
    // Is our own stream on? (live.mjs)
    if (pathname === '/api/live') return env.LIVE ? env.LIVE.fetch(request) : Response.json({});
    // Parties of Don't Wake the Lion (party.mjs).
    if (/^\/api\/party(\/|$)/.test(pathname)) return env.PARTY ? env.PARTY.fetch(request) : unavailable(503, 'Parties aren’t open right now.');
    // Our own counter (tally.mjs).
    if (pathname === '/api/tally') return env.PARTY ? env.PARTY.fetch(untold(request)) : unavailable(503, 'Nothing is counted right now.');
    // !fight in a stream's chat (chat-fight.mjs). A bot waits a few seconds at most, so the backend, which may be asleep, isn't asked.
    if (pathname === '/api/fight' && read) return chatFight(request, env, url);
    // "Remind me every day" on an iPhone or a Mac (lib/reminder.mjs). A link that's broken or old leads to the game.
    if (pathname === CALENDAR && read) {
        const file = calendarFile(url.searchParams.get('at'), url.searchParams.get('lang'), Date.now());
        if (!file) return redirect(url, 302, '/extreme-diff');
        const headers = { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="extreme-diff.ics"', 'X-Robots-Tag': 'noindex' };
        return finish(new Response(request.method === 'HEAD' ? null : file, { headers }), url, { cacheControl: 'private, no-store' });
    }
    if (/^\/(api|matchup-card|player-card|score-card|league-card|round-card|take-card)\//.test(pathname)) return toBackend(request, env, url);
    if (pathname === '/vs' && read) return sharedFight(request, env, url);
    const playerPage = players.pageFor(pathname);
    if (pathname.startsWith('/score/') && !playerPage) return notFound(request, env, url);
    // An animal nobody can hold still opens the game.
    if (read && pathname.startsWith('/take/') && !playerPage) return redirect(url, 302, '/extreme-diff');
    if ((pathname === '/clip-quiz' || playerPage) && read) {
        // Never reuse a conditional response, range or validator from another question or player.
        const page = await env.ASSETS.fetch(new Request(new URL(playerPage || '/clip-quiz', url)));
        if (!page.ok) return finish(page, url);
        const html = request.method === 'HEAD' ? null
            : playerPage ? players.linkPreview(await page.text(), pathname, url.searchParams) : clips.clipPreview(await page.text(), url.searchParams);
        return finish(new Response(html, { headers: {
            'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, follow'
        } }), url, { cacheControl: 'private, no-store' });
    }

    if (read) {
        // cleanUrls and trailingSlash:false for addresses with no built file
        // (Cloudflare does the same itself for addresses that have one).
        if (pathname.length > 1 && pathname.endsWith('/')) {
            return redirect(url, 308, `${localPath(pathname.replace(/\/+$/, '') || '/')}${search}`);
        }
        if (pathname.endsWith('.html')) {
            return redirect(url, 308, `${localPath(pathname.replace(/(\/index)?\.html$/, '') || '/')}${search}`);
        }
    }

    // Video and sound live on the picture host (edge/media.cjs).
    const stream = mediaRedirect(url, env);
    if (stream) return stream;
    if (read && pathname.startsWith(media.MEDIA_ROOT) && !media.onMediaHost(pathname)) {
        const picture = await fromPictures(request, env);
        if (picture) return picture;
    }

    const rewritten = router.rewriteFor(pathname);
    if (rewritten) {
        const target = rewritten.split('?')[0];
        // The backend applies the same rewrite, so it gets the address as asked.
        if (target.startsWith('/api/')) return toBackend(request, env, url);
        if (!read) {
            return finish(new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } }), url);
        }
        const response = await env.ASSETS.fetch(assetRequest(request, url, target));
        if (response.status !== 404) return finish(response, url);
    }

    const photo = read && pathname.startsWith('/images/animals/v/') && !request.headers.has('x-abs-picture-probe') && await photoNow(env, url);
    if (photo) return redirect(url, 302, photo);
    return notFound(request, env, url);
}

// Optional: with a cron trigger in wrangler.jsonc this keeps the free backend
// from going to sleep (docs/cloudflare-edge.md, "Keeping the backend awake").
async function keepAwake(env) {
    const origin = String(env.ABS_ORIGIN || '').replace(/\/+$/, '');
    if (!origin) return;
    try {
        const response = await fetch(`${origin}/healthz`, { headers: { 'User-Agent': 'abs-edge-keep-awake' } });
        console.log(`[edge] keep-awake ${response.status}`);
    } catch (error) {
        console.error(`[edge] keep-awake failed: ${error && error.message}`);
    }
}

export default {
    async fetch(request, env, ctx) {
        note(request, env, ctx);
        try {
            return await handle(request, env, ctx);
        } catch (error) {
            console.error('[edge]', error && error.stack ? error.stack : error);
            return new Response('Internal server error', {
                status: 500,
                headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
            });
        }
    },
    async scheduled(_controller, env, ctx) {
        ctx.waitUntil(keepAwake(env));
    }
};
