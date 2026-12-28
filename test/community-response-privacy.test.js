'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const Comment = require('../lib/models/Comment');
const { serializeCommunityItem } = require('../lib/community-serializer');

function response() {
    return {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
}

test('community serialization exposes aggregate and viewer state without account or voter IDs', () => {
    const viewerId = '507f1f77bcf86cd799439011';
    const strangerId = '507f1f77bcf86cd799439012';
    const serialized = serializeCommunityItem({
        _id: '507f1f77bcf86cd799439099',
        authorId: viewerId,
        authorUsername: 'Rami',
        profileAnimal: 'Lion',
        content: 'hello',
        upvotes: [viewerId, strangerId],
        downvotes: [],
        replies: [{
            _id: '507f1f77bcf86cd799439098',
            authorId: strangerId,
            authorUsername: 'Guest',
            content: 'reply',
            upvotes: [],
            downvotes: [viewerId]
        }]
    }, { viewerId });

    assert.equal(serialized.upvoteCount, 2);
    assert.equal(serialized.downvoteCount, 0);
    assert.equal(serialized.score, 2);
    assert.equal(serialized.userVote, 'up');
    assert.equal(serialized.canDelete, true);
    assert.equal(serialized.replies[0].userVote, 'down');
    assert.equal(serialized.replies[0].canDelete, false);

    const json = JSON.stringify(serialized);
    assert.doesNotMatch(json, /authorId|upvotes|downvotes/);
    assert.doesNotMatch(json, new RegExp(strangerId));
});

test('anonymous community serialization removes profile linkage', () => {
    const serialized = serializeCommunityItem({
        _id: 'comment-id',
        authorId: 'account-id',
        authorUsername: 'Secret Name',
        profileAnimal: 'Lion',
        isAnonymous: true,
        content: 'anonymous post',
        upvotes: [],
        downvotes: []
    });

    assert.equal(serialized.authorUsername, 'Somebody');
    assert.equal(serialized.profileAnimal, null);
    assert.doesNotMatch(JSON.stringify(serialized), /account-id|Secret Name|Lion/);
});

test('comments GET failures return a generic error without database details', async () => {
    const originalFind = Comment.find;
    const dbPath = require.resolve('../lib/mongodb');
    const apiPath = require.resolve('../api/comments');
    const priorDb = require.cache[dbPath];
    const originalConsoleError = console.error;
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };
    Comment.find = () => { throw new Error('mongodb://private-host/sensitive-database'); };
    console.error = () => {};
    delete require.cache[apiPath];

    try {
        const handler = require('../api/comments');
        const res = response();
        await handler({ method: 'GET', query: {}, headers: {} }, res);
        assert.equal(res.code, 500);
        assert.deepEqual(res.body, { success: false, error: 'Failed to load comments' });
        assert.doesNotMatch(JSON.stringify(res.body), /mongodb|private-host|sensitive/);
    } finally {
        Comment.find = originalFind;
        console.error = originalConsoleError;
        delete require.cache[apiPath];
        if (priorDb) require.cache[dbPath] = priorDb;
        else delete require.cache[dbPath];
    }
});

test('public community clients and endpoints do not depend on leaked account IDs or voter arrays', () => {
    const root = path.resolve(__dirname, '..');
    const communityApi = fs.readFileSync(path.join(root, 'api/community.js'), 'utf8');
    const scripts = path.join(root, 'astro/src/scripts');
    const community = fs.readFileSync(path.join(scripts, 'community.js'), 'utf8');
    const comments = fs.readFileSync(path.join(scripts, 'comments.js'), 'utf8');

    assert.doesNotMatch(communityApi, /\bodId\s*:/);
    for (const name of fs.readdirSync(scripts).filter((file) => file.endsWith('.js'))) {
        const source = fs.readFileSync(path.join(scripts, name), 'utf8');
        assert.doesNotMatch(source, /authorId|data-user-id|\.upvotes\?\.|\.downvotes\?\./, name);
    }
    assert.match(community, /message\.userVote === 'up'/);
    assert.match(comments, /comment\.userVote === 'up'/);
    // Delete is offered from the server's canDelete flag, never from author IDs.
    assert.match(comments, /comment\.canDelete \?/);
    assert.match(comments, /method: 'DELETE'/);
});

test('who is online shows one of the site’s own pages, never whatever a browser sent', async () => {
    const Presence = require('../lib/models/Presence');
    const User = require('../lib/models/User');
    const databasePath = require.resolve('../lib/mongodb');
    const apiPath = require.resolve('../api/community');
    const original = { count: Presence.countDocuments, find: Presence.find, users: User.find, database: require.cache[databasePath], api: require.cache[apiPath] };
    const sent = ['/', '/stats/lion', '/beat/HiddenName', '/score/305', '/profile/HiddenName?d=3', '/extreme-diff', '/buy-my-stuff', 'anything at all', '/__proto__', null];
    const shown = ['/', '/stats/:animal', '/extreme-diff', '/extreme-diff', '/profile/:user', '/extreme-diff', null, null, null, null];
    const id = (index) => String(index).padStart(24, '0');
    const chain = (rows) => { const link = { sort: () => link, limit: () => link, select: () => link, lean: async () => rows }; return link; };
    Presence.countDocuments = async () => sent.length;
    Presence.find = () => chain(sent.map((page, index) => ({ userId: id(index), page })));
    User.find = () => chain(sent.map((_, index) => ({ _id: id(index), username: `player_${index}`, displayName: `Player ${index}` })));
    require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { connectToDatabase: async () => {} } };
    delete require.cache[apiPath];
    try {
        const res = response();
        await require('../api/community')({ method: 'GET', query: { action: 'presence' }, headers: {} }, res);
        assert.equal(res.code, 200);
        assert.deepEqual(res.body.data.map((row) => row.page), shown);
        assert.doesNotMatch(JSON.stringify(res.body), /HiddenName|buy-my|anything/);
    } finally {
        Object.assign(Presence, { countDocuments: original.count, find: original.find });
        User.find = original.users;
        delete require.cache[apiPath];
        if (original.api) require.cache[apiPath] = original.api;
        if (original.database) require.cache[databasePath] = original.database; else delete require.cache[databasePath];
    }
});
