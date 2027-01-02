#!/usr/bin/env node
'use strict';

// Checks a running copy of the site behind the Cloudflare Worker (edge/): the
// workers.dev address after a deploy, animalbattlestats.com after going live, or
// `wrangler dev` on this machine. It reads only; nothing is changed or stored
// beyond what a visitor's page view would do.
//
//   node scripts/edge/check-edge.js --url https://abs-site.<account>.workers.dev [--commit <sha>]
//   node scripts/edge/check-edge.js --url http://127.0.0.1:8787 --no-backend-data
//
//   --commit <sha>       full SHA required in version.json. On workers.dev
//                        allow 15 seconds for two consecutive matching reads,
//                        up to 30 seconds total after a valid SHA mismatch.
//   --backend-commit     separately selected Render commit, checked through the Worker
//   --pictures-alone     require the pictures Worker marker on the site's favicon
//   --no-backend-data    the backend has no database (local runs): skip the
//                        checks that need stored data
//
// Exits non-zero when a check fails.

function option(name, fallback) {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? fallback : process.argv[at + 1];
}
const base = String(option('url', '')).replace(/\/+$/, '');
const commit = option('commit', '');
const backendCommit = option('backend-commit', '');
const withData = !process.argv.includes('--no-backend-data');
if (!/^https?:\/\//.test(base) || (process.argv.includes('--commit') && !/^[0-9a-f]{40}$/.test(commit || ''))
    || (process.argv.includes('--backend-commit') && !/^[0-9a-f]{40}$/.test(backendCommit || ''))) {
    console.error('usage: check-edge.js --url <address> [--commit <sha>] [--backend-commit <sha>] [--pictures-alone] [--no-backend-data]');
    process.exit(2);
}

let failed = 0;
// Once the day's free requests are used up, Cloudflare answers in place of the Worker: 429, with its error 1027 on the page. What only the
// Worker can show is skipped then, and said so at the end. The built files are checked as always.
let usedUp = false, refused = false, skipped = 0;
function check(name, ok, detail = '') {
    if (!ok && refused) {
        skipped += 1;
        console.log(`skip  ${name}`);
        return;
    }
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function get(pathname, init = {}) {
    const response = await fetch(`${base}${pathname}`, {
        redirect: 'manual',
        ...init,
        headers: { 'User-Agent': 'abs-edge-check', ...(init.headers || {}) },
        signal: init.signal ?? AbortSignal.timeout(120 * 1000)
    });
    const body = init.method === 'HEAD' ? '' : await response.text();
    if (response.status === 429 && /\b1027\b/.test(body)) usedUp = true;
    refused = usedUp && response.status === 429;
    return { status: response.status, headers: response.headers, body };
}

const isRedirect = (status) => [301, 302, 307, 308].includes(status);

// The workflow's first matching response can be followed by an old revision.
// Only poll version.json. Bound the requests, body reads and pauses together.
async function checkVersion(staging) {
    const confirm = staging && Boolean(commit) && failed === 0;
    const start = performance.now();
    const readLimit = 15000;
    let budget = readLimit;
    const interval = 2000;
    let previousMatch = false;
    let last;
    for (;;) {
        const now = performance.now();
        const readDeadline = Math.min(start + budget, now + readLimit);
        const remaining = Math.floor(readDeadline - now);
        if (confirm && remaining <= 0) break;
        const response = await get('/version.json', confirm ? {
            cache: 'no-store', signal: AbortSignal.timeout(remaining)
        } : {});
        if (response.status !== 200) return check('version.json is available', false, 'http ' + response.status);
        const cache = response.headers.get('cache-control') || '';
        const age = response.headers.get('age') ?? '0';
        const status = response.headers.get('cf-cache-status') || '';
        if (!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache) || !/^0+$/.test(age) || /^(stale|updating)$/i.test(status)) {
            return check('version.json is never cached', false, cache + ' age=' + age + ' ' + status);
        }
        const live = JSON.parse(response.body);
        if (!commit) return check('version.json is never cached', true, cache);
        if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')
            || typeof live?.commit !== 'string' || !/^[0-9a-f]{40}$/.test(live.commit)
            || typeof live.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(live.version)
            || !Number.isFinite(Date.parse(live.builtAt)) || new Date(live.builtAt).toISOString() !== live.builtAt) {
            return check('valid version.json build metadata', false);
        }
        const matches = live.commit === commit;
        last = live.version + ' ' + live.commit;
        if (confirm && performance.now() >= readDeadline) break;
        if (!confirm || (matches && previousMatch)) {
            check('version.json is never cached', true, cache);
            check('pages are built from ' + commit, matches, last);
            return;
        }
        // Different replicas can alternate for more than 15s. Only a validated
        // mismatch earns extra time, and repeated mismatches never move the cap.
        if (!matches) budget = 30000;
        previousMatch = matches;
        if (start + budget - performance.now() <= interval) break;
        console.log('wait  workers.dev served ' + last + (matches ? ' (confirming)' : ' (revision mismatch)'));
        await new Promise(resolve => setTimeout(resolve, interval));
    }
    check('workers.dev confirmed ' + commit + ' twice within ' + budget / 1000 + 's', false, 'last seen ' + last);
}

async function main() {
    const secure = base.startsWith('https://');
    const staging = new URL(base).hostname.endsWith('.workers.dev');

    const home = await get('/');
    check('home page', home.status === 200 && /<html/i.test(home.body), `http ${home.status}`);
    check('security headers on a built page',
        home.headers.get('x-frame-options') === 'DENY' && home.headers.get('x-content-type-options') === 'nosniff');
    for (const path of ['/embed', '/login', '/tier-list/feral-animal-survival', '/embed/feral', '/embed/savannah-life', '/embed/pixel-savannah']) {
        const { status, headers } = await get(path, { method: 'HEAD' });
        const frame = headers.get('x-frame-options');
        const policy = headers.get('content-security-policy');
        check('framing on ' + path, status === 200 && (path.startsWith('/embed/')
            ? frame === null && policy === 'frame-ancestors *' : frame === 'DENY' && !policy));
    }
    if (secure) check('HSTS on a built page', home.headers.get('strict-transport-security') === 'max-age=63072000');
    check(staging ? 'workers.dev address is noindex' : 'the site is not marked noindex',
        (home.headers.get('x-robots-tag') === 'noindex') === staging, String(home.headers.get('x-robots-tag')));

    const robots = await get('/robots.txt');
    const rules = robots.body.split(/\r?\n/).map((row) => row.trim()).filter((row) => row && !row.startsWith('#'));
    check('robots.txt is the site\'s own file', robots.status === 200 && rules.length > 2 && /allow:\s*\//i.test(robots.body),
        `${robots.body.length} bytes`);
    const sitemap = await get('/sitemap.xml', { method: 'HEAD' });
    check('sitemap', sitemap.status === 200, `http ${sitemap.status}`);

    const clean = await get('/stats');
    check('clean address /stats', clean.status === 200, `http ${clean.status}`);
    for (const variant of ['/stats/', '/stats.html']) {
        const response = await get(`${variant}?x=1`);
        check(`${variant} redirects to /stats for good`, response.status === 308 && response.headers.get('location') === '/stats?x=1',
            `http ${response.status} ${response.headers.get('location')}`);
    }

    const battle = await get('/battle?a=lion&b=tiger');
    check('/battle redirect keeps the query', battle.status === 308 && battle.headers.get('location') === '/compare?a=lion&b=tiger',
        `http ${battle.status} ${battle.headers.get('location')}`);
    const sent = await get('/vs?a=african-lion&b=gorilla');
    check('a fight somebody sends brings its picture', sent.status === 200 && sent.body.includes('/matchup-card/v5/african-lion/1/gorilla/1/neutral.jpg'), `http ${sent.status}`);
    const model = await get('/methodology');
    check('/methodology redirect', model.status === 308 && model.headers.get('location') === '/about#model',
        `http ${model.status} ${model.headers.get('location')}`);
    const offsite = await get('//example.org/');
    check('a double slash cannot leave the site', !/^\/\//.test(offsite.headers.get('location') || ''),
        `http ${offsite.status} ${offsite.headers.get('location')}`);

    const script = (home.body.match(/\/_astro\/[^"'\s)]+\.(?:js|css)/) || [])[0];
    if (script) {
        const asset = await get(script, { method: 'HEAD' });
        check('built scripts and styles are cached for a year', asset.status === 200 && /immutable/.test(asset.headers.get('cache-control') || ''),
            `${script} ${asset.headers.get('cache-control')}`);
    } else {
        check('home page links a built script or style', false);
    }
    const picture = await get('/images/favicon-32.png', { method: 'HEAD' });
    check('pictures come from this address', picture.status === 200 && /^image\//.test(picture.headers.get('content-type') || ''),
        `http ${picture.status} ${picture.headers.get('content-type')}`);
    check('pictures are cached for a year', /max-age=31536000/.test(picture.headers.get('cache-control') || ''),
        String(picture.headers.get('cache-control')));
    if (process.argv.includes('--pictures-alone')) {
        check('pictures reach the pictures Worker', picture.headers.get('x-abs-pictures') === '1');
    }
    const noPicture = await get('/images/animals/no-such-picture-for-the-check.webp', { method: 'HEAD' });
    check('a missing picture is not cached as missing', noPicture.status === 404 && !/immutable/.test(noPicture.headers.get('cache-control') || ''),
        `http ${noPicture.status} ${noPicture.headers.get('cache-control')}`);

    // The short films a page fetches whole come from this address, like a picture. A trailer must come from a host that can send it in
    // pieces, or iPhones will not play it (edge/media.cjs).
    const film = (home.body.match(/\/images\/roblox-games\/[^"'\s)]+\.mp4/) || [])[0];
    if (film) {
        const whole = await get(film, { method: 'HEAD' });
        check('short films come from this address', whole.status === 200 && whole.headers.get('content-type') === 'video/mp4', `http ${whole.status} ${whole.headers.get('content-type')}`);
        const pointer = await get('/images/games/animal-battle-stats/trailer.mp4', { method: 'HEAD' });
        const where = pointer.headers.get('location') || '';
        check('trailers are sent to the picture host', pointer.status === 302 && /^https:\/\//.test(where), `http ${pointer.status} ${where}`);
        if (/^https:\/\//.test(where)) {
            const piece = await fetch(where, { headers: { Range: 'bytes=0-99' }, signal: AbortSignal.timeout(60 * 1000) });
            const bytes = (await piece.arrayBuffer()).byteLength;
            check('the picture host sends a video in pieces', piece.status === 206 && bytes === 100, `http ${piece.status}, ${bytes} bytes`);
        }
    } else {
        console.log('note  no film on the home page; the video checks were skipped');
    }

    await checkVersion(staging);

    const missing = await get('/no-such-page-for-the-check');
    check('missing page gets the 404 page', missing.status === 404 && /<html/i.test(missing.body), `http ${missing.status}`);
    const profile = await get('/profile/some-user-for-the-check');
    check('profile links serve the profile page', profile.status === 200 && /<html/i.test(profile.body), `http ${profile.status}`);
    const community = await get('/community/stats');
    check('community links serve the community page', community.status === 200, `http ${community.status}`);

    // The backend, through the edge.
    const health = await get('/healthz?edge=1');
    const told = health.status === 200 && health.body.startsWith('{') ? JSON.parse(health.body) : {};
    check('backend accepts the edge secret', told.edge === true, health.body.slice(0, 80));
    if (backendCommit) check('backend runs ' + backendCommit, told.commit === backendCommit);
    check('backend is told the site\'s own host', typeof told.host === 'string' && !/onrender\.com$|workers\.dev$/.test(told.host), String(told.host));
    check('backend is told the visitor\'s address', typeof told.clientAddress === 'string' && told.clientAddress.length > 6
        && !told.clientAddress.startsWith('2a06:98c0:3600'), String(told.clientAddress));
    const providers = await get('/api/auth?action=providers');
    check('API answers through the edge', providers.status === 200 && providers.body.startsWith('{'), `http ${providers.status}`);
    const noApi = await get('/api/no-such-endpoint-for-the-check');
    check('unknown API address is a 404, not an error', noApi.status === 404, `http ${noApi.status}`);
    const matchup = await get('/compare/no-such-animal-vs-another-one');
    check('a matchup with no built page is answered by the backend', matchup.status === 404 || isRedirect(matchup.status), `http ${matchup.status}`);
    const retired = await get('/site-activity_xV4PFzoF89');
    check('retired activity address is gone', retired.status === 410, `http ${retired.status}`);
    if (withData) {
        // Community totals are read from the database.
        const stats = await get('/api/community?action=stats');
        check('stored data arrives', stats.status === 200 && stats.body.startsWith('{'), `http ${stats.status}`);
    }

    if (skipped) console.log(`\n${skipped} check(s) not made: the day's free requests are used up (docs/tally.md)`);
    console.log(failed ? `\n${failed} check(s) failed for ${base}` : `\nAll ${skipped ? 'other ' : ''}checks passed for ${base}`);
    process.exit(failed ? 1 : 0);
}

main().catch((error) => {
    console.error(`check-edge: ${error.message}`);
    process.exit(1);
});
