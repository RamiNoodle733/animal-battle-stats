import router from './routing.cjs';
import media from './media.cjs';

// Apply the site's rules to script responses from either Worker.
export function finish(response, url, { cacheControl } = {}) {
    const out = new Response(response.body, response);
    for (const header of router.headersFor(url.pathname)) {
        if (cacheControl && header.key.toLowerCase() === 'cache-control') continue;
        out.headers.set(header.key, header.value);
    }
    if (cacheControl) out.headers.set('Cache-Control', cacheControl);
    if (url.protocol === 'https:') out.headers.set('Strict-Transport-Security', 'max-age=63072000');
    if (url.hostname.endsWith('.workers.dev')) out.headers.set('X-Robots-Tag', 'noindex');
    return out;
}

export function mediaRedirect(url, env) {
    if (!media.onMediaHost(url.pathname)) return null;
    const origin = String(env.ABS_MEDIA_ORIGIN || '').replace(/\/+$/, '');
    if (!/^https:\/\/[^/]+/.test(origin)) return null;
    const response = new Response(null, { status: 302, headers: { Location: `${origin}${url.pathname}${url.search}` } });
    return finish(response, url, { cacheControl: 'public, max-age=86400' });
}
