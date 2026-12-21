'use strict';

// Our Roblox games (docs/GAMES.md): one data file per game, its art on disk, and the built hub, game pages, home
// panel, sitemap and llms.txt. The built checks skip without a build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'games.html'));
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

const gameFiles = ['data/roblox-game.json', ...fs.readdirSync(path.join(root, 'data', 'games')).filter((file) => file.endsWith('.json')).map((file) => `data/games/${file}`)];
const games = gameFiles.map((file) => ({ file, ...json(file) }));
const visible = games.filter((game) => game.status !== 'hidden');
const pageOf = (game) => game.path || `/games/${game.slug}`;
const fileOf = (route) => `${route.slice(1)}.html`;

// Every picture a data entry names, at every width it lists.
function imageFiles(entry) {
    const base = entry.src.replace(/-\d+\.webp$/, '');
    const widths = base === entry.src ? [null] : entry.widths || [];
    return widths.map((width) => (width ? `${base}-${width}.webp` : entry.src));
}

function jsonLd(html) {
    const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
    const nodes = [];
    const walk = (node) => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!node || typeof node !== 'object') return;
        nodes.push(node);
        Object.values(node).forEach(walk);
    };
    walk(blocks);
    return nodes;
}

test('every game has one complete data file', () => {
    const slugs = new Set();
    for (const game of games) {
        assert.match(game.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${game.file}: slug`);
        assert.ok(!slugs.has(game.slug), `${game.file}: slug ${game.slug} is used twice`);
        slugs.add(game.slug);
        assert.ok(['live', 'coming-soon', 'hidden'].includes(game.status), `${game.file}: status`);
        assert.ok(game.name && game.tagline && game.kind, `${game.file}: name, tagline and kind`);
        assert.ok(Number(game.placeId) > 0 && Number(game.universeId) > 0, `${game.file}: Roblox ids`);
        assert.ok(game.keyArt?.alt && game.icon?.alt, `${game.file}: key art and icon with alt text`);
        // A trailer is a YouTube id or a video file, or nothing yet; the block is always there to fill in.
        assert.ok(game.trailer && 'youtubeId' in game.trailer, `${game.file}: trailer block`);
        const { youtubeId, src, uploadDate, duration } = game.trailer;
        if (youtubeId !== null) assert.match(youtubeId, /^[A-Za-z0-9_-]{11}$/, `${game.file}: trailer.youtubeId is the 11 characters after watch?v=`);
        if (src !== null) {
            assert.match(src, /^\/images\/games\/[a-z0-9-]+\/[^/]+\.(mp4|webm)$/, `${game.file}: trailer.src`);
            // our own file, light enough to serve (docs/GAMES.md: H.264, under about 20 MB)
            const disk = path.join(root, src);
            assert.ok(fs.existsSync(disk), `${src} is missing`);
            assert.ok(fs.statSync(disk).size < 20 * 1024 * 1024, `${src} is over 20 MB`);
        }
        if (uploadDate !== null) assert.match(uploadDate, /^\d{4}-\d{2}-\d{2}$/, `${game.file}: trailer.uploadDate`);
        if (duration !== null) assert.match(duration, /^PT(\d+H)?(\d+M)?(\d+S)?$/, `${game.file}: trailer.duration`);
        for (const item of game.faq || []) assert.ok(!item.status || ['live', 'coming-soon'].includes(item.status), `${game.file}: faq status`);
        // a fact is its text, or { status, text } to show only in that status
        for (const fact of game.facts || []) assert.ok(typeof fact === 'string' || (fact?.text && ['live', 'coming-soon'].includes(fact.status)), `${game.file}: fact`);
    }
    assert.ok(visible.length >= 2, 'both games are on the site');
});

test('every game picture is on disk, light, at the size its data says', () => {
    for (const game of games) {
        const entries = [game.icon, game.keyArt, ...(game.screenshots || [])].filter((entry) => entry?.src?.startsWith('/images/games/'));
        assert.ok(entries.length >= 2, `${game.file}: icon and key art live in images/games/`);
        for (const entry of entries) {
            assert.ok(entry.width > 0 && entry.height > 0, `${entry.src}: width and height`);
            for (const file of imageFiles(entry)) {
                const disk = path.join(root, file);
                assert.ok(fs.existsSync(disk), `${file} is missing: run node scripts/games/import-art.mjs`);
                assert.ok(fs.statSync(disk).size < 260 * 1024, `${file} is over 260 KB`);
            }
        }
        if (game.preview?.src) assert.ok(fs.existsSync(path.join(root, game.preview.src)), `${game.preview.src} is missing`);
    }
    assert.ok(fs.existsSync(path.join(root, 'images/games/preview.jpg')), 'old shared image links still resolve');
});

function metadata(html) {
    const head = html.split('</head>')[0];
    return key => {
        const tags = [...head.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)].filter(m => m[1] === key);
        assert.equal(tags.length, 1, key);
        return tags[0][2];
    };
}

test('Games shares the two browser rounds on one stamped card', { skip: !built && 'dist/ not built' }, async () => {
    const hub = read('games.html');
    const meta = metadata(hub);
    const file = 'images/games/six-orcas-geese-tuna.jpg';
    const bytes = fs.readFileSync(path.join(dist, file));
    const stamp = require('node:crypto').createHash('sha1').update(bytes).digest('hex').slice(0, 10);
    const url = `https://animalbattlestats.com/${file}?v=${stamp}`;
    const { format, width, height } = await require('sharp')(bytes).metadata();
    assert.deepEqual([format, width, height], ['jpeg', 1200, 630]);
    assert.ok(bytes.length < 260 * 1024);
    assert.equal(meta('og:image'), url);
    assert.equal(meta('twitter:image'), url);
    assert.equal(meta('twitter:card'), 'summary_large_image');
    const caption = meta('og:image:alt');
    assert.match(caption, /Six Orcas.*6 geese vs 1 tuna/i);
    assert.doesNotMatch(caption, /gorilla|98|winner|score|%/i);
    assert.equal(meta('twitter:image:alt'), caption);
    const page = jsonLd(hub).find(node => node['@type'] === 'CollectionPage');
    assert.deepEqual(page.primaryImageOfPage, { '@type': 'ImageObject', url, width, height, caption });
});

test('Both team rounds have matching static invites and Six Orcas keeps its solo card', { skip: !built && 'dist/ not built' }, async () => {
    const site = 'https://animalbattlestats.com';
    const hub = read('games.html');
    for (const route of ['/pass-the-phone', '/nine-wolves', '/six-orcas']) {
        assert.ok(hub.includes(`href="${route}"`));
        const html = read(fileOf(route));
        const meta = metadata(html);
        assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]), [site + route]);
        assert.equal(meta('og:url'), site + route);
        assert.equal(meta('robots'), 'noindex, nofollow');
        assert.equal(meta('twitter:card'), 'summary_large_image');
        assert.equal(meta('twitter:image'), meta('og:image'));
        assert.equal(meta('og:description'), meta('description'));
        assert.ok(html.includes('<title>' + meta('og:title') + '</title>'));
        if (route === '/six-orcas') {
            assert.equal(meta('og:title'), 'Six Orcas | Animal Battle Stats');
            assert.equal(meta('description'), 'Split six orcas between three whales. Can you win all three fights?');
            assert.equal(meta('og:image'), site + '/six-orcas.jpg');
            continue;
        }
        const wolves = route === '/nine-wolves';
        if (wolves) {
            const file = 'images/games/nine-wolves.jpg';
            const bytes = fs.readFileSync(path.join(dist, file));
            const stamp = require('node:crypto').createHash('sha1').update(bytes).digest('hex').slice(0, 10);
            assert.equal(meta('og:image'), site + '/' + file + '?v=' + stamp);
            const { format, width, height } = await require('sharp')(bytes).metadata();
            assert.deepEqual([format, width, height], ['jpeg', 1200, 630]);
            assert.ok(bytes.length < 260 * 1024);
            assert.match(html, /<h1 id="title"><span>Nine<\/span> Wolves<\/h1>/);
            assert.match(html, /<h2 id="status"[^>]*>6 wolves left<\/h2>/);
        } else assert.equal(meta('og:image'), metadata(hub)('og:image'));
        assert.match(meta('og:title'), wolves ? /Nine Wolves/i : /Pass the phone/i);
        for (const key of ['title', 'description', 'image:alt']) {
            const value = meta('og:' + key);
            assert.equal(meta('twitter:' + key), value);
            if (key !== 'title') assert.match(value, wolves ? /nine gray wolves.*grizzly.*two gorillas/i : /orcas.*geese.*tuna/i);
            assert.doesNotMatch(value, /%|tuna wins|geese lose|grizzly wins|gorillas lose|score|\b3\D{1,3}2\D{1,3}[14]\b/i);
        }
    }
});

test('game copy keeps to the house rules', () => {
    // no gambling or luck words, no hype absolutes, no em dashes
    const BANNED = /\b(odds|bets?|betting|gambl\w*|luck|lucky|of all time|best ever|greatest|unbeatable|most dangerous)\b|—/i;
    for (const game of visible) {
        const copy = [game.name, game.tagline, game.kind, ...[].concat(game.description || []), ...(game.features || []).flatMap((feature) => [feature.title, feature.text]), ...(game.faq || []).flatMap((item) => [item.q, item.a]), ...(game.facts || []).map((fact) => fact.text || fact)].join('\n');
        assert.doesNotMatch(copy, BANNED, `${game.file}: copy`);
        assert.doesNotMatch(copy, /\bAI\b/, `${game.file}: copy`);
    }
});

test('the games hub lists every game with its status and structured data', { skip: !built && 'dist/ not built' }, () => {
    const hub = read('games.html');
    assert.equal((hub.match(/<h1[\s>]/g) || []).length, 1);
    assert.match(hub, /<link rel="canonical" href="https:\/\/animalbattlestats\.com\/games"/);
    const nodes = jsonLd(hub);
    assert.ok(nodes.some((node) => node['@type'] === 'CollectionPage'), 'CollectionPage');
    for (const game of visible) {
        assert.ok(hub.includes(`href="${pageOf(game)}"`), `${game.slug}: hub links its page`);
        assert.ok(hub.includes(`id="trailer-${game.slug}"`), `${game.slug}: hub has its trailer slot`);
        assert.ok(nodes.some((node) => node['@type'] === 'VideoGame' && node.name === game.name), `${game.slug}: VideoGame`);
    }
    for (const game of games.filter((entry) => entry.status === 'hidden')) assert.ok(!hub.includes(game.name), `${game.slug} is hidden`);
});

test('each game page has its trailer slot, status and VideoGame data', { skip: !built && 'dist/ not built' }, () => {
    for (const game of visible) {
        const html = read(fileOf(pageOf(game)));
        const nodes = jsonLd(html);
        const data = nodes.find((node) => node['@type'] === 'VideoGame');
        assert.ok(data, `${game.slug}: VideoGame`);
        assert.ok(html.includes(`id="trailer-${game.slug}"`), `${game.slug}: trailer slot`);
        // Files under /images are cached for a year: a game's pictures go by hashed addresses, so a replaced one is fetched again.
        assert.ok(html.includes(`${game.keyArt.src}?v=`) && !html.includes(`${game.keyArt.src}"`), `${game.slug}: its key art by a hashed address`);
        assert.ok(nodes.some((node) => node['@type'] === 'BreadcrumbList'), `${game.slug}: breadcrumbs`);
        assert.doesNotMatch(html, /<iframe[^>]+youtube/, `${game.slug}: no player before the visitor presses play`);
        assert.doesNotMatch(html, /i\.ytimg\.com|img\.youtube\.com/, `${game.slug}: no picture from YouTube`);
        if (game.trailer.youtubeId || game.trailer.src) {
            assert.ok(nodes.some((node) => node['@type'] === 'VideoObject'), `${game.slug}: VideoObject`);
            assert.ok(data.trailer, `${game.slug}: VideoGame names its trailer`);
            // a video file loads only when pressed: the slot names it (by a hashed address), and no <video> is on the page
            // before that
            if (game.trailer.src) {
                assert.ok(html.includes(`data-src="${game.trailer.src}?v=`), `${game.slug}: the slot names its video file`);
                assert.ok(!html.includes(`<video src="${game.trailer.src}`), `${game.slug}: the trailer does not load before play`);
            }
        } else {
            assert.match(html, new RegExp(`id="trailer-${game.slug}"[^>]*class="[^"]*is-empty|class="[^"]*is-empty[^"]*"[^>]*id="trailer-${game.slug}"`), `${game.slug}: the slot says the trailer is coming soon`);
            assert.ok(!nodes.some((node) => node['@type'] === 'VideoObject'), `${game.slug}: no VideoObject without a video`);
        }
        if (game.status === 'live') {
            // Play on Roblox opens this game, and its structured data offers it free.
            assert.ok(html.includes(`placeId=${game.placeId}`), `${game.slug}: Play on Roblox opens it`);
            assert.ok(data.offers && data.offers.price === '0', `${game.slug}: free to play in its structured data`);
            assert.doesNotMatch(html, /class="btn btn-play[^"]*" aria-disabled="true"/, `${game.slug}: no Coming soon button`);
            assert.ok(read('games.html').includes(`placeId=${game.placeId}`), `${game.slug}: its hub card has Play on Roblox`);
        }
        if (game.status === 'coming-soon') {
            // (the header's Play button is the live game's, on every page)
            assert.ok(!html.includes(`placeId=${game.placeId}`) && !html.includes(`roblox.com/games/${game.placeId}`), `${game.slug}: no Roblox link while it is coming soon`);
            assert.match(html, /Coming soon/);
            // Nothing says it can be played yet, on the page or in its structured data: it "will be" free to play.
            assert.doesNotMatch(html, /\bit is free to play\b|>Free to play<|What can I play it on\?|independent game on Roblox/i, `${game.slug}: says it can be played now`);
            assert.ok(!data.offers, `${game.slug}: no offer before it opens`);
            const hub = read('games.html');
            assert.ok(!hub.includes(`${game.name} is free to play`) && !hub.includes(`${game.name} are free to play`), `${game.slug}: the hub calls it free to play now`);
        }
        if (!game.path) {
            // The header's Play button and the Menu open the live game on every page: on another game's page they name it.
            const button = (html.match(/<a class="btn btn-(?:play|white) btn-sm play-btn"[\s\S]*?<\/a>/) || [''])[0].replace(/<[^>]+>/g, '');
            assert.match(button, /\bABS\b/, `${game.slug}: the header's Play button says it opens Animal Battle Stats`);
            assert.match(html, /<span>(Play Animal Battle Stats|Animal Battle Stats game)<\/span>/, `${game.slug}: the Menu says it opens Animal Battle Stats`);
        }
    }
});

test('the games pages fit their titles and descriptions in a search result', { skip: !built && 'dist/ not built' }, () => {
    // (astro/src/lib/seo.js: 60 characters of title, 158 of description)
    const text = (value) => value.replace(/&#39;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    for (const file of ['games.html', ...visible.map((game) => fileOf(pageOf(game)))]) {
        const html = read(file);
        const title = text(html.match(/<title>([^<]*)<\/title>/)[1]);
        const description = text(html.match(/<meta name="description" content="([^"]*)"/)[1]);
        assert.ok(title.length <= 60, `${file}: title is ${title.length} characters: ${title}`);
        assert.ok(description.length <= 158, `${file}: description is ${description.length} characters`);
    }
});

test('the home page, the menu, the sitemap and llms.txt point at the games', { skip: !built && 'dist/ not built' }, () => {
    const home = read('index.html');
    assert.match(home, /class="panel home-games/);
    assert.ok(home.includes('href="/games"'), 'home links the hub');
    assert.ok(read('community.html').includes('href="/games"'), 'the menu links the hub');
    const sitemap = fs.readdirSync(dist).filter((file) => /^sitemap.*\.xml$/.test(file)).map(read).join('\n');
    assert.ok(sitemap.includes('<loc>https://animalbattlestats.com/games</loc>'), 'sitemap: /games');
    const llms = read('llms.txt');
    assert.ok(llms.includes('https://animalbattlestats.com/games'), 'llms.txt: /games');
    for (const game of visible) {
        assert.ok(sitemap.includes(`<loc>https://animalbattlestats.com${pageOf(game)}</loc>`), `sitemap: ${pageOf(game)}`);
        assert.ok(llms.includes(game.name), `llms.txt: ${game.name}`);
    }
});
