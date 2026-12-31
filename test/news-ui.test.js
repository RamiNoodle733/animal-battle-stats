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

function loadPlayerNames(context) {
    context.WIN_KEEP = require('../astro/src/lib/win-keep.mjs').WIN_KEEP;
    const source = script('player-link').replace(/^import .*;$/gm, '').replace(/^export /gm, '');
    vm.runInNewContext(source.replaceAll('import.meta.env', '({ PUBLIC_ABS_VIP: "on" })'), context);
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

test('more than two answers wait behind one button, and a link opens them and goes to its own answer', async () => {
    const context = { document: { documentElement: { lang: 'en' } }, setTimeout() {}, esc: String, person: () => '' };
    load('discussion', context);
    const rows = Array.from({ length: 8 }, (_, i) => ({ _id: String(i).padStart(24, '0'), createdAt: i + 1 }));
    rows[0].replies = rows.slice(4);
    const thread = { _id: 'f'.repeat(24), createdAt: 0, replies: rows.slice(0, 4) };
    assert.match(await context.comment(thread), /View 8 replies<\/button><div data-answers hidden>/);
    const linked = await context.comment(thread, { expand: rows[6]._id });
    assert.doesNotMatch(linked, /data-more-replies|data-answers hidden/);
    assert.deepEqual(Array.from(linked.matchAll(/data-id="(\d{24})"/g), ([, id]) => id), rows.map(({ _id }) => _id));
    assert.doesNotMatch(await context.comment({ ...thread, replies: rows.slice(1, 3) }), /data-more-replies|data-answers hidden/);
    const events = [];
    const post = { classList: { add: name => events.push(name) }, focus: () => events.push('focus'), scrollIntoView: () => events.push('scroll') };
    context.mark(post);
    assert.equal(post.tabIndex, -1);
    assert.deepEqual(events, ['reply-focus', 'focus', 'scroll']);
});

test('the person renderer uses only the public name and profile and suppresses all anonymous cosmetics', async () => {
    const context = { escapeHtml: String, loadAnimalIndex: async () => [{ n: 'Lion', i: '/photo' }], PRIZE: { 'medal-1': { small: '/medal' } } };
    loadPlayerNames(context);
    load('person', context);
    const data = { authorUsername: 'PlayerA', profileAnimal: 'Lion', profileUrl: '/profile/PlayerA', title: 'Rookie', vip: true, vipNumber: 17, nameColor: '#ffeeaa', wonLastWeek: true };
    const html = await context.person(data, 'row');
    const marked = await context.person({ ...data, set: 'bears' }, 'comment');
    assert.equal(marked.match(/All five bears/g)?.length, 2); // alt and title
    assert.equal(marked.match(/class="set-mark"/g)?.length, 1);
    assert.match(html, / <span class="prize-number">VIP #17<\/span>/);
    assert.match(await context.person(data, 'comment'), / <span class="prize-number">VIP #17<\/span>/);
    for (const text of ['person-row', 'href="/profile/PlayerA"', '/photo', '#ffeeaa', 'Rookie', 'VIP #17', 'Won last week']) assert.ok(html.includes(text));
    const anon = await context.person({ ...data, isAnonymous: true, set: 'big-cats' });
    assert.doesNotMatch(anon, /set-mark|All eight big cats/);
    assert.match(anon, /Somebody/);
    assert.doesNotMatch(anon, /PlayerA|Rookie|VIP|href|photo|ffeeaa|Won last week/);
});

test('the VIP number stays with its label and the name can wrap before it', () => {
    const document = { createElement: tag => ({
        tag, classList: { add() {} }, append(...children) { this.children = children; }
    }) };
    const context = { document };
    loadPlayerNames(context);
    const name = context.playerName('LongPlayerName', { vip: true, vipNumber: 123 });
    assert.equal(name.textContent, 'LongPlayerName');
    const [space, badge] = name.children;
    assert.equal(space, ' ');
    assert.equal(badge.className, 'prize-number');
    assert.equal(badge.textContent, 'VIP #123');
    const css = fs.readFileSync(path.join(__dirname, '../astro/src/styles/abs.css'), 'utf8');
    assert.match(css, /\.prize-number\s*\{[^}]*white-space:\s*nowrap/);
});
