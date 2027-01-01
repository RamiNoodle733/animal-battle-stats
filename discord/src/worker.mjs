// Animal Battle Stats inside Discord.
//   /add            Discord's account and server install page
//   /interactions   Discord itself: commands, suggestions and buttons, every request signed
//   /api/play/*     the game's page, for a player whose link this Worker wrote
//   /api/activity   the same page opened as a Discord Activity, which gets its link here
// Pages and pictures are served by Cloudflare from dist/. What is stored, and for how long: src/boards.mjs.
// How it goes live, and what it needs: SETUP.md
import { call } from './api.mjs';
import { readLink, signed, sorry, writeLink } from './discord.mjs';
import { fightMessage, suggestions } from './fights.mjs';
import { COMMAND, FIGHTS, installUrl } from './setup.mjs';
import { dayNumber, dateAt, offsetOf, utcDay } from '../../lib/game-day.mjs';

export { Boards } from './boards.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const STEPS = ['state', 'open', 'pick', 'send'];
const SECRETS = ['DISCORD_APP_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_SECRET'];
const nameOf = (user, member) => member?.nick || user.global_name || user.username;
// The store is full, past the free plan's writes for the day, or not answering. What was saved stays saved.
const DOWN = 'The game can’t save anything right now. Try again in a few minutes.';
// How often one person may knock (wrangler.jsonc). Counted before the store is asked anything.
const tooOften = async (limit, key) => !(await limit.limit({ key })).success;
// One shared store. Resolving it is optional for fights and unnecessary while typing.
const store = env => env.BOARDS.get(env.BOARDS.idFromName('all'));
async function count(env, name) {
    try { await store(env).count(utcDay(Date.now()), name); }
    catch { /* A missing count must never cost someone their reply. */ }
}

async function interactions(request, env, ctx) {
    const body = await request.text();
    if (!await signed(request, body, env.DISCORD_PUBLIC_KEY)) return new Response('Bad signature', { status: 401 });
    const { type, data, token, guild_id: server, channel_id: channel, member, user, message } = JSON.parse(body);
    // Discord sends one of these when the address is saved, and wants it back.
    if (type === 1) return json({ type: 1 });
    const player = member?.user || user;
    const fight = (type === 2 || type === 4) && Object.hasOwn(FIGHTS, data?.name);
    if (type === 4) {
        const allowed = fight && player?.id && !await tooOften(env.SUGGESTIONS, player.id);
        return json({ type: 8, data: { choices: allowed ? suggestions(data) : [] } });
    }
    const daily = type === 2 && data?.name === COMMAND.name;
    if (!player?.id || (!fight && !daily && type !== 3)) return json(sorry('Pick a command from the list.'));
    if (!fight && (!server || !member?.user)) return json(sorry('Extreme Diff is played in a server, so your friends can see the board.'));
    if (await tooOften(env.PRESSES, player.id)) return json(sorry('That was a lot of presses. Wait a minute, then try again.'));
    if (type === 2) {
        ctx.waitUntil(count(env, data.name));
        if (fight) {
            const reply = fightMessage(data);
            return json(reply.error ? sorry(reply.error) : { type: 4, data: reply });
        }
    }
    try {
        return json(await store(env).interaction({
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
    async fetch(request, env, ctx) {
        const { pathname } = new URL(request.url);
        if (pathname === '/add') return Response.redirect(installUrl(env.DISCORD_APP_ID), 302);
        // For whoever puts it live (deploy.mjs): which build answers, and which settings it has. Never what they are.
        if (pathname === '/health') {
            let counts = null, installs = null;
            try { counts = await store(env).counts(utcDay(Date.now())); }
            catch { /* Unavailable counts are different from a day with no commands. */ }
            try { installs = await store(env).installs(); }
            catch { /* The install totals can be unavailable independently of command counts. */ }
            return json({ build: env.BUILD || null, has: SECRETS.filter((name) => env[name]), counts, installs });
        }
        if (request.method !== 'POST') return new Response('Not found', { status: 404 });
        // Nothing Discord or the page sends comes near this.
        if (Number(request.headers.get('content-length')) > 100000) return new Response('Too big', { status: 413 });
        if (pathname === '/interactions') return interactions(request, env, ctx);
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
            const answer = await store(env).play(player, step, { round: body.round, pick: body.pick });
            return json(answer.body, answer.status);
        } catch (error) {
            console.error(error);
            return json({ error: DOWN }, 503);
        }
    }
};
