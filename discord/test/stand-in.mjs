// A stand-in for Discord, for tests on this computer. It signs requests the way Discord does (Ed25519 over
// timestamp + body), answers the web API calls the Worker makes, and shows a small channel page to click in.
// It is written from Discord's docs and proves nothing about Discord's own servers.
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
export const APP = '100000000000000001';
export const SERVER = '200000000000000001';
export const CHANNEL = '300000000000000001';
export const TOKEN = 'stand-in-bot-token';
const SECRET = 'stand-in-client-secret';
const windows = process.platform === 'win32';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function standIn({ port = 3333, worker = 'http://localhost:8787' } = {}) {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const discord = {
        worker, // where requests are sent
        publicKey: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'),
        // The app as its owner made it: a name and nothing else.
        app: { id: APP, name: 'Animal Battle Stats', description: '', icon: null, bot: { id: APP, avatar: null } },
        shift: 0, // how far the pretend clock is ahead, in ms
        messages: [], commands: [], calls: [], codes: new Map(), instances: new Map(), users: new Map(),
        rules: [], // [{ method, match, status, body, delay, times }], to make Discord slow or refuse
        now: () => Date.now() + discord.shift
    };
    discord.app.verify_key = discord.publicKey;
    let last = 0;
    const id = () => String(BigInt(Date.now()) * 1000n + BigInt(last += 1));
    const shown = (message) => discord.messages.filter((other) => !other.flags).includes(message);
    discord.board = () => discord.messages.filter((message) => !message.flags);

    /* ------------------------------------------------ requests from Discord to the Worker */

    discord.signed = (body, { stamp = String(Math.floor(discord.now() / 1000)), key = privateKey } = {}) => ({
        'Content-Type': 'application/json', 'X-Signature-Timestamp': stamp,
        'X-Signature-Ed25519': sign(null, Buffer.from(stamp + body), key).toString('hex')
    });
    discord.post = (body, headers = discord.signed(body)) => fetch(`${discord.worker}/interactions`, { method: 'POST', headers, body });
    discord.member = (user, name, nick = null) => { discord.users.set(user, { id: user, username: name.toLowerCase(), global_name: name, nick }); return user; };
    discord.interaction = (user, { command, button, message, server = SERVER, channel = CHANNEL,
        options, focus, context = server ? 0 : 1, personal = !server }) => {
        const { nick, ...person } = discord.users.get(user);
        const fields = options && Object.entries(options).map(([name, value]) => ({
            name, type: name === 'how_many' ? 4 : 3, value, ...(name === focus && { focused: true })
        }));
        return JSON.stringify({
            id: id(), application_id: APP, version: 1, token: `token-${id()}`, channel_id: channel,
            ...(server ? { guild_id: server, member: { user: person, nick, permissions: '0' } } : { user: person }),
            context, authorizing_integration_owners: personal ? { 1: user } : { 0: server || '0' },
            ...(command ? { type: focus ? 4 : 2, data: { id: '1', name: command, type: 1, options: fields } } : { type: 3, data: { custom_id: button, component_type: 2 }, message: { id: message } })
        });
    };
    // Sends one and does what Discord does with the answer.
    discord.act = async (user, what, body = discord.interaction(user, what)) => {
        const response = await discord.post(body);
        const answer = await response.json();
        const { token, channel_id: channel, message } = JSON.parse(body);
        if (answer.type === 4) {
            const { guild_id, authorizing_integration_owners: owners } = JSON.parse(body);
            const hidden = guild_id && owners?.[1] && !owners[0] && what?.external === false;
            discord.messages.push({ id: id(), channel, token, user, ...answer.data, ...(hidden && { flags: 64 }) });
        }
        if (answer.type === 7) Object.assign(discord.messages.find((other) => other.id === message.id), answer.data);
        return answer;
    };

    /* ------------------------------------------------ requests from the Worker to Discord */

    const api = {
        [`PUT /applications/${APP}/commands`]: ({ body }) => {
            if (!Array.isArray(body) || body.some(c => c.integration_types.some(t => !discord.app.integration_types_config?.[t]))) {
                return [400, { message: 'Enable the installation contexts before registering commands.' }];
            }
            discord.commands = body;
            return [200, body.map((command, index) => ({ id: String(index + 1), ...command }))];
        },
        'GET /applications/@me': () => [200, discord.app],
        // Discord tries an address before it saves it: a good ping has to come back, a badly signed one has to be refused.
        'PATCH /applications/@me': async ({ body }) => {
            if (body.interactions_endpoint_url) {
                const ping = JSON.stringify({ type: 1 });
                const at = (headers) => fetch(body.interactions_endpoint_url, { method: 'POST', headers, body: ping }).then(async (response) => ({ status: response.status, body: await response.json().catch(() => null) }), () => ({ status: 0 }));
                const good = await at(discord.signed(ping));
                const bad = await at({ ...discord.signed(ping), 'X-Signature-Ed25519': '0'.repeat(128) });
                if (good.body?.type !== 1 || bad.status !== 401) return [400, { errors: { interactions_endpoint_url: 'The specified interactions endpoint url could not be verified.' } }];
            }
            return [200, Object.assign(discord.app, body)];
        },
        'PATCH /users/@me': ({ body }) => [200, Object.assign(discord.app.bot, body)],
        'GET /users/@me': ({ auth }) => {
            const user = discord.users.get(auth.replace('Bearer access-', ''));
            return user ? [200, { ...user, nick: undefined }] : [401, {}];
        },
        'POST /oauth2/token': ({ form }) => {
            const user = discord.codes.get(form.get('code'));
            discord.codes.delete(form.get('code')); // a code works once
            const good = user && form.get('client_id') === APP && form.get('client_secret') === SECRET && form.get('grant_type') === 'authorization_code';
            return good ? [200, { access_token: `access-${user}`, scope: 'identify' }] : [400, { error: 'invalid_grant' }];
        }
    };
    function answer(method, route, request) {
        const exact = api[`${method} ${route}`];
        if (exact) return exact(request);
        const [, kind, place, thing] = route.match(/^\/(channels|webhooks|applications)\/([^/]+)\/(.+)$/) || [];
        if (kind === 'webhooks') {
            const message = discord.messages.find((other) => other.token === thing.split('/')[0]);
            return message ? [200, message] : [404, { code: 10008 }];
        }
        if (kind === 'applications' && thing.startsWith('activity-instances/')) {
            const running = discord.instances.get(thing.split('/')[1]);
            return running ? [200, running] : [404, {}];
        }
        if (kind !== 'channels') return [404, {}];
        if (method === 'POST') { const message = { id: id(), channel: place, ...request.body }; discord.messages.push(message); return [200, message]; }
        const message = discord.messages.find((other) => other.id === thing.split('/')[1] && other.channel === place && shown(other));
        if (!message) return [404, { code: 10008 }];
        if (method === 'DELETE') { discord.messages.splice(discord.messages.indexOf(message), 1); return [204, null]; }
        Object.assign(message, request.body);
        return [200, message];
    }

    const server = createServer(async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString();
        const url = new URL(request.url, 'http://localhost');
        const reply = (status, body, type = 'application/json') => {
            response.writeHead(status, { 'Content-Type': type });
            response.end(body === null ? undefined : type === 'application/json' ? JSON.stringify(body) : body);
        };
        if (url.pathname.startsWith('/api/v10')) {
            const route = url.pathname.slice(8);
            const auth = request.headers.authorization || '';
            const form = request.headers['content-type']?.includes('urlencoded') ? new URLSearchParams(raw) : null;
            const body = raw && !form ? JSON.parse(raw) : null;
            discord.calls.push({ method: request.method, route, body });
            const rule = discord.rules.find((one) => one.method === request.method && one.match.test(route) && one.times !== 0);
            if (rule) {
                rule.times = (rule.times ?? Infinity) - 1;
                if (rule.delay) await pause(rule.delay);
                if (rule.status) return reply(rule.status, rule.body || {});
            }
            if (!form && !auth.startsWith('Bearer ') && auth !== `Bot ${TOKEN}`) return reply(401, { message: '401: Unauthorized' });
            return reply(...await answer(request.method, route, { body, form, auth }));
        }
        // The pretend channel (channel.html). `user` is whose phone it is.
        const user = url.searchParams.get('user');
        if (url.pathname === '/messages') return reply(200, discord.messages.filter((message) => !message.flags || message.user === user));
        if (url.pathname === '/act') { await discord.act(user, JSON.parse(raw)); return reply(200, {}); }
        if (url.pathname === '/code') { const code = `code-${id()}`; discord.codes.set(code, user); return reply(200, { code }); }
        return reply(200, readFileSync(path.join(here, 'channel.html')), 'text/html');
    });
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    discord.close = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    return discord;
}

// The real Worker under `wrangler dev`, with an empty store and the movable clock of clock.mjs.
export async function startWorker(discord, { port = 8787, vars = {} } = {}) {
    const folder = mkdtempSync(path.join(tmpdir(), 'abs-discord-'));
    const settings = {
        DISCORD_APP_ID: APP, DISCORD_PUBLIC_KEY: discord.publicKey, DISCORD_BOT_TOKEN: TOKEN, DISCORD_CLIENT_SECRET: SECRET,
        DISCORD_API: 'http://localhost:3333/api/v10', ...vars
    };
    const worker = spawn(process.execPath, [
        path.join(here, '../node_modules/wrangler/bin/wrangler.js'), 'dev', 'test/clock.mjs', '--port', String(port), '--local-upstream', `localhost:${port}`, '--persist-to', folder, '--show-interactive-dev-session=false',
        ...Object.entries(settings).flatMap(([name, value]) => ['--var', `${name}:${value}`])
    ], {
        cwd: path.join(here, '..'), detached: !windows, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }
    });
    let log = '';
    for (const stream of [worker.stdout, worker.stderr]) stream.on('data', (chunk) => { log += chunk; });
    const started = {
        log: () => log,
        // Moves the Worker's clock and the stand-in's together.
        travel: (ms) => { discord.shift = ms; return fetch(`http://localhost:${port}/test/clock?shift=${ms}`); },
        stop: () => {
            // The Worker runs in a process of its own under wrangler's, so the whole family has to stop.
            if (windows) spawnSync('taskkill', ['/pid', String(worker.pid), '/T', '/F'], { windowsHide: true });
            else process.kill(-worker.pid, 'SIGKILL');
            rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        }
    };
    for (let tries = 0; !await fetch(`http://localhost:${port}/health`, { signal: AbortSignal.timeout(2000) }).then((response) => response.ok, () => false); tries += 1) {
        if (tries > 100 || worker.exitCode !== null) {
            started.stop();
            throw new Error('The test Worker did not start.');
        }
        await pause(500);
    }
    return started;
}
