'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const script = name => fs.readFileSync(path.join(__dirname, '../astro/src/scripts', name + '.js'), 'utf8');
function load(name, context) {
    return vm.runInNewContext(script(name).replace(/^import .*;$/gm, '').replace(/^export /gm, ''), context);
}

test('the bell replaces Social only for players, caps its red number and clears the tab and app badges', () => {
    const badge = {}, social = {}, updates = [];
    const bell = { querySelector: () => badge, setAttribute(key, value) { this[key] = value; } };
    const document = { title: 'Community', querySelector: key => key === '[data-bell]' ? bell : social };
    const window = {};
    const navigator = { setAppBadge: n => updates.push(n), clearAppBadge: () => updates.push(0) };
    const source = script('site');
    const paint = vm.runInNewContext('(' + source.slice(source.indexOf('function paintBell'), source.indexOf('function paintChip')) + ')', { document, window, navigator });
    paint(0);
    assert.ok(bell.hidden && !social.hidden);
    window.ABS_USER = {};
    paint(11);
    assert.ok(!bell.hidden && social.hidden);
    assert.equal(badge.textContent, '9+');
    assert.equal(document.title, '(11) Community');
    paint(2);
    assert.equal(document.title, '(2) Community');
    paint(0);
    assert.equal(document.title, 'Community');
    assert.equal(badge.hidden, true);
    assert.deepEqual(updates, [0, 11, 2, 0]);
});

test('two latest answers stay open across branches and a link also opens and focuses the exact older answer', async () => {
    const location = { search: '' };
    const context = { URLSearchParams, location, document: { addEventListener() {} }, setTimeout() {} };
    load('discussion', context);
    const rows = Array.from({ length: 8 }, (_, i) => ({ _id: String(i).padStart(24, '0'), createdAt: i + 1 }));
    rows[0].replies = rows.slice(4);
    const render = () => context.replies({ replies: rows.slice(0, 4) }, row => row._id);
    const initial = await render();
    assert.match(initial, /Show 6 more/);
    assert.equal(initial.match(/data-answer hidden/g).length, 6);
    location.search = '?reply=' + rows[1]._id;
    const linked = await render();
    for (const i of [1, 6, 7]) assert.ok(linked.includes('data-answer>' + rows[i]._id));
    const events = [];
    const post = { classList: { add: name => events.push(name) }, focus: () => events.push('focus'), scrollIntoView: () => events.push('scroll') };
    context.focusReply({ querySelector: selector => selector.includes(rows[1]._id) ? post : null });
    assert.equal(post.tabIndex, -1);
    assert.deepEqual(events, ['reply-focus', 'focus', 'scroll']);
});

test('the person renderer uses only the public name and profile and suppresses all anonymous cosmetics', async () => {
    const context = { escapeHtml: String, loadAnimalIndex: async () => [{ n: 'Lion', i: '/photo' }], PRIZE: { 'medal-1': { small: '/medal' } } };
    vm.runInNewContext(script('player-link').replace(/^import .*;$/gm, '').replaceAll('import.meta.env', '({ PUBLIC_ABS_VIP: "on" })').replace(/^export /gm, ''), context);
    load('person', context);
    const data = { authorUsername: 'PlayerA', profileAnimal: 'Lion', profileUrl: '/profile/PlayerA', title: 'Rookie', vip: true, vipNumber: 17, nameColor: '#ffeeaa', wonLastWeek: true };
    const html = await context.person(data, 'row');
    for (const text of ['person-row', 'href="/profile/PlayerA"', '/photo', '#ffeeaa', 'Rookie', 'VIP #17', 'Won last week']) assert.ok(html.includes(text));
    const anon = await context.person({ ...data, isAnonymous: true });
    assert.match(anon, /Somebody/);
    assert.doesNotMatch(anon, /PlayerA|Rookie|VIP|href|photo|ffeeaa|Won last week/);
});
