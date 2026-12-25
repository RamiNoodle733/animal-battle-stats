// Web push, the way to reach a browser that is closed: a message only that one browser can read (RFC 8291), signed so its push
// service knows it is from us (RFC 8292). The daily reminder uses it (remind.mjs).
const CURVE = 'P-256';
const ABOUT_US = 'https://animalbattlestats.com';
const bytes = (words) => new TextEncoder().encode(words);
export const packed = (raw) => btoa(String.fromCharCode(...new Uint8Array(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unpacked = (words) => Uint8Array.from(atob(String(words).replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
function joined(...parts) {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    return all;
}

// The push services of Chrome and most others, Firefox, Edge and Safari. The address comes from a visitor's browser, so
// nothing is ever sent anywhere else.
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
export function pushAddress(value) {
    let url;
    try { url = new URL(String(value)); } catch { return null; }
    const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password && url.href.length <= 1000;
    return plain && SERVICES.some((service) => service.test(url.hostname)) ? url.href : null;
}
const theirKey = (p256dh) => crypto.subtle.importKey('raw', unpacked(p256dh), { name: 'ECDH', namedCurve: CURVE }, false, []);
// A browser's own two: a point on the curve and 16 bytes.
export async function pushKeys({ p256dh, auth } = {}) {
    try {
        await theirKey(p256dh);
        return unpacked(p256dh).length === 65 && unpacked(auth).length === 16 ? { p256dh: String(p256dh), auth: String(auth) } : null;
    } catch { return null; }
}

// Ours. `open` is the half every browser gets to see.
export async function newKeys() {
    const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: CURVE }, true, ['sign', 'verify']);
    const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', privateKey);
    return { open: packed(joined([4], unpacked(x), unpacked(y))), secret: { kty, crv, x, y, d } };
}
export async function signature(address, { open, secret }, now) {
    const part = (value) => packed(bytes(JSON.stringify(value)));
    const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(address).origin, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: ABOUT_US })}`;
    const key = await crypto.subtle.importKey('jwk', secret, { name: 'ECDSA', namedCurve: CURVE }, false, ['sign']);
    return `vapid t=${said}.${packed(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(said)))}, k=${open}`;
}

async function derived(secret, salt, info, length) {
    const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}
// `once`: the key pair and the salt of this one message, new every time.
export async function sealed(words, { p256dh, auth }, once = {}) {
    const pair = once.pair || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: CURVE }, true, ['deriveBits']);
    const salt = once.salt || crypto.getRandomValues(new Uint8Array(16));
    const mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const met = await crypto.subtle.deriveBits({ name: 'ECDH', public: await theirKey(p256dh) }, pair.privateKey, 256);
    const shared = await derived(met, unpacked(auth), joined(bytes('WebPush: info\0'), unpacked(p256dh), mine), 32);
    const key = await crypto.subtle.importKey('raw', await derived(shared, salt, bytes('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
    const iv = await derived(shared, salt, bytes('Content-Encoding: nonce\0'), 12);
    const closed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, joined(bytes(words), [2]));
    return joined(salt, [0, 0, 16, 0, mine.length], mine, new Uint8Array(closed)); // 16, 0: records of 4,096 bytes
}

// `lasts`: how many seconds it may wait for a phone that is off. Gives back the push service's answer: 201 means it is on its
// way, 404 and 410 that this browser has switched it off.
export async function push({ address, p256dh, auth }, message, { keys, lasts, now = Date.now() }) {
    const { status } = await fetch(address, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Authorization: await signature(address, keys, now), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(lasts), Topic: 'extreme-diff', Urgency: 'high' },
        body: await sealed(JSON.stringify(message), { p256dh, auth })
    });
    return status;
}
