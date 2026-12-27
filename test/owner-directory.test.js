'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'offline-unit-test-signing-key-only-long-enough';
process.env.EMAIL_WEBHOOK_URL = 'https://example.invalid/test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/owner-test';
const { needsPublicName } = require('../lib/player-profile');
const { contactStatus, playerDetails, sendPlayerUpdate } = require('../lib/admin');
const User = require('../lib/models/User');
const SiteActivity = require('../lib/models/SiteActivity');
const Bucket = require('../lib/models/RateLimitBucket');
const owner = { role: 'admin', username: 'RamiNoodle733', createdAt: '2025-12-03T04:21:20.083Z' };
const player = {
    _id: '123456789abcdef012345678', username: 'Trainer_12458', email: 'player@example.test',
    emailVerified: true, emailNotifications: { enabled: true, newFeatures: true }, createdAt: '2026-12-01',
    authProviders: [{ provider: 'google', providerId: 'private-id' }]
};
function query(result) {
    return { select() { return this; }, sort() { return this; }, limit() { return this; }, async lean() { return result; } };
}
test('generated Google handles get a choice and deliberate player names stay put', () => {
    assert.equal(needsPublicName(player), true);
    for (const change of [{ publicNameChosen: true }, { authProviders: [] }, { usernameChanges: [{}] }]) {
        assert.equal(needsPublicName({ ...player, ...change }), true);
    }
    assert.equal(needsPublicName({ ...player, displayName: 'BlueWolf' }), false);
    assert.equal(needsPublicName({ ...player, requiresUsernameChange: true }), false);
    assert.equal(needsPublicName({ username: 'MyName' }), false);
    assert.equal(needsPublicName({ username: 'Otter75', publicNameChosen: false }), true);
});
test('contact status separates verified opt-ins, placeholders, unsubscribes and unverified email', () => {
    assert.equal(contactStatus(player).status, 'Opted in');
    assert.equal(contactStatus({ ...player, email: '123@roblox.invalid' }).status, 'No email');
    assert.equal(contactStatus({ ...player, emailVerified: false }).status, 'Unverified');
    assert.equal(contactStatus({ ...player, emailNotifications: {} }).status, 'Email off');
    assert.equal(contactStatus({ ...player, emailNotifications: { ...player.emailNotifications, unsubscribedAt: new Date() } }).status, 'Unsubscribed');
});
test('only the verified owner gets the contact and event view', async (t) => {
    t.mock.method(User, 'find', async () => [player]);
    t.mock.method(require('../lib/models/DeletedAccount'), 'find', async () => []);
    t.mock.method(User, 'findOne', () => query(player));
    const event = { eventType: 'signup', occurredAt: new Date(), city: 'City', country: 'US', device: 'Mobile', ip: 'private-ip' };
    t.mock.method(SiteActivity, 'find', (filter) => {
        assert.equal(filter.$and[0].$or[0].accountId, player._id);
        assert.equal(filter.$and[0].$or[1].occurredAt.$gte.getTime(), Date.parse(player.createdAt));
        return query([event]);
    });
    t.mock.method(SiteActivity, 'findOne', () => query(event));
    await assert.rejects(playerDetails({ role: 'user' }, player.username), { status: 403 });
    for (const actor of [{ role: 'moderator' }, { ...owner, createdAt: '2026-01-01' }]) {
        const view = await playerDetails(actor, player.username);
        assert.equal(view.private, undefined);
        assert.doesNotMatch(JSON.stringify(view), /example.test|private-|City/);
    }
    const view = await playerDetails(owner, player.username);
    assert.equal(view.private.email, player.email);
    assert.equal(view.private.recent[0].place, 'City, US');
    assert.doesNotMatch(JSON.stringify(view), /private-id|private-ip/);
});
test('updates require confirmation and fresh opt-in and always use the stored address, never a client address', async (t) => {
    let eligible = false;
    t.mock.method(User, 'findOne', (filter) => {
        assert.equal(filter._id, player._id);
        assert.equal(filter.emailVerified, true);
        assert.equal(filter['emailNotifications.enabled'], true);
        assert.equal(filter['emailNotifications.newFeatures'], true);
        assert.equal(filter['emailNotifications.unsubscribedAt'], null);
        return query(eligible ? player : null);
    });
    t.mock.method(Bucket, 'findOneAndUpdate', () => query({ count: 1 }));
    const sent = [];
    t.mock.method(global, 'fetch', async (url, options) => {
        assert.equal(url, 'https://example.invalid/test');
        sent.push(JSON.parse(options.body));
        return { ok: true };
    });
    const body = { userId: player._id, username: player.username, to: 'other@example.test', subject: 'Update', message: 'A new feature', confirm: true };
    await assert.rejects(sendPlayerUpdate({ role: 'admin' }, body), { status: 403 });
    await assert.rejects(sendPlayerUpdate(owner, { ...body, confirm: false }), { status: 400 });
    await assert.rejects(sendPlayerUpdate(owner, body), { status: 409 });
    eligible = true;
    await assert.rejects(sendPlayerUpdate(owner, { ...body, username: 'Other' }), { status: 409 });
    assert.equal(sent.length, 0);
    assert.deepEqual(await sendPlayerUpdate(owner, body), { queued: true });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, player.email);
    assert.match(sent[0].text, /action=unsubscribe/);
});
