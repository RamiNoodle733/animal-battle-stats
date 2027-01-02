'use strict';

// The owner's event tracking: the accounts hidden from the Events view, pages
// named for people, and every account's activity stored.

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/animal-battle-stats-test';
process.env.ACTIVITY_HASH_SECRET ||= 'test-only-activity-secret';

const test = require('node:test');
const assert = require('node:assert/strict');

const dbPath = require.resolve('../lib/mongodb');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };

const SiteActivity = require('../lib/models/SiteActivity');
const SiteSetting = require('../lib/models/SiteSetting');
const tracking = require('../lib/tracking-settings');
const { describePage, cleanSearch } = require('../lib/page-labels');
const { sanitizeEventData } = require('../lib/activity-logger');
const { recordSiteEvent } = require('../lib/site-events');

test('all accounts are tracked; legacy exclusions migrate to Events view preferences', async () => {
    tracking.resetTrackingCache();
    const settings = await tracking.getTrackingSettings();
    assert.deepEqual(settings.ignored, []);
    assert.equal(tracking.isIgnoredAccount(settings, { username: 'raminoodle733' }), false);
    assert.equal(tracking.isIgnoredAccount(settings, { username: 'Someone' }), false);
    assert.equal(tracking.isIgnoredAccount(settings, { username: 'Anonymous' }), false);

    const byId = tracking.normalizeTrackingSettings({ ignored: [{ username: 'OldName', userId: '64b7f0c2a1b2c3d4e5f60718' }] });
    assert.equal(tracking.isIgnoredAccount(byId, { userId: '64b7f0c2a1b2c3d4e5f60718', username: 'RenamedSince' }), false);
    // An empty list stays empty (the owner chose to track everyone).
    assert.deepEqual(tracking.normalizeTrackingSettings({ ignored: [] }).ignored, []);
    // Junk is dropped, duplicates collapse.
    assert.deepEqual(tracking.normalizeTrackingSettings({ ignored: ['a b', 'Bob', 'bob', { username: '<x>' }] }).excludedAccounts.map((entry) => entry.username), ['Bob']);
});

test('tracking settings hold the Events view exclusions only; saved Discord choices are ignored', async () => {
    const saved = { excludedAccounts: ['Bob'], discord: { pageViews: 'landing', off: ['login'] } };
    const settings = tracking.normalizeTrackingSettings(saved);
    assert.deepEqual(Object.keys(settings).sort(), ['excludedAccounts', 'ignored']);
    assert.deepEqual(settings.excludedAccounts.map((entry) => entry.username), ['Bob']);
    assert.equal(tracking.postsToDiscord, undefined);

    // Saving writes the exclusions back and nothing about the old feed.
    const original = SiteSetting.updateOne;
    let written = null;
    SiteSetting.updateOne = async (_filter, update) => { written = update.$set.value; return { acknowledged: true }; };
    try {
        await tracking.saveTrackingSettings(saved, 'owner');
        assert.deepEqual(Object.keys(written).sort(), ['excludedAccounts', 'ignored']);
        assert.deepEqual(written.excludedAccounts.map((entry) => entry.username), ['Bob']);
    } finally {
        SiteSetting.updateOne = original;
        tracking.resetTrackingCache();
    }
});

test('pages are named for people', () => {
    const label = (page, search) => describePage(page, search).label;
    assert.equal(label('/'), 'Home');
    assert.equal(label('/stats/cassowary'), 'Cassowary');
    assert.equal(label('/compare/african-lion-vs-siberian-tiger'), 'African Lion vs Siberian Tiger');
    assert.equal(label('/compare/human-vs-cassowary'), 'Human vs Cassowary');
    assert.equal(label('/compare', '?a=human&b=cassowary&na=10'), 'Versus: 10 Humans vs Cassowary');
    assert.equal(label('/compare'), 'Versus');
    assert.equal(label('/compare/all'), 'All animal matchups');
    assert.equal(label('/rankings/strongest'), 'Rankings: Strongest');
    assert.equal(label('/tier-list/birds'), 'Tier list: Birds');
    assert.equal(label('/profile/Bob'), "Bob's profile");
    assert.equal(label('/extreme-diff'), 'Extreme Diff');
    assert.equal(label('/score/305'), 'Extreme Diff: a friend’s score');
    assert.equal(label('/beat/Bob'), 'Extreme Diff: beat Bob');
    assert.equal(describePage('/stats/cassowary').kind, 'Animal page');
    assert.equal(describePage('/compare', '?a=human&b=cassowary').url, 'https://animalbattlestats.com/compare?a=human&b=cassowary');

    // Only Versus keeps a query, and only the parts that name the fight.
    assert.equal(cleanSearch('/compare', '?a=Human&b=cassowary&na=10&nb=1&utm_source=x'), '?a=human&b=cassowary&na=10');
    assert.equal(cleanSearch('/stats/cassowary', '?a=human&b=cassowary'), null);
    assert.equal(sanitizeEventData('site_visit', { page: '/compare', search: '?a=human&b=<script>' }).search, '?a=human');
    assert.deepEqual(sanitizeEventData('site_leave', { path: ['/', '/compare?a=human&b=cassowary&x=1', 'javascript:alert(1)'] }).path.slice(0, 2), ['/', '/compare?a=human&b=cassowary']);
});

test('owner activity, guests and every page of a visit are stored alike', async () => {
    const original = { create: SiteActivity.create, fetch: global.fetch };
    const created = [];
    const requests = [];
    SiteActivity.create = async (payload) => { created.push(payload); return { _id: `e${created.length}` }; };
    global.fetch = async (url) => { requests.push(String(url)); return new Response('{}', { status: 200 }); };
    try {
        tracking.resetTrackingCache();
        const vote = await recordSiteEvent('vote', { user: 'RamiNoodle733', animal: 'Cassowary', voteType: 'up' }, null);
        assert.equal(vote.success, true);
        assert.equal(vote.inserted, true);

        // The landing and the pages after it, and an event type the old feed could switch off.
        await recordSiteEvent('site_visit', { username: 'Anonymous', page: '/stats/cassowary', pages: 1 }, null);
        await recordSiteEvent('site_visit', { username: 'Anonymous', page: '/stats/cassowary', pages: 3 }, null);
        await recordSiteEvent('login', { username: 'Bob' }, null);

        assert.deepEqual(created.map((payload) => payload.eventType), ['vote', 'site_visit', 'site_visit', 'login']);
        assert.deepEqual(created.map((payload) => payload.username), ['RamiNoodle733', 'Anonymous', 'Anonymous', 'Bob']);
        assert.equal(created[2].metadata.pages, 3);
        assert.equal(created[2].page, '/stats/cassowary');
        assert.ok(created.every((payload) => !('discordDelivery' in payload) && !('slackDelivery' in payload)));
        assert.deepEqual(requests, []);
    } finally {
        SiteActivity.create = original.create;
        global.fetch = original.fetch;
        tracking.resetTrackingCache();
    }
});
