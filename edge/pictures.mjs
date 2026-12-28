// Static assets win. Only a miss reaches the route script. The same URL
// then reaches the site's Custom Domain, which may still have the file.
import { mediaRedirect } from './responses.mjs';

export default {
    async fetch(request, env) {
        const redirect = mediaRedirect(new URL(request.url), env);
        if (redirect) return redirect;
        const forwarded = new Request(request, { redirect: 'manual' });
        forwarded.headers.set('x-abs-picture', 'miss');
        try {
            return await fetch(forwarded);
        } catch {
            return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }
    }
};
