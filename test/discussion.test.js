'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { guestMark, serializeCommunityItem } = require('../lib/community-serializer');

// Exercise the actual template and dialog handlers without loading the site's header or a browser.
async function view(authApi) {
    const { escapeHtml } = await import('../astro/src/lib/animal-search.mjs');
    const source = fs.readFileSync(path.join(__dirname, '../astro/src/scripts/discussion.js'), 'utf8');
    const dialogs = [];
    const document = {
        documentElement: { lang: 'en' },
        body: { append(node) { dialogs.push(node); } },
        createElement() {
            const buttons = {};
            return {
                style: {}, setAttribute() {}, addEventListener() {}, showModal() {}, close() { this.closed = true; },
                querySelector(key) {
                    if (!this.innerHTML.includes(key.slice(1, -1))) return null;
                    return buttons[key] ||= { addEventListener() {}, focus() { this.focused = true; } };
                }
            };
        }
    };
    const context = { document, dialogs, innerHeight: 844, authApi, esc: escapeHtml, person: () => '' };
    vm.runInNewContext(source.replace(/^import .*$/gm, '').replace(/^export /gm, ''), context);
    return context;
}

test('a feed comment links both pictures to the fight, with no inline report or delete', async () => {
    const { comment } = await view();
    const animals = new Map([['ferret', { s: 'ferret', i: '/ferret.webp' }], ['gila monster', { s: 'gila-monster', i: '/gila.webp' }]]);
    const row = { _id: '1', createdAt: new Date(), content: 'a < b', canDelete: true, comparisonKey: 'Ferret vs Gila Monster' };
    const html = await comment({ ...row, replies: ['2', '3', '4', '5'].map((id, i) => ({
        ...row, _id: id, parentUsername: 'DuneDash', parentId: String(i + 1)
    })) }, { animals });
    assert.match(html, /href="\/compare\?a=ferret&amp;b=gila-monster"><img [^>]+><img [^>]+><span>Ferret vs Gila Monster<\/span><\/a>/);
    assert.match(html, /View 4 replies<\/button><div data-answers hidden>/);
    assert.match(html, /@DuneDash <\/span>a &lt; b/);
    assert.equal(html.match(/class="cm-answers"/g).length, 1);
    assert.doesNotMatch(html, /data-report\b|data-delete\b|Open thread/);
    assert.match(html, /data-options/);
    assert.doesNotMatch(await comment(row, { animals }), /data-more-replies/);
});

test('Report opens with Cancel focused and sends only after confirmation', async () => {
    const calls = [];
    const { options, dialogs } = await view(action => { calls.push(action); return new Promise(() => {}); });
    const button = { getBoundingClientRect: () => ({ top: 100, right: 320, bottom: 144 }) };
    const post = { dataset: { id: '1' }, querySelector: () => button, hasAttribute: key => key === 'data-deletable' };
    options(post, 'chat');
    assert.match(dialogs[0].innerHTML, /data-delete/);
    dialogs[0].querySelector('[data-report]').onclick();
    assert.ok(dialogs[1].querySelector('[data-cancel]').focused);
    dialogs[1].querySelector('[data-cancel]').onclick();
    assert.deepEqual(calls, []);
    options(post, 'chat');
    dialogs[2].querySelector('[data-report]').onclick();
    assert.deepEqual(calls, []);
    dialogs[3].querySelector('[data-confirm-report]').onclick();
    assert.deepEqual(calls, ['report']);
});

test('only the pending reporter gets a take-back action and guest marks stay private', () => {
    const row = { _id: '1', reports: { pending: true, reviewed: 1, accounts: ['first', 'second'], guestMarks: [guestMark('here', '1')] } };
    for (const [viewer, expected] of [[{ viewerId: 'first' }, false], [{ viewerId: 'second' }, true],
        [{ session: 'here' }, true], [{ session: 'elsewhere' }, false], [{}, false]]) {
        const result = serializeCommunityItem(row, viewer);
        assert.equal(result.reportedByMe, expected);
        assert.ok(!('reports' in result));
    }
    assert.notEqual(guestMark('here', '1'), guestMark('here', '2'));
});
