'use strict';

// node scripts/past-the-worker.proof.cjs "mongodb://127.0.0.1:27017/abs-past-test"   (OPENSSL=path, CHROME_CHANNEL=chrome)
// Somebody signs up while Cloudflare's share of the day is used up, plays on, and has their cookie once the Worker is back
// (astro/src/scripts/together.js, server/standalone.js, handleMe in api/auth.js). Both addresses are this machine, with the
// browser's real rules for two sites. Use a fresh local test database. Nothing is dropped.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const https = require('node:https');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+-test(?:\?|$)/.test(uri)) {
    console.error('Give a local MongoDB database whose name ends in -test.');
    process.exit(1);
}
const SECRET = randomBytes(32).toString('hex');
Object.assign(process.env, { MONGODB_URI: uri, JWT_SECRET: randomBytes(32).toString('hex'), NODE_ENV: 'production', ABS_CANONICAL_HOST: 'animalbattlestats.com',
    ABS_EDGE_SECRET: SECRET, ABS_CLIENT_IP_HEADER: 'cf-connecting-ip' });
const User = require('../lib/models/User');
const { handle } = require('../server/standalone');
const { letters } = require('./made-up-names.cjs');
setTimeout(() => { console.error('too slow, last step: ' + step); process.exit(1); }, 90000).unref();
let step = 'certificate', over = true;

async function proof() {
    const folder = mkdtempSync(join(tmpdir(), 'abs-past-'));
    execFileSync(process.env.OPENSSL || 'openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', join(folder, 'key'), '-out', join(folder, 'cert')], { stdio: 'ignore' });
    const safe = { key: readFileSync(join(folder, 'key')), cert: readFileSync(join(folder, 'cert')) };
    rmSync(folder, { recursive: true });
    const { outputFiles: [script] } = await require('esbuild').build({ entryPoints: [join(__dirname, '../astro/src/scripts/together.js')], bundle: true, minify: true, format: 'esm', write: false });

    const asked = [];
    const site = https.createServer(safe, (req, res) => {
        if (!req.url.startsWith('/api/')) return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>x</title><script type="module">${script.text}</script>`);
        asked.push('Worker ' + req.url);
        if (over) return res.writeHead(429, { 'Content-Type': 'text/html; charset=UTF-8' }).end('<!doctype html><title>Error 1027</title>');
        if (req.url === '/api/together') return res.writeHead(404).end();
        Object.assign(req.headers, { 'x-abs-edge-secret': SECRET, 'x-abs-client-ip': '203.0.113.9', 'x-abs-client-country': 'JP' });
        return handle(req, res);
    });
    const backend = https.createServer(safe, (req, res) => {
        asked.push('backend ' + req.method + ' ' + req.url);
        req.headers['cf-connecting-ip'] = '203.0.113.9';
        return handle(req, res);
    });
    for (const server of [site, backend]) await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    await require('../lib/mongodb').connectToDatabase();
    await User.init();

    step = 'browser';
    const browser = await require('playwright').chromium.launch({ channel: process.env.CHROME_CHANNEL, args: ['--disable-gpu', '--ignore-certificate-errors',
        `--host-resolver-rules=MAP animalbattlestats.com:443 127.0.0.1:${site.address().port},MAP animal-battle-stats.onrender.com:443 127.0.0.1:${backend.address().port},MAP * ~NOTFOUND`] });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    const page = await context.newPage();
    const open = () => page.goto('https://animalbattlestats.com/ja/rare-spawn');
    const ask = (action, body) => page.evaluate(async ([action, body]) => {
        const answer = await fetch('/api/auth?action=' + action, { method: body ? 'POST' : 'GET', credentials: 'same-origin', body: body && JSON.stringify(body),
            headers: { 'X-Clock': '-540', 'X-Zone': 'Asia/Tokyo', Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) } });
        return { status: answer.status, day: answer.headers.get('X-Game-Day'), date: answer.headers.get('Date'), body: await answer.json().catch(() => null), key: localStorage.getItem('abs:key') };
    }, [action, body]);
    const cookie = async () => (await context.cookies('https://animalbattlestats.com')).find(({ name }) => name === 'abs_auth_token');

    step = 'signing up past the Worker';
    await open();
    const guest = await ask('me');
    assert.deepEqual([guest.status, guest.body.data.user, guest.key], [200, null, null]);
    assert.ok(Number.isInteger(Number(guest.day)) && Date.parse(guest.date) > 0, 'the page reads the day and the time');
    const username = 'Heron' + letters(6);
    const made = await ask('signup', { username, quick: true });
    assert.deepEqual([made.status, made.body?.data?.user?.username], [201, username], JSON.stringify(made.body));
    assert.equal(made.key, made.body.data.token);
    assert.equal(await cookie(), undefined);
    assert.equal(await User.countDocuments({ username }), 1);

    step = 'the next page, still past it';
    await open();
    await page.evaluate(() => localStorage.setItem('abs:in', '1'));
    assert.equal((await ask('me')).body.data.user.username, username);

    step = 'the Worker is back';
    over = false;
    await open();
    const back = await ask('me');
    assert.deepEqual([back.body.data.user.username, back.key], [username, null]);
    const kept = await cookie();
    assert.ok(kept && kept.httpOnly && kept.secure && kept.sameSite === 'Lax', JSON.stringify(kept));
    await open();
    assert.equal((await ask('me')).body.data.user.username, username, 'the cookie alone is enough');
    assert.equal(asked.at(-1), 'Worker /api/auth?action=me');

    step = 'used up again, with a cookie only';
    over = true;
    await open();
    assert.equal((await ask('me')).status, 429, 'an account the backend can’t recognize there is not taken for a guest');

    step = 'logging out';
    over = false;
    await open();
    assert.equal((await ask('logout', {})).status, 200);
    assert.equal(await cookie(), undefined);
    await browser.close();
    console.log('Past the Worker: signed up, played on, came back with the cookie.\n' + asked.join('\n'));
}
proof().then(() => process.exit(0), (error) => { console.error(step + ': ' + error.stack); process.exit(1); });
