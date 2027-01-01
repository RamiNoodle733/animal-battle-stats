// Research dates miss page edits, so compare the two public revisions' rendered HTML across both sitemaps in the runner, without saving a server-side snapshot.
//
// Usage: node scripts/seo/indexnow.mjs [--all] [--dry-run] [/address …]
//   default  compare INDEXNOW_PREVIOUS_DIST with dist (including removals)
//   --all    every URL in both live sitemaps (after large redesigns)
//   /address only these, for pages that moved or went away
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const SITE = 'https://animalbattlestats.com';
const KEY = 'b2e2551b162d2ae09bacd477ffcda84b';
const maps = ['sitemap.xml', 'sitemap-lists.xml'];

function addresses(documents) {
    const urls = new Set();
    for (const xml of documents) {
        if (!xml.includes('</urlset>')) throw new Error('Incomplete sitemap');
        for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/gu)) {
            const url = new URL(loc.trim().replaceAll('&amp;', '&'));
            if (url.origin !== SITE || url.search || url.hash) throw new Error('Unexpected sitemap address');
            urls.add(url.href);
        }
    }
    if (!urls.size) throw new Error('Empty sitemap');
    return urls;
}

function pages(dir) {
    return addresses(maps.filter((name, i) => !i || existsSync(join(dir, name)))
        .map(name => readFileSync(join(dir, name), 'utf8')));
}

// Ignore release stamps, compiled styles and executable scripts. Keep page text,
// links, image references, metadata and structured data. One more space in a shared part (January 1, 2027) called 1,650 pages new, and the
// same day new tiles in the menu under every animal and fight called 2,223 new. So menus and how something looks don't count.
function content(dir, url) {
    const path = new URL(url).pathname.slice(1) || 'index';
    return readFileSync(join(dir, path + '.html'), 'utf8')
        .replace(/<meta name="abs-version"[^>]*>| · v\d+\.\d+\.\d+ · /gu, '')
        .replace(/<script\b(?![^>]*type="application\/ld\+json")[^>]*>[\s\S]*?<\/script>/giu, '')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>|<link\b[^>]*href="\/_astro\/[^>]*>/giu, '')
        .replace(/<nav\b[\s\S]*?<\/nav>/giu, '')
        .replace(/ data-astro-cid-[\w-]+| (?:class|style)="[^"]*"/gu, '')
        .replace(/\s*(<[^>]*>)\s*/gu, '$1').replace(/\s+/gu, ' ');
}

export function changedUrls(before, after) {
    const previous = pages(before);
    const current = pages(after);
    return [...new Set([...current, ...previous])].filter(url =>
        !previous.has(url) || !current.has(url) || content(before, url) !== content(after, url));
}

async function request(url, options = {}) {
    for (let attempt = 0; ; attempt++) {
        try {
            const response = await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
            if (response.ok) return await response.text();
            if (response.status === 404 && url === SITE + '/sitemap-lists.xml') return null;
            if (attempt) throw new Error(`HTTP ${response.status}`);
        } catch (error) {
            if (attempt) throw error;
        }
        await wait(1500);
    }
}

async function main(args) {
    const named = args.filter(arg => arg.startsWith('/')).map(path => SITE + path);
    const dry = args.includes('--dry-run');
    const before = process.env.INDEXNOW_PREVIOUS_DIST;
    let urls;
    if (named.length) urls = [...new Set(named)];
    else if (args.includes('--all')) {
        const documents = await Promise.all(maps.map(name => request(SITE + '/' + name)));
        urls = [...addresses(documents.filter(xml => xml !== null))];
    } else if (before) urls = changedUrls(before, 'dist');
    else {
        console.warn('No previous build. Skipping IndexNow instead of guessing which pages changed.');
        return;
    }

    console.log(`${urls.length} URLs to submit${dry ? ' (dry run)' : ''}.`);
    if (!urls.length || dry) return;
    const expected = process.env.INDEXNOW_COMMIT;
    if (expected && JSON.parse(await request(SITE + '/version.json')).commit !== expected) {
        throw new Error('The public site is serving a different revision.');
    }
    const keyLocation = `${SITE}/${KEY}.txt`;
    if ((await request(keyLocation)).trim() !== KEY) throw new Error('IndexNow verification file is not live.');
    for (let start = 0; start < urls.length; start += 10000) {
        const urlList = urls.slice(start, start + 10000);
        await request('https://api.indexnow.org/indexnow', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation, urlList })
        });
        console.log(`IndexNow accepted ${urlList.length} URLs.`);
    }
}

if (import.meta.main) main(process.argv.slice(2)).catch(error => {
    console.error('IndexNow:', error.message);
    process.exitCode = 1;
});
