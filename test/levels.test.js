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
    assert.equal(buildProgressionPayload({ level: 100, lifetimeXp: 20000, prestigeAt: 30000 }).isPrestigeReady, false);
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
