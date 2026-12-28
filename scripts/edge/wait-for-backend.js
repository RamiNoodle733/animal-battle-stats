#!/usr/bin/env node
'use strict';

// Waits until the backend runs a given commit, so the pages uploaded to
// Cloudflare never get ahead of the API they call.
//
//   node scripts/edge/wait-for-backend.js --url https://<service>.onrender.com --commit <sha> [--minutes 12]
//
// With --built-at, also distinguish two packages of the same source commit.

async function runningBuild(base, get = fetch) {
    try {
        const response = await get(`${base}/healthz?build=1&wait=${Date.now()}`, {
            headers: { 'User-Agent': 'abs-deploy-check' }, redirect: 'error',
            cache: 'no-store', signal: AbortSignal.timeout(90000)
        });
        return response.status === 200 ? await response.json() : null;
    } catch {
        return null;
    }
}

function matches(live, expected) {
    return Boolean(live && live.commit === expected.commit
        && (!expected.builtAt || live.builtAt === expected.builtAt)
        && (!expected.fingerprint || live.fingerprint === expected.fingerprint));
}

function option(name, fallback) {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? fallback : process.argv[at + 1];
}

async function main() {
    const base = String(option('url', '')).replace(/\/+$/, '');
    const commit = String(option('commit', ''));
    const minutes = Number(option('minutes', 12));
    const expected = { commit, builtAt: option('built-at', ''), fingerprint: option('fingerprint', '') };
    if (!/^https?:\/\//.test(base) || !/^[0-9a-f]{40}$/.test(commit)) {
        console.error('usage: wait-for-backend.js --url <backend address> --commit <sha> [--built-at <time>] [--fingerprint <sha256>] [--minutes 12]');
        process.exit(2);
    }

    const deadline = Date.now() + minutes * 60 * 1000;
    while (Date.now() < deadline) {
        if (matches(await runningBuild(base), expected)) {
            console.log(`Backend runs ${commit.slice(0, 12)}`);
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 15 * 1000));
    }
    console.error(`Backend did not reach ${commit.slice(0, 12)} in ${minutes} minutes. The pages were not uploaded.`);
    process.exit(1);
}

module.exports = { runningBuild, matches };
if (require.main === module) main();
