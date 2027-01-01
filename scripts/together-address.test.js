'use strict';

// /api/together on the running Workers, in Cloudflare's own engine: the answers really come one by one, the visitor's place and cookie
// go along, and a count or a visit arrives although nobody waits for it. The server behind them stands here, on port 8798.
// Against the live site it only asks and leaves nothing behind: SITE=https://animalbattlestats.com node --test scripts/together-address.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const local = SITE.includes('127.0.0.1');
const post = (calls, headers = {}) => fetch(SITE + '/api/together', { method: 'POST', headers: { Origin: SITE, ...headers }, body: JSON.stringify(calls) });
const seen = [];
let server;
before(async () => {
    if (!local) return;
    server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (part) => { body += part; }).on('end', async () => {
            seen.push({ url: req.url, headers: req.headers, body });
            if (/=(world|notify)$/.test(req.url)) await new Promise((done) => setTimeout(done, 1500));
            res.writeHead(200, { 'Content-Type': 'application/json', 'X-Game-Day': '11', ...(req.url.endsWith('=me') && { 'Set-Cookie': ['abs_one=1; Path=/', 'abs_two=2; Path=/'] }) });
            res.end(JSON.stringify({ for: req.url }));
        });
    });
    await new Promise((ready, wrong) => server.on('error', wrong).listen(8798, '127.0.0.1', ready));
});
after(() => { server?.closeAllConnections(); server?.close(); });

// The lines of an answer and how many milliseconds after the question each one came.
async function lines(calls, headers) {
    const began = Date.now(), answer = await post(calls, headers), all = [], words = new TextDecoder();
    assert.equal(answer.status, 200);
    let text = '';
    for await (const part of answer.body) {
        const now = (text + words.decode(part, { stream: true })).split('\n');
        text = now.pop();
        for (const line of now) all.push({ ...JSON.parse(line), after: Date.now() - began });
    }
    return { answer, all: all.sort((a, b) => a.i - b.i) };
}

test('who somebody is and whether the stream is on come back as two lines of one answer', async () => {
    const { answer, all: [me, live] } = await lines([{ m: 'GET', u: '/api/auth?action=me', h: { 'X-Clock': '-540', Accept: 'application/json' } }, { m: 'GET', u: '/api/live' }]);
    assert.match(answer.headers.get('cache-control'), /no-store/);
    assert.deepEqual([me.s, live.s], [200, 200]);
    assert.ok(Number(me.h['x-game-day']) >= 11 && Math.abs(Date.parse(me.h.date) - Date.now()) < 120000);
    assert.equal(typeof JSON.parse(live.b).build, 'string');
    if (!local) assert.equal(JSON.parse(me.b).data.user, null);
    assert.equal((await post([{ m: 'GET', u: '/api/live' }], { Origin: 'https://example.com' })).status, 403);
    assert.equal((await post([{ m: 'POST', u: '/api/auth?action=signup' }])).status, 400);
});

test('a slow answer holds up nobody, and a visit arrives although nobody waits for it', { skip: !local && 'only against our own Workers here' }, async () => {
    seen.length = 0;
    const { answer, all } = await lines([{ m: 'POST', u: '/api/animals?action=notify', h: { 'Content-Type': 'application/json' }, b: '{"page":"/Ō"}' }, { m: 'GET', u: '/api/auth?action=world', h: { 'X-Zone': 'Asia/Tokyo' } },
        { m: 'GET', u: '/api/auth?action=me' }], { Cookie: 'abs_auth_token=mine' });
    const [world, me] = all;
    assert.deepEqual([world.i, me.i], [1, 2]);
    assert.ok(me.after < 1200 && world.after >= 1400, `${me.after} and ${world.after} ms`);
    assert.deepEqual(answer.headers.getSetCookie(), ['abs_one=1; Path=/', 'abs_two=2; Path=/']);
    const [asked, told, visit] = ['=me', '=world', '=notify'].map((end) => seen.find(({ url }) => url.endsWith(end)));
    assert.equal(asked.headers.cookie, 'abs_auth_token=mine');
    assert.ok(asked.headers['x-abs-client-country'], 'the visitor’s place goes along');
    assert.equal(told.headers['x-zone'], 'Asia/Tokyo');
    assert.equal(visit.body, '{"page":"/Ō"}');
});

test('several counts go up by one each in one request', { skip: !local && 'nothing is counted on the live site' }, async () => {
    const names = ['zoo_open_hogle', 'zoo_guess_hogle', 'zoo_done_hogle'];
    const read = async () => { const days = Object.values((await (await fetch(SITE + '/api/tally')).json()).days); return names.map((name) => days.reduce((sum, day) => sum + (day[name] || 0), 0)); };
    const were = await read();
    assert.equal((await post([{ m: 'POST', u: '/api/tally', b: names.join(' ') }])).status, 204);
    for (let turn = 0; turn < 30 && String(await read()) === String(were); turn += 1) await new Promise((done) => setTimeout(done, 100));
    assert.deepEqual(await read(), were.map((n) => n + 1));
});
