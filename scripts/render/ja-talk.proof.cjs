'use strict';

// node scripts/render/ja-talk.proof.cjs mongodb://127.0.0.1:27017/ja-talk-test?replicaSet=rs
// Reuse the standalone host, wire meters, local-only empty-primary guard and offline asset fixtures.
const { start, target } = require('./server-bytes.proof.cjs');
const { dateAt } = require('../../lib/game-day.mjs');
const { SERVER } = require('../../data/quiet-guests.mjs');
const { gzipSync } = require('node:zlib');

let phase = 'checking for an empty local primary';
function check(ok) { if (!ok) throw new Error('Check failed'); }

async function main(uri) {
    const port = target(uri);
    check(port);
    console.log = console.warn = console.error = console.info = () => {};
    const { send, visitor, scene, server, mongoose } = await start(uri, port);
    const other = visitor(), guest = visitor();
    const topic = 'ja-rare-' + dateAt(Date.now(), -540);
    const path = '/api/comments', list = path + '?topic=' + topic + '&clock=-540&limit=8';
    const headers = { 'X-Clock': '-540', 'Content-Type': 'application/json' };
    const ask = async (who, url, method, body, expected) => (await who(url, {
        method, headers: method ? headers : {}, body: body && JSON.stringify(body), expected
    })).json();
    const post = (content, status) => ask(send, path, 'POST', { topic, content }, status);
    const view = () => ask(guest, SERVER + list);
    const Comment = require('../../lib/models/Comment');
    const User = require('../../lib/models/User');
    const wallet = () => User.find().select('xp battlePoints').sort({ _id: 1 }).lean();
    try {
        await scene(phase = 'two accounts', async () => {
            for (const who of [send, other]) {
                const username = 'Heron' + require('../made-up-names.cjs').letters(6);
                const reply = await ask(who, '/api/auth?action=signup', 'POST', { username, quick: true });
                check(reply.success && reply.data.user.username === username);
            }
            check(await User.countDocuments() === 2);
        });
        const before = JSON.stringify(await wallet());
        const ids = [];
        await scene(phase = 'three posts and a refusal', async () => {
            check(!(await view()).data.length);
            for (const text of ['Yak', 'Bongo', 'Heron']) {
                const reply = await post(text, 201);
                check(reply.data.mine && !reply.reward && reply.data.text === text);
                ids.unshift(reply.data.id);
            }
            check((await post('Orca', 429)).code === 'many');
            const page = await view();
            check(page.data.every((row, i) => !row.mine && row.id === ids[i]) && page.data.length === 3);
            const size = gzipSync(JSON.stringify(page)).length;
            process.stdout.write('guest body gzip=' + size + ' bytes\n');
            check(size < 1500 && (await ask(guest, path + '?from=ja')).count === 3);
            check(!(await ask(guest, '/api/chat?feed=true')).total);
        });
        await scene(phase = 'hot guest reads', async () => {
            for (let i = 0; i < 10; i++) check((await view()).data.length === 3);
        });
        const [id, second, third] = ids;
        await scene(phase = 'heart on and off', async () => {
            for (const hearted of [true, false]) {
                const answer = await ask(other, path + '?id=' + id, 'PATCH', { action: 'upvote' });
                check(answer.hearted === hearted && answer.hearts === Number(hearted));
                check((await ask(other, list)).data[0].hearted === hearted);
                check((await view()).data[0].hearts === Number(hearted));
            }
        });
        await scene(phase = 'three distinct reports', async () => {
            for (const [who, left] of [[send, 3], [other, 3], [guest, 2]]) {
                check((await ask(who, '/api/auth?action=report', 'POST', { type: 'comment', id })).success);
                check((await view()).data.length === left);
            }
            check((await Comment.findById(id)).isHidden);
        });
        await scene(phase = 'author and staff deletion', async () => {
            await ask(other, path + '?id=' + second, 'DELETE', null, 403);
            await ask(send, path + '?id=' + second, 'DELETE');
            check((await view()).data.length === 1);
            const authorId = (await Comment.findById(third)).authorId;
            await User.updateOne({ _id: { $ne: authorId } }, { $set: { role: 'moderator' } });
            await ask(other, path + '?id=' + third, 'DELETE');
            check(!(await view()).data.length && !(await ask(guest, path + '?from=ja')).count);
        });
        phase = 'unchanged points and recorded events';
        check(JSON.stringify(await wallet()) === before);
        check(await require('../../lib/models/SiteActivity').countDocuments({ eventType: 'comment' }) === 3);
        check(await Comment.countDocuments() === 1);
    } finally {
        server.close();
        await mongoose.disconnect();
    }
}

const fail = () => { process.stderr.write('Japanese comments proof failed during ' + phase + '.\n'); process.exit(1); };
setTimeout(fail, 58000).unref();
main(process.argv[2] || '').then(() => process.exit(0), fail);
