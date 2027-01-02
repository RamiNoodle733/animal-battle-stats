'use strict';

// Gets a built site (dist/) ready to upload as the static assets of the site's
// Cloudflare Worker (edge/wrangler.jsonc). Run it after `npm run build`.
//
//   node scripts/edge/prepare-assets.js [--dist dist]
//
// It writes three files into the built site:
//   _headers       the headers Cloudflare adds to the files it serves itself:
//                  vercel.json's header rules, what server/standalone.js adds
//                  on its own, and noindex on the workers.dev address
//   _redirects     vercel.json's short addresses (/feral, /live in a video).
//                  Cloudflare follows them itself, so they cost no request and
//                  still work when the day's free requests are used up
//   .assetsignore  built files that must not be uploaded. A file at an address
//                  that vercel.json redirects would be served before the
//                  redirect could run. Video and sound stay on the picture
//                  host, which can send a file in pieces (edge/media.cjs).
// and it stops if the site is over the free plan's limits for static assets.

const fs = require('node:fs');
const path = require('node:path');
const { isStreamed, onMediaHost, MEDIA_ROOT } = require('../../edge/media.cjs');
const { MOVED, OUTSIDE_EMBEDS } = require('../../server/routes');

const ROOT = path.resolve(__dirname, '..', '..');

// Cloudflare Workers static assets, free plan.
const FREE_PLAN = { files: 20000, fileBytes: 25 * 1024 * 1024 };
const RELEASE_LIMIT = FREE_PLAN.files - 200;
// Not served as pages: Cloudflare reads these as settings.
const SETTINGS_FILES = new Set(['_headers', '_redirects', '.assetsignore']);
const MAX_HEADER_RULES = 100;

// vercel.json header sources use `(.*)` and `:name*` for "the rest of the path";
// Cloudflare's _headers file uses one `*` at the end.
function headerPattern(source) {
    // Cloudflare expresses the exception as a removal under /embed/*.
    if (source === OUTSIDE_EMBEDS) return '/*';
    const pattern = String(source).replace(/\(\.\*\)|:\w+\*/g, '*');
    const stars = (pattern.match(/\*/g) || []).length;
    if (!pattern.startsWith('/') || stars > 1 || (stars === 1 && !pattern.endsWith('*')) || /[^A-Za-z0-9/_.*~-]/.test(pattern)) {
        throw new Error(`vercel.json header source "${source}" has no _headers equivalent; add it to scripts/edge/prepare-assets.js`);
    }
    return pattern;
}

function mayOverlap(a, b) {
    const isPath = (pattern) => pattern.startsWith('/');
    if (!isPath(a) || !isPath(b)) return true;
    const prefix = (pattern) => (pattern.endsWith('*') ? pattern.slice(0, -1) : null);
    const [prefixA, prefixB] = [prefix(a), prefix(b)];
    if (prefixA === null && prefixB === null) return a === b;
    if (prefixA !== null && prefixB !== null) return prefixA.startsWith(prefixB) || prefixB.startsWith(prefixA);
    return prefixA !== null ? b.startsWith(prefixA) : a.startsWith(prefixB);
}

function headerRules(vercelConfig, pictures = false) {
    const rules = new Map();
    const add = (pattern, key, value) => {
        if (!rules.has(pattern)) rules.set(pattern, new Map());
        rules.get(pattern).set(key.toLowerCase(), { key, value });
    };
    for (const rule of vercelConfig.headers || []) {
        for (const header of rule.headers || []) add(headerPattern(rule.source), header.key, header.value);
        if (rule.source === OUTSIDE_EMBEDS) {
            for (const { key } of rule.headers) add('/embed/*', '! ' + key, null);
        }
    }
    // What server/standalone.js adds without a vercel.json rule.
    add('/_astro/*', 'Cache-Control', 'public, max-age=31536000, immutable');
    add('/*', 'Strict-Transport-Security', 'max-age=63072000');
    if (pictures) add('/images/*', 'x-abs-pictures', '1');
    // The workers.dev address is for checks before the domain is attached.
    add('https://:worker.:account.workers.dev/*', 'X-Robots-Tag', 'noindex');

    // Cloudflare joins the values when two matching rules set the same header.
    const patterns = [...rules.keys()];
    for (let first = 0; first < patterns.length; first += 1) {
        for (let second = first + 1; second < patterns.length; second += 1) {
            if (!mayOverlap(patterns[first], patterns[second])) continue;
            for (const name of rules.get(patterns[first]).keys()) {
                if (rules.get(patterns[second]).has(name)) {
                    throw new Error(`"${patterns[first]}" and "${patterns[second]}" both set ${name}; Cloudflare would join the two values`);
                }
            }
        }
    }
    if (patterns.length > MAX_HEADER_RULES) throw new Error(`${patterns.length} header rules; Cloudflare allows ${MAX_HEADER_RULES}`);
    return rules;
}

function headersFile(vercelConfig, pictures = false) {
    const lines = [
        '# Written by scripts/edge/prepare-assets.js from vercel.json. Do not edit here.',
        '# Cloudflare adds these to the built files it serves itself. Answers made by',
        '# edge/worker.mjs get the same headers from the same rules, in the script.'
    ];
    for (const [pattern, headers] of headerRules(vercelConfig, pictures)) {
        lines.push('', pattern);
        for (const { key, value } of headers.values()) lines.push(value === null ? `  ${key}` : `  ${key}: ${value}`);
    }
    return `${lines.join('\n')}\n`;
}

function isFile(file) {
    try {
        return fs.statSync(file).isFile();
    } catch (_error) {
        return false;
    }
}

// Built files that sit at an address vercel.json or server/routes.js redirects.
function redirectedFiles(vercelConfig, distDir) {
    const found = [];
    for (const source of [...(vercelConfig.redirects || []).map((rule) => String(rule.source || '')), ...Object.keys(MOVED)]) {
        if (!source.startsWith('/') || /[:(*]/.test(source)) continue;
        for (const candidate of [source, `${source}.html`, `${source}/index.html`]) {
            if (isFile(path.join(distDir, candidate))) found.push(candidate);
        }
    }
    return found;
}

function walk(directory, visit, relative = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const child = `${relative}/${entry.name}`;
        if (entry.isDirectory()) walk(path.join(directory, entry.name), visit, child);
        else if (entry.isFile()) visit(child, fs.statSync(path.join(directory, entry.name)).size);
    }
}

// Video and sound files: the Worker redirects their visitors to the picture
// host. One outside /images has no copy there, so it stops the deploy.
function streamedFiles(distDir) {
    const found = [];
    walk(distDir, (file) => {
        if (!isStreamed(file)) return;
        if (!onMediaHost(file)) {
            throw new Error(`${file} is video or sound outside ${MEDIA_ROOT}. Cloudflare cannot send it in pieces and the picture host `
                + `only copies ${MEDIA_ROOT}, so iPhones could not play it. Move it under ${MEDIA_ROOT}.`);
        }
        found.push(file);
    });
    return found.sort();
}

// The lines follow .gitignore rules: a leading slash means "from the top of
// the site", and a file name with characters .gitignore reads as a pattern
// would not match itself.
function assetsIgnoreFile(vercelConfig, distDir) {
    const lines = [
        '# Written by scripts/edge/prepare-assets.js. Do not edit here.',
        '# Not uploaded to Cloudflare:',
        '.gitkeep'
    ];
    const redirected = redirectedFiles(vercelConfig, distDir);
    if (redirected.length) {
        lines.push('# built files at an address that vercel.json redirects');
        lines.push(...redirected);
    }
    const streamed = streamedFiles(distDir);
    if (streamed.length) {
        lines.push('# video and sound: served by the picture host, which can send a file in pieces');
        lines.push(...streamed);
    }
    const listed = [...redirected, ...streamed];
    const odd = listed.find((file) => /[*?[\]\\\s]/.test(file));
    if (odd) throw new Error(`${odd} has a character that .assetsignore reads as a pattern; rename the file`);
    return { text: `${lines.join('\n')}\n`, ignored: new Set(['/.gitkeep', ...listed]), streamed };
}

function excluded(file, ignored) {
    return ignored.has(file) || file.endsWith('/.gitkeep') || (file.lastIndexOf('/') === 0 && SETTINGS_FILES.has(file.slice(1)));
}

function measure(distDir, ignored) {
    const result = { files: 0, bytes: 0, largest: { file: '', bytes: 0 }, underApi: [] };
    walk(distDir, (file, bytes) => {
        if (excluded(file, ignored)) return;
        result.files += 1;
        result.bytes += bytes;
        if (bytes > result.largest.bytes) result.largest = { file, bytes };
        if (file.startsWith('/api/') || file === '/healthz' || file === '/healthz.html') result.underApi.push(file);
    });
    return result;
}

function megabytes(bytes) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Cloudflare's _redirects file. A rule with a pattern in it stays with worker.mjs, which knows every one of them (server/routes.js).
function redirectsFile(vercelConfig) {
    const plain = (vercelConfig.redirects || []).filter(({ source, destination, has, missing }) => !has && !missing
        && /^\/[\w./-]+$/.test(source) && /^\/[^\s:*]*$/.test(destination));
    return ['# Written by scripts/edge/prepare-assets.js from vercel.json. Do not edit here.',
        ...plain.map(({ source, destination, permanent }) => `${source} ${destination} ${permanent ? 308 : 307}`)].join('\n') + '\n';
}

function prepare({ distDir, vercelConfig = require(path.join(ROOT, 'vercel.json')), limits = FREE_PLAN, log = console.log } = {}) {
    if (!isFile(path.join(distDir, 'index.html'))) throw new Error(`No built site at ${distDir} (run npm run build first)`);
    if (!isFile(path.join(distDir, '404.html'))) throw new Error(`${distDir} has no 404.html; the edge answers missing pages with it`);

    const ignore = assetsIgnoreFile(vercelConfig, distDir);
    const size = measure(distDir, ignore.ignored);
    if (size.underApi.length) {
        throw new Error(`Built files under /api or at /healthz can never be served (the backend answers there): ${size.underApi.slice(0, 5).join(', ')}`);
    }
    if (size.files > limits.files) {
        throw new Error(`${size.files} files; Cloudflare's free plan takes ${limits.files} static files per site`);
    }
    if (size.largest.bytes > limits.fileBytes) {
        throw new Error(`${size.largest.file} is ${megabytes(size.largest.bytes)}; Cloudflare takes ${megabytes(limits.fileBytes)} per file`);
    }

    fs.writeFileSync(path.join(distDir, '_headers'), headersFile(vercelConfig));
    fs.writeFileSync(path.join(distDir, '_redirects'), redirectsFile(vercelConfig));
    fs.writeFileSync(path.join(distDir, '.assetsignore'), ignore.text);
    log(`Edge assets ready in ${distDir}: ${size.files} files of ${limits.files} allowed, ${megabytes(size.bytes)} in all, `
        + `largest ${megabytes(size.largest.bytes)} (${size.largest.file}) of ${megabytes(limits.fileBytes)} allowed, `
        + `${ignore.ignored.size} left out (${ignore.streamed.length} video or sound, served by the picture host)`);
    return { ...size, ignored: [...ignore.ignored], streamed: ignore.streamed };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const at = args.indexOf('--dist');
    const distDir = path.resolve(at === -1 ? path.join(ROOT, 'dist') : args[at + 1]);
    try {
        prepare({ distDir });
    } catch (error) {
        console.error(`prepare-assets: ${error.message}`);
        process.exit(1);
    }
}

module.exports = { FREE_PLAN, RELEASE_LIMIT, headerPattern, headerRules, headersFile, redirectsFile, redirectedFiles, streamedFiles, assetsIgnoreFile,
    walk, excluded, measure, prepare };
