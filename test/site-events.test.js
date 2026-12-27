'use strict';

// Site events are stored in SiteActivity and go nowhere else. Until 4.26 each
// one was also posted to Discord and Slack; these tests hold the removal: every
// event is still stored with its details, and no request leaves the site even
// while the old webhook settings are still present on the host.

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/animal-battle-stats-test';
process.env.ACTIVITY_HASH_SECRET ||= 'test-only-activity-secret';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The recorder talks to Mongo through SiteActivity; stub the connection before
// it binds.
const dbPath = require.resolve('../lib/mongodb');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };

const SiteActivity = require('../lib/models/SiteActivity');
const { sanitizeEventData } = require('../lib/activity-logger');
const { recordSiteEvent } = require('../lib/site-events');

const EVENT_TYPES = [
    'vote', 'vote_removed', 'vote_changed', 'comment', 'comment_reply',
    'comment_upvote', 'comment_downvote', 'comment_deleted', 'fight', 'signup',
    'login', 'site_visit', 'logout', 'site_leave', 'chat_message', 'chat_reply',
    'tournament_complete', 'tournament_quit', 'prestige', 'level_up',
    'card_collected', 'roblox_cards', 'something_new'
];

// Captures what would be written, any change to a stored event, and any
// outgoing request. The webhook settings the feed used are set on purpose.
function stubStore({ failWrite = false } = {}) {
    const saved = {
        create: SiteActivity.create,
        findOneAndUpdate: SiteActivity.findOneAndUpdate,
        updateOne: SiteActivity.updateOne,
        updateMany: SiteActivity.updateMany,
        fetch: global.fetch,
        discord: process.env.DISCORD_WEBHOOK_URL,
        slack: process.env.SLACK_WEBHOOK_URL
    };
    const state = { created: [], changed: 0, requests: [] };
    process.env.DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1/secret';
    process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/secret';
    SiteActivity.create = async (payload) => {
        if (failWrite) throw new Error('write refused');
        state.created.push(payload);
        return { _id: `event-${state.created.length}` };
    };
    SiteActivity.findOneAndUpdate = () => { state.changed += 1; return { lean: async () => null }; };
    SiteActivity.updateOne = async () => { state.changed += 1; return { acknowledged: true }; };
    SiteActivity.updateMany = async () => { state.changed += 1; return { acknowledged: true }; };
    global.fetch = async (url) => {
        state.requests.push(String(url));
        return new Response('{}', { status: 200 });
    };
    state.restore = () => {
        SiteActivity.create = saved.create;
        SiteActivity.findOneAndUpdate = saved.findOneAndUpdate;
        SiteActivity.updateOne = saved.updateOne;
        SiteActivity.updateMany = saved.updateMany;
        global.fetch = saved.fetch;
        if (saved.discord === undefined) delete process.env.DISCORD_WEBHOOK_URL;
        else process.env.DISCORD_WEBHOOK_URL = saved.discord;
        if (saved.slack === undefined) delete process.env.SLACK_WEBHOOK_URL;
        else process.env.SLACK_WEBHOOK_URL = saved.slack;
    };
    return state;
}

test('every kind of event is stored, and none is posted anywhere', async () => {
    const state = stubStore();
    try {
        const data = {
            username: 'Test', user: 'Test', animal: 'African Lion', animal1: 'African Lion', animal2: 'Siberian Tiger',
            content: 'x'.repeat(900), champion: 'Orca', bracketSize: 16, totalMatches: 15, pages: 4, duration: '3m 2s',
            matchHistory: Array.from({ length: 8 }, (_, index) => ({ winner: `W${index}`, loser: `L${index}` })),
            card: 'Cassowary', tier: 'A', from: 'daily', count: 2, cards: 'Cassowary, Orca', level: 3
        };
        for (const eventType of EVENT_TYPES) {
            const result = await recordSiteEvent(eventType, data, null);
            assert.equal(result.success, true, eventType);
            assert.equal(result.inserted, true, eventType);
            assert.ok(result.id, eventType);
        }

        assert.deepEqual(state.created.map((payload) => payload.eventType), EVENT_TYPES);
        for (const payload of state.created) {
            assert.equal(payload.source, 'live', payload.eventType);
            assert.equal(payload.username, 'Test', payload.eventType);
            assert.equal('discordDelivery' in payload, false, payload.eventType);
            assert.equal('slackDelivery' in payload, false, payload.eventType);
            assert.equal('discordMessageId' in payload, false, payload.eventType);
        }
        assert.deepEqual(state.requests, [], 'no request leaves the site');
        assert.equal(state.changed, 0, 'a stored event is not touched again');
    } finally {
        state.restore();
    }
});

test('a site visit is stored with the page-reported referrer, not the beacon Referer header', async () => {
    const state = stubStore();
    try {
        const result = await recordSiteEvent('site_visit', {
            username: 'Anonymous',
            page: '/stats/african-lion',
            referrer: 'https://www.google.com/',
            screenSize: '390x844',
            language: 'en-US',
            pages: 1,
            sessionId: 'visit-session'
        }, {
            headers: {
                // A beacon's own Referer is always the site page that sent it.
                referer: 'https://animalbattlestats.com/stats/african-lion',
                'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1'
            }
        });

        assert.equal(result.inserted, true);
        const [created] = state.created;
        assert.equal(created.eventType, 'site_visit');
        assert.equal(created.page, '/stats/african-lion');
        assert.equal(created.metadata.referrer, 'https://www.google.com/');
        assert.match(created.metadata.sessionHash, /^[a-f0-9]{32}$/);
        assert.equal(created.device, 'Mobile');
        assert.equal(created.browser, 'Safari');
        assert.equal(created.screenSize, '390x844');
        assert.equal(created.language, 'en-US');
        assert.match(created.visitorHash, /^[a-f0-9]+$/);
        assert.equal('discordDelivery' in created, false);
        assert.deepEqual(state.requests, []);
    } finally {
        state.restore();
    }
});

test('the Referer header is only a fallback for the page-reported referrer', () => {
    const headerOnly = sanitizeEventData('site_visit', { referer: 'https://animalbattlestats.com/rankings' });
    assert.equal(headerOnly.referrer, 'https://animalbattlestats.com/rankings');
    assert.equal(sanitizeEventData('site_visit', {
        referer: 'https://animalbattlestats.com/rankings',
        referrer: 'https://www.google.com/'
    }).referrer, 'https://www.google.com/');
});

test('an event belongs to the signed-in account, never to one the browser names', async () => {
    process.env.JWT_SECRET ||= require('node:crypto').randomBytes(32).toString('hex');
    const [mine, fresh, faked] = ['a', 'b', 'c'].map((digit) => digit.repeat(24));
    const token = require('../lib/auth').signToken({ userId: mine, username: 'Capybara27' }, { expiresIn: 60 });
    const req = { headers: { authorization: 'Bearer ' + token } };
    const state = stubStore();
    try {
        await recordSiteEvent('site_visit', { username: 'Capybara27', page: '/', accountId: faked }, req);
        await recordSiteEvent('comment', { user: 'Anonymous', target: 'Lion', content: 'hi' }, req);
        // Somebody signs up while an older sign-in is still in the browser.
        await recordSiteEvent('signup', { username: 'Otter31' }, req, fresh);
        await recordSiteEvent('level_up', { username: 'Otter31', level: 2 }, null, fresh);
        await recordSiteEvent('site_visit', { username: 'Anonymous', page: '/', accountId: faked }, { headers: {} });
        assert.deepEqual(state.created.map((payload) => payload.accountId), [mine, mine, fresh, fresh, undefined]);
        assert.ok(!('accountId' in state.created[4]), 'a guest has none');
        assert.doesNotMatch(JSON.stringify(state.created), new RegExp(faked));
        await recordSiteEvent('profile_update', { username: 'BisonFan', oldName: 'Otter31', newName: 'BisonFan' }, req, fresh);
        assert.deepEqual([state.created[5].metadata.oldName, state.created[5].metadata.newName], ['Otter31', 'BisonFan']);
        const saved = new SiteActivity(state.created[2]);
        assert.equal(String(saved.accountId), fresh);
        assert.equal(new SiteActivity(state.created[4]).toObject().accountId, undefined);
    } finally {
        state.restore();
    }
});

test('a failed write is reported and never thrown', async () => {
    const state = stubStore({ failWrite: true });
    const originalError = console.error;
    console.error = () => {};
    try {
        const result = await recordSiteEvent('login', { username: 'Bob' }, null);
        assert.equal(result.success, false);
        assert.equal(result.error, 'write refused');
        assert.deepEqual(state.requests, []);
    } finally {
        console.error = originalError;
        state.restore();
    }
});

test('the feed code is gone from the server', () => {
    const root = path.join(__dirname, '..');
    assert.equal(fs.existsSync(path.join(root, 'lib', 'discord.js')), false);

    // No server file reads a webhook setting or names a webhook host.
    const offenders = [];
    for (const dir of ['api', 'lib', 'server']) {
        const walk = (folder) => {
            for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
                const full = path.join(folder, entry.name);
                if (entry.isDirectory()) walk(full);
                else if (/\.(js|mjs|cjs)$/.test(entry.name)) {
                    const text = fs.readFileSync(full, 'utf8');
                    if (/DISCORD_WEBHOOK_URL|SLACK_WEBHOOK_URL|discord(?:app)?\.com\/api\/webhooks|hooks\.slack\.com/.test(text)) {
                        offenders.push(path.relative(root, full));
                    }
                }
            }
        };
        walk(path.join(root, dir));
    }
    assert.deepEqual(offenders, []);

    // The schema keeps the old delivery records readable; nothing queues new ones.
    assert.ok(SiteActivity.schema.path('discordDelivery.status'));
    assert.ok(SiteActivity.schema.path('slackDelivery.status'));
    const indexed = SiteActivity.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
    assert.equal(indexed.some((fields) => fields.includes('Delivery.status')), false);
    assert.ok(indexed.includes('discordMessageId'), 'imported history still dedupes on its message id');
});
