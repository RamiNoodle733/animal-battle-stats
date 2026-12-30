#!/usr/bin/env node
'use strict';

// node scripts/render/server-part.js render-bundle
// Hash the finished package, including shared modules copied from outside the
// server directories. Only the small stamp goes on the branch, not the file map.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const stamp = 'server-part.json';
const text = /\.(?:[cm]?js|json|html|css|svg|ya?ml|txt|md|xml|csv|webmanifest)$/i;

function included(name) {
    if (name === stamp || name === 'README.md' || name === 'dist/version.json') return false;
    if (!name.startsWith('dist/')) return true;
    if (/\.(br|gz)$/.test(name) || name.startsWith('dist/_astro/')) return false;
    // The Worker serves built pages (including compare and player previews).
    // Render sends 404 for unknown API paths and unresolvable matchups. It
    // also looks for a static file BEFORE applying a rewrite to an API route.
    if (name.endsWith('.html')) return /^dist\/(?:404(?:\/index)?\.html|compare\/|site-activity_|api\/)/.test(name);
    // Keep all data, renderer inputs and unknown files. These are edge-only.
    return !/^dist\/(?:sitemap(?:-lists)?\.xml|robots\.txt|sw\.js|manifest(?:-extreme-diff)?\.json|llms(?:-full)?\.txt)$/.test(name);
}

function content(name, bytes, version) {
    if (!text.test(name)) return bytes;
    const value = bytes.toString('utf8').replace(/\r\n/g, '\n');
    if (name === 'deploy-info.json') {
        const info = JSON.parse(value);
        for (const key of ['version', 'sourceCommit', 'builtAt', 'profiles']) delete info[key];
        return JSON.stringify(info);
    }
    if (name === 'package.json' || name === 'package-lock.json') {
        const pkg = JSON.parse(value);
        delete pkg.version;
        // Keep actual dependency resolutions, including transitive versions.
        if (name === 'package-lock.json' && pkg.packages?.['']) delete pkg.packages[''].version;
        return JSON.stringify(pkg);
    }
    if (name.endsWith('.html') && name.startsWith('dist/')) {
        // Only the two release labels in Base.astro. Keep asset names and all
        // other numbers, even when they happen to equal the release number.
        return value.replace(`<meta name="abs-version" content="${version}"`, '<meta name="abs-version" content=""')
            .replace(`· v${version} · <a href="/privacy">`, '· v · <a href="/privacy">');
    }
    return value;
}

function serverPart(dir) {
    const release = JSON.parse(fs.readFileSync(path.join(dir, 'dist/version.json'), 'utf8'));
    const files = new Map();
    function walk(folder) {
        for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
            const name = folder ? folder + '/' + entry.name : entry.name;
            if (name === '.git' || name === 'node_modules' || name === 'dist/_astro') continue;
            if (entry.isDirectory()) walk(name);
            else if (!entry.isFile()) throw new Error('Unexpected bundle entry: ' + name);
            else if (included(name)) files.set(name, sha(content(name, fs.readFileSync(path.join(dir, name)), release.version)));
        }
    }
    walk('');
    const fingerprint = sha(JSON.stringify([...files.keys()].sort().map(name => [name, files.get(name)])));
    return { fingerprint, commit: release.commit, files };
}

function writePart(dir) {
    const { fingerprint, commit } = serverPart(dir);
    fs.writeFileSync(path.join(dir, stamp), JSON.stringify({ fingerprint, commit }) + '\n');
    return fingerprint;
}

module.exports = { serverPart, writePart, stamp };
if (require.main === module) console.log(writePart(process.argv[2] || 'render-bundle'));
