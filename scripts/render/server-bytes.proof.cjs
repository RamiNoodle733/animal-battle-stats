'use strict';

// Run from either checkout, using the same script and a fresh local replica set database each time:
// node scripts/render/server-bytes.proof.cjs mongodb://127.0.0.1:27017/abs-bytes-test
// No browser, external calls, drops or cleanup of somebody else's data. The site and the direct
// host share one HTTP listener. Worker batches arrive at the server as separate requests.
const { randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { createRequire, registerHooks } = require('node:module');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const zlib = require('node:zlib');
const local = createRequire(path.resolve('package.json'));
const source = name => readFileSync(path.resolve('astro/src/scripts/' + name + '.js'), 'utf8');
const site = 'https://animalbattlestats.com';
const device = { 'X-Clock': '-540', 'X-Zone': 'Asia/Tokyo', Accept: 'application/json' };
const japan = '/ja/rare-spawn';
const host = '127.0.0.1';
const secret = () => randomBytes(32).toString('hex');
let step = 'local database';
function check(ok, why) {
    if (!ok) throw new Error(why);
}

function target(uri) {
    const match = /^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::(\d+))?\/[\w-]+-test(?:\?[\w.=&-]+)?$/.exec(uri);
    if (!match) return null;
    for (const [key, value] of new URL(uri).searchParams) {
        if (key === 'replicaSet' && /^[\w.-]+$/.test(value)) continue;
        if (key !== 'directConnection' || value !== 'true') return null;
    }
    return Number(match[1] || 27017);
}

// A source checkout may have no dist. Use the very same animal data endpoint as the build.
async function offline(url) {
    if (String(url) === site + '/api/tally') return Response.json({ rows: 0 }); // provider health probe
    check(String(url).endsWith('/data/animals-lite.json'), 'unexpected external request');
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        const { GET } = await import(pathToFileURL(path.resolve('astro/src/pages/data/animals-lite.json.js')).href);
        return GET();
    } finally {
        hooks.deregister();
    }
}

async function games(now = Date.now()) {
    const day = local('./lib/game-day.mjs').dateAt(now, -540);
    const { questionsOn, roundOf } = local('./astro/src/lib/rare-day.mjs');
    const { plan } = local('./data/rare/abroad/ja/game.json');
    const ladders = local('./data/rare/abroad/ja/ladders.json');
    const distances = [];
    const rounds = [null, 'm23456', 'm6789b'].map(code => {
        const used = new Set();
        const typed = (code ? roundOf(code, plan) : questionsOn(day, plan)).map(id => {
            const [name] = ladders[id].find(([word]) => !used.has(word));
            used.add(name);
            return name;
        });
        const round = local('./lib/rare').replay({ day, tongue: 'ja', typed }, code, true);
        check(round, 'invalid names');
        distances.push(round.points);
        return { game: 'rare', d: day, tongue: 'ja', typed, ...(code && { code }) };
    });
    const extreme = local('./lib/extreme');
    const fighters = await extreme.loadFighters();
    const { deal, answers } = local('./astro/src/lib/extreme-diff.mjs');
    const roster = local('./lib/extreme-roster.mjs').forDay(fighters, day);
    const picks = answers(local('./js/battle-engine.js'), roster, deal(day, local('./data/extreme-diff-fighters.json'))).map(one => one.slug);
    const game = extreme.replay({ day, picks }, fighters);
    check(picks.length === 7 && game, 'invalid fights');
    return { day, rounds, picks, distances, score: game.score };
}

// Count outgoing bytes, including framing and handshakes on new pool sockets. Never count
// database replies, request bodies, or writes to our HTTP listener as MongoDB traffic.
function meter(port) {
    const sockets = new Set();
    const connect = net.Socket.prototype.connect;
    net.Socket.prototype.connect = function (...args) {
        this.once('connect', () => { if (this.remotePort === port) sockets.add(this); });
        return connect.apply(this, args);
    };
    return () => [...sockets].reduce((sum, socket) => sum + socket.bytesWritten, 0);
}

async function start(uri, port) {
    const edge = secret();
    Object.assign(process.env, { MONGODB_URI: uri, JWT_SECRET: secret(), NODE_ENV: 'production',
        ABS_CANONICAL_HOST: new URL(site).hostname, ABS_EDGE_SECRET: edge, ABS_CLIENT_IP_HEADER: 'cf-connecting-ip' });
    global.fetch = offline;
    const mongoose = local('mongoose');
    const probe = new mongoose.mongo.MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 3000 });
    await probe.connect();
    step = 'checking for a local replica set and an empty database';
    const hello = await probe.db().admin().command({ hello: 1 });
    check(hello.setName && hello.isWritablePrimary && !await probe.db().listCollections({}, { nameOnly: true }).hasNext(), 'need a fresh local primary');
    await probe.close();

    const written = meter(port);
    const connect = mongoose.connect.bind(mongoose);
    // Our database doesn't compress commands. Force the same on local servers that support zlib.
    mongoose.connect = (address, options) => connect(address, { ...options, directConnection: true, compressors: [], monitorCommands: true });
    const { handle } = local('./server/standalone');
    step = 'warming the database and indexes';
    await local('./lib/mongodb').connectToDatabase();
    await local('./lib/indexes').startIndexes();
    const pending = [];
    globalThis[Symbol.for('@vercel/request-context')] = { get: () => ({ waitUntil(job) { pending.push(Promise.resolve(job)); } }) };
    let counts;
    mongoose.connection.getClient().on('commandStarted', ({ commandName: name }) => {
        if (counts) counts.commands[name] = (counts.commands[name] || 0) + 1;
    });
    const server = http.createServer((req, res) => {
        const socket = req.socket;
        const before = socket.bytesWritten;
        res.once('finish', () => {
            counts.answers++;
            counts.answerBytes += socket.bytesWritten - before;
        });
        handle(req, res).catch(() => res.destroy());
    });
    await new Promise(resolve => server.listen(0, host, resolve));
    const send = client(server.address().port, edge);
    async function scene(label, play) {
        step = label;
        counts = { commands: {}, answers: 0, answerBytes: 0 };
        const before = written();
        await play();
        do {
            await Promise.all(pending.splice(0));
            await new Promise(resolve => setImmediate(resolve));
        } while (pending.length);
        const dbBytes = written() - before;
        const { commands, answers, answerBytes } = counts;
        counts = null;
        check(answers && answerBytes && (!Object.keys(commands).length || dbBytes > 0), 'meter did not see traffic');
        process.stdout.write(label + ' commands=' + JSON.stringify(commands) + ' dbBytes=' + dbBytes
            + ' answers=' + answers + ' answerBytes=' + answerBytes + '\n');
    }
    return { send, scene, server, mongoose, visitor: () => client(server.address().port, edge) };
}

function client(port, edge) {
    const directHost = local('./data/quiet-guests.mjs').SERVER;
    let cookie;
    const preflight = new Set();
    function request(url, method, headers, body) {
        return new Promise((resolve, reject) => {
            const req = http.request({ host, port, path: url, method, headers }, res => {
                const chunks = [];
                res.on('data', chunk => chunks.push(chunk));
                res.on('error', reject);
                res.on('end', () => {
                    let data = Buffer.concat(chunks);
                    if (res.headers['content-encoding'] === 'br') data = zlib.brotliDecompressSync(data);
                    if (res.headers['content-encoding'] === 'gzip') data = zlib.gunzipSync(data);
                    const session = res.headers['set-cookie']?.find(row => row.startsWith('abs_auth_token='));
                    if (session) cookie = session.split(';')[0];
                    resolve(new Response(data.length ? data : null, { status: res.statusCode, headers: res.headers }));
                });
            });
            req.on('error', reject);
            req.end(body);
        });
    }
    return async function send(u, { method = 'GET', headers = {}, body, expected } = {}) {
        if (method === 'HEAD') return new Response(null, { headers: { Date: new Date().toUTCString() } }); // static page at the edge
        const direct = u.startsWith(directHost + '/');
        const url = direct ? u.slice(directHost.length) : u;
        check(url.startsWith('/api/'), 'unexpected path');
        const ip = '203.0.113.9';
        const common = { origin: site, 'accept-encoding': 'br, gzip', 'user-agent': 'Mozilla/5.0 (Android; Mobile)',
            ...(direct ? { host: new URL(directHost).hostname, 'cf-connecting-ip': ip }
                : { host: new URL(site).hostname, 'x-abs-edge-secret': edge, 'x-abs-client-ip': ip, 'x-abs-client-country': 'JP', ...(cookie && { cookie }) }) };
        const extra = Object.keys(headers).filter(key => !/^accept$/i.test(key) && !(key.toLowerCase() === 'content-type' && /^text\/plain/.test(headers[key])));
        const key = method + url + extra.join();
        if (direct && extra.length && !preflight.has(key)) {
            const answer = await request(url, 'OPTIONS', { ...common, 'access-control-request-method': method, 'access-control-request-headers': extra.join(',') });
            check(answer.status === 204, 'preflight');
            preflight.add(key);
        }
        const answer = await request(url, method, { ...common, ...headers }, body);
        if (expected ? answer.status !== expected : !answer.ok) {
            step += ' ' + method + ' ' + url.split('&')[0] + ' HTTP ' + answer.status;
            throw new Error('request failed');
        }
        return answer;
    };
}

// Run the checkout's own guest routing, sampling, timers and visit script. A sampled browser
// exercises both telemetry and the raw daily answers. No artificial three-minute sleep.
function page(send, pathname, signed = false) {
    const small = pathname === japan;
    let now = Date.now();
    const jobs = [], events = {}, timers = new Set();
    const on = (event, fn) => (events[event] ||= []).push(fn);
    const fire = name => (events[name] || []).forEach(fn => fn({}));
    const store = () => ({
        getItem(key) { return this[key] ?? null; },
        setItem(key, value) { this[key] = String(value); },
        removeItem(key) { delete this[key]; }
    });
    const localStorage = Object.assign(store(), { 'abs:lot': '0.01', ...(signed && { 'abs:in': '1' }) });
    const document = { visibilityState: 'visible', addEventListener: on, querySelector: selector => selector === '[data-player-chip]' || !small };
    // A signed-in leave can start a direct fetch inside sendBeacon. Wait for it too.
    function dispatch(...args) {
        const job = send(...args);
        jobs.push(job);
        return job;
    }
    const window = { addEventListener: on, fetch: dispatch };
    const navigator = {
        language: 'ja', userAgent: 'Mobile',
        sendBeacon(u, data) {
            const body = typeof data === 'string' ? data : data.words;
            dispatch(u, { method: 'POST', body, headers: { 'Content-Type': data.type || 'text/plain;charset=UTF-8' } });
            return true;
        }
    };
    const context = vm.createContext({
        window, navigator, localStorage, sessionStorage: store(), document, screen: { width: 390, height: 844 },
        location: { hostname: new URL(site).hostname, pathname, search: '', href: site + pathname },
        Response, Blob, URL, crypto: { randomUUID }, addEventListener: on,
        fetch: (...args) => window.fetch(...args),
        Date: { now: () => now, parse: Date.parse },
        setTimeout(fn, ms) { const entry = { fn, at: now + ms }; timers.add(entry); return entry; },
        clearTimeout: timer => timers.delete(timer), setInterval: () => 1, clearInterval() {},
        names: local('./data/quiet-guests.mjs'), ...local('./astro/src/lib/quiet-guest.mjs'), ...local('./lib/game-day.mjs')
    });
    function run(name) {
        const code = source(name).replace(/^import .+;[ \t]*\r?$/gm, '').replace(/^export /gm, '');
        vm.runInContext('(() => {\n' + code + '\n})();', context, { filename: name + '.js' });
    }
    if (small) run('quiet-guest');
    async function drain() {
        do {
            await new Promise(resolve => setImmediate(resolve));
            await Promise.all(jobs.splice(0));
        } while (jobs.length);
    }
    async function auth(action, body) {
        const headers = { ...device, ...(body && { 'Content-Type': 'application/json' }),
            ...(!small && action === 'me' && { 'X-Extreme': '1' }),
            ...(window.ABS_TOKEN && (body || action !== 'world') && { Authorization: 'Bearer ' + window.ABS_TOKEN }) };
        const reply = await window.fetch('/api/auth?action=' + action, {
            method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body)
        });
        const result = await reply.json();
        check(reply.ok && result.success !== false, 'auth response');
        return result.data ?? result;
    }
    return {
        auth,
        async arrive() {
            run('track');
            const who = await auth('me');
            check(!!who.user === signed, 'wrong session');
            window.ABS_USER = who.user;
            window.ABS_TOKEN = who.token;
            fire(signed ? 'abs:user' : 'abs:guest');
            await drain();
        },
        count(words) { navigator.sendBeacon('/api/tally', words); },
        async tick(ms) {
            now += ms;
            for (const timer of timers) if (timer.at <= now) {
                timers.delete(timer);
                timer.fn();
            }
            await drain();
        },
        async leave() {
            document.visibilityState = 'hidden';
            fire('visibilitychange');
            fire('pagehide');
            await drain();
        }
    };
}

async function play({ send, scene }, { day, rounds, picks, distances }) {
    const daily = { day, tongue: 'ja', typed: rounds[0].typed };
    const said = 'said_' + day + '_' + daily.typed.map(word => word.replace(/ /g, '~')).join('|');
    const road = async (p, n) => {
        p.count('rare_start_ja');
        await p.tick(5100);
        await p.tick(35000);
        p.count('rare_finish_ja' + (n ? '' : ' ' + said));
        p.count('ja_km' + local('./astro/src/lib/ja-km.mjs').stepOfKm(distances[n]));
        await p.tick(6000);
    };
    await scene('guest-ja', async () => {
        const p = page(send, japan);
        await p.arrive();
        p.count('came_ja_rare');
        await road(p, 0);
        p.count('offer_seen');
        await p.auth('providers');
        await road(p, 1);
        await p.leave();
    });
    await scene('signup-ja', async () => {
        const p = page(send, japan); // a new browser, at the moment the overlay opens
        await p.auth('providers');
        await p.auth('name&name=');
        const username = 'Heron' + local('./scripts/made-up-names.cjs').letters(6);
        check((await p.auth('name&name=' + username)).free, 'name unavailable');
        const made = await p.auth('signup', { username, quick: true });
        check(made.user?.username === username, 'signup');
        p.count('quick_made sign_up');
        await p.leave();
    });
    await scene('account-ja', async () => {
        const p = page(send, japan, true);
        await p.arrive();
        p.count('came_ja_rare');
        await road(p, 0);
        const payment = await p.auth('rare', { games: [daily] });
        for (const n of [1, 2]) await road(p, n);
        const record = await p.auth('game-record', { rounds, best: {} });
        check(record.kept.length === 3 && !record.refused.length && !record.later.length, 'rounds missing');
        // ja-board.js opens the ranking from the payment. Only a returning player needs a GET.
        const board = payment.board || await p.auth('rare-board&day=' + day + '&tongue=ja');
        check(board.day === day && board.place === 1 && board.top.some(row => row.mine), 'missing place');
        p.count('ja_rank_open');
        await p.leave();
    });
    await scene('extreme-daily', async () => {
        const p = page(send, '/extreme-diff', true);
        await p.arrive();
        await p.auth('world');
        await p.tick(65000);
        const reward = await p.auth('extreme', { games: [{ day, picks }], rounds: [] });
        if (!reward.recorded?.includes('D' + day)) {
            const record = await p.auth('record', { rounds: [{ d: day, r: null, p: picks }] });
            check(record.kept.includes('D' + day), 'daily record missing');
        }
        const ranking = await p.auth('world', { day, picks, token: randomUUID() });
        check(ranking.finished === 1, 'missing finish');
        await send('/api/community?action=week');
        await p.leave();
    });
}

async function main(uri) {
    const port = target(uri);
    if (!port) {
        process.stderr.write('Give a fresh local replica set database ending in -test.\n');
        process.exit(1);
    }
    // Do not print app logs, request payloads, session data or connection details.
    console.log = console.warn = console.error = console.info = () => {};
    const run = await start(uri, port);
    step = 'preparing the games';
    const fixtures = await games();
    await play(run, fixtures);
    step = 'checking saved scores after measurement';
    const user = await local('./lib/models/User').findOne().lean();
    const { day } = fixtures;
    for (const [game, points] of [['rare', fixtures.distances[0]], ['extreme', fixtures.score]]) {
        const rows = user.economy[game].days.filter(row => row[0] === day);
        check(rows.length === 1 && rows[0][1] === points, 'daily score');
    }
    for (const [model, filter, total] of [
        ['SiteActivity', { accountId: user._id, eventType: 'site_visit', page: japan }, 1],
        ['GameRound', { u: user._id, game: 'rare' }, 3], ['RareFinish', { userId: user._id }, 1],
        ['ExtremeRound', { u: user._id }, 1], ['ExtremeFinish', { userId: user._id }, 1]
    ]) check(await local('./lib/models/' + model).countDocuments(filter) === total, 'missing or duplicate rows');
    run.server.close();
    await run.mongoose.disconnect();
}

if (require.main === module) {
    const fail = () => { process.stderr.write('Proof failed during ' + step + '.\n'); process.exit(1); };
    setTimeout(fail, 58000).unref();
    main(process.argv[2] || '').then(() => process.exit(0), fail);
} else module.exports = { games, offline, page, play, start, target };
