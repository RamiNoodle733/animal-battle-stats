// The Worker behind the games friends play live, each on their own phone, and behind our own counter (party.wrangler.jsonc). On its own, so
// nothing that happens here can hold up the site or a streamer's room. It has no address: the site's Worker passes these on to it.
//
//   /api/tally               tally.mjs
//   POST /api/party          opens a party of Don't Wake the Lion: { code }
//   GET  /api/party/40721    a WebSocket into it (party-room.mjs)
import { CODE } from '../astro/src/lib/room.mjs';
import { spent } from './party-room.mjs';
import { tally } from './tally.mjs';

export { Party } from './party-room.mjs';
export { Tally } from './tally.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const partyAt = (env, code) => env.PARTIES.get(env.PARTIES.idFromName(code));
// How often one connection may knock (party.wrangler.jsonc).
const tooOften = async (limit, request) => Boolean(limit) && !(await limit.limit({ key: request.headers.get('cf-connecting-ip') || 'nobody' })).success;
// Another site's page could open lines from its visitors' browsers.
const ours = (request, url) => { const from = request.headers.get('Origin'); return !from || from === url.origin; };

async function open(request, env) {
    if (await tooOften(env.OPENS, request)) return json({ error: 'That was a lot of parties. Wait a minute, then try again.' }, 429);
    for (let tries = 0; tries < 8; tries += 1) {
        const code = String(10000 + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * 90000));
        if ((await partyAt(env, code).fetch('https://party/open', { method: 'POST' })).ok) return json({ code });
    }
    return json({ error: 'That didn’t work. Try again in a minute.' }, 503);
}
async function party(request, env, url) {
    const [, , , code, more] = url.pathname.split('/');
    try {
        if (!ours(request, url)) return json({ error: 'Parties open from our own page.' }, 403);
        if (!code) return request.method === 'POST' ? await open(request, env) : json({ parties: true, build: env.BUILD || '' });
        const nobody = () => json({ error: 'There is no such party.' }, 404);
        if (more !== undefined || !CODE.test(code)) return nobody();
        if (await tooOften(env.KNOCKS, request)) return json({ error: 'Too many people on this connection. Try again in a minute.' }, 429);
        if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') return await partyAt(env, code).fetch(request);
        // A browser never says why a line was refused, so a page that can't get in asks here.
        return (await partyAt(env, code).fetch('https://party/there')).ok ? json({ there: true }) : nobody();
    } catch (error) {
        console.error('[party]', error?.stack || error);
        return spent(error) ? json({ error: 'We’re out of parties for today.', spent: true }, 503) : json({ error: 'That didn’t work. Try again in a few minutes.' }, 503);
    }
}

export default {
    fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === '/api/tally') return tally(request, env);
        if (/^\/api\/party(\/|$)/.test(url.pathname)) return party(request, env, url);
        return json({ error: 'There is nothing here.' }, 404);
    }
};
