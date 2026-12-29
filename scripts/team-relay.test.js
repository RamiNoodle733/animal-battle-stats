'use strict';

// After npm run build: node --test scripts/team-relay.test.js
// Two separate guest contexts. All shares and clipboard writes are intercepted.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { toModel } = require('../astro/src/scripts/fighter.js');
const model = require('../js/battle-engine');
const roster = require('../dist/data/animals-lite.json');
const { LEFT } = require('./page-errors');

const proof = process.env.ABS_RELAY_PROOF;
const shot = (p, name) => proof && p.screenshot({ path: path.join(proof, name + '.jpg'), quality: 93 });
const split = p => p.locator('.count b').evaluateAll(nodes => nodes.map(n => n.textContent).join(''));
const pick = p => p.locator('.versus button');
const fights = p => p.locator('a[href^="/compare"]').evaluateAll(links => links.map(a => [a.getAttribute('href'), a.target, a.rel]));

async function fits(p, selector) {
    assert.ok(await p.locator(selector).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 && r.width >= 44 &&
            document.documentElement.scrollWidth <= innerWidth && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), selector);
}

async function blind(p, player, expected) {
    await p.waitForSelector('#duel');
    assert.equal(await split(p), expected);
    assert.equal(await p.textContent('#picker'), 'Player ' + player + ' · Final pick');
    assert.doesNotMatch(await p.innerText('body'), /%|won|loss|miss|correct|\/[134]|score/i);
    assert.equal(await p.locator('#send-turn:visible,#send-result:visible,.controls:visible,#recap:visible').count(), 0);
    assert.equal(await p.textContent('#fact'), '');
    assert.deepEqual(await fights(p), []);
    await fits(p, '.versus button:first-child');
    await fits(p, '.versus button:nth-child(2)');
}

async function link(p, button, mode, expected) {
    await p.evaluate(mode => {
        window.mode = mode;
        window.sent = null;
        window.copied = null;
    }, mode);
    await fits(p, button);
    await p.tap(button);
    const { sent, copied } = await p.evaluate(() => ({ sent: window.sent, copied: window.copied }));
    if (mode === 'manual') {
        assert.equal(await p.inputValue('#copy-link'), expected);
        assert.ok(await p.locator('#copy-link').evaluate(el => el.selectionEnd - el.selectionStart === el.value.length));
    } else assert.ok(await p.isHidden('#copy-link'));
    if (mode === 'cancel') assert.equal(await p.textContent('#message'), '');
    if (mode === 'native') {
        assert.match(sent.title, expected.includes('/nine-wolves') ? /Nine Wolves/ : /Pass the phone/);
        assert.doesNotMatch(sent.title + sent.text, /%|tuna|geese|gorilla|grizzly|321|\/4/i);
    }
    assert.equal(sent?.url ?? null, mode === 'native' ? expected : null);
    assert.equal(copied, mode === 'copy' ? expected : null);
    return sent?.url || copied;
}

test('A locked turn crosses phones blind and the chosen side returns a recomputed recap', async t => {
    const server = http.createServer(pagesOnly);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const origin = process.env.ABS_TEAM_ORIGIN || 'http://127.0.0.1:' + server.address().port;
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const url = origin + '/pass-the-phone';
    const wolves = origin + '/nine-wolves';
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const errors = [];
    async function guest(width, height, entry) {
        const p = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000, reducedMotion: 'reduce' });
        p.setDefaultTimeout(4000);
        p.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
        await p.context().route('**/*', r => {
            if (r.request().isNavigationRequest() && [url, wolves].includes(r.request().url().split('#')[0])) return r.continue();
            errors.push(r.request().url().slice(0, 90));
            return r.abort();
        });
        await p.addInitScript(() => {
            window.copied = null;
            Object.defineProperty(navigator, 'share', { value: async data => {
                if (window.mode === 'native') window.sent = data;
                else if (window.mode === 'pending') await new Promise((resolve, reject) => { window.rejectShare = reject; });
                else throw new DOMException('Share mock', window.mode === 'cancel' ? 'AbortError' : 'NotAllowedError');
            } });
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => {
                if (window.mode === 'manual') throw new Error('Denied');
                window.copied = value;
            } } });
        });
        await p.goto(entry);
        await p.evaluate(() => document.fonts.ready);
        return p;
    }

    const a = await guest(320, 568, url);
    assert.deepEqual(await fights(a), []);
    for (const i of [0, 0, 1]) await a.locator('[data-step="1"]').nth(i).tap();
    await a.tap('#play');
    assert.equal(await a.textContent('#status'), 'Player 1 won 3 of 3');
    assert.deepEqual(await fights(a), []);
    await fits(a, '#pass');
    await shot(a, 'send-turn-320');
    const turn = await link(a, '#send-turn', 'copy', url + '#v1-t1-321');
    await link(a, '#send-turn', 'manual', turn);
    await link(a, '#send-turn', 'cancel');
    await link(a, '#share', 'native', url);
    assert.equal(await a.textContent('#status'), 'Player 1 won 3 of 3');

    const b = await guest(390, 844, turn);
    await blind(b, 2, '321');
    await b.reload();
    await blind(b, 2, '321');
    await shot(b, 'blind-390');
    // The second tap now lands on a result tile. It must not open a tab.
    const fish = await pick(b).nth(1).boundingBox();
    for (let n = 0; n < 2; n++) await b.touchscreen.tap(fish.x + fish.width / 2, fish.y + fish.height / 2);
    await pick(b).first().dispatchEvent('click');
    assert.equal(await b.textContent('#title'), '4/4');
    assert.equal(b.url(), url);
    await shot(b, 'send-result-390');
    assert.equal(b.context().pages().length, 1);
    const recap = await link(b, '#send-result', 'native', url + '#v1-r1-321-b');
    await link(b, '#send-result', 'manual', recap);
    await link(b, '#send-result', 'cancel');
    await link(b, '#share', 'copy', url);

    // The sender may still have the original page open. Only the fragment changes.
    await a.goto(recap);
    await a.waitForSelector('#recap');
    await a.reload();
    assert.equal(await a.textContent('#title'), '4/4');
    assert.equal(await a.textContent('#status'), 'Player 1 · Six Orcas · 3/3');
    assert.equal(await a.textContent('#pick-score'), 'Player 2 · Final pick · 1/1');
    assert.deepEqual(await a.locator('.outcome span').allTextContents(), ['3 orcas', '2 orcas', '1 orca']);
    await shot(a, 'returned-320');
    await a.tap('#play');
    assert.equal(a.url(), wolves);
    assert.deepEqual(await fights(a), []);
    assert.equal(await split(a), '111');
    assert.equal(await a.textContent('#title'), 'Nine Wolves');
    assert.equal(await a.textContent('#status'), '6 wolves left');
    assert.deepEqual(await a.locator('h3').allTextContents(), ['1 Black Bear', '1 Wild Boar', '1 Elk']);
    await shot(a, 'wolves-start');
    for (const add of await a.locator('[data-step="1"]').all()) {
        await add.tap();
        await add.tap();
    }
    await a.tap('#play');
    const swapped = await link(a, '#send-turn', 'native', wolves + '#v2-w-t2-333');
    await link(a, '#send-turn', 'manual', swapped);
    await link(a, '#share', 'copy', wolves);
    await b.goto(swapped);
    await blind(b, 1, '333');
    await b.reload();
    await blind(b, 1, '333');
    assert.deepEqual(await pick(b).allInnerTexts().then(names => names.map(s => s.trim().toLowerCase())), ['1 grizzly bear', '2 gorillas']);
    await shot(b, 'wolves-blind');
    await b.getByRole('button', { name: '2 Gorillas' }).tap();
    const miss = await link(b, '#send-result', 'copy', wolves + '#v2-w-r2-333-b');
    await link(b, '#send-result', 'cancel');
    const desktop = await guest(1366, 768, miss);
    assert.equal(await desktop.textContent('#title'), '2/4');
    assert.equal(await desktop.textContent('#status'), 'Player 2 · Nine Wolves · 2/3');
    assert.equal(await desktop.textContent('#call'), '2 Gorillas · Miss');
    await shot(desktop, 'returned-miss');
    await desktop.click('#play');
    assert.equal(desktop.url(), url);
    assert.equal(await desktop.textContent('#title'), 'Six Orcas');
    assert.equal(await desktop.textContent('#status'), '3 orcas left');
    await desktop.goto(url + '#v1-t2-222');
    await blind(desktop, 1, '222');
    await pick(desktop).first().click();
    assert.equal(await desktop.textContent('#title'), '2/4');
    assert.equal(await desktop.textContent('#call'), '6 Geese · Miss');
    await desktop.goto(turn);
    await blind(desktop, 2, '321');
    await desktop.evaluate(() => { window.mode = 'native'; });
    for (const key of ['Tab', 'Tab', 'Enter']) await desktop.keyboard.press(key);
    // Three fight links, replay, then Send result.
    for (let i = 0; i < 5; i++) await desktop.keyboard.press('Tab');
    await desktop.keyboard.press('Space');
    assert.equal(await desktop.evaluate(() => window.sent.url), recap);
    t.diagnostic('320 → 390 → 320 and reversed roles → desktop. Orcas 321 + tuna = 4/4, wolves 333 + gorillas = 2/4. Old v1 guest, keyboard and all share paths passed.');

    // A denied share from an earlier screen cannot surface a stale link.
    await desktop.evaluate(() => { window.mode = 'pending'; });
    await desktop.click('#send-result');
    // A pre-release wolf turn on the ocean path must still open in this tab.
    await desktop.goto(url + '#v2-w-t2-333');
    await blind(desktop, 1, '333');
    assert.equal(desktop.url(), swapped);
    await desktop.evaluate(() => window.rejectShare(new Error('Late dismissal')));
    assert.equal(await desktop.evaluate(() => window.copied), null);
    assert.ok(await desktop.isHidden('#copy-link'));
    await desktop.goto(url + '#v2-w-r2-333-b');
    await desktop.waitForSelector('#recap');
    assert.equal(desktop.url(), miss);
    assert.equal(await desktop.textContent('#title'), '2/4');
    assert.equal(await desktop.textContent('#call'), '2 Gorillas · Miss');
    await desktop.goto(wolves + '#v2-w-t1-321');
    await desktop.waitForSelector('.controls');
    assert.equal(desktop.url(), wolves);
    assert.equal(await desktop.textContent('#status'), '6 wolves left');
    for (const fragment of ['v2-t1-321', 'v1-t1-321-a', 'v1-t1-111', 'v1-t1-501', 'v1-t3-321',
        'v1-r1-321', 'v1-r1-321-c', 'v1-r1-321-b&score=4', 'v1-t1-%3321', 'v1-r1-321-b-extra',
        'v2-w-t1-321', 'v1-r2-324-b', 'v2-w-r2-324', 'v2-w-r1-801-b', 'v2-w-t1-324-a', 'v2-x-r1-324-a', '']) {
        await desktop.goto(recap);
        await desktop.waitForSelector('#recap');
        await desktop.goto(url + (fragment ? '#' + fragment : ''));
        await desktop.waitForSelector('.controls');
        assert.equal(await split(desktop), '111');
        assert.ok(await desktop.isDisabled('#play'));
        assert.equal(await desktop.textContent('#fact'), '');
        assert.deepEqual(await fights(desktop), []);
        assert.equal(desktop.url(), url);
    }
    await allMoves(t, a, b, url, wolves);
    for (const p of [a, b, desktop]) {
        assert.deepEqual(await p.context().cookies(), []);
        assert.equal(await p.evaluate(() => sessionStorage.length + localStorage.length), 0);
    }
    assert.deepEqual(errors, []);
    t.diagnostic('Replay, hash updates, reload, malformed links and stale share rejection passed. No extra requests, cookies or storage.');
});

// The recipient can already have either game open. Exercise every same-document
// transition using real controls and the links captured by the share mock.
async function allMoves(t, sender, guest, ocean, wolves) {
    const animal = slug => toModel(roster.find(a => a.s === slug));
    const battle = (a, b, n, m) => model.compareGroups(animal(a), animal(b), n, m, { arena: 'neutral' });
    const bear = battle('grizzly-bear', 'gorilla', 1, 2);
    const rounds = [
        { url: ocean, code: 'v1', title: 'Six Orcas', total: 6, team: 'orca', foes: ['sperm-whale', 'humpback-whale', 'fin-whale'],
            winner: 1, previous: 'v2-w-r', priorMove: '324-a' },
        { url: wolves, code: 'v2-w', title: 'Nine Wolves', total: 9, team: 'gray-wolf', foes: ['black-bear', 'wild-boar', 'elk'],
            winner: model.outcome(bear.probability) === 'left' ? 0 : 1, previous: 'v1-r', priorMove: '321-b' }
    ];
    const open = (p, hash) => p.evaluate(fragment => new Promise(resolve => {
        window.addEventListener('hashchange', () => resolve(), { once: true });
        location.hash = fragment;
    }), hash);
    const recap = p => p.locator('#title,#status,#pick-score,#call,#fact').allTextContents();
    const seen = new Set();
    for (const round of rounds) {
        const sweeps = [];
        for (let i = 1; i <= round.total - 2; i++) for (let j = 1; i + j < round.total; j++) {
            const counts = [i, j, round.total - i - j];
            // Independent wire format. Neutral and singleton counts are defaults.
            // Clip 04 has different odds, so only the wolf round has a fourth link.
            const paths = round.foes.map((foe, k) => '/compare?a=' + round.team + '&b=' + foe + (counts[k] > 1 ? '&na=' + counts[k] : ''));
            if (round.code === 'v2-w') paths.push('/compare?a=grizzly-bear&b=gorilla&nb=2');
            const expected = paths.map(href => [href, '_blank', 'noopener noreferrer']);
            const chances = counts.map((n, k) => battle(round.team, round.foes[k], n, 1));
            const wins = chances.filter(r => model.outcome(r.probability) === 'left').length;
            if (wins === 3) sweeps.push(counts.join(''));
            for (const first of [1, 2]) {
                await open(sender, round.previous + (3 - first) + '-' + round.priorMove);
                const locked = await sender.evaluate(values => {
                    window.mode = 'native';
                    document.querySelector('#play').click();
                    const add = document.querySelectorAll('[data-step="1"]');
                    values.forEach((n, index) => { for (let x = 1; x < n; x++) add[index].click(); });
                    document.querySelector('#play').click();
                    document.querySelector('#send-turn').click();
                    const odds = Array.from(document.querySelectorAll('.outcome span'), el => el.textContent.split(' · ')[1]);
                    return { link: window.sent.url, odds };
                }, counts);
                const suffix = first + '-' + counts.join('');
                assert.equal(locked.link, round.url + '#' + round.code + '-t' + suffix);
                assert.deepEqual(locked.odds, chances.map(r => model.percent(r.margin) + '%'));
                for (const side of [0, 1]) {
                    await open(guest, new URL(locked.link).hash);
                    assert.deepEqual(await fights(guest), []);
                    assert.doesNotMatch(await guest.innerText('body'), /%|won|loss|miss|correct|\/4|score/i);
                    const result = await guest.evaluate(i => {
                        window.mode = 'native';
                        const buttons = document.querySelectorAll('.versus button');
                        buttons[i].click();
                        buttons[1 - i].click();
                        document.querySelector('#send-result').click();
                        return window.sent.url;
                    }, side);
                    assert.equal(result, round.url + '#' + round.code + '-r' + suffix + '-' + 'ab'[side]);
                    seen.add(result);
                    await open(sender, new URL(result).hash);
                    const actual = await recap(sender);
                    const point = Number(side === round.winner);
                    assert.deepEqual(actual, await recap(guest));
                    assert.deepEqual(await fights(guest), expected);
                    assert.deepEqual(await fights(sender), expected);
                    assert.equal(actual[0], (wins + point) + '/4');
                    assert.equal(actual[1], 'Player ' + first + ' · ' + round.title + ' · ' + wins + '/3');
                    assert.equal(actual[2], 'Player ' + (3 - first) + ' · Final pick · ' + point + '/1');
                    if (round.code === 'v2-w') assert.ok(actual[4].includes(model.percent(bear.margin) + '%'));
                }
            }
        }
        assert.deepEqual(sweeps, [round.code === 'v1' ? '321' : '324']);
    }
    assert.equal(seen.size, 152);
    t.diagnostic('38 splits × two player orders × two picks. All 152 returned recaps matched the recipient and Compare.');
}
