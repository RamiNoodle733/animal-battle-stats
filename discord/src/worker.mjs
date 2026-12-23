// Extreme Diff inside Discord. Two doors:
//   /interactions   Discord itself: the slash command and the buttons, every request signed
//   /api/play/*     the game's page, for a player whose link this Worker wrote
// Pages and pictures are served by Cloudflare from dist/. What is stored, and for how long: src/boards.mjs.
import { readLink, signed, sorry } from './discord.mjs';

export { Boards } from './boards.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const STEPS = ['state', 'open', 'pick', 'send'];
const SECRETS = ['DISCORD_APP_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_BOT_TOKEN'];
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

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url);
        const boards = env.BOARDS.get(env.BOARDS.idFromName('all'));
        // For the owner while setting up: which secrets are there, never what they are.
        if (pathname === '/health') return json({ secrets: Object.fromEntries(SECRETS.map((name) => [name, Boolean(env[name])])), command: await boards.status() });
        if (request.method !== 'POST') return new Response('Not found', { status: 404 });
        if (pathname === '/interactions') return interactions(request, env, boards);
        const body = await request.json().catch(() => null) || {};
        const step = pathname.match(/^\/api\/play\/(\w+)$/)?.[1];
        if (!STEPS.includes(step)) return json({ error: 'Not found' }, 404);
        // Who, where and which day come from the link and nowhere else.
        const player = await readLink(env, String(body.link));
        if (!player) return json({ error: 'This link doesn\u2019t work. Press Play in Discord to get your own.' }, 401);
        const answer = await boards.play(player, step, { round: body.round, pick: body.pick });
        return json(answer.body, answer.status);
    }
};
