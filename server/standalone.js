'use strict';

// Standalone host for Animal Battle Stats: serves the built site (dist/) and the
// Vercel-style API handlers in api/ from one long-running Node process, so the
// site can run on a plain Node host (Render) while Vercel is unavailable.
//
//   node server/standalone.js
//
// Environment (besides the app's own MONGODB_URI, JWT_SECRET, OAuth, email...):
//   PORT                  listen port (Render sets it; default 10000)
//   ABS_STATIC_DIR        built site directory (default ./dist)
//   ABS_MEDIA_ORIGIN      when set, /images/* is redirected there instead of served
//                         (keeps photos and trailers off the host's bandwidth)
//   ABS_CLIENT_IP_HEADER  request header the host's proxy sets to the real client IP
//                         (e.g. true-client-ip); otherwise the last X-Forwarded-For
//                         hop the proxy appended is used
//   ABS_CANONICAL_HOST    host that www.<host> and other aliases redirect to
//   ABS_EDGE_SECRET       when set, a request that carries the same value in
//                         X-ABS-Edge-Secret comes from the site's own Cloudflare
//                         Worker (edge/worker.mjs), which serves the built pages and
//                         forwards the rest here. Its X-ABS-Client-* headers then
//                         give the visitor's address and location. Without the
//                         secret those headers are dropped.
//
// On the host's own *.onrender.com address, /healthz?headers=1 echoes the request
// headers the proxy sent (minus credentials), to confirm the client IP header.
// /healthz?edge=1 says whether the request came through the Worker, and as whom.
//
// No dependencies beyond Node itself and the app's own modules.

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const querystring = require('node:querystring');
const zlib = require('node:zlib');
const { createRouter } = require('./routes');
const { compareRequest, challengePreview, previewRoster, cardRound } = require('./challenge-preview');
const { clipPreview } = require('./clip-preview');
const { roundOf, leagueOf, linkPreview, pageFor, pictureOf, takeOf } = require('./player-links');
const { createRelay, toCounter, ours, EVERY } = require('./tally-relay');
const spending = require('./spending').createSpending();
const { latestDay, dayNumber } = require('../lib/game-day.mjs');
const { accountDay, withClock } = require('./player-clock');

const ROOT = path.resolve(__dirname, '..');
// Host settings travel with the bundle (deploy-info.json, written by
// scripts/render/package-render.js); environment variables override them.
const deployInfo = readJson(path.join(ROOT, 'deploy-info.json')) || {};
const serverPart = readJson(path.join(ROOT, 'server-part.json'));
const STATIC_DIR = path.resolve(process.env.ABS_STATIC_DIR || path.join(ROOT, 'dist'));
const API_DIR = path.join(ROOT, 'api');
const PORT = Number(process.env.PORT) || 10000;
const MEDIA_ORIGIN = String(process.env.ABS_MEDIA_ORIGIN ?? deployInfo.mediaOrigin ?? '').replace(/\/+$/, '');
const CLIENT_IP_HEADER = String(process.env.ABS_CLIENT_IP_HEADER ?? deployInfo.clientIpHeader ?? '').trim().toLowerCase();
const CANONICAL_HOST = String(process.env.ABS_CANONICAL_HOST ?? deployInfo.canonicalHost ?? '').trim().toLowerCase();
// A short secret is no secret: one under 32 characters is treated as not set.
const EDGE_SECRET_MIN_LENGTH = 32;
const EDGE_SECRET = String(process.env.ABS_EDGE_SECRET || '').trim();
// Counts of the Japanese pages on their way to our counter.
const relay = createRelay({ post: toCounter(CANONICAL_HOST, EDGE_SECRET) });
const EDGE_SECRET_DIGEST = EDGE_SECRET.length >= EDGE_SECRET_MIN_LENGTH
    ? crypto.createHash('sha256').update(EDGE_SECRET).digest()
    : null;
const EDGE_HEADER_PREFIX = 'x-abs-';
const MAX_BODY_BYTES = Math.floor(4.5 * 1024 * 1024); // Vercel's request body limit
const COMPRESS_MIN_BYTES = 1024;

// Vercel runs functions with NODE_ENV=production (Secure cookies, terse errors).
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';
// Handlers that read the site's own built files (lib/matchup-redirect.js) fetch
// them over loopback instead of a round trip through the public domain.
if (!process.env.ABS_SELF_ORIGIN) process.env.ABS_SELF_ORIGIN = `http://127.0.0.1:${PORT}`;

if (!process.env.VERCEL_GIT_COMMIT_SHA && deployInfo.sourceCommit) {
    process.env.VERCEL_GIT_COMMIT_SHA = deployInfo.sourceCommit;
}

const vercelConfig = readJson(path.join(ROOT, 'vercel.json')) || {};
const router = createRouter(vercelConfig);

// ---------------------------------------------------------------------------
// Background work. Handlers call @vercel/functions waitUntil(), which reads the
// request context from this global; outside Vercel it would be a no-op and a
// rejected promise could crash the process. Track the work instead, so it is
// logged and a shutdown can wait for it.

const pendingWork = new Set();
globalThis[Symbol.for('@vercel/request-context')] = {
    get: () => ({
        waitUntil(promise) {
            const tracked = Promise.resolve(promise)
                .catch((error) => console.error('[background]', error))
                .finally(() => pendingWork.delete(tracked));
            pendingWork.add(tracked);
        }
    })
};

process.on('unhandledRejection', (error) => console.error('[unhandledRejection]', error));

// ---------------------------------------------------------------------------
// API functions: api/<name>.js and api/<dir>/[param].js, matched like Vercel.

function buildApiRoutes() {
    const routes = [];
    const visit = (directory, prefix) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const absolute = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                visit(absolute, `${prefix}/${entry.name}`);
            } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_')) {
                const segments = `${prefix}/${entry.name.slice(0, -3)}`.split('/').filter(Boolean);
                const names = [];
                const pattern = segments.map((segment) => {
                    const dynamic = /^\[(\w+)\]$/.exec(segment);
                    if (!dynamic) return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    names.push(dynamic[1]);
                    return '([^/]+)';
                }).join('/');
                routes.push({ file: absolute, names, dynamic: names.length > 0, regex: new RegExp(`^/api/${pattern}/?$`) });
            }
        }
    };
    visit(API_DIR, '');
    // Static segments beat dynamic ones, as on Vercel.
    return routes.sort((a, b) => Number(a.dynamic) - Number(b.dynamic));
}

const apiRoutes = buildApiRoutes();
const handlerCache = new Map();

function findApiRoute(pathname) {
    for (const route of apiRoutes) {
        const match = route.regex.exec(pathname);
        if (match) {
            const params = {};
            route.names.forEach((name, index) => { params[name] = decodeSafe(match[index + 1]); });
            return { route, params };
        }
    }
    return null;
}

function loadHandler(file) {
    if (!handlerCache.has(file)) {
        const loaded = require(file);
        handlerCache.set(file, typeof loaded === 'function' ? loaded : loaded.default);
    }
    return handlerCache.get(file);
}

// ---------------------------------------------------------------------------
// Request helpers

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_error) {
        return null;
    }
}

function decodeSafe(value) {
    try {
        return decodeURIComponent(value);
    } catch (_error) {
        return value;
    }
}

function parseQuery(search) {
    return { ...querystring.parse(String(search || '').replace(/^\?/, '')) };
}

function splitUrl(url) {
    const index = url.indexOf('?');
    return index === -1 ? [url, ''] : [url.slice(0, index), url.slice(index + 1)];
}

function parseCookies(header) {
    const cookies = {};
    String(header || '').split(';').forEach((part) => {
        const index = part.indexOf('=');
        if (index < 1) return;
        const name = part.slice(0, index).trim();
        if (name && !(name in cookies)) cookies[name] = decodeSafe(part.slice(index + 1).trim());
    });
    return cookies;
}

// What the site's own Worker says about the visitor, or null when the request
// did not come through it. The X-ABS-* headers are removed either way, so no
// handler, log or header echo ever sees the secret or a client's own copies.
function takeEdgeClaims(req) {
    const headers = req.headers;
    const sent = headers['x-abs-edge-secret'];
    const claims = {
        address: headers['x-abs-client-ip'],
        country: headers['x-abs-client-country'],
        region: headers['x-abs-client-region'],
        city: headers['x-abs-client-city']
    };
    for (const name of Object.keys(headers)) {
        if (name.startsWith(EDGE_HEADER_PREFIX)) delete headers[name];
    }
    if (!EDGE_SECRET_DIGEST || typeof sent !== 'string' || !sent) return null;
    const digest = crypto.createHash('sha256').update(sent).digest();
    return crypto.timingSafeEqual(digest, EDGE_SECRET_DIGEST) ? claims : null;
}

// The client address as the host's proxy saw it. Client-supplied forwarding
// headers are replaced, so rate limits and visitor hashes cannot be spoofed by
// sending X-Forwarded-For or Vercel's own header names. Behind the site's own
// Worker (`edge`), the address and location are the ones the Worker passed on.
function normalizeClientHeaders(req, edge) {
    const headers = req.headers;
    let address = '';
    if (edge) {
        const claimed = String(edge.address || '').split(',')[0].trim();
        if (net.isIP(claimed)) address = claimed;
    }
    if (!address && CLIENT_IP_HEADER) {
        address = String(headers[CLIENT_IP_HEADER] || '').split(',')[0].trim();
    }
    if (!address && typeof headers['x-forwarded-for'] === 'string') {
        const hops = headers['x-forwarded-for'].split(',').map((hop) => hop.trim()).filter(Boolean);
        address = hops[hops.length - 1] || '';
    }
    if (!address) address = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');

    for (const name of Object.keys(headers)) {
        if (name.startsWith('x-vercel-')) delete headers[name];
    }
    headers['x-forwarded-for'] = address;
    headers['x-real-ip'] = address;
    headers['x-vercel-forwarded-for'] = address;
    // Behind Cloudflare (Render's edge) the visitor's country arrives as
    // cf-ipcountry, set by Cloudflare itself; hand it to the code that reads
    // Vercel's geolocation header. "XX"/"T1" mean unknown or Tor. The site's own
    // Worker also knows the region and city, as Vercel did.
    let country = '';
    if (edge) country = edge.country;
    else if (CLIENT_IP_HEADER === 'cf-connecting-ip') country = headers['cf-ipcountry'];
    country = String(country || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1') headers['x-vercel-ip-country'] = country;
    if (edge) {
        const region = String(edge.region || '').trim().toUpperCase();
        if (/^[A-Z0-9]{1,3}$/.test(region)) headers['x-vercel-ip-country-region'] = region;
        // URL-encoded, the way Vercel sent it (lib/site-events.js decodes it).
        const city = String(edge.city || '').trim();
        if (city.length <= 200 && /^[A-Za-z0-9%._~!'()*-]+$/.test(city)) headers['x-vercel-ip-city'] = city;
    }
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const declared = Number(req.headers['content-length']);
        if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
            reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
            return;
        }
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

// Same rules as Vercel's Node helpers: parse by content type, undefined otherwise.
function parseBody(buffer, contentType) {
    if (!contentType) return undefined;
    const type = String(contentType).split(';')[0].trim().toLowerCase();
    if (type === 'application/json') {
        const text = buffer.toString('utf8');
        if (!text) return {};
        try {
            return JSON.parse(text);
        } catch (_error) {
            throw Object.assign(new Error('Invalid JSON'), { statusCode: 400 });
        }
    }
    if (type === 'application/octet-stream') return buffer;
    if (type === 'application/x-www-form-urlencoded') return { ...querystring.parse(buffer.toString('utf8')) };
    if (type === 'text/plain') return buffer.toString('utf8');
    return undefined;
}

function acceptedEncoding(req) {
    const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
    if (/\bbr\b(?!;q=0(\.0*)?\b)/.test(accept)) return 'br';
    if (/\bgzip\b(?!;q=0(\.0*)?\b)/.test(accept)) return 'gzip';
    return null;
}

function compressible(contentType) {
    return /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/i.test(String(contentType || ''));
}

// Vercel-style res.status/json/send. Bodies over 1 KB are compressed when the
// client allows it, because the host bills outbound bytes.
function decorateResponse(req, res) {
    const end = res.end.bind(res);
    res.end = (chunk, encoding, callback) => {
        if (typeof chunk === 'function' || chunk == null || res.headersSent || res.getHeader('Content-Encoding')) {
            return end(chunk, encoding, callback);
        }
        const body = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
        const method = acceptedEncoding(req);
        if (method && body.length >= COMPRESS_MIN_BYTES && compressible(res.getHeader('Content-Type'))) {
            const packed = method === 'br'
                ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
                : zlib.gzipSync(body, { level: 5 });
            res.setHeader('Content-Encoding', method);
            appendVary(res, 'Accept-Encoding');
            res.setHeader('Content-Length', packed.length);
            return end(req.method === 'HEAD' ? undefined : packed, callback);
        }
        res.setHeader('Content-Length', body.length);
        return end(req.method === 'HEAD' ? undefined : body, typeof encoding === 'function' ? encoding : callback);
    };
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (value) => {
        if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(value));
        return res;
    };
    res.send = (value) => {
        if (Buffer.isBuffer(value)) {
            if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/octet-stream');
            res.end(value);
        } else if (value !== null && typeof value === 'object') {
            res.json(value);
        } else {
            if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(value === undefined ? '' : String(value));
        }
        return res;
    };
    res.redirect = (statusOrUrl, maybeUrl) => {
        const [status, location] = typeof statusOrUrl === 'number' ? [statusOrUrl, maybeUrl] : [307, statusOrUrl];
        res.statusCode = status;
        res.setHeader('Location', location);
        res.end();
        return res;
    };
}

function appendVary(res, value) {
    const existing = String(res.getHeader('Vary') || '');
    const values = existing.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
    if (!values.includes(value.toLowerCase())) res.setHeader('Vary', existing ? `${existing}, ${value}` : value);
}

function redirect(res, status, location, cacheControl) {
    res.statusCode = status;
    res.setHeader('Location', location);
    if (cacheControl) res.setHeader('Cache-Control', cacheControl);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`Redirecting to ${location}`);
}

// A redirect target on this site. A browser reads "//host/path" as another site,
// so a run of leading slashes becomes one.
function localPath(location) {
    return location.replace(/^\/{2,}/, '/');
}

// Vercel passes the original query along with a redirect or rewrite; keys the
// destination sets itself win.
function withQuery(destination, originalSearch) {
    const hashAt = destination.indexOf('#');
    const fragment = hashAt === -1 ? '' : destination.slice(hashAt);
    const [target, targetSearch] = splitUrl(hashAt === -1 ? destination : destination.slice(0, hashAt));
    const merged = { ...parseQuery(originalSearch), ...parseQuery(targetSearch) };
    const search = querystring.stringify(merged);
    return (search ? `${target}?${search}` : target) + fragment;
}

// ---------------------------------------------------------------------------
// Static files

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.map': 'application/json; charset=utf-8'
};

function statFile(file) {
    try {
        const stat = fs.statSync(file);
        return stat.isFile() ? stat : null;
    } catch (_error) {
        return null;
    }
}

// Map a URL path to a built file the way Vercel's cleanUrls does:
// /stats -> stats.html, /stats/orca -> stats/orca.html, / -> index.html.
function resolveStatic(pathname) {
    const decoded = decodeSafe(pathname);
    if (decoded.includes('\0') || decoded.includes('\\')) return null;
    const normalized = path.posix.normalize(decoded);
    if (!normalized.startsWith('/') || normalized.split('/').some((part) => part.startsWith('..'))) return null;

    const candidates = normalized === '/'
        ? ['/index.html']
        : path.posix.extname(normalized) && !normalized.endsWith('.html')
            ? [normalized]
            : [`${normalized}.html`, `${normalized}/index.html`];
    for (const candidate of candidates) {
        const file = path.join(STATIC_DIR, candidate);
        if (!file.startsWith(STATIC_DIR + path.sep)) continue;
        const stat = statFile(file);
        if (stat) return { file, stat, urlPath: candidate };
    }
    return null;
}

function defaultCacheControl(urlPath) {
    if (urlPath.startsWith('/_astro/')) return 'public, max-age=31536000, immutable';
    return 'public, max-age=0, must-revalidate';
}

let roster;
function matchupRoster() {
    if (!roster) {
        const animals = readJson(path.join(STATIC_DIR, 'data', 'animals-lite.json'));
        if (Array.isArray(animals)) roster = previewRoster(animals);
    }
    return roster;
}

// A fight somebody sends (/vs?a=…&b=…), as in edge/worker.mjs.
async function serveShared(req, res, file, search) {
    const input = compareRequest(search);
    if (!input) return false;
    if (input.redirect) {
        redirect(res, 307, input.redirect, 'private, no-store');
        return true;
    }
    if (!matchupRoster()) return false;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end(req.method === 'HEAD' ? null : challengePreview(await fs.promises.readFile(file, 'utf8'), input.params, roster));
    return true;
}

// Pictures drawn when somebody asks. Coalesce concurrent requests for the same one,
// and bound both in-flight renders and resident JPEG bytes.
const pictures = new Map();
const pending = new Map();
// draw(): the JPEG, or null when there is nothing to show. lasts: how many seconds it stays right here.
async function sendPicture(req, res, key, draw, { lasts = Infinity, cacheControl }) {
    let picture = pictures.get(key);
    if (!picture || picture.until < Date.now()) {
        if (!pending.has(key)) {
            if (pending.size >= 4) return res.writeHead(503, { 'Retry-After': '2' }).end();
            pending.set(key, draw().finally(() => pending.delete(key)));
        }
        const bytes = await pending.get(key);
        if (!bytes) return res.writeHead(404).end();
        picture = { bytes, until: Date.now() + lasts * 1000 };
        pictures.delete(key);
        pictures.set(key, picture);
        if (pictures.size > 32) pictures.delete(pictures.keys().next().value);
    }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': picture.bytes.length, 'Cache-Control': cacheControl });
    res.end(req.method === 'HEAD' ? null : picture.bytes);
}

// Only canonical, finite roster paths reach the renderer.
async function serveCard(req, res, pathname, search) {
    res.setHeader('Cache-Control', 'no-store');
    const round = !search && matchupRoster() && cardRound(pathname, roster);
    if (!round) return res.writeHead(404).end();
    const draw = () => require('./matchup-card').renderCard(STATIC_DIR, roster, round);
    return sendPicture(req, res, pathname, draw, { cacheControl: 'public, max-age=86400, s-maxage=604800' });
}

// Guest scores are fixed. A player's picture changes as they play.
async function servePlayer(req, res, pathname) {
    res.setHeader('Cache-Control', 'no-store');
    const wanted = matchupRoster() && pictureOf(pathname);
    if (!wanted || wanted.day > latestDay(Date.now())) return res.writeHead(404).end();
    const { username, score, day } = wanted;
    if (score !== undefined) {
        const draw = () => require('./player-card').drawScore(STATIC_DIR, score, day, roster);
        return sendPicture(req, res, pathname, draw, { cacheControl: 'public, max-age=31536000, immutable' });
    }
    const { drawPlayer, findPlayer } = require('./player-card');
    const draw = async () => {
        const player = await findPlayer(username);
        const [slug, animal] = [...roster].find(([, { name }]) => name === player?.animal) || [];
        return player && drawPlayer(STATIC_DIR, player, animal, day, slug);
    };
    return sendPicture(req, res, `player/${username.toLowerCase()}/${day ?? ''}/${dayNumber()}`, draw, { lasts: 600, cacheControl: 'private, no-store' });
}

// An animal somebody holds this month, for the link they send. The same for everybody.
async function serveTake(req, res, pathname) {
    res.setHeader('Cache-Control', 'no-store');
    const slug = takeOf(pathname);
    let animal = slug && matchupRoster()?.get(slug);
    if (slug && !animal) {
        const row = require('../data/more-animals.json').find(a => a.s === slug);
        if (row) animal = { name: row.n, image: row.m, sea: row.gr < 20, facing: row.f };
    }
    if (!animal) return res.writeHead(404).end();
    return sendPicture(req, res, pathname, () => require('./take-card').drawTake(STATIC_DIR, slug, animal), { cacheControl: 'public, max-age=604800' });
}

// Today's table of a league. A friend may finish any minute, so it is drawn again soon.
async function serveLeague(req, res, pathname, search) {
    res.setHeader('Cache-Control', 'no-store');
    const own = roundOf(pathname);
    const code = matchupRoster() && (own || leagueOf(pathname));
    if (!code) return res.writeHead(404).end();
    const sent = Number(new URLSearchParams(search).get('d')) - 1;
    const day = Number.isSafeInteger(sent) && sent >= 0 && sent <= latestDay(Date.now()) ? sent : dayNumber();
    const draw = async () => {
        await require('../lib/mongodb').connectToDatabase();
        if (own) {
            const round = await require('../lib/own-round').preview(code).catch(error => {
                if (error.status !== 404) throw error;
                return null;
            });
            return round && require('./round-card').drawRound(STATIC_DIR, round, roster.get(round.first));
        }
        const league = await require('../lib/leagues').table(code, Date.now(), day);
        return league && require('./league-card').drawLeague(STATIC_DIR, league, (slug) => roster.get(slug));
    };
    return sendPicture(req, res, `${own ? 'round' : 'league'}/${code}/${own ? '' : day}`, draw, { lasts: 60, cacheControl: own ? 'public, max-age=60' : 'private, no-store' });
}

function serveFile(req, res, found, status = 200) {
    const contentType = MIME_TYPES[path.extname(found.file).toLowerCase()] || 'application/octet-stream';
    const etagBase = `${found.stat.size.toString(16)}-${Math.floor(found.stat.mtimeMs).toString(16)}`;
    let file = found.file;
    let size = found.stat.size;
    let encoding = null;

    if (compressible(contentType)) {
        appendVary(res, 'Accept-Encoding');
        const wanted = acceptedEncoding(req);
        const order = wanted === 'br' ? ['br', 'gzip'] : wanted === 'gzip' ? ['gzip'] : [];
        for (const method of order) {
            const variant = statFile(`${found.file}.${method === 'br' ? 'br' : 'gz'}`);
            if (variant) {
                file = `${found.file}.${method === 'br' ? 'br' : 'gz'}`;
                size = variant.size;
                encoding = method;
                break;
            }
        }
    }

    const etag = `W/"${etagBase}${encoding ? `-${encoding}` : ''}"`;
    res.setHeader('Content-Type', contentType);
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', found.stat.mtime.toUTCString());
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', defaultCacheControl(found.urlPath));
    if (encoding) res.setHeader('Content-Encoding', encoding);

    const ifNoneMatch = String(req.headers['if-none-match'] || '');
    if (status === 200 && ifNoneMatch && ifNoneMatch.split(',').some((tag) => tag.trim() === etag || tag.trim() === '*')) {
        res.statusCode = 304;
        res.end();
        return;
    }

    res.statusCode = status;
    res.setHeader('Content-Length', size);
    if (req.method === 'HEAD') {
        res.end();
        return;
    }
    const stream = fs.createReadStream(file);
    stream.on('error', (error) => {
        console.error('[static]', error);
        res.destroy(error);
    });
    stream.pipe(res);
}

function serveNotFound(req, res) {
    res.removeHeader('Cache-Control');
    const page = resolveStatic('/404');
    if (page) {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        serveFile(req, res, page, 404);
        return;
    }
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not found');
}

// ---------------------------------------------------------------------------
// Dispatch

async function runApi(req, res, match, query) {
    req.query = { ...query, ...match.params };
    if (req.query.action === 'google-tap' && path.basename(match.route.file) === 'auth.js') return res.status(410).end();
    req.cookies = parseCookies(req.headers.cookie);
    try {
        const buffer = ['GET', 'HEAD'].includes(req.method) ? Buffer.alloc(0) : await readBody(req);
        if (query.action === 'vip') req.rawBody = buffer;
        req.body = parseBody(buffer, req.headers['content-type']);
    } catch (error) {
        res.status(error.statusCode || 400).json({ success: false, error: error.message });
        return;
    }

    const handler = loadHandler(match.route.file);
    try {
        await accountDay(req, path.basename(match.route.file));
        if (req.headers['x-clock'] !== undefined && req.query.action === 'me') {
            res.setHeader('X-Game-Day', String(dayNumber()));
        }
        // Count a successful insert once, even if the phone closes before receiving the response.
        if (path.basename(match.route.file) === 'comments.js' && req.method === 'POST') req.countGamePost = relay.gamePost;
        await handler(req, res);
    } catch (error) {
        console.error(`[api] ${req.method} ${req.url}`, error);
        if (!res.headersSent) {
            res.status(500).json({ success: false, error: 'Internal server error' });
        } else if (!res.writableEnded) {
            res.end();
        }
    }
}

// What this server has sent, by kind: answers, bytes, milliseconds. The free plan sends five gigabytes a month, so the log says every ten
// minutes what most of them went to ("[sent] ..."). Only kinds, never an address somebody typed.
const sent = new Map();
function weigh(req, res, pathname, search, started) {
    const before = req.socket?.bytesWritten || 0;
    res.once('close', () => {
        const action = pathname.startsWith('/api/') ? /(?:^|&)action=([a-z-]{1,24})(?:&|$)/.exec(search || '')?.[1] : null;
        const place = pathname.startsWith('/api/') ? pathname.split('/')[2].replace(/[^a-z-].*$/, '') : pathname === '/healthz' ? 'healthz' : 'a page';
        const kind = [req.method, place, action, res.statusCode].filter(Boolean).join(' ');
        const bytes = Math.max(0, (req.socket?.bytesWritten || 0) - before);
        spending.add(req.abs_address, bytes);
        const all = sent.get(kind) || (sent.size < 300 && [0, 0, 0]);
        if (!all) return;
        all[0] += 1;
        all[1] += bytes;
        all[2] += Date.now() - started;
        sent.set(kind, all);
    });
}
function tellWhatWasSent() {
    const rows = [...sent].sort((a, b) => b[1][1] - a[1][1]);
    sent.clear();
    if (!rows.length) return;
    const sum = (at) => rows.reduce((all, [, one]) => all + one[at], 0);
    console.log(`[sent] ${sum(0)} answers, ${Math.round(sum(1) / 1024)} KB (${spending.megabytes()} MB with everything since the start, ${spending.biggest()} of them for one address): ` + rows.slice(0, 14).map(([kind, [n, bytes, ms]]) => `${kind} ${n}x ${Math.round(bytes / 1024)} KB ${Math.round(ms / n)} ms`).join(' | '));
}

// A phone that asks here from one of our pages needs none of the lines that protect a page or answer a browser's question before the call.
// They were more than half of most answers.
const NOT_NEEDED = ['Access-Control-Allow-Credentials', 'Access-Control-Allow-Headers', 'Access-Control-Allow-Methods', 'Strict-Transport-Security',
    'Referrer-Policy', 'Permissions-Policy', 'X-Frame-Options', 'X-Robots-Tag', 'X-XSS-Protection'];
function shorten(res) {
    const { writeHead } = res;
    res.writeHead = function (...all) {
        for (const name of NOT_NEEDED) res.removeHeader(name);
        return writeHead.apply(this, all);
    };
}

async function respond(req, res) {
    const started = Date.now();
    const [pathname, search] = splitUrl(req.url || '/');
    weigh(req, res, pathname, search, started);
    decorateResponse(req, res);
    // takeEdgeClaims strips every x-abs-* header. This endpoint has its own
    // signature and must never pass through ordinary API error/request logging.
    if (pathname === '/api/sunday-mail') {
        return require('../lib/sunday-mail').route(req, res, EDGE_SECRET, search);
    }
    if (pathname === '/api/backup-stream') {
        return require('../lib/backup').stream(req, res, serveNotFound, EDGE_SECRET);
    }
    const edge = takeEdgeClaims(req);
    const receivedHeaders = pathname === '/healthz' ? { ...req.headers } : null;
    normalizeClientHeaders(req, edge);
    req.abs_address = req.headers['x-real-ip'];
    const over = pathname !== '/healthz' && spending.over(req.abs_address);
    if (over) {
        return res.writeHead(over, { 'Cache-Control': 'no-store', ...(req.headers.origin === `https://${CANONICAL_HOST}` && { 'Access-Control-Allow-Origin': req.headers.origin }) }).end();
    }
    res.once('finish', () => {
        if (res.statusCode >= 500 || splitUrl(req.url || '/')[0].startsWith('/api/') || res.abs_logged) {
            console.log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`);
        }
    });

    // The Worker calls this host by its own address on behalf of a visitor to the
    // canonical one, so the rules for other hosts (www, onrender.com) do not apply,
    // and the app is told the host the visitor asked for.
    if (edge && CANONICAL_HOST) req.headers.host = CANONICAL_HOST;
    const host = edge ? CANONICAL_HOST : String(req.headers.host || '').toLowerCase().split(':')[0];
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();

    if (CANONICAL_HOST && host === `www.${CANONICAL_HOST}`) {
        redirect(res, 308, `https://${CANONICAL_HOST}${req.url}`);
        return;
    }
    if (host.endsWith('.onrender.com')) {
        res.setHeader('X-Robots-Tag', 'noindex');
        // This address stands in our pages' code, so crawlers find it. A page costs a part of the five gigabytes here and nothing at the real one.
        if (!edge && CANONICAL_HOST && EDGE_SECRET_DIGEST && ['GET', 'HEAD'].includes(req.method) && pathname !== '/healthz' && !pathname.startsWith('/api/')) {
            redirect(res, 308, `https://${CANONICAL_HOST}${localPath(pathname)}${search ? `?${search}` : ''}`);
            return;
        }
    }
    // Our own pages ask here themselves while Cloudflare's share of the day is used up (astro/src/scripts/together.js). They read the time
    // and the game's day from every answer, and the browser asks first whether it may send what they send.
    if (!edge && CANONICAL_HOST && pathname.startsWith('/api/') && req.headers.origin === `https://${CANONICAL_HOST}`) {
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
        res.setHeader('Access-Control-Expose-Headers', 'Date, X-Game-Day');
        res.setHeader('Vary', 'Origin');
        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
                'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Clock, X-Extreme, X-Zone',
                'Access-Control-Max-Age': '86400'
            });
            return res.end();
        }
        shorten(res);
        // What the Japanese pages count goes on to our counter once a minute (tally-relay.js).
        if (pathname === '/api/tally' && req.method === 'POST') {
            const text = (await readBody(req)).toString('utf8');
            return res.writeHead(relay.take(text, req.headers['x-forwarded-for']), { 'Cache-Control': 'no-store' }).end();
        }
    }
    // A request via the Worker just made it through. Direct requests need the same check as sign-in.
    // Always probe again for checkout, even if the last minute's delivery succeeded.
    if (!edge && EDGE_SECRET_DIGEST && pathname === '/api/auth' && req.method === 'GET') {
        const query = new URLSearchParams(search);
        const shop = query.get('action') === 'vip' && !query.get('paid') && !query.get('calendar') && !query.get('seats');
        if (shop || query.get('action') === 'providers') req.abs_closed = !(await relay.through(shop && query.has('plan')));
    }
    if (!edge && pathname === '/api/tally' && req.method === 'PUT' && ours(req.headers.authorization)) {
        let part;
        try { part = JSON.parse((await readBody(req)).toString('utf8')); } catch { /* not ours after all */ }
        const back = relay.putBack(part || {});
        return back ? res.json(back) : res.writeHead(400).end();
    }
    if (!edge && pathname === '/api/tally' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const [, day] = /(?:^|&)said=(\d{1,5})(?:&|$)/.exec(search) || [], [, from] = /^copy=([\dT-]{0,13})$/.exec(search) || [];
        const told = day ? relay.answers(Number(day)) : from === undefined ? relay.waiting() : ours(req.headers.authorization) && relay.copy(from);
        return told ? res.json(told) : res.writeHead(404).end();
    }
    if (proto === 'https') res.setHeader('Strict-Transport-Security', 'max-age=63072000');

    if (pathname === '/healthz') {
        res.setHeader('Cache-Control', 'no-store');
        if (/(^|&)build=1(&|$)/.test(search)) {
            res.json({ commit: deployInfo.sourceCommit, version: deployInfo.version,
                builtAt: deployInfo.builtAt, fingerprint: serverPart?.fingerprint,
                indexes: require('../lib/indexes').indexStatus() });
            return;
        }
        if (host.endsWith('.onrender.com') && /(^|&)headers=1(&|$)/.test(search)) {
            // Staging aid for choosing ABS_CLIENT_IP_HEADER: what the proxy sent,
            // minus credentials, and the address the app will use.
            delete receivedHeaders.cookie;
            delete receivedHeaders.authorization;
            res.json({ received: receivedHeaders, clientAddress: req.headers['x-forwarded-for'] });
            return;
        }
        if (/(^|&)edge=1(&|$)/.test(search)) {
            // Check for the Worker's setup: did its secret match, and who does this
            // host think is asking? A caller only ever sees its own details.
            res.json(edge ? {
                edge: true,
                commit: deployInfo.sourceCommit,
                host: req.headers.host,
                clientAddress: req.headers['x-forwarded-for'],
                country: req.headers['x-vercel-ip-country'] || null,
                region: req.headers['x-vercel-ip-country-region'] || null,
                city: req.headers['x-vercel-ip-city'] ? decodeSafe(req.headers['x-vercel-ip-city']) : null
            } : { edge: false });
            return;
        }
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('ok');
        return;
    }

    for (const header of router.headersFor(pathname)) res.setHeader(header.key, header.value);

    const configured = router.redirectFor(pathname);
    if (configured) {
        redirect(res, configured.status, withQuery(configured.destination, search));
        return;
    }

    const isRead = req.method === 'GET' || req.method === 'HEAD';
    if (isRead && (pathname === '/live' || pathname === '/live/')) {
        res.writeHead(302, {
            Location: await require('./live-round').location(),
            'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'
        });
        return res.end();
    }
    const playerPage = pageFor(pathname);
    if (pathname.startsWith('/score/') && !playerPage) return serveNotFound(req, res);
    if (isRead && pathname.startsWith('/take/') && !playerPage) return redirect(res, 302, '/extreme-diff', 'no-store');
    if (pathname.startsWith('/score-card/') || pathname.startsWith('/player-card/')) {
        if (!isRead) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return servePlayer(req, res, pathname);
    }
    if (!pathname.startsWith('/api/') && isRead) {
        // cleanUrls and trailingSlash:false, as Vercel enforces them.
        if (pathname.length > 1 && pathname.endsWith('/')) {
            redirect(res, 308, `${localPath(pathname.replace(/\/+$/, '') || '/')}${search ? `?${search}` : ''}`);
            return;
        }
        if (pathname.endsWith('.html')) {
            const clean = localPath(pathname.replace(/(\/index)?\.html$/, '') || '/');
            redirect(res, 308, `${clean}${search ? `?${search}` : ''}`);
            return;
        }
    }

    if (pathname.startsWith('/matchup-card/')) {
        if (!isRead) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return serveCard(req, res, pathname, search);
    }
    if (pathname.startsWith('/take-card/')) {
        if (!isRead) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return serveTake(req, res, pathname);
    }
    if (pathname.startsWith('/league-card/') || pathname.startsWith('/round-card/')) {
        if (!isRead) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return serveLeague(req, res, pathname, search);
    }

    if (pathname === '/vs' && isRead) {
        const page = resolveStatic('/compare');
        if (!page || !await serveShared(req, res, page.file, search)) redirect(res, 307, '/compare' + (search ? '?' + search : ''), 'private, no-store');
        return;
    }

    let targetPath = playerPage || pathname;
    let query = parseQuery(search);

    for (let pass = 0; pass < 2; pass += 1) {
        if (targetPath.startsWith('/api/')) {
            const match = findApiRoute(targetPath);
            if (match) {
                res.abs_logged = true;
                await runApi(req, res, match, query);
                return;
            }
        } else if (MEDIA_ORIGIN && targetPath.startsWith('/images/')) {
            redirect(res, 302, `${MEDIA_ORIGIN}${targetPath}${search ? `?${search}` : ''}`, 'public, max-age=86400');
            return;
        } else {
            const found = resolveStatic(targetPath);
            if (found) {
                if (!isRead) {
                    res.statusCode = 405;
                    res.setHeader('Allow', 'GET, HEAD');
                    res.end();
                    return;
                }
                const preview = targetPath === '/clip-quiz' ? clipPreview : playerPage ? (html, params) => linkPreview(html, pathname, params) : null;
                if (preview) {
                    res.setHeader('Content-Type', 'text/html; charset=utf-8');
                    res.setHeader('Cache-Control', 'private, no-store');
                    res.setHeader('X-Robots-Tag', 'noindex, follow');
                    res.end(req.method === 'HEAD' ? null : preview(await fs.promises.readFile(found.file, 'utf8'), new URLSearchParams('?' + search)));
                    return;
                }
                serveFile(req, res, found);
                return;
            }
        }

        if (pass > 0) break;
        const rewritten = router.rewriteFor(targetPath);
        if (!rewritten) break;
        const [rewrittenPath, rewrittenSearch] = splitUrl(rewritten);
        targetPath = rewrittenPath;
        query = { ...query, ...parseQuery(rewrittenSearch) };
    }

    serveNotFound(req, res);
}

// ---------------------------------------------------------------------------
// The daily job (vercel.json "crons": the visit map's location repair), run in-process.

function scheduleCron() {
    const job = (vercelConfig.crons || [])[0];
    if (!job || !process.env.CRON_SECRET) {
        console.log('[cron] not scheduled (no cron entry or CRON_SECRET)');
        return;
    }
    const [minute, hour] = job.schedule.split(/\s+/).map(Number);
    const next = () => {
        const now = new Date();
        const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute));
        if (at <= now) at.setUTCDate(at.getUTCDate() + 1);
        return at.getTime() - now.getTime();
    };
    const run = () => {
        const request = http.request({
            host: '127.0.0.1',
            port: PORT,
            path: job.path,
            method: 'GET',
            headers: { Authorization: `Bearer ${process.env.CRON_SECRET}`, 'User-Agent': 'abs-standalone-cron' }
        }, (response) => {
            response.resume();
            console.log(`[cron] ${job.path} -> ${response.statusCode}`);
        });
        request.on('error', (error) => console.error('[cron]', error.message));
        request.end();
        setTimeout(run, next());
    };
    setTimeout(run, next());
    console.log(`[cron] ${job.path} daily at ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC`);
}

// The World Stats activity answer waits in the database (api/community.js, globeStore).
// Ask for it once, a few seconds after start, so it is in memory for the first visitor.
function warmActivity() {
    const timer = setTimeout(() => {
        const request = http.request({
            host: '127.0.0.1',
            port: PORT,
            path: '/api/community?action=globe&range=30d',
            method: 'GET',
            headers: { 'User-Agent': 'abs-standalone-warm' }
        }, (response) => {
            response.resume();
            console.log(`[warm] activity -> ${response.statusCode}`);
        });
        request.on('error', (error) => console.error('[warm]', error.message));
        request.end();
    }, 5000);
    timer.unref();
}

// Once a start: the database stops throwing finished tournaments away (lib/kept-tournaments.js).
function keepRecords(tries = 10) {
    if (!process.env.MONGODB_URI) return;
    const { connectToDatabase } = require('../lib/mongodb');
    const { keepFinishedTournaments } = require('../lib/kept-tournaments');
    connectToDatabase().then(keepFinishedTournaments).then(
        (said) => console.log(`[records] finished tournaments stay: ${said}`),
        (error) => {
            console.error('[records]', error.message);
            if (tries > 1) setTimeout(keepRecords, 60 * 1000, tries - 1).unref();
        }
    );
}

// ---------------------------------------------------------------------------
// Stopping. A release starts the new version and then stops this one. Whatever somebody is saving at that moment is
// finished first: every request until its answer is out, and the background work.

const DRAIN_MS = 15 * 1000;
// Every way in knows the asker's clock, also a check that opens its own server.
function handle(req, res) {
    return withClock(req.headers, () => respond(req, res));
}

const answering = new Set();
let stopping = false;

function answer(req, res) {
    if (stopping) res.setHeader('Connection', 'close');
    const handled = handle(req, res).catch((error) => {
        console.error('[server]', error);
        if (!res.headersSent) {
            res.statusCode = 500;
            res.end('Internal server error');
        } else {
            res.destroy();
        }
    });
    const answered = Promise.all([handled, new Promise((resolve) => res.once('close', resolve))]).finally(() => answering.delete(answered));
    answering.add(answered);
}

async function everythingDone() {
    while (answering.size || pendingWork.size) await Promise.allSettled([...answering, ...pendingWork]);
}

function start() {
    if (!statFile(path.join(STATIC_DIR, 'index.html'))) {
        console.error(`No built site at ${STATIC_DIR} (run npm run build first)`);
        process.exit(1);
    }
    const server = http.createServer(answer);
    // Longer than the proxy's idle timeout, so it never reuses a closed socket.
    server.keepAliveTimeout = 120 * 1000;
    server.headersTimeout = 125 * 1000;
    server.listen(PORT, () => {
        console.log(`ABS ${deployInfo.version || ''} (${(process.env.VERCEL_GIT_COMMIT_SHA || 'unknown').slice(0, 12)}) on :${PORT}`
            + ` static=${STATIC_DIR} media=${MEDIA_ORIGIN || 'local'} api=${apiRoutes.length} routes`
            + ` edge=${EDGE_SECRET_DIGEST ? 'trusted with secret' : 'off'}`);
        if (EDGE_SECRET && !EDGE_SECRET_DIGEST) {
            console.warn(`[edge] ABS_EDGE_SECRET is shorter than ${EDGE_SECRET_MIN_LENGTH} characters and is ignored`);
        }
        scheduleCron();
        warmActivity();
        keepRecords();
        if (CANONICAL_HOST && EDGE_SECRET_DIGEST) setInterval(relay.flush, EVERY).unref();
        setInterval(tellWhatWasSent, 600000).unref();
        if (process.env.MONGODB_URI) {
            const startScan = () => require('../lib/mongodb').connectToDatabase().then(
                () => require('../lib/reports').startContactScan(),
                () => setTimeout(startScan, 60000).unref()
            );
            startScan();
        }
    });

    const shutdown = (signal) => {
        if (stopping) return;
        stopping = true;
        console.log(`[server] ${signal}: ${answering.size} requests and ${pendingWork.size} jobs to finish`);
        server.close();
        setTimeout(() => {
            console.warn(`[server] ${answering.size} requests and ${pendingWork.size} jobs cut off`);
            process.exit(0);
        }, DRAIN_MS);
        // The last counts go on first. An answer that is still being written comes before them.
        everythingDone().then(() => relay.flush()).then(() => process.exit(0));
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    return server;
}

if (require.main === module) start();

module.exports = { start, handle, resolveStatic, parseBody, withQuery, findApiRoute };
