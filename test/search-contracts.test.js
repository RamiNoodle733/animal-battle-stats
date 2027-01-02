'use strict';

// Search contracts for the built site (dist/). Run `npm run build` first;
// the tests skip when no build exists (e.g. research-only CI runs).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const animals = require('../animal_stats.json');
const { SITE_ORIGIN, canonicalFrom, internalLinks, validatePageSearchSignals } = require('../lib/search-contracts');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = !process.env.GAME_CARDS_ONLY && fs.existsSync(path.join(dist, 'sitemap.xml'));
const sitemap = built ? fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8') : '';
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1]);
const sitemapPaths = new Set(sitemapUrls.map((url) => new URL(url).pathname));
// Open and linked, but left out by Google: astro/src/lib/google.mjs.
const ownSitemap = path.join(dist, 'sitemap-lists.xml');
const leftOut = new Set(built && fs.existsSync(ownSitemap) ? [...fs.readFileSync(ownSitemap, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => new URL(match[1]).pathname) : []);
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '');
// A page with two addresses: [the second address, the one search engines keep]. The second is
// built and linked, names the first as its canonical address, and stays out of the sitemap.
const SECOND_ADDRESSES = new Map([['/rankings', '/stats']]);
// Extreme Diff rounds we made ourselves and keep: /round/<code> is one page for all of them, outside Google.
const ROUNDS = new Set(require('../data/own-rounds.json').kept.map((code) => `/round/${code}`));

function fileFor(url) {
    const pathname = new URL(url).pathname;
    return path.join(dist, pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`);
}

test('sitemap lists one clean canonical URL for every public page and animal', { skip: !built && 'dist/ not built' }, () => {
    assert.equal(sitemapUrls.length, new Set(sitemapUrls).size);
    assert.ok(sitemapUrls.length >= 225 + 10, `only ${sitemapUrls.length} URLs`);
    for (const value of sitemapUrls) {
        const url = new URL(value);
        assert.equal(url.origin, SITE_ORIGIN);
        assert.equal(url.search, '');
        assert.equal(url.hash, '');
        assert.ok(fs.existsSync(fileFor(value)), `missing built page for ${value}`);
    }
    for (const animal of animals) assert.ok(sitemapPaths.has(`/stats/${slug(animal.name)}`), `missing /stats/${slug(animal.name)}`);
    for (const game of require('../data/roblox-animal-games.json').games) {
        const base = '/tier-list/' + game.key;
        assert.ok(sitemapPaths.has(base), base);
        if (!game.pages) continue;
        for (const slug of game.animals) {
            const path = base + '/' + slug;
            assert.deepEqual([sitemapPaths.has(path), leftOut.has(path)], game.added?.includes(slug) ? [false, true] : [true, false], path);
        }
    }
    for (const pathname of ['/', '/stats', '/compare', '/tier-list', '/tournament', '/community', '/roblox', '/about']) assert.ok(sitemapPaths.has(pathname), `missing ${pathname}`);
    for (const pathname of sitemapPaths) assert.doesNotMatch(pathname, /^\/(?:profile|login|signup|api|app|404)(?:\/|$)/u);
});

test('a page with two addresses names one canonical address and the sitemap lists only that one', { skip: !built && 'dist/ not built' }, () => {
    for (const [second, kept] of SECOND_ADDRESSES) {
        const secondHtml = fs.readFileSync(fileFor(`${SITE_ORIGIN}${second}`), 'utf8');
        const keptHtml = fs.readFileSync(fileFor(`${SITE_ORIGIN}${kept}`), 'utf8');
        assert.equal(canonicalFrom(secondHtml), `${SITE_ORIGIN}${kept}`, `${second} names ${kept} as its canonical address`);
        assert.equal(canonicalFrom(keptHtml), `${SITE_ORIGIN}${kept}`, `${kept} is its own canonical address`);
        assert.ok(sitemapPaths.has(kept), `${kept} is in the sitemap`);
        assert.equal(sitemapPaths.has(second), false, `${second} is not in the sitemap`);
        assert.doesNotMatch(secondHtml, /<meta name="robots" content="noindex/u, `${second} stays a normal page`);
    }
    // /stats keeps the questions and answers that /rankings shows.
    const stats = fs.readFileSync(fileFor(`${SITE_ORIGIN}/stats`), 'utf8');
    assert.match(stats, /"@type":"FAQPage"/u);
    assert.match(stats, /What is the strongest animal in the world\?/u);
});

test('ten animal pages show the same attack as /rankings/strongest, and its place among all animals', { skip: !built && 'dist/ not built' }, async () => {
    const board = fs.readFileSync(path.join(dist, 'rankings/strongest.html'), 'utf8');
    const rows = [...board.matchAll(/<li>\s*<span>(\d+)<\/span>\s*<a href="\/stats\/([\w-]+)">[^<]+<\/a>[^]*?<b>Attack ([\d.]+)<\/b>/g)];
    assert.equal(rows.length, 100);
    const ranked = require('../lib/animal-metrics').rankAnimals(animals).sort((a, b) => b.attack - a.attack || a.rank - b.rank);
    // The list leaves out three animals and counts on without a gap. The first 45 places are the same in both.
    const { NEVER_OURS } = await import('../astro/src/lib/extreme-diff.mjs');
    const listed = ranked.filter(animal => !NEVER_OURS.includes(animal.slug));
    // Include both neighbours of the lion with the same attack score.
    for (const position of [1, 9, 20, 33, 34, 35, 50, 66, 85, 100]) {
        const [, place, name, attack] = rows[position - 1];
        assert.equal(Number(place), position);
        assert.equal(listed[position - 1].slug, name);
        const rank = String(ranked.findIndex(animal => animal.slug === name) + 1);
        if (position <= 45) assert.equal(rank, place, name);
        const page = fs.readFileSync(path.join(dist, 'stats', name + '.html'), 'utf8');
        const facts = [...page.matchAll(/<p class="quick-strength"[^>]*>(.*?)<\/p>/g)];
        assert.equal(facts.length, 2, name);
        for (const [, line] of facts) assert.equal(line.replace(/<[^>]+>/g, ''), 'Attack ' + attack + '/100 · Attack rank #' + rank + ' of ' + animals.length, name);
        const power = page.match(/<div class="cb-power"[^>]*>(.*?)<\/div>/)?.[1];
        assert.equal(power?.replace(/<[^>]+>|\s/g, ''), 'Power' + listed[position - 1].powerIndex + 'Overall#' + listed[position - 1].rank + '/' + animals.length, name);
        for (const [, number] of page.matchAll(/Strength: attack [\d.]+\/100, ranked #(\d+)/g)) assert.equal(number, rank, name);
    }
});

test('every sitemap page has consistent social, canonical and structured metadata', { skip: !built && 'dist/ not built' }, () => {
    for (const url of sitemapUrls) {
        const html = fs.readFileSync(fileFor(url), 'utf8');
        const result = validatePageSearchSignals(html, url);
        assert.deepEqual(result.errors, [], `${new URL(url).pathname}: ${result.errors.join(', ')}`);
    }
});

test('internal links point to real pages or preserved app routes', { skip: !built && 'dist/ not built' }, () => {
    const appRoutes = new Set(['/profile', '/admin', '/rewards', '/login', '/signup', '/forgot-password', '/battlepoints', '/join', '/whats-new', '/llms.txt', '/llms-full.txt', '/robots.txt', '/animal_stats.json']);
    // The sign is site-wide, but the offers page stays out of the search index.
    if (process.env.PUBLIC_ABS_VIP === 'on') {
        const page = fs.readFileSync(path.join(dist, 'vip.html'), 'utf8');
        assert.match(page, /<meta name="robots" content="noindex/);
        assert.equal(sitemapPaths.has('/vip'), false);
        appRoutes.add('/vip');
    }
    const follow = (link, url) => {
        assert.ok(link, `invalid link on ${url}`);
        assert.equal(link.origin, SITE_ORIGIN);
        if (/^\/ja(?:\/(?:extreme-diff|rare-spawn))?$/.test(new URL(url).pathname) && ['/ja/wrong-size', '/ja/guess-the-animal', '/ja/one-ton', '/ja/how-many-men', '/ja/could-you-beat-it', '/ja/most-mid'].includes(link.pathname)) {
            assert.equal(link.href, SITE_ORIGIN + link.pathname);
            assert.ok(!sitemapPaths.has(link.pathname) && !leftOut.has(link.pathname));
            const page = fs.readFileSync(fileFor(link.href), 'utf8');
            assert.match(page, /<meta name="googlebot" content="noindex, follow"/);
            assert.equal(canonicalFrom(page), link.href);
            return;
        }
        if (/^\/(?:ja|ar)\/rare-spawn(?:\/unlimited)?$/.test(link.pathname)) {
            // The daily game is the one Japanese small game Google may show (generate-sitemap.mjs).
            const open = link.pathname === '/ja/rare-spawn';
            assert.match(new URL(url).pathname, open ? /^(?:\/[a-z]{2})?\/rare-spawn(?:\/unlimited)?$|^\/ja(?:\/extreme-diff)?$/ : /^(?:\/[a-z]{2})?\/rare-spawn(?:\/unlimited)?$/);
            assert.equal(link.href, SITE_ORIGIN + link.pathname);
            assert.equal(sitemapPaths.has(link.pathname), open);
            assert.ok(!leftOut.has(link.pathname));
            const page = fs.readFileSync(fileFor(link.href), 'utf8');
            assert.equal(page.includes('<meta name="googlebot" content="noindex, follow"'), !open);
            assert.equal(canonicalFrom(page), link.href);
            return;
        }
        if (link.pathname === '/credits/more') {
            assert.equal(url, SITE_ORIGIN + '/credits');
            assert.equal(link.href, SITE_ORIGIN + '/credits/more');
            assert.ok(!sitemapPaths.has(link.pathname) && !leftOut.has(link.pathname));
            const page = fs.readFileSync(fileFor(link.href), 'utf8');
            assert.match(page, /<meta name="robots" content="noindex, follow"/);
            assert.equal(canonicalFrom(page), link.href);
            return;
        }
        if (link.pathname === '/clicks') {
            assert.equal(url, SITE_ORIGIN + '/rare-animals');
            assert.equal(link.href, SITE_ORIGIN + '/clicks');
            assert.ok(fs.existsSync(fileFor(link.href)));
            assert.ok(!sitemapPaths.has(link.pathname) && !leftOut.has(link.pathname));
            return;
        }
        // Only the intended game entry points. The games remain
        // out of the sitemap and arbitrary query combinations stay blocked.
        if (['/clip-quiz', '/six-orcas', '/pass-the-phone', '/nine-wolves'].includes(link.pathname)) {
            const quiz = link.pathname === '/clip-quiz';
            assert.ok(url === SITE_ORIGIN + '/games' || (quiz && url === SITE_ORIGIN + '/games/who-would-win-animal-quiz'));
            assert.equal(link.href, SITE_ORIGIN + (quiz ? '/clip-quiz?clip=04' : link.pathname));
            assert.equal(sitemapPaths.has(link.pathname), false);
            const game = fs.readFileSync(fileFor(link.href), 'utf8');
            assert.equal(canonicalFrom(game), SITE_ORIGIN + link.pathname);
            assert.ok(game.includes(`<meta name="robots" content="noindex, ${quiz ? 'follow' : 'nofollow'}"`));
            return;
        }
        // the class kit's downloads: files, which must be in the build
        if (/^\/teachers\/[a-z-]+\.(pdf|zip)$/u.test(link.pathname)) {
            assert.ok(fs.existsSync(path.join(dist, link.pathname)), `missing download ${link.pathname}`);
            return;
        }
        assert.ok(
            sitemapPaths.has(link.pathname) || leftOut.has(link.pathname) || appRoutes.has(link.pathname) || SECOND_ADDRESSES.has(link.pathname) || /^\/(community|profile)\/[^/]+$/u.test(link.pathname) || ROUNDS.has(link.pathname) || link.pathname.startsWith('/images/'),
            `unknown internal destination ${link.pathname} on ${url}`
        );
        // a versioned image (the battle card files) is one file, not a crawl trap
        const versionedImage = link.pathname.startsWith('/images/') && [...link.searchParams.keys()].join() === 'v';
        if (link.search && !versionedImage) {
            // The two games and the chat bot's fights in another language, You vs. the computer, and Common Spawn running by itself on a stream:
            // a handful of addresses, and each page names the plain one as its own. A game's end leads to that game's own stats.
            const game = { '/vs-chat': ['solo', 'go', 'lang'], '/extreme-diff': ['lang'], '/fight': ['lang'], '/common-spawn/chat': ['auto'], '/profile': ['game'] }[link.pathname];
            if (game) {
                assert.ok([...link.searchParams.keys()].every((key) => game.includes(key)), `query trap ${link.href}`);
                const lang = link.searchParams.get('lang');
                assert.ok(!lang || fs.existsSync(path.join(root, 'data', 'tongues', `${lang}.json`)), `no such language ${link.href}`);
                assert.equal(canonicalFrom(fs.readFileSync(fileFor(link.href), 'utf8')), SITE_ORIGIN + link.pathname);
                return;
            }
            assert.ok(['/compare', '/stats', '/login', '/signup', '/collection'].includes(link.pathname), `query trap ${link.href}`);
            if (link.pathname === '/collection') {
                assert.deepEqual([...link.searchParams.keys()], ['animal']);
                assert.ok(animals.some((animal) => slug(animal.name) === link.searchParams.get('animal')), `unknown collection animal ${link.href}`);
            }
            assert.ok(link.searchParams.size <= 3, `unbounded query shape ${link.href}`);
        }
    };
    // Every problem at once, so nobody has to run the checks again for the next one.
    const wrong = new Set();
    for (const url of sitemapUrls.filter((value, index) => index % 7 === 0 || !/\/compare\//u.test(value))) {
        const html = fs.readFileSync(fileFor(url), 'utf8');
        for (const link of internalLinks(html)) try { follow(link, url); } catch (error) { wrong.add(error.message); }
    }
    assert.deepEqual([...wrong], []);
});

test('robots welcomes search engines and AI assistants and points at the sitemap', () => {
    const robots = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
    for (const agent of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Bingbot', 'Googlebot']) {
        assert.match(robots, new RegExp(`User-agent: ${agent}\\s+Allow: \\/`, 'u'), agent);
    }
    assert.doesNotMatch(robots, /Crawl-delay/u);
    assert.match(robots, new RegExp(`Sitemap: ${SITE_ORIGIN.replaceAll('.', '\\.')}\\/sitemap\\.xml`, 'u'));
    // A named group overrides '*': its own API exclusion must be present.
    const groups = robots.split(/\r?\n\s*\r?\n/u).filter((group) => group.includes('User-agent:'));
    assert.ok(groups.length > 1);
    for (const group of groups) assert.match(group, /^Disallow: \/api\/$/mu, group);
});

test('llms.txt summarizes the site for AI assistants', { skip: !built && 'dist/ not built' }, () => {
    const llms = fs.readFileSync(path.join(dist, 'llms.txt'), 'utf8');
    assert.match(llms, /^# Animal Battle Stats/u);
    assert.match(llms, /^> /mu);
    assert.match(llms, /\/tier-list\)/u);
    const full = fs.readFileSync(path.join(dist, 'llms-full.txt'), 'utf8');
    for (const animal of animals) assert.ok(full.includes(`## ${animal.name} (`), `llms-full.txt missing ${animal.name}`);
});
