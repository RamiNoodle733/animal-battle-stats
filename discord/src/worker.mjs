// Extreme Diff inside Discord. Three doors:
//   /interactions   Discord itself: the slash command and the buttons, every request signed
//   /api/play/*     the game's page, for a player whose link this Worker wrote
//   /api/activity   the same page opened as a Discord Activity, which gets its link here
// Pages and pictures are served by Cloudflare from dist/. What is stored, and for how long: src/boards.mjs.
import { call, readLink, signed, sorry, writeLink } from './discord.mjs';
import { dayNumber } from './game.mjs';

export { Boards } from './boards.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const STEPS = ['state', 'open', 'pick', 'send'];
const SECRETS = ['DISCORD_APP_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_SECRET'];
const nameOf = (user, member) => member?.nick || user.global_name || user.username;

async function interactions(request, env, boards) {
    const body = await request.text();
    if (!await signed(request, body, env.DISCORD_PUBLIC_KEY)) return new Response('Bad signature', { status: 401 });
    const { type, data, token, guild_id: server, channel_id: channel, member, message } = JSON.parse(body);
    if (type === 1) return await boards.setUp() ? json({ type: 1 }) : new Response('Could not add the command. See /health', { status: 500 });
    if (!server || !member) return json(sorry('Extreme Diff is played in a server, so your friends can see the board.'));
    return json(await boards.interaction({
        action: type === 3 ? data.custom_id : 'today', message: message?.id, token,
        server, channel, user: member.user.id, name: nameOf(member.user, member), origin: new URL(request.url).origin
    }));
}

// The Activity says it runs for someone, somewhere. Discord is asked who and where: the one-time code names
// the player, and the running Activity names its server and who is in it.
async function activity(env, { code, instance }) {
    if (typeof code !== 'string' || !/^[\w-]{1,200}$/.test(instance)) return json({ error: 'Open the game from Discord.' }, 400);
    const form = { client_id: env.DISCORD_APP_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code };
    const { body: login } = await call(env, 'POST', '/oauth2/token', { form });
    const [{ body: user }, { body: running }] = login?.access_token ? await Promise.all([
        call(env, 'GET', '/users/@me', { bearer: login.access_token }),
        call(env, 'GET', `/applications/${env.DISCORD_APP_ID}/activity-instances/${instance}`)
    ]) : [{}, {}];
    if (!user?.id || !running?.users?.includes(user.id)) return json({ error: 'Discord couldn\u2019t confirm who is playing. Close the game and open it again.' }, 401);
    const { guild_id: server, channel_id: channel } = running.location;
    if (!server) return json({ error: 'Open Extreme Diff in a server, so your friends can see the board.' }, 400);
    return json({ link: await writeLink(env, { day: dayNumber(Date.now()), user: user.id, server, channel, name: nameOf(user) }) });
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url);
        const boards = env.BOARDS.get(env.BOARDS.idFromName('all'));
        // For the owner while setting up: which secrets are there, never what they are.
        if (pathname === '/health') return json({ secrets: Object.fromEntries(SECRETS.map((name) => [name, Boolean(env[name])])), command: await boards.status() });
        if (request.method !== 'POST') return new Response('Not found', { status: 404 });
        if (pathname === '/interactions') return interactions(request, env, boards);
        const body = await request.json().catch(() => null) || {};
        if (pathname === '/api/activity') return activity(env, body);
        const step = pathname.match(/^\/api\/play\/(\w+)$/)?.[1];
        if (!STEPS.includes(step)) return json({ error: 'Not found' }, 404);
        // Who, where and which day come from the link and nowhere else.
        const player = await readLink(env, String(body.link));
        if (!player) return json({ error: 'This link doesn\u2019t work. Press Play in Discord to get your own.' }, 401);
        const answer = await boards.play(player, step, { round: body.round, pick: body.pick });
        return json(answer.body, answer.status);
    }
};
