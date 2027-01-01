'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const site = 'https://animalbattlestats.com';
const compared = async () => ({ jobs: [{ name: 'indexnow', conclusion: 'success' }] });

test('IndexNow follows the publishing branch, but its own history lives on the default branch', async () => {
    const { runs } = await import('../scripts/seo/indexnow-base.mjs');
    const workflow = file => fs.readFileSync(path.join(__dirname, '../.github/workflows', file), 'utf8');
    const deploy = workflow('abs-render-deploy.yml');
    const notify = workflow('indexnow.yml');
    const branch = deploy.match(/push:\s+branches: \[([^\]]+)\]/)[1];
    assert.ok(notify.includes(`branches: [${branch}]`));
    assert.ok(notify.includes(`workflows: ['${deploy.match(/^name: (.+)/)[1]}']`));
    assert.match(notify, /workflow_run\.conclusion == 'success'/);
    assert.match(notify, /workflow_run\.head_repository\.full_name == github\.repository/);
    assert.match(notify, /indexnow-base\.mjs --check[\s\S]+needs: release\s+if: needs\.release\.outputs\.live == 'true'\s+concurrency:/);
    assert.doesNotMatch(deploy, /indexnow/i);
    for (const [name, expected] of [['abs-render-deploy.yml', branch], ['indexnow.yml', 'main']]) {
        const history = runs(name, async url => {
            assert.equal(new URL(url, site).searchParams.get('branch'), expected);
            return { workflow_runs: [] };
        });
        assert.equal((await history.next()).done, true);
    }
});

test('a worker-only, failed, unpublished or superseded bundle cannot submit pages', async () => {
    const { liveRelease } = await import('../scripts/seo/indexnow-base.mjs');
    const jobs = (conclusion, step, outcome = 'success') => async path => {
        assert.equal(path, 'runs/123/jobs');
        return { jobs: [
            { name: 'discord', conclusion: 'success' }, { name: 'rooms', conclusion: 'success' },
            { name: 'bundle', conclusion, steps: [{ name: step, conclusion: outcome }] }
        ] };
    };
    const live = async url => {
        assert.equal(url, site + '/version.json');
        return { ok: true, json: async () => ({ commit: 'current' }) };
    };
    for (const read of [jobs('skipped'), jobs('failure'), jobs('success', 'Deploy to Cloudflare', 'skipped')]) {
        assert.equal(await liveRelease('current', 123, read, assert.fail), false);
    }
    for (const step of ['Deploy to Cloudflare', 'Publish render-deploy branch']) {
        const read = jobs('success', step);
        assert.equal(await liveRelease('old', 123, read, live), false);
        assert.equal(await liveRelease('current', 123, read, live), true);
    }
    assert.equal(await liveRelease('old', '', assert.fail, live), false);
    assert.equal(await liveRelease('current', '', assert.fail, live), true);
});

test('IndexNow resumes from the release it submitted, even when main had moved ahead', async () => {
    const { previousCommit } = await import('../scripts/seo/indexnow-base.mjs');
    const [a, b, c, d] = [...'abcd'].map(letter => letter.repeat(40));
    const history = workflow => {
        assert.equal(workflow, 'indexnow.yml');
        return [
            { display_title: 'IndexNow ' + d, conclusion: null },
            { id: 123, display_title: 'IndexNow ' + d, conclusion: 'success' },
            { display_title: 'IndexNow ' + c, conclusion: 'cancelled' },
            { display_title: 'IndexNow ' + b, head_sha: c, conclusion: 'success' },
            { display_title: 'IndexNow ' + a, conclusion: 'success' }
        ];
    };
    const read = path => path === 'runs/123/jobs' ? { jobs: [{ name: 'indexnow', conclusion: 'skipped' }] } : compared();
    assert.equal(await previousCommit(d, history, undefined, read), b);
});

test('IndexNow starts before the first interrupted comparison and never marks a failed release as its base', async () => {
    const { previousCommit } = await import('../scripts/seo/indexnow-base.mjs');
    const [a, b, c, d] = [...'abcd'].map(letter => letter.repeat(40));
    const attempts = [];
    const releases = [d, c, b, a].map(head_sha => ({ head_sha, conclusion: head_sha === b ? 'failure' : 'success' }));
    const history = workflow => workflow === 'indexnow.yml' ? attempts : releases;
    const before = (run, target) => run.head_sha < target;
    assert.equal(await previousCommit(d, history, before, compared), c);
    attempts.push({ display_title: 'IndexNow ' + c, conclusion: 'cancelled' });
    assert.equal(await previousCommit(d, history, before, compared), a);
    releases.pop();
    await assert.rejects(previousCommit(d, history, before, compared), /earlier commit/);
});

test('IndexNow compares both maps by page content, including removed addresses', async t => {
    const { changedUrls } = await import('../scripts/seo/indexnow.mjs');
    const root = fs.mkdtempSync(path.join(__dirname, 'indexnow-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    function build(version, main, lists) {
        const dir = path.join(root, version);
        fs.mkdirSync(dir);
        for (const [file, pages] of [['sitemap.xml', main], ['sitemap-lists.xml', lists]]) {
            if (!pages) continue;
            const entries = Object.entries(pages).map(([slug, text]) => {
                fs.writeFileSync(path.join(dir, (slug || 'index') + '.html'),
                    `<meta name="abs-version" content="${version}"><script src="/_astro/${version}.js"></script><main>${text}</main><p>Site · v${version} · Privacy</p>`);
                const date = slug === 'same' ? version.split('.')[2] : 1;
                return `<url><loc>${site}/${slug}</loc><lastmod>2026-12-0${date}</lastmod><image:loc>${site}/photo</image:loc></url>`;
            });
            fs.writeFileSync(path.join(dir, file), `<urlset>${entries.join('')}</urlset>`);
        }
        return dir;
    }
    const before = build('1.0.1', { '': 'Old', same: 'Same  ', gone: 'Gone', moved: 'Moved' }, { list: 'Old', retired: 'Gone' });
    const after = build('1.0.2', { '': 'New', same: 'Same ', added: 'New' }, { list: 'New', moved: 'Moved', fresh: 'New' });
    assert.deepEqual(changedUrls(before, after).sort(), ['', 'added', 'fresh', 'gone', 'list', 'retired'].map(slug => site + '/' + slug));
    assert.deepEqual(changedUrls(after, after), []);
    const merged = build('1.0.3', { '': 'New', same: 'Same', added: 'New', list: 'New', moved: 'Moved' });
    assert.deepEqual(changedUrls(after, merged), [site + '/fresh']);
    // Another look, or other tiles in the menu that stands under every page, is nothing to read again. A new link in the text is.
    const tiles = (look, more) => `<h1 class="${look}" style="--i:1">Lion</h1><nav class="${look}"><ul><li><a href="/${look}"><img src="/${look}.webp" alt="">${look}</a></li></ul></nav><p>Strong.${more}</p>`;
    const plain = build('1.0.4', { lion: tiles('plain', ''), tiger: tiles('plain', '') });
    const plates = build('1.0.5', { lion: tiles('steel', ''), tiger: tiles('steel', ' <a href="/liger">Liger</a>') });
    assert.deepEqual(changedUrls(plain, plates), [site + '/tiger']);
    fs.writeFileSync(path.join(merged, 'sitemap.xml'), '<urlset>');
    assert.throws(() => changedUrls(after, merged), /Incomplete sitemap/);
});
