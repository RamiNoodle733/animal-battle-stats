'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const grounds = require('../data/grounds.json');
const { placeOf, canPick } = require('../lib/grounds');
const { publicPerson, serializeCommunityItem } = require('../lib/community-serializer');
const { calculateLevelFromTotalXp, progressOf, grantProgress, getBpForLevelUp, totalXpForLevel, buildProgressionPayload } = require('../lib/xpSystem');

test('200 legacy saves retain earned progress and receive missing BP exactly once', () => {
    let last = 1;
    for (let i = 0; i < 200; ++i) {
        const lifetimeXp = i * 80;
        const curve = calculateLevelFromTotalXp(lifetimeXp);
        const level = Math.max(1, Math.min(100, curve.level + (i % 3 - 1) * 8));
        const save = { level, lifetimeXp, xp: level === curve.level ? curve.xp : 1 };
        const view = progressOf(save);
        assert.equal(view.level, Math.max(level, curve.level));
        assert.ok(view.level >= last);
        last = curve.level;
        assert.equal(view.xp, level > curve.level ? 1 : curve.xp);
        const paid = grantProgress(save, 10);
        assert.ok(paid.level >= view.level);
        const pay = (from, to) => Array.from({ length: to - from }, (_, j) => getBpForLevelUp(from + j + 1)).reduce((a, b) => a + b, 0);
        assert.equal(paid.totalBpEarned, pay(level, paid.level));
        assert.ok(paid.levelsGained.every(n => n > view.level));
        const again = grantProgress({ level: paid.level, xp: paid.xp, lifetimeXp: lifetimeXp + 10 }, 10);
        assert.equal(again.totalBpEarned, pay(paid.level, again.level));
        assert.equal(again.lifted, false);
    }
    assert.equal(progressOf({ level: 23, lifetimeXp: 1365 }).level, calculateLevelFromTotalXp(1365).level);
    assert.equal(progressOf({ level: 8, xp: 22, lifetimeXp: totalXpForLevel(8) }).xp, 22);
    assert.equal(buildProgressionPayload({ level: 100, lifetimeXp: 20000, prestigeAt: 30000 }).isPrestigeReady, true);
});

test('each level opens the right grounds, even before the first grant', () => {
    const credits = require('../data/ground-credits.json');
    assert.deepEqual(Object.keys(credits), grounds.map(({ slug }) => slug));
    for (const { artist, license, sourcePage } of Object.values(credits)) assert.ok(artist && license && sourcePage.startsWith('https://'));
    for (const { slug } of grounds) for (const size of [96, 800, 1600]) {
        assert.ok(existsSync(join(__dirname, '../images/grounds', slug + '-' + size + '.webp')));
    }
    for (let level = 1; level <= 100; level++) {
        const best = grounds.filter(g => g.level <= level).at(-1)?.slug || null;
        assert.equal(placeOf({ level }), best);
        for (const { slug, level: required } of grounds) {
            const user = { level: 1, lifetimeXp: totalXpForLevel(level), economy: { place: slug } };
            assert.equal(canPick(user, slug), level >= required);
            assert.equal(placeOf(user), level >= required ? slug : best);
        }
    }
    for (const broken of [null, {}, { level: Infinity }, { level: -1, lifetimeXp: NaN }, { level: {}, economy: null }]) assert.equal(placeOf(broken), null);
    for (const place of [true, ['ice'], '../ice', { slug: 'ice' }, null]) {
        assert.equal(placeOf({ level: 10, economy: { place } }), 'jungle');
    }
});

test('a public person exposes just the place slug and an anonymous one hides it', () => {
    const user = { username: 'TestPlayer', level: 1, lifetimeXp: totalXpForLevel(8), economy: { place: 'forest' }, battlePoints: 21 };
    const person = publicPerson(user);
    assert.equal(person.place, 'forest');
    const message = serializeCommunityItem({}, { person });
    assert.equal(message.place, 'forest');
    for (const row of [person, message]) for (const field of ['economy', 'pickedPlace', 'battlePoints', 'lifetimeXp', 'xp']) assert.ok(!(field in row));
    assert.equal(serializeCommunityItem({ isAnonymous: true }, { person }).place, null);
});

test('only a new crossing can reveal a place, including two in one grant', () => {
    const old = { level: 1, lifetimeXp: totalXpForLevel(4) };
    const paid = grantProgress(old, totalXpForLevel(8) - old.lifetimeXp);
    const opened = grant => grounds.filter(item => grant.levelsGained.includes(item.level)).map(item => item.slug);
    assert.deepEqual(opened(paid), ['desert', 'ice']);
    assert.deepEqual(opened(grantProgress({ ...paid, lifetimeXp: totalXpForLevel(8) }, 1)), []);
});

const { processPrestige, combinedProgress, levelBadge, LEVEL_FIELDS } = require('../lib/xpSystem');
const full = totalXpForLevel(100);
const payout = level => Array.from({ length: level - 1 }, (_, i) => getBpForLevelUp(i + 2)).reduce((sum, n) => sum + n, 0);

test('prestige pays each new climb, including every level already crossed', () => {
    assert.equal(processPrestige({ level: 99 }), null);
    for (const [extra, at, left] of [[0, 1, 0], [3973, 52, 38], [full + 3973, 100, 3973]]) {
        const save = { level: 100, lifetimeXp: full + extra, xp: extra };
        const next = processPrestige(save);
        assert.deepEqual(next, { level: at, xp: left, prestige: 1, prestigeFrom: full, bonus: 1000, levelCoins: payout(at) });
        const user = { ...save, ...next };
        assert.equal(buildProgressionPayload(user).isPrestigeReady, at === 100);
        assert.equal(grantProgress(user, 0).totalBpEarned, 0);
        assert.ok(grounds.every(g => canPick(user, g.slug)));
        assert.equal(placeOf(user), grounds.at(-1).slug);
        if (at === 100) assert.deepEqual(processPrestige(user), {
            level: 52, xp: 38, prestige: 2, prestigeFrom: full * 2, bonus: 1000, levelCoins: payout(52)
        });
        else {
            const grant = grantProgress(user, progressOf(user).xpToNext - left);
            assert.deepEqual([grant.level, grant.xp, grant.totalBpEarned], [at + 1, 0, getBpForLevelUp(at + 1)]);
        }
    }
});

test('a legacy badge starts once without another bonus, and an early cap keeps its XP', () => {
    for (const prestige of [0, 1, 5]) {
        const user = { level: 100, xp: 8, lifetimeXp: 9000, prestige, prestigeAt: 50000 };
        const next = processPrestige(user);
        assert.deepEqual(next, { level: 1, xp: 8, prestige: prestige || 1, prestigeFrom: 8992, bonus: prestige ? 0 : 1000, levelCoins: 0 });
        const grant = grantProgress({ ...user, ...next }, 17);
        assert.deepEqual([grant.level, grant.xp, grant.totalBpEarned], [2, 0, 5]);
    }
    const old = { level: 100, prestige: 1, xp: 3973, lifetimeXp: full + 3973 };
    assert.equal(processPrestige(old).levelCoins, payout(52));
    assert.equal(processPrestige({ ...old, ...processPrestige(old) }), null);
});

test('account copies, comments, leagues and shared cards show the profile climb', async t => {
    const user = { _id: 'abc', username: 'River', prestige: 1, prestigeFrom: full, lifetimeXp: full + 3973, level: 1, xp: 0, createdAt: Date.now() };
    const { level, prestige } = buildProgressionPayload(user);
    assert.deepEqual([level, prestige], [52, 1]);
    const check = row => assert.deepEqual([row.level, row.prestige], [level, prestige]);
    const person = publicPerson(user);
    check(person);
    check(serializeCommunityItem({}, { person }));
    assert.equal(serializeCommunityItem({ isAnonymous: true }, { person }).prestige, undefined);
    assert.deepEqual(levelBadge({ level: 9 }), { level: 9 });
    check(require('../lib/account-copy').tally({ user, rounds: [], deletedAt: Date.now() }));
    const User = require('../lib/models/User');
    const query = data => ({ select(fields) {
        for (const key of LEVEL_FIELDS.split(' ')) assert.ok(fields.split(' ').includes(key), key);
        return { lean: async () => data };
    } });
    t.mock.method(User, 'findOne', () => query(user));
    t.mock.method(User, 'find', () => query([user]));
    const db = require.resolve('../lib/mongodb');
    const prior = require.cache[db];
    require.cache[db] = { id: db, loaded: true, exports: { connectToDatabase: async () => {} } };
    t.after(() => { if (prior) require.cache[db] = prior; else delete require.cache[db]; });
    const card = require('../server/player-card');
    check(await card.findPlayer(user.username));
    for (let n = 1; n <= 5; n++) assert.ok(card.artwork.includes(`/images/ui/prize/prestige-${n}.webp`));
    const code = '2345678';
    t.mock.method(require('../lib/week-winner'), 'medals', async () => () => ({}));
    t.mock.method(require('../lib/models/League'), 'find', () => ({ lean: async () => [{ _id: code, name: 'River' }] }));
    t.mock.method(require('../lib/models/LeagueMember'), 'find', () => ({ lean: async () => [{
        _id: code + ':row', user: user._id, league: code, name: 'River', days: [[7, 400, 'HHHHHHH']], sum: 400, played: 1
    }] }));
    const table = await require('../lib/leagues').table(code, Date.now(), 7);
    check(table.rows[0].person);
});

test('combining accounts carries paid badges and only unspent progress in either direction', () => {
    const climbing = { prestige: 1, prestigeFrom: full, lifetimeXp: full + 3973, level: 52, xp: 38 };
    const plain = { level: 1, xp: 10, lifetimeXp: 10 };
    const legacy = { level: 100, prestige: 2, xp: 8, lifetimeXp: 9000 };
    for (const [a, b] of [[plain, climbing], [climbing, plain], [climbing, climbing], [legacy, climbing], [climbing, legacy]]) {
        const merged = combinedProgress(a, b);
        assert.equal(merged.lifetimeXp, a.lifetimeXp + b.lifetimeXp);
        assert.equal(merged.prestige, (a.prestige || 0) + (b.prestige || 0));
        assert.ok(merged.prestigeAt > merged.lifetimeXp);
        if (a === legacy || b === legacy) {
            assert.equal(merged.level, 100);
            assert.equal(processPrestige(merged).bonus, 0);
            assert.equal(processPrestige(merged).xp, 46);
        } else {
            const rest = a === b ? 7946 : 3983;
            assert.equal(totalXpForLevel(merged.level) + merged.xp, rest);
            assert.equal(grantProgress(merged, 0).totalBpEarned, 0);
        }
    }
});

test('badge titles keep the real count even after the color stops changing', () => {
    const { badgeAttrs, paintBadge } = require('../astro/src/lib/prize.mjs');
    const node = { dataset: {}, setAttribute(k, v) { this[k] = v; }, querySelector() { return null; }, classList: { toggle() {} } };
    for (const n of [1, 2, 3, 4, 5, 6, 12, 0]) {
        const label = 'Level 52' + (n ? ', prestige ' + n : '');
        const attrs = badgeAttrs(52, n);
        paintBadge(node, 52, n);
        assert.ok(attrs.includes(`title="${label}" aria-label="${label}"`));
        assert.equal(node.title, label);
        assert.equal(node['aria-label'], label);
        assert.equal(node.dataset.prestige, n ? Math.min(n, 5) : undefined);
        assert.equal(attrs.includes('data-prestige='), Boolean(n));
    }
});
