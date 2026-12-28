const utf8 = new TextEncoder();

export async function sign(secret, search = '', seconds = Math.floor(Date.now() / 1000)) {
    if (!secret || secret.length < 32) throw new Error('Missing signing secret');
    const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key, utf8.encode('abs-sunday-mail:' + search + ':' + seconds));
    return seconds + '.' + Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

export default {
    async scheduled(_event, env) {
        const response = await fetch(env.ABS_ORIGIN + '/api/sunday-mail', {
            method: 'POST', redirect: 'manual', cache: 'no-store',
            headers: { 'x-abs-mail': await sign(env.ABS_EDGE_SECRET) }
        });
        if (!response.ok) throw new Error('Mail run failed: ' + response.status);
        return response.json();
    }
};
