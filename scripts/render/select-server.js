'use strict';

// Run after the smoke test. A missing or inconsistent previous bundle is
// never evidence that the new pages can use the server that's already up.
const fs = require('node:fs');
const path = require('node:path');
const { serverPart, stamp } = require('./server-part');
const { runningBuild, matches } = require('../edge/wait-for-backend');

function readBundle(dir) {
    const read = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const saved = read(stamp);
    const info = read('deploy-info.json');
    const part = serverPart(dir);
    if (!/^[0-9a-f]{40}$/.test(part.commit) || saved.commit !== part.commit || info.sourceCommit !== part.commit
        || saved.fingerprint !== part.fingerprint || new Date(info.builtAt).toISOString() !== info.builtAt
        || !fs.readdirSync(path.join(dir, 'dist/_astro')).length) {
        throw new Error('Inconsistent Render bundle');
    }
    return { ...part, builtAt: info.builtAt };
}

function decide({ current, previous, live, forced, edge = true }) {
    if (forced) return { move: true, reason: 'move_server requested' };
    if (!edge) return { move: true, reason: 'Render serves the whole site' };
    if (!previous) return { move: true, reason: previous === null ? 'unreadable previous bundle' : 'no previous stamp' };
    if (previous.fingerprint !== current.fingerprint) {
        const names = new Set([...previous.files.keys(), ...current.files.keys()]);
        const changed = [...names].sort().filter(name => previous.files.get(name) !== current.files.get(name));
        const first = changed.slice(0, 4).map(name => name.replace(/[^\w./-]/g, '_'));
        return { move: true, reason: 'changed ' + first.join(', ') };
    }
    if (!matches(live, previous)) return { move: true, reason: 'previous build not confirmed on Render' };
    return { move: false, reason: 'same server files and exact build confirmed on Render' };
}

async function selectServer(env, get, bundle = 'render-bundle') {
    const current = readBundle(bundle);
    if (current.commit !== env.GITHUB_SHA) throw new Error('Bundle is from a different commit');
    const forced = env.MOVE_SERVER === 'true';
    const edge = env.EDGE_ENABLED === 'true';
    let previous, live;
    const dir = path.join(env.RUNNER_TEMP, 'previous-render');
    if (fs.existsSync(path.join(dir, stamp))) {
        try { previous = readBundle(dir); } catch { previous = null; }
    }
    if (edge && !forced && previous?.fingerprint === current.fingerprint) {
        live = await runningBuild(env.ABS_BACKEND_URL, get);
    }
    const { move, reason } = decide({ current, previous, live, forced, edge });
    const selected = move ? current : previous;
    const dist = path.join(move ? bundle : dir, 'dist');
    fs.appendFileSync(env.GITHUB_OUTPUT, `move=${move}\ncommit=${selected.commit}\nbuilt_at=${selected.builtAt}\nfingerprint=${selected.fingerprint}\ndist=${dist}\n`);
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `Render: ${move ? 'publish' : 'reuse'} ${selected.commit.slice(0, 12)} (${reason}).\n`);
}

module.exports = { decide, readBundle, selectServer };
if (require.main === module) selectServer(process.env);
