// Extreme Diff inside Discord. Three doors:
//   /interactions   Discord itself: the slash command and the buttons, every request signed
//   /api/play/*     the game's page, for a player whose link this Worker wrote
//   /api/activity   the same page opened as a Discord Activity, which gets its link here
// Pages and pictures are served by Cloudflare from dist/. What is stored, and for how long: src/boards.mjs.
// How it goes live, and what it needs: SETUP.md
import { call } from './api.mjs';
import { readLink, signed, sorry, writeLink } from './discord.mjs';
import { dayNumber, dateAt, offsetOf } from '../../lib/game-day.mjs';

export { Boards } from './boards.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const STEPS = ['state', 'open', 'pick', 'send'];
const SECRETS = ['DISCORD_APP_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_SECRET'];
const nameOf = (user, member) => member?.nick || user.global_name || user.username;
// The store is full, past the free plan's writes for the day, or not answering. What was saved stays saved.
const DOWN = 'The game can’t save anything right now. Try again in a few minutes.';
// How often one person may knock (wrangler.jsonc). Counted before the store is asked anything.
const tooOften = async (limit, key) => !(await limit.limit({ key })).success;

async function interactions(request, env, boards) {
    const body = await request.text();
    if (!await signed(request, body, env.DISCORD_PUBLIC_KEY)) return new Response('Bad signature', { status: 401 });
    const { type, data, token, guild_id: server, channel_id: channel, member, message } = JSON.parse(body);
    // Discord sends one of these when the address is saved, and wants it back.
    if (type === 1) return json({ type: 1 });
    if (!server || !member) return json(sorry('Extreme Diff is played in a server, so your friends can see the board.'));
    if (await tooOften(env.PRESSES, member.user.id)) return json(sorry('That was a lot of presses. Wait a minute, then try again.'));
    try {
        return json(await boards.interaction({
            action: type === 3 ? data.custom_id : 'today', message: message?.id, token,
            server, channel, user: member.user.id, name: nameOf(member.user, member), origin: new URL(request.url).origin
        }));
    } catch (error) {
        console.error(error);
        return json(sorry(DOWN));
    }
}

// The Activity says it runs for someone, somewhere. Discord is asked who and where: the one-time code names
// the player, and the running Activity names its server and who is in it.
async function activity(request, env, { code, instance }) {
    if (!env.DISCORD_CLIENT_SECRET) return json({ error: 'The game isn’t open inside Discord yet. Type /extremediff in your server instead.' }, 404);
    if (typeof code !== 'string' || typeof instance !== 'string' || !/^[\w-]{1,200}$/.test(instance)) return json({ error: 'Open the game from Discord.' }, 400);
    if (await tooOften(env.PRESSES, `activity ${request.headers.get('cf-connecting-ip')}`)) return json({ error: 'Too many people are opening the game at once. Try again in a minute.' }, 429);
    const form = { client_id: env.DISCORD_APP_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code };
    const { body: login } = await call(env, 'POST', '/oauth2/token', { form });
    const [{ body: user }, { body: running }] = login?.access_token ? await Promise.all([
        call(env, 'GET', '/users/@me', { bearer: login.access_token }),
        call(env, 'GET', `/applications/${env.DISCORD_APP_ID}/activity-instances/${instance}`)
    ]) : [{}, {}];
    if (!user?.id || !running?.users?.includes(user.id)) return json({ error: 'Discord couldn’t confirm who is playing. Close the game and open it again.' }, 401);
    const { guild_id: server, channel_id: channel } = running.location || {};
    if (!server) return json({ error: 'Open Extreme Diff in a server, so your friends can see the board.' }, 400);
    return json({ link: await writeLink(env, { day: dayNumber(Date.now()), user: user.id, server, channel, name: nameOf(user) }) });
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url);
        // For whoever puts it live (deploy.mjs): which build answers, and which settings it has. Never what they are.
        if (pathname === '/health') return json({ build: env.BUILD || null, has: SECRETS.filter((name) => env[name]) });
        if (request.method !== 'POST') return new Response('Not found', { status: 404 });
        // Nothing Discord or the page sends comes near this.
        if (Number(request.headers.get('content-length')) > 100000) return new Response('Too big', { status: 413 });
        // Every server's games and boards are in one store. On the free plan, one is all that may stay awake all day.
        const boards = env.BOARDS.get(env.BOARDS.idFromName('all'));
        if (pathname === '/interactions') return interactions(request, env, boards);
        const body = await request.json().catch(() => null) || {};
        if (pathname === '/api/activity') return activity(request, env, body);
        const step = pathname.match(/^\/api\/play\/(\w+)$/)?.[1];
        if (!STEPS.includes(step)) return json({ error: 'Not found' }, 404);
        // Only a current signed invite may open the device's date. A running game keeps its day.
        const player = await readLink(env, String(body.link));
        if (!player) return json({ error: 'This link doesn’t work. Press Play in Discord to get your own.' }, 401);
        if (await tooOften(env.STEPS, player.user)) return json({ error: 'That was a lot at once. Wait a minute, then try again.' }, 429);
        try {
            const header = request.headers.get('X-Clock');
            if (header !== null) {
                player.offset = offsetOf(header);
                const now = Date.now(), local = dateAt(now, player.offset);
                if (player.day === dayNumber(now) || player.day === dayNumber(now) - 1 && body.day !== undefined) {
                    player.day = body.day === local - 1 ? body.day : local;
                }
            }
            const answer = await boards.play(player, step, { round: body.round, pick: body.pick });
            return json(answer.body, answer.status);
        } catch (error) {
            console.error(error);
            return json({ error: DOWN }, 503);
        }
    }
};
