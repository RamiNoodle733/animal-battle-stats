// Rooms for You vs. your chat, in a Cloudflare Worker of their own (rooms.wrangler.jsonc), so nothing that happens
// in one can hold up the site. It has no address: the site's Worker (worker.mjs) passes /api/room on to it.
//
//   POST /api/room         opens one: { code, key }
//   GET  /api/room/40721   a WebSocket into it, for viewers and for the streamer
//
// One room is one Durable Object: a small program with a memory of its own that Cloudflare starts when somebody
// calls it and puts to sleep while nobody says anything, with every line still open. What has to outlast a nap is
// on the lines themselves (`seat`) or in its storage (`room`, `last`). The streamer's page runs the match and
// counts the votes. A room checks what is said, passes it on, and forgets everything when it closes.
// What they say to each other: astro/src/lib/room.mjs. Limits, costs and how to try it here: docs/rooms.md
import { CODE, ENDS, LETTERS, cleanEach, cleanNow, idOf, nameFor, SLUG } from '../astro/src/lib/room.mjs';

const MINUTE = 60000;
const AWAY = 15 * MINUTE; // a room without its streamer
const QUIET = 60 * MINUTE; // a room where nothing happens
const FLUSH = 200; // votes go to the streamer's page a few times a second, not one by one
const MOST_PEOPLE = 30000; // Cloudflare holds 32,768 lines in one object
const ONE_ADDRESS = 250; // people behind one connection: a classroom or a whole school hall. A phone company has more
const SHARE = 0.05; // of them in a big crowd, so there it may be this much of everybody
const CHANGES = 40; // how often one person can change their mind in a turn
const FROM_VIEWER = 200; // letters in a message
const FROM_STREAMER = 2000000;

const CLOSE = Object.fromEntries(Object.entries(ENDS).map(([code, why]) => [why, Number(code)]));
const letters = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
const say = (line, message) => { try { line.send(typeof message === 'string' ? message : JSON.stringify(message)); } catch { /* it just closed */ } };
// How Cloudflare says no when the free share of the day is used up.
const spent = (error) => /free tier|exceeded allowed/i.test(String(error?.message || error));
const hangUp = (line, why) => { try { line.close(CLOSE[why], why); } catch { /* it just closed */ } };

export class Room {
    constructor(ctx) {
        this.ctx = ctx;
        this.room = null; // { key, salt, made, away }: away is since when the streamer has been gone
        this.last = null; // { now, at, turn, each }: where the match stands, since when, and everybody's result at the end
        this.streamer = null;
        this.seats = new Map(); // person -> their line
        this.names = new Set();
        this.nets = new Map(); // connection -> people on it
        this.votes = [];
        this.told = -1; // how many people the streamer's page knows about
        this.timer = 0;
        // Answered by Cloudflare without waking the room.
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
        ctx.blockConcurrencyWhile(async () => {
            const kept = await ctx.storage.get(['room', 'last']);
            this.room = kept.get('room') || null;
            this.last = kept.get('last') || null;
            for (const line of ctx.getWebSockets()) {
                const seat = line.deserializeAttachment();
                if (line.readyState !== 1) continue; // on its way out
                if (seat?.streamer) this.streamer = line;
                else if (seat?.person) this.sit(line, seat);
            }
        });
    }

    async fetch(request) {
        const { pathname } = new URL(request.url);
        if (pathname === '/open') return this.open(await request.text());
        if (pathname === '/there') return new Response('', { status: this.room ? 200 : 404 });
        const { 0: theirs, 1: line } = new WebSocketPair();
        this.pickUp(line, request.headers.get('cf-connecting-ip') || '');
        return new Response(null, { status: 101, webSocket: theirs });
    }
    pickUp(line, address) {
        if (!this.room) {
            // A page can't see why a line was refused, so it is answered and then told.
            line.accept();
            hangUp(line, 'gone');
            return;
        }
        this.ctx.acceptWebSocket(line);
        // Only a mark that means nothing outside this room, never the address.
        line.serializeAttachment({ net: idOf(`${this.room.salt}:${address}`) });
    }

    async open(key) {
        if (this.room) return new Response('taken', { status: 409 });
        this.room = { key, salt: letters(), made: Date.now(), away: Date.now() };
        await this.ctx.storage.put('room', this.room);
        await this.ctx.storage.setAlarm(Date.now() + AWAY);
        return new Response('open');
    }

    // Once nothing more is written for us today, everybody hears why. Otherwise their lines would drop again and again.
    async keep(what, value) {
        try { await this.ctx.storage.put(what, value); } catch (error) {
            if (!spent(error)) throw error;
            for (const line of this.ctx.getWebSockets()) hangUp(line, 'spent');
            return false;
        }
        return true;
    }

    /* ------------------------------------------------------------ who is here */

    sit(line, seat) {
        this.seats.set(seat.person, line);
        this.names.add(seat.name);
        this.nets.set(seat.net, (this.nets.get(seat.net) || 0) + 1);
        line.serializeAttachment(seat);
    }
    stand(seat) {
        this.seats.delete(seat.person);
        this.names.delete(seat.name);
        const left = (this.nets.get(seat.net) || 1) - 1;
        if (left) this.nets.set(seat.net, left); else this.nets.delete(seat.net);
    }

    viewerIn(line, { net }, me) {
        const person = idOf(`${this.room.salt}:${me}`);
        const before = this.seats.get(person);
        const had = before?.deserializeAttachment();
        if (before) this.stand(had);
        else if (this.seats.size >= MOST_PEOPLE || (this.nets.get(net) || 0) >= Math.max(ONE_ADDRESS, this.seats.size * SHARE)) return hangUp(line, 'full');
        // Back on a new line: the same name, and the answer they already gave.
        const seat = { person, net, name: had?.name || nameFor(person, this.names), turn: had?.turn || 0, slug: had?.slug || null, changes: had?.changes || 0, at: had?.at || 0 };
        this.sit(line, seat);
        if (before) hangUp(before, 'moved');
        say(line, { t: 'you', name: seat.name, host: Boolean(this.streamer) });
        if (this.last) say(line, this.standing(person));
        if (this.voted(seat)) say(line, { t: 'took', round: this.last.now.round, slug: seat.slug });
        this.soon();
    }

    async streamerIn(line, key) {
        if (key !== this.room.key) return hangUp(line, 'odd');
        const before = this.streamer;
        this.streamer = line;
        line.serializeAttachment({ streamer: true });
        if (before) hangUp(before, 'moved');
        else this.everybody({ t: 'host', on: true });
        this.told = this.seats.size;
        say(line, { t: 'room', people: this.told, now: this.last?.now || null, hears: true });
        // Votes from while the line was down, in the order they came in: the first one wins a tie.
        this.votes = [...this.seats.values()].map((seat) => seat.deserializeAttachment()).filter((seat) => this.voted(seat)).sort((a, b) => a.at - b.at).map(({ person, name, slug }) => [person, name, slug]);
        this.flush();
        if (!this.room.away) return;
        this.room.away = 0;
        if (await this.keep('room', this.room)) await this.ctx.storage.setAlarm(Date.now() + QUIET);
    }
    // Whether this seat's answer is one for the turn that is on now.
    voted(seat) { return Boolean(seat.slug) && this.last?.now.step === 'vote' && seat.turn === this.last.turn; }

    /* ------------------------------------------------------------ what they say */

    async webSocketMessage(line, text) {
        const seat = line.deserializeAttachment() || {};
        let said = null;
        if (this.room && typeof text === 'string' && text.length <= (seat.streamer ? FROM_STREAMER : FROM_VIEWER)) {
            try { said = JSON.parse(text); } catch { /* not one of ours */ }
        }
        if (!said || typeof said !== 'object') return hangUp(line, this.room ? 'odd' : 'closed');
        if (seat.streamer) {
            if (line !== this.streamer) return; // an old line, on its way out
            if (said.t === 'now') return this.now(said);
            if (said.t === 'close') return this.end();
        } else if (seat.person) {
            if (this.seats.get(seat.person) !== line) return;
            if (said.t === 'vote') return this.vote(line, seat, said);
        } else if (said.t === 'in' && LETTERS.test(said.me)) return this.viewerIn(line, seat, said.me);
        else if (said.t === 'host' && LETTERS.test(said.key)) return this.streamerIn(line, said.key);
        hangUp(line, 'odd');
    }

    // Late is no answer at all: the page already knows the time is up.
    vote(line, seat, { round, slug }) {
        const now = this.last?.now;
        if (now?.step !== 'vote' || round !== now.round || typeof slug !== 'string' || slug.length > 40 || !SLUG.test(slug)) return;
        if (seat.turn !== this.last.turn) Object.assign(seat, { turn: this.last.turn, slug: null, changes: 0 });
        if (seat.slug !== slug) {
            if (seat.changes >= CHANGES) return say(line, { t: 'took', round, slug: seat.slug });
            Object.assign(seat, { slug, changes: seat.changes + 1, at: Date.now() });
            line.serializeAttachment(seat);
            this.votes.push([seat.person, seat.name, slug]);
            this.soon();
        }
        say(line, { t: 'took', round, slug });
    }

    async now({ now: raw, each }) {
        const now = cleanNow(raw);
        if (!now) return hangUp(this.streamer, 'odd');
        const was = this.last?.now;
        const same = now.step === 'vote' && was?.step === 'vote' && now.match === was.match && now.round === was.round && now.slug === was.slug;
        // A vote for the turn that just ended would be counted in the next one.
        if (!same) this.votes = [];
        const quietSince = this.last?.at || this.room.made;
        this.last = { now, at: Date.now(), turn: (this.last?.turn || 0) + (same ? 0 : 1), each: now.step === 'over' ? cleanEach(each) : null };
        this.results = null;
        if (this.last.each) for (const [person, line] of this.seats) say(line, this.standing(person));
        else this.everybody(this.standing());
        if (!await this.keep('last', this.last)) return;
        // So the page knows that somebody is here. Out of free share, a room can fall silent on a line that stays open.
        if (this.streamer) say(this.streamer, { t: 'heard' });
        // Moving the alarm on every step would be a write for nothing.
        if (this.last.at - quietSince > MINUTE) await this.ctx.storage.setAlarm(this.last.at + QUIET);
    }

    // Where the match stands right now, for one person or for everybody.
    standing(person = null) {
        const { now, at, each } = this.last;
        const message = { t: 'now', now: { ...now, left: Math.max(0, now.left - (Date.now() - at)) }, people: this.seats.size };
        if (person && each) {
            this.results ||= new Map(each.map(([who, points, place]) => [who, [points, place]]));
            message.mine = this.results.get(person) || null;
        }
        return message;
    }

    everybody(message) {
        const text = JSON.stringify(message);
        for (const line of this.seats.values()) say(line, text);
    }

    // For the streamer's page: new votes, and how many people there are.
    soon() { this.timer ||= setTimeout(() => this.flush(), FLUSH); }
    flush() {
        clearTimeout(this.timer);
        this.timer = 0;
        const votes = this.votes;
        this.votes = [];
        if (!this.streamer) return; // they stay on the seats until the streamer is back
        if (this.told !== this.seats.size) say(this.streamer, { t: 'people', people: this.told = this.seats.size });
        if (votes.length) say(this.streamer, { t: 'votes', round: this.last.now.round, votes });
    }

    /* ------------------------------------------------------------ leaving */

    async webSocketClose(line) {
        try { line.close(1000); } catch { /* closed on both ends already */ }
        const seat = line.deserializeAttachment() || {};
        if (!this.room) return;
        if (seat.person) {
            if (this.seats.get(seat.person) === line) this.stand(seat);
            this.soon();
        }
        // A room that was asleep wakes up without the line that just closed, so the seat says whose it was.
        if (!seat.streamer || (this.streamer && this.streamer !== line)) return;
        this.streamer = null;
        this.everybody({ t: 'host', on: false });
        this.room.away = Date.now();
        if (await this.keep('room', this.room)) await this.ctx.storage.setAlarm(Date.now() + AWAY);
    }
    webSocketError(line) { return this.webSocketClose(line); }

    async alarm() {
        if (!this.room) return;
        const due = this.room.away && !this.streamer ? this.room.away + AWAY : (this.last?.at || this.room.made) + QUIET;
        // A little early is on time: an alarm and a clock never agree to the millisecond.
        if (due - Date.now() > 1000) await this.ctx.storage.setAlarm(due);
        else await this.end();
    }

    async end() {
        for (const line of this.ctx.getWebSockets()) hangUp(line, 'closed');
        clearTimeout(this.timer);
        Object.assign(this, { room: null, last: null, results: null, streamer: null, votes: [], timer: 0 });
        for (const map of [this.seats, this.names, this.nets]) map.clear();
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
    }
}

/* ---------------------------------------------------------------- the door */

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const roomAt = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));
// How often one connection may knock (rooms.wrangler.jsonc).
const tooOften = async (limit, request) => Boolean(limit) && !(await limit.limit({ key: request.headers.get('cf-connecting-ip') || 'nobody' })).success;
// Another site's page could open lines from its visitors' browsers.
const ours = (request, url) => { const from = request.headers.get('Origin'); return !from || from === url.origin; };

async function open(request, env) {
    if (await tooOften(env.OPENS, request)) return json({ error: 'That was a lot of rooms. Wait a minute, then try again.' }, 429);
    const key = letters();
    for (let tries = 0; tries < 8; tries += 1) {
        const code = String(10000 + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * 90000));
        if ((await roomAt(env, code).fetch('https://room/open', { method: 'POST', body: key })).ok) return json({ code, key });
    }
    return json({ error: 'No free room right now. Try again in a minute.' }, 503);
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const [, , , code, more] = url.pathname.split('/');
        try {
            if (!ours(request, url)) return json({ error: 'Rooms open from our own pages.' }, 403);
            if (!code) return request.method === 'POST' ? await open(request, env) : json({ rooms: true, build: env.BUILD || '' });
            const nobody = () => json({ error: 'There is no such room.' }, 404);
            if (more !== undefined || !CODE.test(code)) return nobody();
            if (await tooOften(env.KNOCKS, request)) return json({ error: 'Too many people on this connection. Try again in a minute.' }, 429);
            const room = roomAt(env, code);
            if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') return await room.fetch(request);
            // A browser never says why a line was refused, so a page that can't get in asks here.
            return (await room.fetch('https://room/there')).ok ? json({ there: true }) : nobody();
        } catch (error) {
            console.error('[rooms]', error?.stack || error);
            return spent(error) ? json({ error: 'We’re out of rooms for now.', spent: true }, 503) : json({ error: 'Rooms can’t be reached right now. Try again in a few minutes.' }, 503);
        }
    }
};
