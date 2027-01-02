'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { answerRows } = require('../astro/src/lib/ja-answers.mjs');
const { countedAs } = require('../astro/src/lib/counted.mjs');
const { usual } = require('../astro/src/lib/quiet-guest.mjs');
const words = require('../data/vip/ja.json');
const read = file => fs.readFileSync(file, 'utf8');
const code = file => read('astro/src/' + file).replace(/^import .*$/gm, '').replace(/^export /gm, '');
function storage() {
    const values = new Map();
    return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
}
const ids = Array.from({ length: 7 }, (_, i) => 'q' + i);
const rules = { askOf: id => ['Question ' + id], isQuiet: () => false };
const book = Object.fromEntries(ids.map(id => [id, [0, 1, 2].map(i => ['secret-' + id + '-' + i, 0, 'photo-' + id + '-' + i])]));
const full = { kind: 'day', day: 21, questions: ids, typed: ids.map(id => 'mine-' + id), picks: ids.map(() => ({ points: 41 })) };
const member = { username: 'River', vip: true, vipNumber: 22 };

function review(localStorage = storage(), sessionStorage = storage(), best = book) {
    const logged = [], button = { isConnected: true, lastElementChild: {} };
    const ctx = {
        localStorage, sessionStorage, answerRows, words, small: id => id, esc: s => s, say: line => line,
        COUNTED: new Set(), dayNumber: () => ctx.today, today: 21, measure: name => logged.push(name),
        visitor: null, location: { pathname: '/ja/rare-spawn/unlimited' }, history: { replaceState() {} },
        document: { querySelector: () => null }, signIns: async () => ({ vipMonth: '$2' }),
        open(title, html) {
            const label = {};
            const link = { querySelector: () => label, addEventListener: (name, fn) => { link[name] = fn; } };
            ctx.shown = { title, html, label, link };
            return { open: true, addEventListener() {}, querySelector: () => link };
        }
    };
    ctx.answerWindow = runInNewContext(code('scripts/ja-key.js') + '\nanswerWindow', { ...ctx });
    ctx.best = best;
    const show = runInNewContext(code('lib/ja-key.mjs') + '\n' + code('scripts/ja-round.js') + '\nshowRound', ctx);
    return { ctx, logged, button, async see(game, user = null, current = true) {
        ctx.shown = null;
        ctx.visitor = user;
        await show(button, rules, game, () => current);
        return ctx.shown;
    } };
}

test('one full look per device, then only the first row, with no locked answer or photo identifier in the document', async () => {
    const local = storage(), tab = storage();
    const first = review(local, tab);
    assert.equal(await first.see(full, null, false), null, 'a stale download cannot consume the look');
    const one = await first.see(full);
    assert.equal(one.title, words['This round’s answers']);
    assert.equal(one.html.match(/<img src="photo-/g).length, 21);
    assert.ok(one.html.includes(words['That was your free look. With VIP you see them after every round.']));
    assert.ok(one.label.textContent.includes('$2'));
    assert.equal(first.button.lastElementChild.hidden, true);
    assert.deepEqual(first.logged, ['ja_ans_free']);
    const second = review(local, tab);
    const two = await second.see(full);
    assert.equal(two.html.match(/<img src="photo-/g).length, 3);
    assert.equal(two.html.match(/class="ja-locked"/g).length, 6);
    assert.equal(two.html.match(/<li><\/li>/g).length, 18);
    assert.ok(two.html.includes(words['Today’s answers come out at midnight, free.']));
    assert.ok(two.html.includes(words['The other {n} are for VIP.'].replace('{n}', 6)));
    for (const id of ids) {
        assert.ok(two.html.includes('mine-' + id) && two.html.includes('Question ' + id));
        for (const [name, , photo] of book[id]) {
            assert.equal(two.html.includes(name), id === ids[0]);
            assert.equal(two.html.includes(photo), id === ids[0]);
        }
    }
    const more = await second.see({ ...full, kind: 'more', questions: [...ids].reverse() });
    assert.ok(!more.html.includes(words['Today’s answers come out at midnight, free.']));
    assert.ok(more.html.includes('/ja/vip?plan=month&back=answers'));
    more.link.click();
    more.link.click();
    assert.deepEqual(second.logged, ['ja_ans_lock', 'ja_vip_tap']);
    second.ctx.today++;
    await second.see(full);
    assert.deepEqual(second.logged, ['ja_ans_lock', 'ja_vip_tap', 'ja_ans_lock']);
    const returned = review(local, tab);
    assert.equal(await returned.see(null), null);
    const after = await returned.see(null, member);
    assert.ok(after.html.indexOf('Question q6') < after.html.indexOf('Question q0'));
    assert.equal(after.html.match(/<img/g).length, 21);
    assert.doesNotMatch(after.html, /data-get|ja-locked/);
    assert.equal(tab.getItem('abs:answer-round'), null);
});

test('VIP never spends a device look and missing questions retain their original answer indexes', async () => {
    const some = Object.fromEntries(Object.entries(book).slice(2));
    const page = review(storage(), storage(), some);
    for (const kind of ['day', 'more']) {
        const { html } = await page.see({ ...full, kind }, member);
        assert.equal(html.match(/<img/g).length, 15);
        assert.match(html, /Question q2[\s\S]*mine-q2/);
        assert.doesNotMatch(html, /q0|q1|data-get/);
    }
    await page.see(full);
    assert.deepEqual(page.logged, ['ja_ans_free']);
    delete some.q2;
    assert.ok((await page.see(full)).html.includes(words['The other {n} are for VIP.'].replace('{n}', 3)));
    delete some.q3;
    assert.equal(await page.see(full), null);
    assert.equal(page.button.hidden, true);
});

test('the button needs four eligible questions and must enter the viewport before it counts', () => {
    const source = code('scripts/rare-spawn.js');
    const button = { dataset: { answers: 'q0 q1 q2 q3' }, lastElementChild: {} };
    const logged = [];
    let observed;
    const show = runInNewContext(code('lib/ja-key.mjs') + '\n' + source.slice(source.indexOf('let seen;'), source.indexOf('async function checkAnswers')) + '\nshowAnswers', {
        answers: button, game: full, localStorage: storage(), scoreVisitor: Promise.resolve(null), COUNTED: new Set(),
        IntersectionObserver: class { constructor(fn) { observed = fn; } observe() {} },
        measure: name => logged.push(name), dayNumber: () => 21
    });
    show();
    assert.ok(button.hidden && !observed);
    button.dataset.answers = 'q0 q1 q2';
    show();
    assert.equal(button.hidden, false);
    observed([{ isIntersecting: false }]);
    assert.deepEqual(logged, []);
    for (let i = 0; i < 3; i++) observed([{ isIntersecting: true }]);
    assert.deepEqual(logged, ['ja_ans_seen']);
});

test('Japanese records and ranking use the gold name and number for visible members only', () => {
    const user = { ...member, economy: { rare: { game: { points: 21 } } } };
    const ctx = {
        window: { ABS_USER: user }, WIN_KEEP: false, japanese: require('../data/rare/abroad/road/ja.json'),
        document: { documentElement: { lang: 'ja' }, querySelector: () => null },
        PRIZE: { coin: { small: '' } }, badgeAttrs: () => '', medal: n => n, esc: String, measure() {}, todayBoard: () => null
    };
    const names = code('scripts/player-link.js').replaceAll('import.meta.env?.PUBLIC_ABS_VIP', "'on'");
    const page = runInNewContext(names + '\n' + code('scripts/ja-records.js') +
        '\nlet content; open = (_, html) => { content = html; }; records(); ({ content, table })', ctx);
    const gold = /class="prize-name"><bdi>River<\/bdi> <span class="prize-number">VIP #22</;
    assert.match(page.content, gold);
    const list = page.table({ place: 12, top: [
        { name: 'Brook', vip: true, vipNumber: 11, points: 56 },
        { name: 'Lake', points: 50 }, { name: null, vip: true, vipNumber: 18, points: 42 }
    ] });
    assert.match(list, gold);
    assert.match(list, /class="prize-name"><bdi>Brook<\/bdi> .*VIP #11</);
    assert.equal(list.match(/prize-number/g).length, 2);
    assert.doesNotMatch(list, /VIP #18/);
    assert.match(read('astro/src/styles/abs.css'), /\.prize-name \{[^}]*color: var\(--gold\)/);
});

const offers = [{ plan: 'month', price: '$2' }, { plan: 'forever', price: '$6', first: 10, left: 4, later: '$8' },
    { plan: 'friends', price: '$16', each: '$4' }];
const openShop = { offers, number: 22 }, closedShop = { closed: true, offers: [] };
async function shop(path, { first = openShop, checkout = closedShop, user = { username: 'River' }, tab = storage(), local = storage() } = {}) {
    const nodes = new Map(), calls = [], events = [], destinations = [];
    const node = () => ({
        dataset: {}, classList: { toggle() {} }, setAttribute() {}, append() {}, replaceChildren() {},
        querySelectorAll: () => [], querySelector: () => ({ replaceChildren() {} })
    });
    let buy, ready, join;
    const root = node();
    const localized = path.startsWith('/ja/');
    if (localized) root.dataset.words = JSON.stringify(words);
    const get = root.querySelector = key => {
        if (key === '[data-checkout]') return buy;
        if (key === '[data-offers] input:checked') return null;
        if (!nodes.has(key)) nodes.set(key, node());
        return nodes.get(key);
    };
    get('[data-offers]').replaceChildren = (_, button) => { buy = button; };
    const location = new URL(path, 'https://example.test');
    location.replace = location.assign = url => destinations.push(url);
    const ctx = {
        location, sessionStorage: tab, localStorage: local, URLSearchParams, history: { replaceState() {} },
        document: { querySelector: () => root, createElement: node, documentElement: { lang: localized ? 'ja' : 'en' } },
        visitor: { then(fn) { ready = fn(user); } }, addEventListener() {}, playerName: name => name, joinedHere: async () => ({ username: 'River' }),
        loadJoin: async () => ({ joinHere: options => { join = options; } }),
        dayNumber: () => 21, COUNTED: new Set(), measure: name => events.push(name),
        async authApi(action) {
            calls.push(action);
            return { ok: true, body: { data: action.includes('plan=') ? checkout : first } };
        }
    };
    const src = ['lib/ja-key.mjs', 'lib/vip-tap.mjs', 'scripts/vip-price.js', 'scripts/vip.js'].map(code).join('\n');
    runInNewContext(src.replace("import('./ja-join.js')", 'loadJoin()'), ctx);
    await ready;
    return { calls, events, destinations, tab, buy: () => buy, join: () => join, get, note: () => get('[data-note]').textContent };
}

for (const path of ['/vip', '/ja/vip']) test(path + ' has no price or payment button while closed, including a change at the tap', async () => {
    for (const first of [closedShop, openShop]) {
        const page = await shop(path, { first });
        if (first === openShop) {
            assert.ok(page.buy().textContent.includes('$6'));
            await page.buy().onclick();
            assert.deepEqual(page.calls, ['vip&', 'vip&plan=forever&first=1']);
        } else assert.deepEqual(page.calls, ['vip&']);
        assert.equal(page.buy(), undefined);
        assert.equal(page.get('[data-buy]').hidden, true);
        assert.match(page.note(), path === '/vip' ? /VIP opens again at / : /日本時間の午前9時/);
        assert.deepEqual(page.destinations, []);
    }
});

test('the server refuses both quotes and purchases before database lookups, but still checks receipts', async t => {
    const { handleVip } = require('../lib/vip-api');
    const vip = require('../lib/vip');
    t.mock.method(vip, 'salesCount', assert.fail);
    t.mock.method(vip, 'receipt', async () => ({ number: 22, owner: 'player' }));
    t.mock.method(require('../lib/models/User'), 'findById', assert.fail);
    const ask = query => handleVip({ method: 'GET', query, abs_closed: true }, {
        setHeader() {}, status() { return this; }, json: body => body.data
    }, { id: 'player' }, {});
    for (const query of [{}, { plan: 'forever', first: '1' }]) assert.deepEqual(await ask(query), closedShop);
    assert.deepEqual(await ask({ paid: 'fixture' }), { number: 22, mine: true });
});

test('the Japanese tap signs up in place and hands off once, then the early redirect and receipt recover an unlimited round', async () => {
    const local = storage(), tab = storage();
    tab.setItem('abs:answer-round', JSON.stringify({ unlimited: true }));
    const page = await shop('/ja/vip?back=answers', { local, tab, user: null, checkout: { link: '#mock-payment' } });
    assert.equal(page.buy().textContent, words['Get VIP for {price}'].replace('{price}', '$6'));
    await page.buy().onclick();
    assert.equal(page.join().hint, words['Make an account to get VIP. It stays on your account.']);
    assert.deepEqual(page.destinations, []);
    await page.join().joined();
    assert.deepEqual(page.calls, ['vip&', 'vip&plan=forever&first=1']);
    assert.deepEqual(page.events, ['vip_open', 'ja_vip_open', 'vip_tap_forever', 'vip_join_forever', 'vip_handoff_forever']);
    assert.deepEqual(page.destinations, ['#mock-payment']);
    const early = read('astro/src/vip/page.astro').match(/<script is:inline slot="head">([\s\S]*?)<\/script>/)[1];
    const redirect = (search, sessionStorage = tab) => {
        const paths = [];
        runInNewContext(early, { sessionStorage, localStorage: local, URLSearchParams, document: { documentElement: { style: {} } },
            location: { search, replace: path => paths.push(path) } });
        return paths;
    };
    assert.deepEqual(redirect('?plan=month'), []);
    assert.deepEqual(redirect('?paid=fixture'), ['/ja/vip?paid=fixture']);
    const english = storage();
    english.setItem('abs:vip-language', 'en');
    assert.deepEqual(redirect('?paid=fixture', english), []);
    const receipt = await shop('/ja/vip?paid=fixture', { tab, local, first: { number: 22, mine: true } });
    assert.deepEqual(receipt.events, ['vip_open']);
    assert.equal(receipt.get('[data-result]').textContent, words['You’re VIP #{n}.'].replace('{n}', 22));
    assert.deepEqual(receipt.destinations, ['/ja/rare-spawn/unlimited#answers']);
});

test('the approved word file, exact counters, static switch and deferred Japanese game links', () => {
    const original = '.tmp/ja-vip-words.json';
    if (fs.existsSync(original)) assert.deepEqual(words, JSON.parse(read(original)));
    const sources = ['components/RareSpawn.astro', 'vip/local.astro', 'scripts/ja-round.js', 'scripts/vip.js', 'scripts/vip-price.js']
        .map(file => read('astro/src/' + file)).join('\n');
    for (const [key, value] of Object.entries(words)) {
        assert.ok(sources.includes(key), key);
        assert.ok(value.trim(), key);
    }
    for (const event of ['ja_ans_seen', 'ja_ans_free', 'ja_ans_lock', 'ja_vip_tap', 'ja_vip_open']) {
        assert.equal(countedAs(event), event);
        assert.equal(usual(event), false);
    }
    const page = read('astro/src/vip/local.astro');
    assert.match(page, /noindex google=\{false\}/);
    assert.match(page, /JapaneseHeader slot="game-header"/);
    assert.doesNotMatch(page, /data-(review-example|gift|parent)/);
    assert.match(read('astro.config.mjs'), /PUBLIC_ABS_VIP !== 'on'\) return;[\s\S]+vip\/local.astro/);
    for (const file of ['review-panel', 'extra-rounds']) assert.match(code('scripts/' + file + '.js'), /\/ja\/vip\?back=/);
});
