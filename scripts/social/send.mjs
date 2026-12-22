// Puts a finished post on Discord or X. extreme-diff-post.mjs calls these only when told to post.
import { createHmac, randomBytes } from 'node:crypto';

export const X_ACCOUNT = 'AnimalBattStats';

async function answer(response, what) {
    const body = await response.text();
    if (!response.ok) throw new Error(`${what} said ${response.status}: ${body.slice(0, 300)}`);
    return body ? JSON.parse(body) : {};
}

// --- Discord: a webhook address is the whole key. Free. ---

export async function discordCheck(env, request = fetch) {
    const hook = await answer(await request(env.DISCORD_WEBHOOK_URL), 'Discord');
    return hook.name;
}

export async function toDiscord({ text, link, alt, picture }, env, request = fetch) {
    const form = new FormData();
    form.set('payload_json', JSON.stringify({
        // Angle brackets keep Discord from adding a second picture for the link.
        content: `${text}\n<${link}>`,
        allowed_mentions: { parse: [] },
        attachments: [{ id: 0, filename: 'extreme-diff.jpg', description: alt }]
    }));
    form.set('files[0]', new Blob([picture], { type: 'image/jpeg' }), 'extreme-diff.jpg');
    const message = await answer(await request(`${env.DISCORD_WEBHOOK_URL}?wait=true`, { method: 'POST', body: form }), 'Discord');
    return { id: message.id };
}

// --- X: about 2 cents a post ($0.015, plus $0.005 for the picture's description). A link in the
// words would make it 20 cents, so the address is on the picture instead. ---

const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

export function signature(method, url, values, appSecret, accountSecret) {
    const list = Object.entries(values).map(([key, value]) => `${encode(key)}=${encode(value)}`).sort().join('&');
    return createHmac('sha1', `${encode(appSecret)}&${encode(accountSecret)}`).update([method, url, list].map(encode).join('&')).digest('base64');
}

// X retires these OAuth 1.0a keys on March 31, 2027. By then the app needs an OAuth 2.0 token, and
// this is the only function that has to change.
function sign(method, url, env) {
    const values = {
        oauth_consumer_key: env.TWITTER_API_KEY,
        oauth_nonce: randomBytes(16).toString('hex'),
        oauth_signature_method: 'HMAC-SHA1',
        oauth_timestamp: String(Math.floor(Date.now() / 1000)),
        oauth_token: env.TWITTER_ACCESS_TOKEN,
        oauth_version: '1.0'
    };
    values.oauth_signature = signature(method, url, values, env.TWITTER_API_SECRET, env.TWITTER_ACCESS_SECRET);
    return `OAuth ${Object.entries(values).map(([key, value]) => `${encode(key)}="${encode(value)}"`).join(', ')}`;
}

async function callX(path, body, env, request) {
    const url = `https://api.x.com/2/${path}`;
    const method = body ? 'POST' : 'GET';
    const headers = { authorization: sign(method, url, env), ...(body && { 'content-type': 'application/json' }) };
    const { data } = await answer(await request(url, { method, headers, ...(body && { body: JSON.stringify(body) }) }), 'X');
    if (!data) throw new Error('X answered without a result');
    return data;
}

// Whose keys these are. Costs one cent, so it runs once, by hand, before the first post.
export async function xCheck(env, request = fetch) {
    return (await callX('users/me', null, env, request)).username;
}

export async function toX({ text, alt, picture }, env, request = fetch) {
    const media = await callX('media/upload', { media: Buffer.from(picture).toString('base64'), media_category: 'tweet_image' }, env, request);
    await callX('media/metadata', { id: media.id, metadata: { alt_text: { text: alt } } }, env, request)
        .catch((error) => console.warn(`Posting without the picture's description. ${error.message}`));
    const post = await callX('tweets', { text, media: { media_ids: [media.id] } }, env, request);
    return { id: post.id, url: `https://x.com/${X_ACCOUNT}/status/${post.id}` };
}
