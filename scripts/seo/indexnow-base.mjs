// Only the release and history checks receive the runner's read-only credential.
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

export async function* runs(workflow, read = actions) {
    // workflow_run itself runs on the default branch, unlike the deploy it follows.
    const branch = workflow === 'indexnow.yml' ? 'main' : 'claude/abs-render-host';
    for (let page = 1; ; page++) {
        const { workflow_runs: batch } = await read(`workflows/${workflow}/runs?branch=${encodeURIComponent(branch)}&per_page=100&page=${page}`);
        yield* batch;
        if (batch.length < 100) return;
    }
}

async function published(id, read) {
    const { jobs } = await read(`runs/${id}/jobs`);
    return jobs.some(job => job.name === 'bundle' && job.conclusion === 'success' &&
        job.steps.some(step => ['Deploy to Cloudflare', 'Publish render-deploy branch'].includes(step.name) && step.conclusion === 'success'));
}

export async function liveRelease(target, id, read = actions, request = fetch) {
    // Manual comparisons have no triggering run, but still require the live SHA.
    if (id && !await published(id, read)) return false;
    const response = await request('https://animalbattlestats.com/version.json', { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Cannot check the live release');
    return (await response.json()).commit === target;
}

async function releasedBefore(run, first) {
    const { status } = spawnSync('git', ['merge-base', '--is-ancestor', run.head_sha, first]);
    if (status === 1) return false;
    if (status !== 0) throw new Error('Cannot verify release history');
    return published(run.id, actions);
}

export async function previousCommit(target, history = runs, released = releasedBefore, read = actions) {
    // Before our first success, even the first comparison might have been
    // interrupted. Start before that release so its changes are included too.
    let first = target;
    for await (const run of history('indexnow.yml')) {
        const sha = /^IndexNow ([a-f0-9]{40})$/.exec(run.display_title)?.[1];
        if (!sha || !run.conclusion) continue;
        // A successful preflight with the comparison skipped is not a baseline.
        const { jobs } = await read(`runs/${run.id}/jobs`);
        if (!jobs.some(job => job.name === 'indexnow' && job.conclusion !== 'skipped')) continue;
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

if (import.meta.main) {
    const { INDEXNOW_COMMIT, DEPLOY_RUN } = process.env;
    if (process.argv.includes('--check')) console.log('live=' + await liveRelease(INDEXNOW_COMMIT, DEPLOY_RUN));
    else console.log(await previousCommit(INDEXNOW_COMMIT));
}
