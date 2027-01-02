'use strict';

// What Cloudflare is given besides the built pages: the header rules for the
// files it serves itself, the list of files to leave out, and the Worker's
// settings. All three follow vercel.json, the one place the site's routing lives.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { headerPattern, headerRules, headersFile, prepare } = require('../scripts/edge/prepare-assets');

const vercelConfig = require('../vercel.json');
const root = path.resolve(__dirname, '..');

test('both standalone apps ship at the root with the right start page, cache lifetime and PNG sizes', async () => {
    const sharp = require('sharp');
    const router = require('../server/routes').createRouter(vercelConfig);
    const rules = headerRules(vercelConfig);
    const build = fs.readFileSync(path.join(root, 'scripts/build-production.js'), 'utf8');
    const files = build.match(/const ROOT_FILES = Object\.freeze\(\[([^\]]+)\]/)[1];
    for (const [file, start, name] of [
        ['manifest.json', '/', 'Animal Battle Stats'],
        ['manifest-extreme-diff.json', '/extreme-diff?from=home', 'Extreme Diff']
    ]) {
        assert.ok(files.includes(`'${file}'`), file);
        const body = fs.readFileSync(path.join(root, file), 'utf8');
        if (fs.existsSync(path.join(root, 'dist/index.html'))) assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'dist', file))), JSON.parse(body));
        const app = JSON.parse(body);
        assert.equal(app.name, name);
        assert.equal(app.start_url, start);
        assert.equal(app.scope, '/');
        assert.equal(app.display, 'standalone');
        if (start !== '/') {
            assert.equal(app.id, '/extreme-diff');
            assert.equal(app.short_name, name);
        }
        assert.equal(rules.get('/' + file).get('cache-control').value, 'public, max-age=3600');
        assert.equal(router.headersFor('/' + file).find(h => h.key === 'Cache-Control').value, 'public, max-age=3600');
        for (const size of ['192x192', '512x512']) assert.ok(app.icons.some(icon => icon.sizes === size && icon.purpose === 'any'));
        assert.ok(app.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'));
        for (const icon of app.icons) {
            const { format, width, height } = await sharp(path.join(root, icon.src)).metadata();
            assert.equal(icon.type, 'image/png');
            assert.equal(format, 'png');
            assert.equal(icon.sizes, `${width}x${height}`, icon.src);
        }
    }
    const apple = await sharp(path.join(root, 'images/games/extreme-diff/icon-180.png')).metadata();
    assert.deepEqual([apple.width, apple.height], [180, 180]);
});

// JSON with // comments (wrangler.jsonc). A "//" inside a string is not a comment.
function parseJsonc(text) {
    let out = '';
    let inString = false;
    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (inString) {
            out += char;
            if (char === '\\') {
                out += text[index + 1];
                index += 1;
            } else if (char === '"') {
                inString = false;
            }
        } else if (char === '"') {
            inString = true;
            out += char;
        } else if (char === '/' && text[index + 1] === '/') {
            while (index < text.length && text[index] !== '\n') index += 1;
            out += '\n';
        } else {
            out += char;
        }
    }
    return JSON.parse(out);
}

function site(t, files) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-edge-assets-'));
    for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
        fs.writeFileSync(path.join(directory, name), content);
    }
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    return directory;
}

test('vercel.json header sources translate to Cloudflare patterns, or stop the deploy', () => {
    assert.equal(headerPattern('/(.*)'), '/*');
    assert.equal(headerPattern('/images/(.*)'), '/images/*');
    assert.equal(headerPattern('/files/:rest*'), '/files/*');
    assert.equal(headerPattern('/version.json'), '/version.json');
    for (const unsupported of ['/a/(.*)/b', '/user/:id', '/x/(\\d+)', 'images/(.*)', '/a/(.*)/(.*)']) {
        assert.throws(() => headerPattern(unsupported), /no _headers equivalent/, unsupported);
    }
});

test('the _headers file carries every vercel.json header rule and the standalone host\'s own', () => {
    const text = headersFile(vercelConfig);
    const rules = headerRules(vercelConfig);
    for (const rule of vercelConfig.headers) {
        const headers = rules.get(headerPattern(rule.source));
        for (const header of rule.headers) {
            assert.equal(headers.get(header.key.toLowerCase()).value, header.value, `${rule.source} ${header.key}`);
            assert.ok(text.includes(`  ${header.key}: ${header.value}\n`));
        }
    }
    assert.equal(rules.get('/images/*').get('cache-control').value, 'public, max-age=31536000, immutable');
    assert.equal(rules.get('/_astro/*').get('cache-control').value, 'public, max-age=31536000, immutable');
    assert.equal(rules.get('/version.json').get('cache-control').value, 'no-store, max-age=0');
    assert.equal(rules.get('/*').get('strict-transport-security').value, 'max-age=63072000');
    assert.equal(rules.get('/*').get('x-frame-options').value, 'DENY');
    assert.ok(text.includes('\n/embed/*\n  ! X-Frame-Options\n  Content-Security-Policy: frame-ancestors *\n'));
    assert.equal(text.match(/! X-Frame-Options/g).length, 1);
    assert.equal(rules.get('https://:worker.:account.workers.dev/*').get('x-robots-tag').value, 'noindex');
    assert.match(text, /^\/\*\n( {2}.+\n)+/m, 'a rule is an address line followed by indented headers');
});

test('two rules that would both set one header on the same file stop the deploy', () => {
    const clash = { headers: [
        { source: '/(.*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
        { source: '/images/(.*)', headers: [{ key: 'cache-control', value: 'public' }] }
    ] };
    assert.throws(() => headersFile(clash), /both set cache-control/);
    const apart = { headers: [
        { source: '/images/(.*)', headers: [{ key: 'Cache-Control', value: 'public' }] },
        { source: '/data/(.*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
        { source: '/version.json', headers: [{ key: 'Cache-Control', value: 'no-store' }] }
    ] };
    assert.doesNotThrow(() => headersFile(apart));
    assert.throws(() => headersFile({ headers: [
        { source: '/images/(.*)', headers: [{ key: 'Cache-Control', value: 'public' }] },
        { source: '/images/logo.png', headers: [{ key: 'Cache-Control', value: 'no-store' }] }
    ] }), /both set cache-control/);
});

test('preparing a built site writes the settings files and leaves out files a redirect hides', (t) => {
    const directory = site(t, {
        'index.html': '<h1>home</h1>',
        '404.html': '<h1>missing</h1>',
        'stats/orca.html': '<h1>orca</h1>',
        'battle.html': 'an old page at an address vercel.json now redirects',
        'rare-spawn/road.html': 'the same at an address server/routes.js redirects',
        'images/games/some-game/trailer.mp4': 'a video',
        'images/games/some-game/cover.webp': 'a picture',
        '.gitkeep': ''
    });
    const lines = [];
    const result = prepare({ distDir: directory, log: (line) => lines.push(line) });

    assert.equal(result.files, 4, 'home, 404, the orca page and the picture');
    assert.deepEqual(result.ignored.sort(), ['/.gitkeep', '/battle.html', '/images/games/some-game/trailer.mp4', '/rare-spawn/road.html']);
    assert.deepEqual(result.streamed, ['/images/games/some-game/trailer.mp4']);
    assert.equal(fs.readFileSync(path.join(directory, '_headers'), 'utf8'), headersFile(vercelConfig));
    // Cloudflare follows the short addresses itself, so a video's link works even when the day's requests are used up.
    const short = fs.readFileSync(path.join(directory, '_redirects'), 'utf8').trim().split('\n').slice(1);
    assert.deepEqual(short, vercelConfig.redirects.map(({ source, destination, permanent }) => `${source} ${destination} ${permanent ? 308 : 307}`));
    assert.ok(short.length > 10 && short.every((line) => line.length < 1000 && /^\/\S+ \/\S* 30[78]$/.test(line)), short.join('\n'));
    const ignore = fs.readFileSync(path.join(directory, '.assetsignore'), 'utf8').split('\n');
    assert.ok(ignore.includes('/battle.html') && ignore.includes('.gitkeep'));
    // Cloudflare's static files cannot be read in pieces, so the video stays on the picture host.
    assert.ok(ignore.includes('/images/games/some-game/trailer.mp4'));
    assert.equal(ignore.includes('/images/games/some-game/cover.webp'), false);
    assert.match(lines[0], /4 files of 20000 allowed/);
    assert.match(lines[0], /4 left out \(1 video or sound/);

    // A second run counts the same: its own three files are settings, not pages.
    assert.equal(prepare({ distDir: directory, log: () => {} }).files, 4);
});

test('preparing stops on a site Cloudflare\'s free plan would not take, or that hides the backend', (t) => {
    const pages = { 'index.html': '<h1>home</h1>', '404.html': '<h1>missing</h1>' };
    const quiet = { log: () => {} };
    assert.throws(() => prepare({ distDir: site(t, { 'index.html': 'x' }), ...quiet }), /no 404\.html/);
    assert.throws(() => prepare({ distDir: site(t, { '404.html': 'x' }), ...quiet }), /No built site/);
    assert.throws(() => prepare({ distDir: site(t, { ...pages, 'api/stats.json': '{}' }), ...quiet }), /can never be served/);
    assert.throws(() => prepare({ distDir: site(t, { ...pages, 'a.html': 'x' }), limits: { files: 2, fileBytes: 1000 }, ...quiet }), /3 files/);
    assert.throws(() => prepare({ distDir: site(t, { ...pages, 'big.bin': 'x'.repeat(2000) }), limits: { files: 10, fileBytes: 1000 }, ...quiet }), /big\.bin is/);
    // A video the picture host has no copy of could not be played on an iPhone.
    assert.throws(() => prepare({ distDir: site(t, { ...pages, 'videos/clip.mp4': 'x' }), ...quiet }), /clip\.mp4 is video or sound outside \/images\//);
    assert.throws(() => prepare({ distDir: site(t, { ...pages, 'images/odd name.mp4': 'x' }), ...quiet }), /reads as a pattern/);
    // A big video is fine: it is not uploaded.
    assert.doesNotThrow(() => prepare({ distDir: site(t, { ...pages, 'images/long.mp4': 'x'.repeat(2000) }), limits: { files: 10, fileBytes: 1000 }, ...quiet }));
});

test('the Worker settings match the site, and a deploy alone cannot move the domain', () => {
    const settings = parseJsonc(fs.readFileSync(path.join(root, 'edge', 'wrangler.jsonc'), 'utf8'));

    assert.ok(fs.existsSync(path.resolve(root, 'edge', settings.main)), 'the script the settings name exists');
    assert.equal(path.resolve(root, 'edge', settings.assets.directory), path.join(root, 'dist'));
    // vercel.json: cleanUrls true, trailingSlash false.
    assert.equal(vercelConfig.cleanUrls, true);
    assert.equal(vercelConfig.trailingSlash, false);
    assert.equal(settings.assets.html_handling, 'drop-trailing-slash');
    // "none" hands an address with no built file to the script. With "404-page"
    // Cloudflare answers it alone, and redirects, profile links and on-demand
    // matchups stop working (seen in the local runtime, 2026-12-10).
    assert.equal(settings.assets.not_found_handling, 'none');
    // The script answers the API, and redirects .html and trailing-slash
    // addresses with the site's permanent 308 (Cloudflare's own is a 307).
    // Never a page people come to from Google: these answer 429 once the day's requests are used up.
    assert.deepEqual(settings.assets.run_worker_first, ['/clip-quiz', '/api/*', '/*.html', '/*/']);
    assert.match(settings.vars.ABS_ORIGIN, /^https:\/\/[a-z0-9.-]+$/);
    // Trailers come from the same picture host the standalone bundle is built for.
    const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'abs-render-deploy.yml'), 'utf8');
    const bundleMediaOrigin = (workflow.match(/--media-origin\s+(\S+)/) || [])[1];
    assert.match(settings.vars.ABS_MEDIA_ORIGIN, /^https:\/\/[^/]+/);
    assert.equal(settings.vars.ABS_MEDIA_ORIGIN, bundleMediaOrigin);

    // Attaching the domain is the owner's decision, made by hand once.
    assert.equal(settings.routes, undefined);
    assert.equal(settings.route, undefined);
    // The secret never sits in a settings file.
    assert.equal(JSON.stringify(settings).includes('ABS_EDGE_SECRET'), false);
    // The keep-awake timer is off unless someone turns it on.
    assert.equal(settings.triggers, undefined);
});
