'use strict';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { gzipSync } = require('node:zlib');
const { randomBytes } = require('node:crypto');
const { Types } = require('mongoose');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/ja-talk-test';
mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
const events = mock.method(require('../lib/site-events'), 'recordSiteEvent', async () => {});
const rewards = mock.method(require('../lib/rewards'), 'awardUserReward', async () => {});
const comments = require('../api/comments');
const chat = require('../api/chat');
const Comment = require('../lib/models/Comment');
const User = require('../lib/models/User');
const Bucket = require('../lib/models/RateLimitBucket');
const { signToken } = require('../lib/auth');
const { DAY, dayNumber, startAt, dateKey, setClock } = require('../lib/game-day.mjs');
const game = require('../lib/game-comments');
const { guestMark } = require('../lib/community-serializer');
const { createRelay } = require('../server/tally-relay');
const { talkDraft, messages } = require('../astro/src/lib/ja-talk.mjs');
const words = require('../data/rare/abroad/ja/talk.json');
const topic = 'ja-rare-' + dayNumber();
const id = () => new Types.ObjectId();
const owner = { _id: id(), username: 'RiverHeron', displayName: 'Runner' };
const other = { _id: id(), username: 'GreyOtter' };
const guest = 'a'.repeat(36);
const relay = createRelay({ post: async () => true });
const source = file => fs.readFileSync(file, 'utf8');
async function call(method = 'GET', query = { topic }, body, user, api = comments, session, phone) {
    const headers = user ? { authorization: 'Bearer ' + signToken({ userId: String(user._id), username: user.username }) } : {};
    if (session) headers.cookie = 'absReport=' + session;
    if (phone) headers['user-agent'] = phone;
    const res = { setHeader() {}, getHeader() {}, status(n) { this.code = n; return this; }, json(data) { this.body = data; } };
    await api({ method, query, body, headers, countGamePost: relay.gamePost }, res);
    return res;
}

test('only the named daily topic, at device midnight and through the seventh readable day', async t => {
    const day = 32, when = startAt(day, -540);
    setClock(() => ({ offset: -540 }));
    t.after(() => setClock(() => null));
    const name = d => 'ja-rare-' + d;
    for (const n of [-1, 0, DAY - 1, DAY]) assert.equal(game.allowed(name(day), true, when + n), n >= 0 && n < DAY);
    for (const ago of [-1, 0, 1, 6, 7]) assert.equal(game.allowed(name(day - ago), false, when), ago >= 0 && ago < 7);
    for (const wrong of [null, true, ['ja-rare-32'], {}, 'ja-rare-032', 'ja-rare-32 ', 'ja-rare-32-more', 'ja-fox-32', 'en-rare-32']) {
        assert.equal(game.allowed(wrong, true, when), false);
        assert.equal((await call('GET', { topic: wrong })).code, 400);
    }
    for (const query of [{ limit: '99' }, { limit: ['8'] }, { before: 'invalid' }, { before: {} }, { from: 'ja' }]) {
        assert.equal((await call('GET', { topic, ...query })).code, 400);
    }
});

test('graphemes, kana, line breaks, addresses, invitations, schools and ambiguous scores', () => {
    const { check } = require('../lib/talk-ja');
    for (const letter of ['カ\u3099', 'ガ', '🏃🏽‍♂️']) {
        assert.ok(check(letter.repeat(80)).text);
        assert.equal(check(letter.repeat(81)).code, 'long');
    }
    assert.equal(check(' a\r\nb\nc ').text, 'a b c');
    for (const blank of [null, 1, '\n ', '\u200b']) assert.equal(check(blank).code, 'empty');
    for (const text of ['dm me', 'LINE交換', 'ＬＩＮＥ ＩＤ：abc', '＠ foo', '連絡して', 'DMください', '電話して',
        '０９０ー１２３４ー５６７８', '東京都千代田区丸の内1-2-3', '〒１２３－４５６７', '小５です', '中学２年生', '高校一年',
        '１２歳です', '十六才', '9さい', '桜丘小学校', '青空中学校', '青空高校']) assert.equal(check(text).code, 'contact');
    for (const text of ['18歳', '7問', '12km', '東京都', '学校で遊んだ', '10 points', '7問中3問', 'オンライン']) assert.ok(check(text).text);
    for (const key of Object.values(messages)) assert.ok(words[key]);
});

test('the supplied word list applies inside, alone and around exceptions without revealing terms', () => {
    const { blocked } = require('../lib/talk-ja');
    const { inside, alone, fine } = require('../data/blocked-ja.json');
    assert.ok(inside.length && alone.length && fine.length);
    const inner = inside.find(word => blocked(word) && blocked('1' + word + '2'));
    const separate = alone.find(word => blocked(word) && !blocked('1' + word + '2'));
    assert.ok(inner && separate);
    for (const word of [inner, separate]) {
        assert.ok(blocked(' ' + word + '。'));
        assert.ok(blocked([...word].join(' ー・.')));
        assert.ok(blocked([...word].map(c => c.repeat(3)).join('')));
        assert.ok(blocked(word.normalize('NFKC').toUpperCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96))));
    }
    assert.ok(fine.every(word => !blocked(word)));
    assert.ok(blocked(fine[0] + ' ' + inner));
});

test('every distinct display name and alias in the Japanese answer book can be posted', t => {
    const { check } = require('../lib/talk-ja');
    const dir = 'data/rare/abroad/ja/names/';
    const names = new Set();
    for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.json'))) {
        const book = JSON.parse(source(dir + file));
        for (const [name] of book.animals) names.add(name);
        for (const name of book.names) names.add(name.split('|')[0]);
    }
    const refused = {};
    for (const name of names) {
        const { code } = check(name);
        if (code) refused[code] = 1 + (refused[code] || 0);
    }
    t.diagnostic('animal count ' + names.size);
    assert.ok(names.size >= 30000);
    assert.deepEqual(refused, {});
});

test('one aggregate per 20 seconds, stable cursor, no private fields or cached viewer state', async t => {
    const now = Date.now();
    let time = now;
    t.mock.method(Date, 'now', () => time);
    game.invalidate();
    t.after(() => game.invalidate());
    const book = require('../data/rare/abroad/ja/names/k-ka.json').animals;
    const records = Array.from({ length: 39 }, (_, i) => ({
        _id: id(), authorId: i ? other._id : owner._id, topic, content: book.slice(10 * i, 10 * i + 8).map(a => a[0]).join('、').slice(0, 80),
        createdAt: new Date(now - i * 100), upvotes: [other._id],
        people: [i ? { ...other, displayName: 'Runner' + i, requiresUsernameChange: i === 1, role: i === 2 ? 'admin' : 'user' } : owner],
        reports: { pending: true, accounts: [owner._id] }
    }));
    records[0].reports.guestMarks = [guestMark(guest, records[0]._id)];
    const queries = [];
    t.mock.method(Comment, 'aggregate', pipeline => {
        const match = pipeline[0].$match;
        assert.equal(match.targetType, 'game');
        assert.equal(match.isHidden, false);
        assert.deepEqual(pipeline[1], { $sort: { createdAt: -1, _id: -1 } });
        assert.ok(pipeline.some(stage => stage.$lookup));
        queries.push(match);
        const start = match.$or ? records.findIndex(row => row._id.equals(match.$or[1]._id.$lt)) + 1 : 0;
        return { exec: async () => records.slice(start, start + pipeline[2].$limit) };
    });
    const open = async (who, cursor, session) => (await call('GET', { topic, limit: cursor ? '30' : '8', before: cursor }, null, who, comments, session)).body;
    const [one, two, visitor] = await Promise.all([open(owner), open(other), open(null, undefined, guest), ...Array.from({ length: 997 }, () => open())]);
    assert.equal(queries.length, 1);
    assert.equal(one.data.length, 8);
    assert.deepEqual(Object.keys(one.data[0]).sort(), ['hearted', 'hearts', 'id', 'mine', 'name', 'picture', 'reported', 'text', 'time']);
    for (const [data, flags] of [[one, [true, false, true]], [two, [false, true, false]], [visitor, [false, false, true]], [await open(), [false, false, false]]]) {
        const row = data.data[0];
        assert.deepEqual([row.mine, row.hearted, row.reported], flags);
        assert.equal(row.name, 'Runner');
        assert.equal(data.data[1].name, null);
        assert.equal(data.data[2].name, null);
    }
    const bytes = gzipSync(JSON.stringify(one)).length;
    t.diagnostic('bytes gzip eight comments ' + bytes);
    assert.ok(bytes < 1500);
    time += 19999;
    await open();
    assert.equal(queries.length, 1);
    time++;
    await open();
    assert.equal(queries.length, 2);
    const next = await open(null, one.before);
    assert.equal(next.data.length, 30);
    assert.equal(next.data[0].id, String(records[8]._id));
    assert.equal((await open(null, next.before)).before, null);
    assert.equal(queries.length, 4);
    game.invalidate(topic);
    await open();
    assert.equal(queries.length, 5);
});

test('the first screen gets the comment most people liked, then the newest, and never one with an open report', async t => {
    t.after(() => game.invalidate());
    const row = (ago, hearts, reports) => ({ _id: id(), authorId: owner._id, topic, content: String(ago), people: [owner],
        createdAt: new Date(Date.now() - ago * 1000), upvotes: Array.from({ length: hearts }, id), reports });
    let list;
    t.mock.method(Comment, 'aggregate', () => ({ exec: async () => list }));
    for (const [rows, text] of [
        [[row(1, 0), row(2, 3), row(3, 3)], '2'], [[row(1, 0), row(2, 0)], '1'],
        [[row(1, 0), row(2, 5, { pending: true })], '1'], [[row(1, 0), row(2, 5, { pending: false, kept: true })], '2'],
        [[row(1, 4, { pending: true })], undefined], [[], undefined]
    ]) {
        game.invalidate();
        list = rows;
        const { body } = await call();
        assert.equal(body.line?.text, text);
        if (text) assert.deepEqual(Object.keys(body.line), ['id', 'picture', 'text']);
        assert.deepEqual(body.data.map(one => one.text), rows.map(one => one.content), 'the box keeps its order');
    }
    list = [row(1, 1)];
    for (const query of [{ topic, limit: '30', before: Date.now() + '-' + id() }, { from: 'ja' }]) {
        t.mock.method(Comment, 'countDocuments', async () => 1);
        assert.ok(!('line' in (await call('GET', query)).body), 'older comments and the list for the community have no first screen');
    }
});

test('accounts only, no anonymous or threaded route around limits, no points, one event and one exact count per save', async t => {
    game.invalidate();
    t.after(() => game.invalidate());
    const reads = t.mock.method(Comment, 'aggregate', () => ({ exec: async () => [] }));
    assert.equal((await call()).body.data.length, 0);
    const counts = new Map();
    let muted = true;
    t.mock.method(User, 'findById', () => ({ ...owner, mutedUntil: muted ? new Date(Date.now() + 60000) : null }));
    t.mock.method(Bucket, 'findOneAndUpdate', (filter, update, options) => ({ lean() {
        const old = counts.get(filter._id) || 0;
        assert.ok(options.upsert && update.$inc.count === 1);
        if (old >= filter.count.$lt) return null;
        counts.set(filter._id, old + 1);
        return { count: old + 1 };
    } }));
    const created = t.mock.method(Comment, 'create', async fields => {
        const row = new Comment({ ...fields, createdAt: new Date() });
        await row.validate();
        return row;
    });
    const send = (content, extra = {}) => call('POST', {}, { content, topic, ...extra }, owner);
    assert.equal((await call('POST', {}, { topic, content: '1' })).code, 401);
    assert.equal((await send('1')).code, 403);
    muted = false;
    for (const extra of [{ isAnonymous: true }, { parentId: String(id()) }, { topic: 'ja-rare-' + (dayNumber() - 1) }]) assert.equal((await send('1', extra)).code, 400);
    const term = require('../data/blocked-ja.json').inside.find(value => require('../lib/talk-ja').blocked(value));
    for (const [bad, code] of [['', 'empty'], ['x'.repeat(81), 'long'], ['DM me', 'contact'], ['小５です', 'contact'], [term, 'words']]) {
        assert.equal((await send(bad)).body.code, code);
    }
    assert.equal(created.mock.callCount(), 0);
    for (const text of ['1', '2', '3']) {
        const result = await send(text);
        assert.equal(result.code, 201);
        assert.equal(result.body.data.mine, true);
        assert.equal(result.body.data.text, text);
        assert.ok(!('reward' in result.body));
    }
    assert.equal((await send('4')).body.code, 'many');
    assert.equal((await send('5')).body.code, 'slow');
    assert.equal(created.mock.callCount(), 3);
    assert.equal((await call()).body.data.length, 3);
    assert.equal(reads.mock.callCount(), 1);
    assert.equal(rewards.mock.callCount(), 0);
    assert.equal(events.mock.callCount(), 3);
    assert.ok(events.mock.calls.every(item => item.arguments[0] === 'comment' && item.arguments[1].target === topic));
    assert.equal(Object.values(relay.waiting().waiting)[0].ja_talk_post, 3);
});

test('a heart changes the shared copy, a downvote is refused and author deletion evicts it', async t => {
    game.invalidate();
    t.after(() => game.invalidate());
    const row = { _id: id(), authorId: owner._id, topic, targetType: 'game', content: '7', createdAt: new Date(), upvotes: [], people: [owner] };
    const list = [row];
    const reads = t.mock.method(Comment, 'aggregate', () => ({ exec: async () => list }));
    t.mock.method(User, 'findById', who => String(who) === String(owner._id) ? owner : other);
    t.mock.method(Comment, 'findById', () => row);
    t.mock.method(Comment, 'deleteOne', async () => list.splice(0));
    t.mock.method(Bucket, 'findOneAndUpdate', () => ({ lean: async () => ({ count: 1 }) }));
    t.mock.method(Comment, 'findOneAndUpdate', async (query, update) => {
        if (query.targetType?.$ne === 'game') return null;
        assert.ok(update[0].$set.upvotes.$cond);
        row.upvotes = row.upvotes.length ? [] : [other._id];
        return row;
    });
    const query = { id: String(row._id) };
    assert.equal((await call()).body.data[0].hearts, 0);
    assert.equal((await call('PATCH', query, { action: 'downvote' }, other)).code, 404);
    for (const hearted of [true, false]) {
        assert.equal((await call('PATCH', query, { action: 'upvote' }, other)).body.hearted, hearted);
        assert.equal((await call('GET', { topic }, null, other)).body.data[0].hearted, hearted);
        assert.equal((await call()).body.data[0].hearts, Number(hearted));
    }
    assert.equal(reads.mock.callCount(), 1);
    assert.equal((await call('DELETE', query, null, other)).code, 403);
    assert.equal((await call('DELETE', query, null, owner)).code, 200);
    assert.equal((await call()).body.data.length, 0);
    assert.equal(reads.mock.callCount(), 2);
});

test('a successful guest report replaces a warm snapshot, including when the server hides the post', async t => {
    game.invalidate();
    t.after(() => game.invalidate());
    const row = { _id: id(), authorId: owner._id, targetType: 'game', topic, content: '7',
        people: [owner], createdAt: new Date(), reports: {}, upvotes: [] };
    const reads = t.mock.method(Comment, 'aggregate', () => ({ exec: async () => row.isHidden ? [] : [row] }));
    t.mock.method(Bucket.collection, 'findOneAndUpdate', async () => ({ allowed: true }));
    t.mock.method(User, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
    t.mock.method(Comment, 'find', () => ({ lean: async () => [] }));
    t.mock.method(require('../lib/news'), 'forgetPosts', async () => {});
    t.mock.method(Comment, 'findOneAndUpdate', (query, pipeline) => ({ lean: async () => {
        assert.equal(query.isHidden.$ne, true);
        const [sum, threshold] = pipeline[1].$set.isHidden.$gte;
        assert.equal(threshold, 3);
        assert.deepEqual(sum.$add[1].$cond[0], { $eq: ['$targetType', 'game'] });
        const guestMarks = [...(row.reports.guestMarks || []), query['reports.guestMarks'].$ne];
        row.reports = { pending: true, guestMarks, guests: guestMarks.length };
        row.isHidden = guestMarks.length >= threshold;
        return row;
    } }));
    const reports = require('../lib/reports');
    const read = async session => (await call('GET', { topic }, null, null, comments, session)).body.data;
    assert.equal((await read(guest))[0].reported, false);
    // The second one is the first phone again, in a new tab without its cookie.
    for (const [session, phone] of [[guest, 'one'], ['d'.repeat(36), 'one'], ['b'.repeat(36), 'two'], ['c'.repeat(36), 'three']]) {
        const answer = await call('POST', { action: 'report' }, { type: 'comment', id: String(row._id) }, null,
            (req, res) => reports.handle(req, res, null), session, phone);
        assert.equal(answer.code, 200);
        assert.equal(row.reports.guests, { a: 1, d: 1, b: 2, c: 3 }[session[0]]);
        if (session[0] === 'd') continue;
        const current = await read(session);
        if (session[0] === 'c') assert.equal(current.length, 0);
        else {
            assert.equal(current[0].reported, true);
            assert.equal((await read())[0].reported, false);
        }
    }
    assert.equal(reads.mock.callCount(), 4);
});

test('English threads, defaults and counts exclude the game, From Japan alone requests a rolling count', async t => {
    const filters = [], counts = [];
    t.mock.method(require('../lib/threads'), 'roots', async (model, filter) => { filters.push(filter); return []; });
    t.mock.method(require('../lib/threads'), 'discussion', async () => []);
    t.mock.method(require('../lib/threads'), 'ancestry', async () => [{ targetType: 'game' }]);
    t.mock.method(Comment, 'countDocuments', async query => { counts.push(query); return 0; });
    assert.equal((await call('GET', {})).body.count, 0);
    assert.equal((await call('GET', { feed: 'true' }, null, null, chat)).body.total, 0);
    assert.equal((await call('GET', { thread: String(id()) })).code, 404);
    assert.equal(filters.length, 2);
    assert.equal(counts.length, 2);
    for (const filter of [...filters, ...counts]) assert.deepEqual(filter.targetType, { $ne: 'game' });
    assert.match(source('api/community.js'), /Comment\.countDocuments\(\{ isHidden: false, targetType: \{ \$ne: 'game' \}/);
    const now = Date.now();
    t.mock.method(Date, 'now', () => now);
    t.mock.method(Comment, 'aggregate', pipeline => ({ exec: async () => {
        assert.ok(pipeline[0].$match.topic.$in.includes(topic));
        return [{ _id: id(), authorId: owner._id, people: [owner], createdAt: new Date(now), content: '7', topic, upvotes: [] }];
    } }));
    const result = await call('GET', { from: 'ja' });
    assert.equal(result.body.data[0].game, require('../astro/src/lib/heard.mjs').TITLE);
    assert.equal(result.body.data[0].date, dateKey(dayNumber()));
    assert.equal(+counts[2].createdAt.$gte, now - DAY);
    assert.equal(counts[2].targetType, 'game');
    assert.match(source('astro/src/pages/community.astro'), /data-from-japan[^>]*>From Japan</);
    assert.match(source('astro/src/scripts/japan-feed.js'), /lang="ja"/);
});

test('a draft waits through sign-up in this tab, for the same round only, without sending', t => {
    const saved = new Map();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
        getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key)
    } });
    t.after(() => { if (original) Object.defineProperty(globalThis, 'sessionStorage', original); else delete globalThis.sessionStorage; });
    const value = words["How were today's seven?"];
    assert.ok(talkDraft(42).write(value));
    assert.equal(talkDraft(43).read(), '');
    assert.equal(talkDraft(42).read(), value);
    assert.equal(talkDraft(42).read(), value);
    assert.ok(talkDraft(42).write(''));
    assert.equal(talkDraft(42).read(), '');
    const js = source('astro/src/scripts/ja-talk.js');
    assert.match(js, /send\.focus/);
    assert.ok(js.indexOf('draft.write(field.value)') < js.indexOf('await joinHere('));
    assert.ok(js.indexOf("await request('', 'POST'") > js.indexOf('form.onsubmit'));
    const page = source('astro/src/components/RareAbroad.astro');
    assert.match(page, /code === 'ja' && !endless && <div id="ja-talk" hidden/);
    assert.ok(page.indexOf('<RareSpawn ') < page.indexOf('id="ja-talk"') && page.indexOf('id="ja-talk"') < page.indexOf('<JapaneseShelf '));
});
