// Everything that speaks Discord: signatures, its web API, play links and the words in the channel.
import { squares } from '../../astro/src/lib/extreme-diff.mjs';
import { dayStart, nameOf, roundsOf } from './game.mjs';

const text = new TextEncoder();
const bytes = (hex) => Uint8Array.from(hex.match(/../g) || [], (pair) => Number.parseInt(pair, 16));

/* ---------------------------------------------------------------- is it really Discord? */

// Discord signs every request. A signed request older than five minutes is somebody replaying one.
export async function signed(request, body, publicKey) {
    const signature = request.headers.get('x-signature-ed25519') || '';
    const stamp = request.headers.get('x-signature-timestamp') || '';
    if (!/^[0-9a-f]{128}$/i.test(signature) || !/^\d{1,12}$/.test(stamp) || !/^[0-9a-f]{64}$/i.test(publicKey || '')) return false;
    if (Math.abs(Date.now() / 1000 - Number(stamp)) > 300) return false;
    const key = await crypto.subtle.importKey('raw', bytes(publicKey), 'Ed25519', false, ['verify']);
    return crypto.subtle.verify('Ed25519', key, bytes(signature), text.encode(stamp + body));
}

/* ---------------------------------------------------------------- play links */

// A play link says who is playing, where and which day. Only this Worker can write one, so a browser can't
// claim to be somebody else. The key comes from the bot token: a new token ends every old link.
const linkKey = (env) => crypto.subtle.importKey('raw', text.encode(`extreme-diff-link:${env.DISCORD_BOT_TOKEN}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const code = (data) => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (data) => Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

export async function writeLink(env, { day, user, server, channel, name }) {
    const body = code(text.encode(JSON.stringify([day, user, server, channel, [...name].slice(0, 32).join('')])));
    return `${body}.${code(await crypto.subtle.sign('HMAC', await linkKey(env), text.encode(body)))}`;
}
export async function readLink(env, link) {
    try {
        const [body, signature] = link.split('.');
        if (!await crypto.subtle.verify('HMAC', await linkKey(env), decode(signature), text.encode(body))) return null;
        const [day, user, server, channel, name] = JSON.parse(new TextDecoder().decode(decode(body)));
        return { day, user, server, channel, name };
    } catch { return null; }
}

/* ---------------------------------------------------------------- Discord's web API */

// { status, body }. Waits out one short rate limit; status 0 means Discord could not be reached.
export async function call(env, method, path, { body, form, bearer } = {}, again = true) {
    try {
        const response = await fetch((env.DISCORD_API || 'https://discord.com/api/v10') + path, {
            method,
            headers: {
                'User-Agent': 'DiscordBot (https://animalbattlestats.com, 1)',
                ...(!form && { Authorization: bearer ? `Bearer ${bearer}` : `Bot ${env.DISCORD_BOT_TOKEN}` }),
                ...(body && { 'Content-Type': 'application/json' })
            },
            body: form ? new URLSearchParams(form) : body && JSON.stringify(body),
            signal: AbortSignal.timeout(6000)
        });
        const answer = await response.json().catch(() => null);
        if (response.status === 429 && again && answer?.retry_after <= 5) {
            await new Promise((resolve) => setTimeout(resolve, answer.retry_after * 1000));
            return await call(env, method, path, { body, form, bearer }, false);
        }
        return { status: response.status, body: answer };
    } catch { return { status: 0, body: null }; }
}

export const COMMAND = {
    name: 'extremediff',
    description: 'Post today\u2019s seven animal fights and the board for this server',
    type: 1,
    contexts: [0], // in servers only
    integration_types: [0]
};

/* ---------------------------------------------------------------- words in the channel */

const PRIVATE = 64;
const GOLD = 1, GREY = 2, LINK = 5;
const button = (label, id, style = GREY) => ({ type: 2, style, label, custom_id: id });
const row = (...buttons) => [{ type: 1, components: buttons }];
const quiet = { parse: [] }; // names never ping anyone
const plain = (name) => name.replace(/[\p{C}]/gu, '').replace(/[\\*_~`|<>[\]()#@:]/g, '\\$&') || 'Someone';
const points = (score) => `${score} ${score === 1 ? 'point' : 'points'}`;
const next = (day) => `<t:${dayStart(day + 1) / 1000}:R>`;

// The one message a server gets each day: the seven fights, and everyone who has sent a result. It shows
// how close each fight was and never which animal anyone picked.
export function boardMessage(env, day, players) {
    const fights = roundsOf(day).map(({ slug, arena }) => `${nameOf(slug)}${arena === 'water' ? ' 🌊' : ''}`).join(' · ');
    const lines = [
        `## Extreme Diff, day ${day + 1}`,
        'Name an animal that wins each fight, but only just. Seven fights, 30 seconds each, the same for everyone.',
        `**Today\u2019s fights:** ${fights}`,
        '',
        '**Today\u2019s board**'
    ];
    const foot = `-# New fights ${next(day)}`;
    let room = 1900 - lines.join('\n').length - foot.length;
    let place = 0;
    for (const [index, { name, score, grades }] of players.entries()) {
        if (score !== players[index - 1]?.score) place = index + 1;
        const line = `${['🥇', '🥈', '🥉'][place - 1] || `${place}\\.`} **${plain(name)}** ${score}${grades ? ` ${squares(grades.map((grade) => ({ grade })))}` : ''}`;
        room -= line.length + 1;
        if (room < 0) { lines.push(`and ${players.length - index} more`); break; }
        lines.push(line);
    }
    if (!players.length) lines.push('Nobody yet. Be the first.');
    const play = env.ACTIVITY === 'on'
        ? [button('Play', `launch:${day}`, GOLD), button('Play in a browser', `play:${day}`)]
        : [button('Play', `play:${day}`, GOLD)];
    return { content: [...lines, foot].join('\n'), allowed_mentions: quiet, components: row(...play, button('Refresh board', `board:${day}`)) };
}

const whisper = (content, components = []) => ({ type: 4, data: { content, flags: PRIVATE, allowed_mentions: quiet, components } });
export const sorry = (content) => whisper(content);

// Only the player sees this. `link` opens the game as them.
export function invite({ day, link, score, playing, board }) {
    const where = board?.message ? ` Today\u2019s board: https://discord.com/channels/${board.server}/${board.channel}/${board.message}` : '';
    const words = score !== null ? `You scored ${points(score)} today. New fights ${next(day)}.`
        : `${playing ? 'Your game is waiting where you left it.' : 'Seven fights, 30 seconds each, one try a day.'} This link is yours: whoever opens it plays as you.`;
    return whisper(words + where, row(
        { type: 2, style: LINK, label: score !== null ? 'See the board and the answers' : playing ? 'Keep playing' : 'Open the game', url: link },
        ...(board ? [button('Post the board here instead', `post:${day}`)] : [])
    ));
}
