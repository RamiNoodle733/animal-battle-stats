// Only the Actions history step receives the runner's read-only credential.
import { spawnSync } from 'node:child_process';

async function actions(path) {
    const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
    const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/${path}`, {
        headers: { Authorization: `Bearer ${GH_TOKEN}` },
        signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`Cannot read ${path} (HTTP ${response.status})`);
    return response.json();
}

async function* runs(workflow) {
    for (let page = 1; ; page++) {
        const { workflow_runs: batch } = await actions(`workflows/${workflow}/runs?branch=main&per_page=100&page=${page}`);
        yield* batch;
        if (batch.length < 100) return;
    }
}

// Worker-only releases can succeed with the page bundle skipped.
async function releasedBefore(run, first) {
    const { status } = spawnSync('git', ['merge-base', '--is-ancestor', run.head_sha, first]);
    if (status === 1) return false;
    if (status !== 0) throw new Error('Cannot verify release history');
    const { jobs } = await actions(`runs/${run.id}/jobs`);
    return jobs.some(job => job.name === 'bundle' && job.conclusion === 'success');
}

export async function previousCommit(target, history = runs, released = releasedBefore) {
    // Before our first success, even the first comparison might have been
    // interrupted. Start before that release so its changes are included too.
    let first = target;
    for await (const run of history('indexnow.yml')) {
        const sha = /^IndexNow ([a-f0-9]{40})$/.exec(run.display_title)?.[1];
        if (!sha) continue;
        if (run.conclusion === 'success') return sha;
        if (['failure', 'cancelled', 'timed_out'].includes(run.conclusion)) first = sha;
    }
    for await (const run of history('abs-render-deploy.yml')) {
        if (run.conclusion === 'success' && run.head_sha !== first && await released(run, first)) {
            return run.head_sha;
        }
    }
    throw new Error('No previous release found. Run manually with an earlier commit SHA.');
}

if (import.meta.main) console.log(await previousCommit(process.env.INDEXNOW_COMMIT));
