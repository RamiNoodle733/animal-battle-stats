#!/usr/bin/env node
'use strict';

// Waits until the backend runs a given commit, so the pages uploaded to
// Cloudflare never get ahead of the API they call.
//
//   node scripts/edge/wait-for-backend.js --url https://<service>.onrender.com --commit <sha> [--minutes 12]
//
// The backend serves the build's version.json; its "commit" is the commit the
// site was built from. Exits 1 if that commit does not show up in time.

function option(name, fallback) {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? fallback : process.argv[at + 1];
}

async function main() {
    const base = String(option('url', '')).replace(/\/+$/, '');
    const commit = String(option('commit', ''));
    const minutes = Number(option('minutes', 12));
    if (!/^https?:\/\//.test(base) || !/^[0-9a-f]{7,40}$/.test(commit)) {
        console.error('usage: wait-for-backend.js --url <backend address> --commit <sha> [--minutes 12]');
        process.exit(2);
    }

    const deadline = Date.now() + minutes * 60 * 1000;
    let last = 'nothing yet';
    while (Date.now() < deadline) {
        try {
            const response = await fetch(`${base}/version.json?wait=${Date.now()}`, {
                headers: { 'User-Agent': 'abs-deploy-check' },
                signal: AbortSignal.timeout(90 * 1000)
            });
            const live = response.ok ? await response.json() : null;
            const liveCommit = String((live && live.commit) || '');
            last = live ? `${live.version} (${liveCommit.slice(0, 12)})` : `http ${response.status}`;
            // Either side may be a shortened commit id.
            if (liveCommit.length >= 7 && (liveCommit.startsWith(commit) || commit.startsWith(liveCommit))) {
                console.log(`Backend runs ${last}`);
                return;
            }
        } catch (error) {
            last = error.message;
        }
        await new Promise((resolve) => setTimeout(resolve, 15 * 1000));
    }
    console.error(`Backend did not reach ${commit.slice(0, 12)} in ${minutes} minutes (last seen: ${last}). The pages were not uploaded.`);
    process.exit(1);
}

main();
