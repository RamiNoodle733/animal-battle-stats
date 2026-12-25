'use strict';

// /api/remind and /api/live on a running site, without leaving anything behind: SITE=https://animalbattlestats.com for the live one.
// What it does with a reminder: test/remind.test.js. How a browser asks for one: scripts/extreme-diff-play.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const ask = (body, headers = {}) => fetch(`${SITE}/api/remind`, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers }, body: JSON.stringify(body) });

test('a browser gets our open key, the same one every time', async () => {
    const first = await ask();
    assert.equal(first.status, 200);
    assert.match(first.headers.get('cache-control'), /no-store/);
    const { key } = await first.json();
    assert.equal(Buffer.from(key, 'base64url').length, 65);
    assert.equal((await (await ask()).json()).key, key);
});

test('only our own pages switch it on or off, and nothing odd gets in', async () => {
    const nobody = { off: 'https://fcm.googleapis.com/fcm/send/nobody-has-this-address' };
    assert.equal((await ask(nobody)).status, 200);
    assert.equal((await ask(nobody, { Origin: 'https://example.com' })).status, 403);
    assert.equal((await ask({ subscription: { endpoint: 'https://example.com/x', keys: { p256dh: 'x', auth: 'x' } }, at: Date.now() + 60000, lang: 'en', day: 1, streak: 1 })).status, 400);
    assert.equal((await ask({ off: 'x'.repeat(5000) })).status, 413);
});

test('whether our own stream is on gets an answer, and a link only while it is', async () => {
    const answer = await fetch(`${SITE}/api/live`);
    assert.equal(answer.status, 200);
    const { build, link, until } = await answer.json();
    assert.equal(typeof build, 'string', 'the Worker answers, not the site in its place');
    if (link) assert.ok(link.startsWith('https://www.youtube.com/') && until > Date.now());
});

test('the file that shows it is at the root of the site', async () => {
    const answer = await fetch(`${SITE}/sw.js`);
    assert.equal(answer.status, 200);
    assert.match(answer.headers.get('content-type'), /javascript/);
    assert.match(await answer.text(), /showNotification/);
});
