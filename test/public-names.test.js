'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { WORDS, STYLES, animalWord, startingName, nameQuery, nameCheck, standIn, isMachineName } = require('../lib/names');
const { validatePublicName, publicName } = require('../lib/moderation');
const { needsPublicName, publicProfileUrl } = require('../lib/player-profile');
const { publicPosts, staffRows } = require('../lib/community-serializer');
const { listAnimals } = require('../lib/canonical-animals');
const User = require('../lib/models/User');
const old = { username: 'trainer_7642', profileAnimal: 'Megalodon', _id: '000000000000000000007642', publicNameChosen: true };

function matches(query, user) {
    if (query._id && query._id.$ne === user._id) return false;
    if (query.$or) return query.$or.some(part => matches(part, user));
    return query.username?.test(user.username) || query.startedAs?.test(user.startedAs);
}
const table = (...rows) => ({ exists: async query => rows.some(row => matches(query, row)) });

test('every starter is a listed animal with a safe spelling, including the longest old suffix', async () => {
    const catalogue = new Set(listAnimals().map(a => animalWord(a.name)));
    assert.equal(new Set(WORDS).size, 64);
    for (const word of WORDS) {
        assert.ok(catalogue.has(word), word);
        assert.match(word, /^[A-Za-z]{1,16}$/);
        assert.doesNotMatch(word, /devil|monster|ass|cock|tit|booby|pig|hog|vampire|monkey|donkey|snake|whale|hyena|turkey|sloth|shrew|cougar|beaver|goat|skunk|hippo|raccoon|chicken|vulture|coyote|sheep|blobfish/i);
        // A name like a player's, for every animal in enough ways. Our own check may refuse a mix, like "SoloDingo".
        const names = STYLES.map(style => style(word)).filter(name => name.length <= 20 && validatePublicName(name, { newName: true }).valid);
        assert.ok(names.length >= 12 && names.every(name => name.includes(word) && !isMachineName(name)), word);
        const name = await startingName(table(), word);
        assert.ok(names.includes(name), name);
        // With all of them taken it still gets one.
        const numbered = await startingName({ exists: async query => names.some(taken => matches(query, { username: taken })) }, word);
        assert.match(numbered, new RegExp('^' + word + '\\d{2,4}$'));
        assert.ok(numbered.length <= 20);
        assert.ok(standIn({ profileAnimal: word, username: 'trainer_123456' }).length <= 20);
    }
    for (const blocked of ['trainer_any', 'TRAINER_', 'Roblox_user', 'Github_user128', 'GOOGLE_USER73']) {
        assert.equal(validatePublicName(blocked, { newName: true }).valid, false);
        assert.match(await startingName(table(), 'Snow Leopard', blocked), /SnowLeopard/);
    }
    const all = { exists: async (query) => !matches(query, { username: 'Capybara77' }) };
    await assert.rejects(startingName(all, 'Capybara', ['Capybara77']), /No free starting name/);
});

test('old numbers, hex endings, picture changes, hidden names and permanent aliases', () => {
    assert.equal(publicName(old), 'Megalodon7642');
    assert.equal(publicProfileUrl(old), '/profile/Megalodon7642');
    assert.equal(publicName({ ...old, requiresUsernameChange: true }), 'Player 7642');
    assert.equal(publicProfileUrl({ ...old, requiresUsernameChange: true }), null);
    assert.equal(needsPublicName(old), true);
    assert.equal(needsPublicName({ ...old, displayName: 'Tide Pool Fan' }), false, 'a display name of their own stays');
    assert.equal(publicName({ ...old, displayName: 'Tide Pool Fan' }), 'Tide Pool Fan');
    assert.equal(needsPublicName({ username: 'Otter85', displayName: 'Otter85', publicNameChosen: false }), true);
    assert.equal(needsPublicName({ username: 'Otter85' }), false);
    assert.equal(needsPublicName({ ...old, requiresUsernameChange: true }), false);
    assert.equal(publicName({ ...old, profileAnimal: 'Skunk' }), WORDS[7642 % WORDS.length] + '7642');
    assert.equal(publicName({ ...old, username: 'Otter85', displayName: old.username }), 'Megalodon7642');
    for (const name of ['Trainer_0032', 'trainer_98320', 'trainer_012345', 'trainer_A52ef7bcdf']) {
        const user = { ...old, username: name };
        assert.ok(isMachineName(name));
        const route = publicName(user);
        assert.match(route, /^Megalodon\d{4,6}$/);
        const renamed = { username: 'ClearSky912', startedAs: name };
        for (const alias of [name, route, route.replace('Megalodon', 'SnowLeopard')]) {
            assert.ok(matches(nameQuery(alias.toUpperCase()), user));
            assert.ok(matches(nameQuery(alias), renamed));
        }
    }
    for (const name of ['trainer_123', 'trainer_1234567', 'trainer_abc123', 'trainer_abcdef012g']) assert.ok(!isMachineName(name));
    assert.ok(!matches(nameQuery('NotAnAnimal7642'), old));
});

test('availability respects ownership, case, limits and both suggestions', async () => {
    const user = { _id: '32', profileAnimal: 'Capybara' };
    const db = table(old, { username: 'RUNNER91' }, { username: 'CAPYBARAMAIN' }, { username: 'NoDiffCapybara' });
    for (const name of ['Runner91', 'Megalodon7642', 'otter7642', 'trainer_9876', 'a'.repeat(21)]) {
        const result = await nameCheck(db, name, user);
        assert.equal(result.free, false);
        assert.deepEqual(Object.keys(result).sort(), ['error', 'free', 'ideas']);
        assert.equal(new Set(result.ideas).size, 2);
        for (const idea of result.ideas) assert.ok(idea.length <= 20 && !await db.exists(nameQuery(idea)));
    }
    assert.equal((await nameCheck(db, 'Megalodon7642', old)).free, true);
    assert.deepEqual(await nameCheck(table(), 'a'.repeat(20), user), { free: true, error: null, ideas: ['CapybaraMain', 'NoDiffCapybara'] });
});

test('saved sentences and nested copies follow the current account without rewriting the source', async t => {
    const rows = [{ authorUsername: old.username, content: old.username + ' reached level 5', replies: [{ parentUsername: old.username }] }];
    let player = old;
    t.mock.method(User, 'find', () => ({ select: () => ({ lean: async () => [player] }) }));
    const rendered = async () => JSON.stringify(await publicPosts(structuredClone(rows)));
    assert.match(await rendered(), /Megalodon7642 reached level 5/);
    assert.deepEqual(await staffRows([{ username: old.username }]), [{ username: old.username, shownAs: 'Megalodon7642' }]);
    assert.doesNotMatch(await rendered(), /trainer_/);
    player = { username: 'ClearSky912', startedAs: old.username };
    assert.match(await rendered(), /ClearSky912 reached level 5/);
    assert.equal(rows[0].authorUsername, old.username);
});

test('name action is private and limited, first choice is free and a stale tab cannot rename again', async t => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const db = require.resolve('../lib/mongodb');
    require.cache[db] = { id: db, filename: db, loaded: true, exports: { connectToDatabase: async () => {} } };
    t.after(() => { delete require.cache[db]; });
    const events = [];
    t.mock.method(require('../lib/site-events'), 'recordSiteEvent', async (type, data, _req, id) => { events.push([type, data, String(id)]); });
    let budget;
    t.mock.method(require('../lib/distributed-rate-limit'), 'consumeRateLimit', async policy => {
        budget = policy;
        return { allowed: policy.scope === 'name' && !blocked };
    });
    let blocked = false;
    const handler = require('../api/auth');
    const user = User.hydrate({ ...old, displayName: old.username, economy: { profileGift: 'megalodon' }, usernameChanges: [] });
    t.mock.method(User, 'findById', () => user);
    t.mock.method(User, 'findOne', async () => null);
    t.mock.method(User, 'exists', async () => null);
    t.mock.method(user, 'save', async () => user);
    const session = require('../lib/auth').signToken({ userId: old._id, username: old.username }, { expiresIn: 60 });
    async function call(body) {
        const res = {
            headers: {}, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
            status(n) { this.code = n; return this; }, json(answer) { this.answer = answer; return this; }
        };
        await handler({ headers: body ? { authorization: 'Bearer ' + session } : {}, method: body ? 'PUT' : 'GET',
            query: body ? { action: 'profile' } : { action: 'name', name: 'SnowLeopard35' }, body }, res);
        return res;
    }
    const result = await call();
    assert.match(result.headers['Cache-Control'], /no-store/);
    assert.equal(result.answer.free, true);
    assert.equal(budget.max, 60);
    assert.equal(budget.windowMs, 60000);
    blocked = true;
    assert.equal((await call()).code, 429);
    assert.equal((await call({ keepPublicName: true })).answer.data.user.needsPublicName, true);
    const picked = await call({ firstChoice: true, username: 'Megalodon7642' });
    assert.equal(picked.code, 200);
    assert.equal(user.startedAs, old.username);
    assert.equal(user.$where.username, old.username);
    assert.equal(user.usernameChanges.length, 0);
    assert.deepEqual(user.nameHistory.map((change) => [change.oldUsername, change.newUsername, change.by]), [[old.username, 'Megalodon7642', undefined]]);
    assert.ok(user.nameHistory[0].changedAt instanceof Date);
    assert.doesNotMatch(JSON.stringify(picked.answer), /nameHistory|trainer_/);
    assert.deepEqual(events, [['profile_update', { username: 'Megalodon7642', oldName: old.username, newName: 'Megalodon7642' }, String(old._id)]]);
    assert.equal(picked.answer.data.user.needsPublicName, false);
    assert.equal((await call({ firstChoice: true, username: 'AnotherTab83' })).code, 409);
    assert.equal(user.username, 'Megalodon7642');
});
