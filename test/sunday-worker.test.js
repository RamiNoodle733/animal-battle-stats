'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const secret = randomBytes(32).toString('hex');
process.env.UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
const { authorized, route } = require('../lib/sunday-mail');
const { sign, default: timer } = require('../edge/mail.mjs');

test('scheduled mail has a dedicated, fresh signature, bound to preview or send', async () => {
    const seconds = Math.floor(Date.now() / 1000);
    const signature = await sign(secret, '', seconds);
    assert.ok(authorized(signature, secret, '', seconds));
    assert.ok(!authorized(signature, secret, 'test=1', seconds));
    assert.ok(!authorized(signature, secret, '', seconds + 301));
    assert.ok(!authorized(signature, secret, '', seconds - 301));
    assert.ok(!require('../lib/backup').authorized(signature, secret, seconds));
    const res = { setHeader() {}, end() {}, json(value) { this.value = value; } };
    for (const [method, header, search] of [['POST', '', ''], ['GET', signature, ''], ['POST', signature, 'test=1']]) {
        res.statusCode = 200;
        await route({ method, headers: { 'x-abs-mail': header } }, res, secret, search);
        assert.equal(res.statusCode, 404);
    }
    const preview = await sign(secret, 'test=1');
    assert.ok(!authorized(preview, secret, ''));
    await route({ method: 'POST', headers: { 'x-abs-mail': preview } }, res, secret, 'test=1');
    assert.equal(res.value.subject, 'You came 4th this week');
    assert.ok(res.value.text.includes("38 XP more and you'd have passed TestCrow"));
});

test('only scheduled POST, manual redirects, Monday UTC runs and Monday Central overflow', async t => {
    const config = JSON.parse(fs.readFileSync(require.resolve('../edge/mail.wrangler.jsonc'), 'utf8'));
    assert.equal(config.name, 'abs-mail');
    assert.equal(config.workers_dev, false);
    assert.deepEqual(config.triggers.crons, ['20,50 0-3 * * MON', '20 4 * * MON', '0 14 * * MON', '25,55 0-4 * * TUE']);
    const env = { ...config.vars, ABS_EDGE_SECRET: secret };
    const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
        assert.equal(url, env.ABS_ORIGIN + '/api/sunday-mail');
        assert.equal(init.method, 'POST');
        assert.equal(init.redirect, 'manual');
        assert.ok(authorized(init.headers['x-abs-mail'], secret, ''));
        return Response.json({ off: true, would: 1 });
    });
    assert.deepEqual(await timer.scheduled({}, env), { off: true, would: 1 });
    const { handle } = await import('../edge/worker.mjs');
    for (const path of ['/api/sunday-mail', '/api/sunday-mail?test=1', '/api/sunday-mail/']) {
        const response = await handle(new Request('https://example.org' + path, { method: 'POST' }), env);
        assert.equal(response.status, 404);
    }
    assert.equal(fetch.mock.callCount(), 1);
});
