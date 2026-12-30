'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const site = 'https://animalbattlestats.com';

test('IndexNow resumes from the release it submitted, even when main had moved ahead', async () => {
    const { previousCommit } = await import('../scripts/seo/indexnow-base.mjs');
    const [a, b, c, d] = [...'abcd'].map(letter => letter.repeat(40));
    const history = workflow => {
        assert.equal(workflow, 'indexnow.yml');
        return [
            { display_title: 'IndexNow ' + d, conclusion: null },
            { display_title: 'IndexNow ' + c, conclusion: 'cancelled' },
            { display_title: 'IndexNow ' + b, head_sha: c, conclusion: 'success' },
            { display_title: 'IndexNow ' + a, conclusion: 'success' }
        ];
    };
    assert.equal(await previousCommit(d, history), b);
});

test('IndexNow starts before the first interrupted comparison and never marks a failed release as its base', async () => {
    const { previousCommit } = await import('../scripts/seo/indexnow-base.mjs');
    const [a, b, c, d] = [...'abcd'].map(letter => letter.repeat(40));
    const attempts = [];
    const releases = [d, c, b, a].map(head_sha => ({ head_sha, conclusion: head_sha === b ? 'failure' : 'success' }));
    const history = workflow => workflow === 'indexnow.yml' ? attempts : releases;
    const before = (run, target) => run.head_sha < target;
    assert.equal(await previousCommit(d, history, before), c);
    attempts.push({ display_title: 'IndexNow ' + c, conclusion: 'cancelled' });
    assert.equal(await previousCommit(d, history, before), a);
    releases.pop();
    await assert.rejects(previousCommit(d, history, before), /earlier commit/);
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
    const before = build('1.0.1', { '': 'Old', same: 'Same', gone: 'Gone', moved: 'Moved' }, { list: 'Old', retired: 'Gone' });
    const after = build('1.0.2', { '': 'New', same: 'Same', added: 'New' }, { list: 'New', moved: 'Moved', fresh: 'New' });
    assert.deepEqual(changedUrls(before, after).sort(), ['', 'added', 'fresh', 'gone', 'list', 'retired'].map(slug => site + '/' + slug));
    assert.deepEqual(changedUrls(after, after), []);
    const merged = build('1.0.3', { '': 'New', same: 'Same', added: 'New', list: 'New', moved: 'Moved' });
    assert.deepEqual(changedUrls(after, merged), [site + '/fresh']);
    fs.writeFileSync(path.join(merged, 'sitemap.xml'), '<urlset>');
    assert.throws(() => changedUrls(after, merged), /Incomplete sitemap/);
});
