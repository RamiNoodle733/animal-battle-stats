'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { registerHooks } = require('node:module');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { roundFor, TRIES } = require('../astro/src/lib/take-it.mjs');
const { dealExtra, EXTRAS, fight, NEVER_OURS, secretOn, validFirst } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf } = require('../lib/extreme-replay.mjs');
const { verify } = require('../lib/extreme-rounds');
const { utcDay, DAY } = require('../lib/game-day.mjs');
const { makeRow } = require('../lib/extreme-record.mjs');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const starters = require('../data/first-fights.json');
const User = require('../lib/models/User');
const Round = require('../lib/models/ExtremeRound');
const Month = require('../lib/models/HeldMonth');
const Notice = require('../lib/models/Notice');
const root = path.join(__dirname, '..');
const live = { skip: !(HELD && TAKE) };

// Every animal that can hold a name, with each fight it wins with 15 HP or less.
let known;
function everyone(t) {
    return known ||= (async () => {
        const hook = registerHooks({ load(url, ctx, next) {
            if (url.endsWith('.json')) ctx.importAttributes = { type: 'json' };
            return next(url, ctx);
        } });
        t.after(() => hook.deregister());
        const { GET } = await import('../astro/src/pages/data/animals-lite.json.js');
        const roster = await GET().json();
        const models = fightersOf(roster);
        const holders = roster.filter(({ s }) => !NEVER_OURS.includes(s)).flatMap(({ s }) => {
            const wins = ['land', 'water'].flatMap(arena => !models[arena].has(s) ? [] : pools[arena].flatMap(foe => {
                if (foe === s || !models[arena].has(foe)) return [];
                const { end, hp } = fight(engine, models[arena].get(s), models[arena].get(foe), arena);
                return end === 'win' && hp <= 15 ? [{ key: arena + ':' + foe, foe, hp }] : [];
            }));
            return wins.length ? [{ slug: s, wins, least: Math.min(...wins.map(win => win.hp)) }] : [];
        });
        return { models, holders };
    })();
}
const targets = ({ least }) => [...new Set([15, least])];

// Counted over all 100,000 rounds there are, so this is the chance itself and not a thousand rolls of it.
test('for every animal a round is missing in fewer than 1 of 1,000 tries', live, async t => {
    const { holders } = await everyone(t);
    assert.ok(holders.length > 200);
    const deals = Array.from({ length: EXTRAS }, (_, day) => dealExtra(day, pools).map(foe => foe.arena + ':' + foe.slug));
    for (const animal of holders) for (const most of targets(animal)) {
        const close = new Set(animal.wins.filter(win => win.hp <= most).map(win => win.key));
        const starter = 'land:' + starters.find(foe => foe !== animal.slug && !close.has('land:' + foe));
        let later = 0, any = 0;
        for (const deal of deals) {
            let fits = 0;
            for (const foe of deal) if (close.has(foe)) fits++;
            if (fits === 1) any++;
            if (close.has(deal[Math.max(0, deal.indexOf(starter))])) fits--;
            if (fits === 1) later++;
        }
        const missing = (1 - later / EXTRAS) ** TRIES * (1 - any / EXTRAS) ** TRIES;
        assert.ok(missing < .001, animal.slug + ' with ' + most + ' HP: ' + missing);
    }
});

test('exactly one fight fits, never a secret one, and the server takes the round', live, async t => {
    const { models, holders } = await everyone(t);
    let none = 0, opening = 0, rounds = 0;
    for (const today of [10, 15, 16, 40]) {
        const secret = secretOn(today, pools);
        for (const animal of holders) for (const most of targets(animal)) {
            const { slug } = animal;
            const close = new Set(animal.wins.filter(win => win.hp <= most).map(win => win.key));
            const found = roundFor({ engine, models, pools, slug, most, today });
            // Its only opponents fight today or tomorrow, so nobody may point at them.
            if ([...close].every(key => secret.has(key.split(':')[1]))) {
                assert.equal(found, null, slug);
                none++;
                continue;
            }
            assert.ok(found, slug + ' with ' + most + ' HP on day ' + today);
            rounds++;
            const { seed, first, at, foe } = found;
            assert.ok(Number.isInteger(seed) && seed >= 0 && seed < EXTRAS);
            const deal = dealExtra(seed, pools, first);
            assert.deepEqual(deal.flatMap((one, i) => close.has(one.arena + ':' + one.slug) ? [i] : []), [at], slug);
            assert.equal(deal[at].slug, foe);
            assert.equal(secret.has(foe), false);
            if (first) {
                assert.ok(at > 0 && validFirst(today, pools, first) && first !== slug);
            } else opening++;
            // A round counts from four animals on, so the others send somebody too.
            const p = Array(7).fill(null);
            p[at] = slug;
            deal.forEach((one, i) => { p[i] ??= [...models[one.arena].keys()].find(pick => pick !== one.slug && !p.includes(pick)); });
            const { rows, refused } = verify([{ d: today, r: seed, p, animal: first }], [], models, today);
            assert.equal(refused.size, 0, slug);
            const [row] = rows.values();
            assert.ok(row.h[at] <= most && row.g[at] === 'e', slug);
        }
    }
    assert.ok(none > 0 && opening > 0 && rounds > 1500);
    assert.equal(roundFor({ engine, models, pools, slug: 'nobody', most: 15, today: 10 }), null);
    // No luck at all: no round, and so no promise.
    assert.equal(roundFor({ engine, models, pools, slug: 'canary', most: 1, today: 10, next: () => 0 }), null);
});

const start = Date.UTC(2027, 0, 1);
const [a, b, c] = [1, 2, 3].map(n => String(n).padStart(24, '0'));
const names = [{ _id: a, username: 'noodle' }, { _id: b, username: 'rhino_szn' }, { _id: c, username: 'third_one' }];

test('a loss shows only to its own account: the newest one that somebody else still holds', live, async t => {
    const now = start + 9 * DAY;
    t.mock.method(Date, 'now', () => now);
    const users = [...names];
    t.mock.method(User, 'find', filter => ({ select: () => ({ lean: () => users.filter(user => filter._id.$in.includes(user._id)) }) }));
    const row = (u, slug, hp, r) => {
        const p = [slug, 'leopard', 'orca', 'jaguar', 'black-bear', 'walrus', 'emu'];
        const results = p.map((_, i) => i ? { grade: 'loss', hp: 3, points: 0 } : { grade: 'extreme', hp, points: 100 - hp });
        return { u, at: new Date(now - 1000 + r), ...makeRow(utcDay(now), r, p, p.map(() => ({ slug: 'polar-bear' })), results, 0) };
    };
    const rows = [row(b, 'ostrich', 3, 1), row(a, 'lion', 2, 2), row(c, 'gorilla', 4, 3), row(b, 'elk', 5, 4)];
    const doc = { _id: '2027-01', version: 1, holders: {} };
    t.mock.method(Month, 'findById', () => ({ lean: async () => structuredClone(doc) }));
    t.mock.method(Round, 'find', () => ({ lean: () => ({ cursor: () => rows }) }));
    t.mock.method(Month, 'updateOne', async (_, update) => { doc.holders = update.$set.holders; return { matchedCount: 1 }; });
    let notices = [];
    t.mock.method(Notice, 'find', filter => {
        assert.equal(filter.kind, 'held');
        const mine = notices.filter(one => one.to === filter.to && one.createdAt >= filter.createdAt.$gte).sort((x, y) => y.createdAt - x.createdAt);
        return { sort: () => ({ limit: () => ({ lean: async () => mine }) }) };
    });
    const { view, current } = require('../lib/held');
    await current(true);
    const lost = async id => (await view(id, { lost: '1' }))?.lost;
    const loss = (to, from, animals, ago) => ({ to, from, slug: animals[0], animals, createdAt: new Date(now - ago) });

    assert.equal(await view(null, { lost: '1' }), null);
    assert.equal(await lost(a), null);
    notices = [loss(a, b, ['ostrich'], DAY), loss(c, a, ['lion'], DAY)];
    assert.deepEqual(await lost(a), { slug: 'ostrich', from: 'rhino_szn', took: true });
    assert.deepEqual(await lost(c), { slug: 'lion', from: 'noodle', took: true });
    assert.equal(await lost(b), null, 'never another account\'s loss');
    // Taken back already, then the one before it. Whoever holds it now didn't have to be the one who took it.
    notices = [loss(a, b, ['lion'], 1000), loss(a, b, ['gorilla'], DAY), loss(a, b, ['ostrich'], 2 * DAY)];
    assert.deepEqual(await lost(a), { slug: 'gorilla', from: 'third_one', took: false });
    // Several on one day: the last one of them, and only the first one's taker is known.
    notices = [loss(a, b, ['ostrich', 'elk'], DAY)];
    assert.deepEqual(await lost(a), { slug: 'elk', from: 'rhino_szn', took: false });
    notices = [loss(a, b, ['ostrich'], 8 * DAY)];
    assert.equal(await lost(a), null, 'only the last seven days');
    notices = [loss(a, b, ['ostrich'], DAY)];
    const answer = JSON.stringify(await view(a, { lost: '1' }));
    for (const secret of [a, b, c, 'createdAt', 'polar-bear']) assert.equal(answer.includes(secret), false, secret);
    assert.deepEqual((await view(b, { animal: 'ostrich' })).holder.you, true);
    assert.equal('you' in (await view(a, { animal: 'ostrich' })).holder, false);
    users[1] = { ...names[1], isBlocked: true };
    assert.equal(await lost(a), null, 'a hidden holder is not named');
    users[1] = names[1];
    Date.now.mock.mockImplementation(() => start + 32 * DAY);
    notices = [{ ...loss(a, b, ['ostrich'], 0), createdAt: new Date(start + 30 * DAY) }];
    assert.equal(await lost(a), null, 'a new month starts fresh');
});

test('switched off, the server, the bell and the page are what they were', () => {
    execFileSync(process.execPath, ['--no-warnings', '-e', `
        const { registerHooks } = require('node:module');
        const assert = require('node:assert/strict');
        registerHooks({ load(url, ctx, next) {
            const result = next(url, ctx);
            if (url.endsWith('/held.mjs')) result.source = String(result.source).replace('TAKE = true', 'TAKE = false');
            return result;
        } });
        const { HELD, TAKE } = require('./astro/src/lib/held.mjs');
        assert.equal(TAKE, false);
        const { current, view } = require('./lib/held');
        const news = require('./lib/news');
        const Notice = require('./lib/models/Notice');
        const Month = require('./lib/models/HeldMonth');
        const Round = require('./lib/models/ExtremeRound');
        const User = require('./lib/models/User');
        const row = { kind: 'held', to: 'a', from: 'b', slug: 'ostrich', hp: 2, count: 1, animals: ['ostrich'], createdAt: new Date() };
        let asked = 0;
        Notice.find = () => { asked++; return { sort: () => ({ limit: () => ({ lean: async () => [row] }) }) }; };
        Notice.updateMany = async () => {};
        User.find = () => ({ select: () => ({ lean: async () => [] }) });
        User.updateOne = async () => {};
        Month.findById = () => ({ lean: async () => ({ _id: new Date().toISOString().slice(0, 7), version: 1, holders: {} }) });
        Round.find = () => ({ lean: () => ({ cursor: () => [] }) });
        require('./lib/week-winner').medals = async () => () => ({});
        (async () => {
            const list = await view('a', {});
            assert.deepEqual(await view('a', { lost: '1' }), list);
            assert.equal(asked, 0);
            const line = (await news.openNews({ _id: 'a', createdAt: new Date() })).find(one => one.kind === 'held');
            assert.equal(line.href, HELD ? '/stats/ostrich' : undefined);
        })().catch(error => { console.error(error); process.exit(1); });
    `], { cwd: root, stdio: 'pipe' });
    const page = fs.readFileSync(path.join(root, 'astro/src/scripts/extreme-diff.js'), 'utf8');
    assert.match(page, /const take = TAKE && /);
    assert.match(page, /if \(TAKE\) finish\.recentLoss/);
    assert.doesNotMatch(page, /from '\.\/take-it\.js'/, 'it only loads when somebody needs it');
    assert.match(fs.readFileSync(path.join(root, 'astro/src/pages/stats/[slug].astro'), 'utf8'), /TAKE \? '\/extreme-diff#take-' \+ animal\.slug : '\/extreme-diff'/);
});

const source = name => fs.readFileSync(path.join(root, 'astro/src/scripts', name), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const { say } = require('../astro/src/lib/tongue.mjs');
const node = () => ({ dataset: {}, kids: [], append(...kids) { this.kids.push(...kids); }, before(kid) { this.above = kid; }, replaceChildren(...kids) { this.kids = kids; }, remove() {} });
const text = one => typeof one === 'string' ? one : (one.textContent || '') + (one.kids || []).map(text).join('');
const wording = require('node:vm').runInNewContext(source('held.js').replaceAll('import.meta.env.PUBLIC_ABS_VIP', "'on'") + '\n({ takeFrom, aimWords })',
    { say, document: { createElement: node } });

// The words on the start screen, the verdict and the finish, with a page made of plain objects.
test('a promise stands only where the round can keep it, and PANIC! never takes a name', live, async t => {
    const { models } = await everyone(t);
    const parts = {};
    const classes = new Set();
    const animals = new Map([...pools.land.concat(pools.water).map(s => [s, { n: s }]), ['ostrich', { n: 'Ostrich' }]]);
    const counted = [];
    let answer;
    const { earned } = require('../astro/src/lib/kept-fights.mjs');
    const window = { ABS_USER: { username: 'noodle' } }, location = { hash: '#take-ostrich.f' };
    const take = require('node:vm').runInNewContext(source('take-it.js') + '\nmakeTake', { ...wording, window, location, document: { createElement: node }, AbortController, setTimeout, clearTimeout,
        say, held: async () => answer, countHeld: name => counted.push(name), roundFor, earned, NEVER_OURS, firstExtra() {}, Date
    })({ today: 10, engine, models, pools, animals, extras: { blocked: () => false }, root: { dataset: {}, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
        querySelector: name => ['[data-take]', '[data-take-chip]'].includes(name) ? null : parts[name] ||= node() } });
    const shown = (found, done = true) => {
        delete parts['[data-play]'];
        take.intro(found, done);
        return [parts['[data-play]'].above ? text(parts['[data-play]'].above) : '', parts['[data-play-text]'].textContent];
    };

    answer = { month: '2027-01', holder: null };
    let found = await take.find('ostrich');
    assert.equal(found.most, 15);
    assert.deepEqual(shown(found), ["One of these 7 is the Ostrich's fight. Find it and win with 15 HP or less, and it carries your name.", 'Find its fight']);
    window.ABS_USER = null;
    assert.match(shown(found)[0], /and it can carry your name\.$/);
    answer = { month: '2027-01', holder: { username: 'noodle', hp: 3, you: true } };
    assert.equal(counted.filter(name => name === 'take_dare_open').length, 1, 'a friend sent them, once per page');
    const mine = await take.find('ostrich');
    assert.deepEqual(shown(mine), ['You already hold the Ostrich.', 'Play 7 more fights']);
    assert.equal(shown(mine, false)[1], 'Play today’s 7');
    window.ABS_USER = { username: 'noodle' };
    answer = { month: '2027-01', holder: { username: 'rhino_szn', hp: 15 } };
    const taken = await take.find('ostrich');
    assert.deepEqual(shown(taken), ['Take the Ostrich from rhino_szn. One of these 7 is its fight. Find it, win with 15 HP or less, and it carries your name.', 'Find its fight']);
    window.ABS_USER = null;
    assert.match(shown(taken)[0], /^Take the Ostrich from rhino_szn\. .+ and it can carry your name\.$/);
    answer = { month: '2027-01', holder: { username: 'third_one', hp: 15 } };
    assert.equal((await take.renew(taken)).from, 'third_one', 'the same number, another holder');
    answer = null;
    const offline = await take.find('ostrich');
    assert.equal(offline.offline, true);
    assert.deepEqual(shown(offline), ['', 'Play 7 more fights']);
    assert.equal(classes.has('taking'), false);
    answer = { month: '2027-01', holder: null };
    assert.equal((await take.find('warthog')).open, undefined);

    const play = (slug, z = 0) => {
        const own = { ...found };
        const picks = Array(found.at).fill(null).concat(slug);
        const game = { take: own, picks, z, results: picks.map((pick, i) => i === found.at && pick === 'ostrich' ? { end: 'win', hp: 1 } : { end: 'loss', hp: 40 }) };
        const line = node();
        take.verdict(game, line);
        return { game, said: text(line) };
    };
    assert.deepEqual([play('ostrich').said, play('ostrich').game.take.open], ['', false]);
    for (const { said, game } of [play('leopard'), play(null), play('ostrich', 1 << found.at)]) {
        assert.equal(said, " · That was the Ostrich's fight.");
        assert.equal(game.take.open, true);
    }
    const early = { take: { ...found }, picks: [null], results: [{ end: 'none' }] };
    early.take.at = 3;
    const quiet = node();
    take.verdict(early, quiet);
    assert.equal(text(quiet), '', 'nothing gives it away before');

    const { game } = play('leopard');
    let drawn = 0;
    take.over(game, () => { drawn++; });
    assert.equal(text(parts['[data-kind]']), `Its fight was number ${found.at + 1}, the ${found.foe}.`);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(drawn, 1);
    assert.equal(game.again.open, true);
    assert.equal(await parts['[data-limit]'].wanted, game.again, 'the limit under the score names the animal');
    const won = play('ostrich').game;
    take.over(won, () => { drawn++; });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([drawn, won.again], [1, undefined]);

    // Left open, the number may be somebody else's by now.
    assert.equal(take.old(found), false);
    found.asked -= 61000;
    assert.equal(take.old(found), true);
    assert.equal(await take.renew(found), found);
    answer = mine && { month: '2027-01', holder: { username: 'x', hp: 3, you: true } };
    assert.equal((await take.renew(found)).mine, true);
    assert.ok(['take_open', 'take_found', 'take_missed'].every(name => counted.includes(name)));
});

// Without a round left the limit names the animal, and whoever has one again starts right there.
test('the round promised at the limit starts by itself, once, for the same animal at the same number', live, async t => {
    const { models } = await everyone(t);
    const store = new Map(), parts = {}, began = [], stopped = [];
    const state = { holder: { username: 'rhino_szn', hp: 15 }, blocked: true, now: 1e12, dialog: null };
    const animals = new Map([...pools.land.concat(pools.water).map(s => [s, { n: s }]), ['ostrich', { n: 'Ostrich' }]]);
    // Every visit loads the page anew. Only the tab's storage stays.
    const visit = () => {
        const document = Object.assign(new EventTarget(), { createElement: node, querySelector: () => state.dialog });
        const root = { dataset: { phase: 'intro' }, classList: { toggle() {} },
            querySelector: name => ['[data-take]', '[data-take-chip]'].includes(name) ? null : parts[name] ||= node() };
        const page = { today: 10, engine, models, pools, animals, root, newDay: () => false, finishedOn: () => false, toTop() {},
            extras: { blocked: () => state.blocked }, open(game) { page.game = game; }, startRound() { root.dataset.phase = 'pick'; },
            begin(seed) { began.push(seed); page.game = { seed }; },
            blockedRound(seed) { stopped.push(seed); root.dataset.phase = 'limit'; parts['[data-limit-title]'] = Object.assign(node(), { kids: ['Don’t stop now.'] }); } };
        const take = require('node:vm').runInNewContext(source('take-it.js') + '\nmakeTake', { ...wording, window: { ABS_USER: null }, document,
            location: { hash: '', pathname: '/extreme-diff', search: '' }, history: { replaceState() {} }, AbortController, setTimeout, clearTimeout, say, sfx: { go() {} },
            held: async () => ({ month: '2027-01', holder: state.holder }), countHeld() {}, roundFor, NEVER_OURS, firstExtra() {}, Date: { now: () => state.now },
            sessionStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) }
        })(page);
        return { take, page, document };
    };
    const arrive = async (slug = 'ostrich') => {
        const here = visit();
        here.take.show(await here.take.find(slug));
        return here;
    };
    const stop = async () => {
        state.blocked = true;
        const { take, page } = await arrive();
        assert.equal(page.root.dataset.phase, 'intro', 'the start screen comes first, with no round left as well');
        await take.go(page.game.take);
        state.blocked = false;
    };
    await stop();
    assert.equal(text(parts['[data-limit-title]']), 'Take the Ostrich from rhino_szn.');
    assert.equal(parts['[data-limit]'].wanted.slug, 'ostrich');
    assert.deepEqual([stopped.length, began.length], [1, 0]);

    state.now += 10 * 60000; // making the account
    assert.equal((await arrive()).page.root.dataset.phase, 'pick');
    assert.equal(began.length, 1);
    assert.equal((await arrive()).page.root.dataset.phase, 'intro', 'only once');

    for (const change of [() => { state.holder = { username: 'quick_one', hp: 9 }; }, () => { state.now += 31 * 60000; }]) {
        state.holder = { username: 'rhino_szn', hp: 15 };
        await stop();
        change();
        assert.equal((await arrive()).page.root.dataset.phase, 'intro', 'another number, or long ago: the start screen');
    }
    state.holder = null;
    await stop();
    assert.equal(text(parts['[data-limit-title]']), 'Nobody holds the Ostrich yet.');
    assert.equal((await arrive('leopard')).page.root.dataset.phase, 'intro', 'another animal');

    // A new account may still have to choose its name. The clock waits for that.
    await stop();
    state.dialog = {};
    const { page, document } = await arrive();
    assert.equal(page.root.dataset.phase, 'intro');
    document.dispatchEvent(new Event('abs:ready'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.root.dataset.phase, 'pick');
});
