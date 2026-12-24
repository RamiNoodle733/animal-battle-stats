// /api/fight: one line of plain text for a stream's chat bot. What it says: astro/src/lib/chat-fight.mjs.
//
// Nightbot and Fossabot say in headers who typed the command and where. StreamElements can't send headers, so its
// line puts both in the address. Nothing is stored or logged, and it never reaches the backend.
// ?lang=de: the answer is in German, and German names work (lib/chat-fight-tongues.mjs).
import engine from '../js/battle-engine.js';
import { makeChatFight } from '../astro/src/lib/chat-fight.mjs';
import { FIGHT_TONGUES, fightTongue } from '../astro/src/lib/chat-fight-tongues.mjs';

const HEADERS = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const BUSY = 'The arena is closed for a minute. Try again soon.';

function whoAndWhere(headers, asked) {
    const nightbot = (name) => {
        const said = new URLSearchParams(headers.get(name) || '');
        return said.get('displayName') || said.get('name');
    };
    const fossabot = (name) => headers.get(`x-fossabot-${name}`);
    return {
        user: asked.get('u') || nightbot('nightbot-user') || fossabot('message-userdisplayname') || fossabot('message-userlogin') || '',
        channel: asked.get('c') || nightbot('nightbot-channel') || fossabot('channeldisplayname') || fossabot('channellogin') || ''
    };
}

const made = new WeakMap(); // ASSETS -> language -> what answers in it
export async function chatFight(request, env, url) {
    // A bot shows whatever comes back, or an ugly error when the status isn't 200. So this always answers in words.
    const code = fightTongue(url.searchParams.get('lang'));
    let said = FIGHT_TONGUES[code]?.busy || BUSY;
    try {
        if (!made.has(env.ASSETS)) made.set(env.ASSETS, new Map());
        const answers = made.get(env.ASSETS);
        let answer = answers.get(code);
        if (!answer) {
            const data = await env.ASSETS.fetch(new Request(new URL(`/data/chat-fight${code === 'en' ? '' : `-${code}`}.json`, url)));
            answer = makeChatFight(await data.json(), engine, code);
            answers.set(code, answer);
        }
        said = answer({ text: url.searchParams.get('q') || '', ...whoAndWhere(request.headers, url.searchParams) }).line;
    } catch (error) {
        console.error('[edge] !fight:', error.message);
    }
    return new Response(request.method === 'HEAD' ? null : said, { headers: HEADERS });
}
