// Writes dist/sitemap.xml from the built pages, with image entries for every
// animal and matchup page. Pages marked noindex and 404 are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sitemapDates from '../lib/sitemap-dates.js';
import { BEAT_PATHS } from '../astro/src/lib/beat-editions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = 'https://animalbattlestats.com';
const SKIP = new Set(['404.html']);
const { games } = JSON.parse(fs.readFileSync(path.join(root, 'data', 'roblox-animal-games.json'), 'utf8'));
const numbers = JSON.parse(fs.readFileSync(path.join(root, 'data', 'game-numbers.json'), 'utf8'));
const cardDates = new Map(games.filter(game => game.pages === true).flatMap(game =>
    game.animals.map(slug => [`/tier-list/${game.key}/${slug}`, numbers[game.code].read])));

const profiles = JSON.parse(fs.readFileSync(path.join(root, 'data', 'animal-profiles.json'), 'utf8')).animals;
const pageUpdates = JSON.parse(fs.readFileSync(path.join(root, 'data', 'page-updates.json'), 'utf8'));
const fights = JSON.parse(fs.readFileSync(path.join(root, 'data', 'fights-on-google.json'), 'utf8'));
// ABS Originals episodes get video entries (Google video search).
const showFile = path.join(root, 'data', 'show-episodes.json');
const showEpisodes = fs.existsSync(showFile) ? JSON.parse(fs.readFileSync(showFile, 'utf8')).episodes : [];
const showNames = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root, 'data', 'shows.json'), 'utf8')).shows.map((show) => [show.slug, show.name]));
const episodeByPath = new Map(showEpisodes.map((episode) => [`/shows/${episode.show}/${episode.slug}`, episode]));
const showDates = (slug) => showEpisodes.filter((episode) => !slug || episode.show === slug).map((episode) => String(episode.uploadDate || '').slice(0, 10)).filter(Boolean).sort();
const today = new Date().toISOString().slice(0, 10);
const researchDates = Object.values(profiles).map((profile) => profile.researchedAt).filter(Boolean).sort();
const latestResearch = researchDates.at(-1) || null;

function escapeXml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function htmlFiles(directory, prefix = '') {
    const files = [];
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const relative = path.posix.join(prefix, entry.name);
        if (entry.isDirectory()) {
            if (['_astro', 'images', 'data'].includes(entry.name) && !prefix) continue;
            files.push(...htmlFiles(path.join(directory, entry.name), relative));
        } else if (entry.name.endsWith('.html') && !SKIP.has(relative)) {
            files.push(relative);
        }
    }
    return files;
}

function researchDateFor(pathname) {
    const episode = episodeByPath.get(pathname);
    if (episode?.uploadDate) return episode.uploadDate.slice(0, 10);
    const show = pathname.match(/^\/shows(?:\/([a-z0-9-]+))?$/);
    if (show) return showDates(show[1]).at(-1) || latestResearch;
    const animal = pathname.match(/^\/stats\/([a-z0-9-]+)$/);
    if (animal) return profiles[animal[1]]?.researchedAt || latestResearch;
    const pair = pathname.match(/^\/compare\/([a-z0-9-]+)-vs-([a-z0-9-]+)$/);
    if (pair) return [profiles[pair[1]]?.researchedAt, profiles[pair[2]]?.researchedAt].filter(Boolean).sort().at(-1) || latestResearch;
    return latestResearch;
}

// What players picked stands on the pages of its animals from the day after the last counted one.
const picksFile = path.join(root, 'data', 'player-picks.json');
const picks = fs.existsSync(picksFile) ? JSON.parse(fs.readFileSync(picksFile, 'utf8')) : null;
const pickedOn = picks?.picks >= 2000 ? new Date(Date.parse(picks.to) + 86400000).toISOString().slice(0, 10) : null;
const picked = new Set(pickedOn && pickedOn <= today
    ? [...picks.animals.map(({ slug }) => slug), ...picks.compare.pairs.flatMap(({ a, b }) => [a, b])].map((slug) => `/stats/${slug}`) : []);

function lastmodFor(pathname) {
    const date = cardDates.has(pathname) ? cardDates.get(pathname)
        : sitemapDates.sitemapLastmod(pathname, researchDateFor(pathname), pageUpdates, today);
    return picked.has(pathname) && !(date > pickedOn) ? pickedOn : date;
}

// Pages Google leaves out (astro/src/lib/google.mjs) get a sitemap of their own: Google learns it by reading each page again.
const entries = [], leftOut = [];
for (const file of htmlFiles(dist)) {
    const html = fs.readFileSync(path.join(dist, file), 'utf8');
    if (/<meta name="robots" content="noindex/i.test(html)) continue;
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
    if (!canonical || !canonical.startsWith(SITE)) continue;
    const pathname = new URL(canonical).pathname;
    // This chart and the small games stay out of both maps, including the one Google uses to revisit old lists. All but the one that
    // thousands play since January 1, 2027: whoever hears its name has to find it.
    if (BEAT_PATHS.includes(pathname)) /* e.g. /ar/could-you-beat-it */ continue;
    if (pathname === '/clicks' || /^\/ar\/rare-spawn(?:\/unlimited)?$/.test(pathname) || /^\/ja\/(?:rare-spawn\/unlimited|wrong-size|guess-the-animal|how-many-men|most-mid|one-ton)$/.test(pathname)) continue;
    const images = [];
    const og = html.match(/<meta property="og:image" content="([^"]+)"/i)?.[1];
    if (/^\/(stats|compare)\//.test(pathname)) {
        // the battle cards first (front, back, the matchup face-off), then the photos
        const found = [...html.matchAll(/<img[^>]+src="(\/images\/(?:cards|og\/vs|animals\/v)\/[^"]+)"[^>]*alt="([^"]*)"/g)]
            .filter((match) => match[2])
            .sort((x, y) => Number(x[1].startsWith('/images/animals/')) - Number(y[1].startsWith('/images/animals/')));
        for (const match of found.slice(0, 4)) images.push({ loc: `${SITE}${match[1].replace(/&amp;/g, '&')}`, title: match[2] });
        if (og && !images.some((image) => image.loc === og)) images.push({ loc: og, title: html.match(/<meta property="og:image:alt" content="([^"]+)"/i)?.[1] || '' });
    }
    const episode = episodeByPath.get(pathname);
    const video = episode ? {
        thumbnail: `${SITE}/images/og/shows/${episode.id}.jpg`,
        title: `${showNames[episode.show] || episode.show} Episode ${episode.number}: ${episode.title}`,
        description: episode.summary || episode.hook,
        player: `https://www.youtube.com/embed/${episode.youtube}`,
        duration: Math.round(Number(episode.seconds) || 0),
        published: episode.uploadDate
    } : null;
    if (episode) images.push({ loc: `${SITE}/images/shows/${episode.id}.webp` });
    const left = /<meta name="googlebot" content="noindex/i.test(html);
    // A list has the day it changed in page-updates.json, a fight page changed on the day the fights left.
    const lastmod = [lastmodFor(pathname), left && !pageUpdates[pathname] && fights.left].filter(Boolean).sort().at(-1);
    (left ? leftOut : entries).push({ loc: canonical, lastmod, images, video });
}

function write(name, list) {
const unique = [...new Map(list.map((entry) => [entry.loc, entry])).values()]
    .sort((a, b) => (a.loc === `${SITE}/` ? -1 : b.loc === `${SITE}/` ? 1 : a.loc.localeCompare(b.loc)));

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${unique.map((entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    ${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ''}${entry.images.map((image) => `
    <image:image><image:loc>${escapeXml(image.loc)}</image:loc></image:image>`).join('')}${entry.video ? `
    <video:video>
      <video:thumbnail_loc>${escapeXml(entry.video.thumbnail)}</video:thumbnail_loc>
      <video:title>${escapeXml(entry.video.title)}</video:title>
      <video:description>${escapeXml(entry.video.description)}</video:description>
      <video:player_loc>${escapeXml(entry.video.player)}</video:player_loc>
      <video:duration>${entry.video.duration}</video:duration>${entry.video.published ? `
      <video:publication_date>${escapeXml(entry.video.published)}</video:publication_date>` : ''}
      <video:family_friendly>yes</video:family_friendly>
    </video:video>` : ''}
  </url>`).join('\n')}
</urlset>
`;

fs.writeFileSync(path.join(dist, name), xml);
console.log(`Wrote dist/${name} with ${unique.length} URLs.`);
}
write('sitemap.xml', entries);
if (leftOut.length) write('sitemap-lists.xml', leftOut);
