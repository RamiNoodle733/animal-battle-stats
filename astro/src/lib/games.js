// Our Roblox games. Each game has ONE data file, its single source of truth (docs/GAMES.md):
//   Animal Battle Stats            data/roblox-game.json  (the API, the build and the game sync read it too; its page is /roblox)
//   Who Would Win? Animal Quiz     data/games/who-would-win-animal-quiz.json  (page: /games/who-would-win-animal-quiz)
// A new game is a new data/games/<slug>.json (copy the quiz's) plus its art in images/games/<slug>/.
//
// status: "live" shows Play on Roblox; "coming-soon" builds the page and the hub card with no Roblox link;
// "hidden" keeps the game off every page, the sitemap and llms.txt.
// trailer: a YouTube id (the 11 characters after watch?v=) or `src`, a video file (/images/games/<slug>/<file>.mp4).
// `poster` (our own picture), `uploadDate` (YYYY-MM-DD) and `duration` (ISO 8601, e.g. PT1M30S) are optional:
// the poster falls back to the key art, so nothing loads from YouTube before the visitor presses play.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import absGame from '../../../data/roblox-game.json';
import { ROBLOX, SITE, absoluteUrl } from './site.js';

const files = import.meta.glob('../../../data/games/*.json', { eager: true, import: 'default' });

const STATUSES = new Set(['live', 'coming-soon', 'hidden']);
const localUrl = (value) => typeof value === 'string' && /^\/[^/]/.test(value);
const mediaUrl = (value) => localUrl(value) || (typeof value === 'string' && /^https:\/\//.test(value));
const isoDate = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

// Files under /images are cached for a year under one address (vercel.json, immutable), so each game file's address
// carries a hash of the file: a picture or video replaced under the same name gets a new address, and no browser keeps
// the old one (the quiz's lion pictures, replaced on 2026-12-03). Like the cards' addresses (lib/card.js).
const stamps = new Map();
export function stamped(url) {
    if (!localUrl(url) || url.includes('?')) return url;
    if (!stamps.has(url)) {
        let hash = null;
        try {
            hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(process.cwd(), url.slice(1)))).digest('hex').slice(0, 10);
        } catch {
            // (a file not on disk keeps its plain address; the games test fails the build on a missing file)
        }
        stamps.set(url, hash ? `${url}?v=${hash}` : url);
    }
    return stamps.get(url);
}

// An image entry: { src: "/images/games/<slug>/<name>-<largest width>.webp", widths, width, height, alt }.
function image(entry, fallbackAlt) {
    if (!entry || !localUrl(entry.src)) return null;
    const widths = Array.isArray(entry.widths) && entry.widths.length ? [...entry.widths].sort((a, b) => a - b) : [entry.width];
    const base = entry.src.replace(/-\d+\.webp$/, '');
    const variant = (width) => stamped(base === entry.src ? entry.src : `${base}-${width}.webp`);
    return {
        src: stamped(entry.src),
        width: Number(entry.width) || 1280,
        height: Number(entry.height) || 720,
        alt: entry.alt || fallbackAlt,
        credit: entry.credit || null,
        srcset: base === entry.src ? undefined : widths.map((width) => `${variant(width)} ${width}w`).join(', '),
        small: variant(widths[0])
    };
}

function trailerOf(entry, game) {
    const youtubeId = /^[A-Za-z0-9_-]{11}$/.test(entry?.youtubeId || '') ? entry.youtubeId : null;
    const src = youtubeId || !mediaUrl(entry?.src) ? null : stamped(entry.src);
    if (!youtubeId && !src) return null;
    return {
        youtubeId,
        src,
        // Our own poster, or the key art: never YouTube's picture, which would load from YouTube on every visit.
        poster: localUrl(entry.poster) ? stamped(entry.poster) : game.keyArt?.src || null,
        title: `${game.name} official trailer`,
        uploadDate: isoDate(entry.uploadDate) || isoDate(game.updated),
        duration: /^P(T(\d+H)?(\d+M)?(\d+S)?)$/.test(entry.duration || '') ? entry.duration : null
    };
}

function normalize(raw, { live, playUrl, robloxUrl } = {}) {
    const slug = String(raw.slug || '');
    const status = STATUSES.has(raw.status) ? raw.status : 'hidden';
    const placeId = Number(raw.placeId) || null;
    const isLive = live ?? (status === 'live' && Boolean(placeId));
    const path = localUrl(raw.path) ? raw.path : `/games/${slug}`;
    const game = {
        slug,
        name: String(raw.name || slug),
        status: status === 'hidden' ? 'hidden' : isLive ? 'live' : 'coming-soon',
        live: isLive,
        order: Number(raw.order) || 99,
        path,
        url: absoluteUrl(path),
        // its own page under /games, or one of its own (/roblox)
        ownPage: path !== `/games/${slug}`,
        universeId: Number(raw.universeId) || null,
        placeId,
        playUrl: isLive ? playUrl || `https://www.roblox.com/games/start?placeId=${placeId}` : null,
        robloxUrl: isLive ? robloxUrl || `https://www.roblox.com/games/${placeId}` : null,
        studio: raw.studio || null,
        kind: raw.kind || 'A Roblox game',
        tagline: String(raw.tagline || raw.pitch || ''),
        description: (Array.isArray(raw.description) ? raw.description : [raw.description || raw.pitch]).filter(Boolean),
        features: (raw.features || []).filter((feature) => feature?.title),
        featuresIntro: raw.featuresIntro || 'Features',
        genre: raw.genre || [],
        devices: raw.devices || [],
        playMode: raw.playMode || ['MultiPlayer'],
        updated: isoDate(raw.updated)
    };
    // A fact or question with a "status" shows only while the game has it: while it is coming soon, the release
    // question and "will be free to play"; once it is live, where to play and "free to play".
    const now = (item) => !item.status || item.status === game.status;
    game.facts = (raw.facts || []).map((fact) => (typeof fact === 'string' ? { text: fact } : fact)).filter((fact) => fact?.text && now(fact)).map((fact) => fact.text);
    game.faq = (raw.faq || []).filter((item) => item?.q && item?.a && now(item));
    game.icon = image(raw.icon, `${game.name} icon`);
    game.keyArt = image(raw.keyArt, game.name);
    game.preview = localUrl(raw.preview?.src) ? stamped(raw.preview.src) : game.keyArt?.src;
    game.screenshots = (raw.screenshots || []).map((shot) => image(shot, game.name)).filter(Boolean);
    game.trailer = trailerOf(raw.trailer, game);
    return game;
}

const all = [
    // The live game keeps the rest of the site's rule for "live" (ROBLOX, astro/src/lib/site.js): the build also asks
    // Roblox, so a private place never gets a Play button.
    normalize(absGame, { live: ROBLOX.live, playUrl: ROBLOX.playUrl, robloxUrl: ROBLOX.gameUrl }),
    ...Object.values(files).map((raw) => normalize(raw))
].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

for (const game of all) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.slug)) throw new Error(`Game "${game.name}" needs a slug (lowercase words and dashes)`);
    if (!game.keyArt) throw new Error(`Game "${game.slug}" needs keyArt: the trailer slot and the hub card are built on it`);
}

// Every game a visitor can see, in the hub's order.
export const GAMES = Object.freeze(all.filter((game) => game.status !== 'hidden'));
// Games with a page at /games/<slug> (the live game's page is /roblox).
export const GAME_PAGES = Object.freeze(GAMES.filter((game) => !game.ownPage));
export const getGame = (slug) => all.find((game) => game.slug === slug) || null;
// The game whose trailer the home page shows: the first with a trailer, else the first game.
export const featuredGame = () => GAMES.find((game) => game.trailer) || GAMES[0];

export const STATUS_LABEL = Object.freeze({ live: 'Live on Roblox', 'coming-soon': 'Coming soon' });

// Structured data: the game itself, with its trailer when there is one.
export function trailerId(game) {
    return `${game.url}#trailer`;
}

export function videoObject(game) {
    const { trailer } = game;
    if (!trailer) return null;
    return {
        '@type': 'VideoObject',
        '@id': trailerId(game),
        name: trailer.title,
        description: game.tagline || `${game.name} on Roblox`,
        thumbnailUrl: [absoluteUrl(trailer.poster)],
        ...(trailer.uploadDate ? { uploadDate: trailer.uploadDate } : {}),
        ...(trailer.duration ? { duration: trailer.duration } : {}),
        ...(trailer.youtubeId
            ? { embedUrl: `https://www.youtube.com/embed/${trailer.youtubeId}`, url: `https://www.youtube.com/watch?v=${trailer.youtubeId}` }
            : { contentUrl: absoluteUrl(trailer.src) }),
        publisher: { '@id': `${SITE.url}/#organization` }
    };
}

export function videoGame(game, { description } = {}) {
    return {
        '@type': 'VideoGame',
        '@id': `${game.url}#game`,
        name: game.name,
        // (the tagline once, when the description already starts with it)
        description: description || (game.description[0]?.startsWith(game.tagline) ? game.description : [game.tagline, ...game.description]).join(' '),
        url: game.robloxUrl || game.url,
        mainEntityOfPage: game.url,
        image: [absoluteUrl(game.keyArt.src), ...(game.icon ? [absoluteUrl(game.icon.src)] : [])],
        ...(game.screenshots.length ? { screenshot: game.screenshots.map((shot) => absoluteUrl(shot.src)) } : {}),
        genre: game.genre,
        gamePlatform: ['Roblox', ...game.devices],
        applicationCategory: 'Game',
        operatingSystem: game.devices.map((device) => ({ PC: 'Windows', Mac: 'macOS' })[device] || device).join(', '),
        playMode: game.playMode,
        ...(game.studio ? { author: { '@type': 'Organization', name: game.studio } } : { author: { '@id': `${SITE.url}/#organization` } }),
        ...(game.trailer ? { trailer: { '@id': trailerId(game) } } : {}),
        // Free to play once it is live; before that there is nothing to offer (a coming-soon game cannot be pre-ordered).
        ...(game.live ? { offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: game.url } } : {})
    };
}

