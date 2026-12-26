// The Worker behind the games friends play live, each on their own phone, and behind our own counter (party.wrangler.jsonc). On its own, so
// nothing that happens here can hold up the site or a streamer's room. It has no address: the site's Worker passes these on to it.
//
//   /api/tally   tally.mjs
import { tally } from './tally.mjs';

export { Tally } from './tally.mjs';

export default {
    fetch(request, env) {
        const { pathname } = new URL(request.url);
        if (pathname === '/api/tally') return tally(request, env);
        return Response.json({ error: 'There is nothing here.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
};
