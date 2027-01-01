/* global URL, Request, Response, Headers, TransformStream, TextEncoder */
// POST /api/together: what one page asks around the same moment, as one request (astro/src/scripts/together.js). Cloudflare counts what
// reaches the Worker, not what the Worker asks, so a visit costs three or four of the day's 100,000 instead of twenty.
//
//   [{ m: "GET", u: "/api/auth?action=me", h: { "X-Clock": "-540" } }, { m: "POST", u: "/api/tally", b: "puzzle_start bears_seen" }]
//   -> {"i":0,"s":200,"h":{"x-game-day":"11"},"b":"{…}"}
//
// One line for each answer somebody waits for, as soon as it's there, so a slow one doesn't hold up the others. `i` is its place in the
// question. Every call goes the way it would have gone by itself: same visitor, same cookie, same limits. Who somebody is comes first,
// because only that answer sets cookies, and they belong in front of the lines. Nobody waits for the answer to a count or a visit.
import { MOST, toldOnly } from '../astro/src/lib/together.mjs';

const BIGGEST = 30000;
const SENT = ['accept', 'authorization', 'content-type', 'x-clock', 'x-extreme', 'x-zone'];
const BACK = ['content-type', 'date', 'x-game-day'];
const OWN = { 'Cache-Control': 'private, no-store, no-transform' };
const no = (status) => new Response(null, { status, headers: OWN });

function single(request, { m, u, h, b }) {
    const headers = new Headers(request.headers);
    for (const name of ['content-length', 'content-encoding', ...SENT, ...(m === 'GET' ? ['origin'] : [])]) headers.delete(name);
    for (const [name, value] of Object.entries(h || {})) if (SENT.includes(name.toLowerCase())) headers.set(name, String(value));
    const one = new Request(new URL(u, request.url), { method: m, headers, body: m === 'POST' ? String(b ?? '') : undefined, cf: request.cf });
    // Where the visitor is (backendHeaders in worker.mjs).
    if (request.cf && !one.cf?.country) Object.defineProperty(one, 'cf', { value: request.cf });
    return one;
}

export async function together(request, env, ctx, handle) {
    if (request.method !== 'POST') return no(405);
    const from = request.headers.get('Origin');
    if (from && from !== new URL(request.url).origin) return no(403);
    const words = await request.text();
    if (words.length > BIGGEST) return no(413);
    let calls;
    try { calls = JSON.parse(words); } catch { /* not ours */ }
    if (!Array.isArray(calls) || !calls.length || calls.length > MOST || calls.some((call) => toldOnly(call?.m, call?.u) === undefined)) return no(400);

    const told = ({ m, u }) => toldOnly(m, u);
    const one = async (call, i) => {
        try {
            const answer = await handle(single(request, call), env, ctx);
            if (told(call)) return void await answer.body?.cancel();
            const h = Object.fromEntries(BACK.filter((name) => answer.headers.has(name)).map((name) => [name, answer.headers.get(name)]));
            return { line: { i, s: answer.status, h: { date: new Date().toUTCString(), ...h }, b: await answer.text() }, cookies: answer.headers.getSetCookie() };
        } catch (error) {
            console.error('[together]', call.u, error?.message);
            return { line: { i, s: 502 }, cookies: [] };
        }
    };
    // Cloudflare lets six calls at once wait for their answer, so those somebody waits for go first.
    const answers = [];
    for (const last of [false, true]) calls.forEach((call, i) => { if (told(call) === last) answers[i] = one(call, i); });
    const asked = answers.filter((_, i) => !told(calls[i]));
    if (asked.length < calls.length) ctx?.waitUntil?.(Promise.all(answers));
    if (!asked.length) return no(204);

    const headers = new Headers({ ...OWN, 'Content-Type': 'application/x-ndjson' });
    const me = calls.findIndex(({ u }) => u.endsWith('action=me'));
    for (const cookie of (await answers[me])?.cookies || []) headers.append('Set-Cookie', cookie);
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter(), text = new TextEncoder();
    const written = Promise.all(asked.map(async (answer) => writer.write(text.encode(JSON.stringify((await answer).line) + '\n')))).then(() => writer.close()).catch(() => {});
    ctx?.waitUntil?.(written);
    return new Response(readable, { headers });
}
