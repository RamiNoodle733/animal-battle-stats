import { contactIn, nameWarning } from '../astro/src/lib/contact.mjs';

// The room of a party of Don't Wake the Lion (/dont-wake-the-lion): one Durable Object each, in the Worker for games between friends
// (party.mjs). Nobody's phone is in charge, as in a streamer's room (rooms.mjs): the rules run here (astro/src/lib/lion.mjs), on this room's
// clock. A phone says what somebody typed, and only animals out of our own list ever get to the others. docs/party.md
//
//   a phone says   { t: 'in', me, fresh }    letters its browser made up for this party. fresh: it has never kept anything of ours before.
//                                            robot: a test's browser, and then the party isn't counted
//                  { t: 'ready', on }        "I'm in"
//                  { t: 'start' }            not waiting for the others
//                  { t: 'other' }            another animal to be, please
//                  { t: 'say', n, text }     an answer, for turn `n`
//                  { t: 'type' }             somebody is typing
//   the room says  { t: 'you', id }
//                  { t: 'now', s }           where the game stands (view() in lion.mjs), at every step
//                  { t: 'no', n, is, by }    why an answer doesn't count: 'no', 'unknown', 'pig', 'human', 'late', or 'taken', and by whom
//                  { t: 'miss', id }         somebody else had a wrong one, never which
//                  { t: 'dots', id }
//                  { t: 'pay', token }       what the game was, signed, for the server (lib/lion.js)
import known from '../data/lion.json' with { type: 'json' };
import * as rules from '../astro/src/lib/lion.mjs';
import { ENDS, LETTERS, idOf } from '../astro/src/lib/room.mjs';
import { count } from './tally.mjs';

const MINUTE = 60000;
const AWAY = 15 * MINUTE; // a party nobody is in
const QUIET = 180 * MINUTE; // a party where nothing happens
const MUCH = 60; // messages in ten seconds. Nobody types that fast

const CLOSE = Object.fromEntries(Object.entries(ENDS).map(([code, why]) => [why, Number(code)]));
const letters = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
const say = (line, message) => { try { line.send(typeof message === 'string' ? message : JSON.stringify(message)); } catch { /* it just closed */ } };
const hangUp = (line, why) => { try { line.close(CLOSE[why], why); } catch { /* it just closed */ } };
// How Cloudflare says no when the free share of the day is used up.
export const spent = (error) => /free tier|exceeded allowed/i.test(String(error?.message || error));

// "Moose, 7 animals, 240 points, first of three", so that nobody can make one up. The server has the same secret.
const bytes = (text) => new TextEncoder().encode(text);
const hmac = async (key, text) => crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), bytes(text));
const base64 = (data) => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function sign(secret, game) {
    const body = base64(bytes(JSON.stringify(game)));
    return `${body}.${base64(await hmac(await hmac(bytes(secret), 'dont-wake-the-lion'), body))}`;
}

export class Party {
    constructor(ctx, env) {
        Object.assign(this, { ctx, env, room: null, lines: new Map(), heard: new Map(), timer: 0, judging: 0, judge: rules.makeJudge((start) => this.names(start)) });
        // Answered by Cloudflare without waking the room.
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
        ctx.blockConcurrencyWhile(async () => {
            this.room = await ctx.storage.get('room') || null; // { salt, last, party, met }
            if (!this.room) return;
            for (const line of ctx.getWebSockets()) {
                const { id } = line.deserializeAttachment() || {};
                if (line.readyState === 1 && id) this.lines.set(id, line);
            }
            const { party } = this.room;
            for (const one of party.people) if (one.on !== this.lines.has(one.id)) Object.assign(one, { on: this.lines.has(one.id), away: Date.now() });
            // Woken up in the lobby, or restarted in the middle of a game.
            if (!this.lines.size) return;
            if (party.phase === 'lobby' || party.phase === 'over') this.wind();
            else { rules.resume(party, Date.now()); this.tell(); }
        });
    }

    async fetch(request) {
        const { pathname } = new URL(request.url);
        if (pathname === '/open') return this.open();
        if (pathname === '/there') return new Response('', { status: this.room ? 200 : 404 });
        const { 0: theirs, 1: line } = new WebSocketPair();
        if (this.room) this.ctx.acceptWebSocket(line);
        // A page can't see why a line was refused, so it is answered and then told.
        else { line.accept(); hangUp(line, 'gone'); }
        return new Response(null, { status: 101, webSocket: theirs });
    }
    async open() {
        if (this.room) return new Response('taken', { status: 409 });
        this.room = { salt: letters(), last: Date.now(), party: rules.newParty(), met: [] };
        await this.ctx.storage.put('room', this.room);
        await this.ctx.storage.setAlarm(Date.now() + AWAY);
        return new Response('open');
    }

    /* ------------------------------------------------------------ after everything that happens */

    // Everybody sees where the game stands, and the clock is set for the next thing that happens by itself. No clock runs while nothing
    // is due, so Cloudflare can put the room to sleep with every line open.
    tell() {
        const text = JSON.stringify({ t: 'now', s: rules.view(this.room.party, Date.now()) });
        for (const line of this.lines.values()) say(line, text);
        this.wind();
    }
    wind() {
        clearTimeout(this.timer);
        const due = this.lines.size ? rules.due(this.room.party) : 0;
        this.timer = due ? setTimeout(() => this.ring(), Math.max(0, due - Date.now())) : 0;
    }
    async ring() {
        const { party } = this.room;
        // An answer we are still looking up came in time.
        if (this.judging && Date.now() < rules.due(party) + 1000) { this.timer = setTimeout(() => this.ring(), 60); return; }
        const { game } = party;
        if (!rules.tick(party, Date.now(), known)) { this.wind(); return; }
        await this.after(game);
    }
    // A game has begun, or a question, or it's over. What has to outlast a nap is written then, not at every answer.
    async after(game) {
        const { party } = this.room;
        this.tell();
        if (party.game !== game) this.count();
        if (party.phase === 'over') { await Promise.all([...this.lines].map(([id, line]) => this.pay(id, line))); if (!this.room.robot) count(this.env, [['party_finish', 1]]).catch(() => {}); }
        if (party.phase !== 'woke' && party.phase !== 'turn') await this.save();
    }
    async save() {
        this.room.last = Date.now();
        try { await this.ctx.storage.put('room', this.room); } catch (error) {
            if (!spent(error)) throw error;
            for (const line of this.ctx.getWebSockets()) hangUp(line, 'spent');
        }
    }

    // How many parties there were, with how many people, and how many of them had never been here before. Nothing about who.
    count() {
        const { party, met } = this.room;
        const first = party.people.filter((one) => one.in && !met.includes(one.id));
        const list = [['party_game', 1], met.length ? null : ['party_start', 1], ['party_people', first.length], ['party_new', first.filter((one) => one.fresh).length]];
        met.push(...first.map((one) => one.id));
        if (!this.room.robot) count(this.env, list.filter((one) => one?.[1])).catch((error) => console.error('[party]', error?.message));
    }
    async pay(id, line) {
        const { party, salt } = this.room;
        const one = rules.who(party, id);
        if (!this.env.ABS_EDGE_SECRET || !one?.in) return;
        const of = party.people.filter((person) => person.in).length;
        say(line, { t: 'pay', token: await sign(this.env.ABS_EDGE_SECRET, { party: idOf(salt), game: party.game, id, named: one.named, points: one.points, place: one.place, of, at: Math.floor(this.room.last / 1000) }) });
    }

    /* ------------------------------------------------------------ what they say */

    async webSocketMessage(line, text) {
        const { id } = line.deserializeAttachment() || {};
        let said = null;
        if (this.room && typeof text === 'string' && text.length <= 300) try { said = JSON.parse(text); } catch { /* not one of ours */ }
        if (!said || typeof said !== 'object') return hangUp(line, this.room ? 'odd' : 'closed');
        if (said.t === 'say' && contactIn(said.text, { name: true })) {
            return say(line, { t: 'no', n: said.n, is: 'contact', error: nameWarning });
        }
        if (!id) return said.t === 'in' && LETTERS.test(said.me) ? this.sit(line, said) : hangUp(line, 'odd');
        if (this.lines.get(id) !== line) return; // an old line, on its way out
        if (this.tooMuch(id)) return hangUp(line, 'odd');
        const { party } = this.room;
        const now = Date.now();
        if (said.t === 'say') return this.answer(line, id, said);
        if (said.t === 'type') return this.others(id, { t: 'dots', id });
        if (said.t === 'ready') rules.ready(party, id, said.on === true, now);
        else if (said.t === 'other') rules.rename(party, id);
        else if (said.t === 'start') {
            const { game } = party;
            if (rules.who(party, id).ready && rules.start(party, now)) await this.after(game);
            return;
        } else return hangUp(line, 'odd');
        this.tell();
        await this.save();
    }
    tooMuch(id) {
        const now = Date.now();
        const [since, much] = this.heard.get(id) || [0, 0];
        this.heard.set(id, now - since > 10000 ? [now, 1] : [since, much + 1]);
        return now - since <= 10000 && much >= MUCH;
    }
    others(id, message) { for (const [other, line] of this.lines) if (other !== id) say(line, message); }

    async sit(line, { me, fresh, robot }) {
        const { party, salt } = this.room;
        if (robot === true) this.room.robot = true;
        const id = idOf(`${salt}:${me}`);
        const nobody = !this.lines.size;
        const person = rules.enter(party, id, Date.now());
        if (!person) return hangUp(line, 'full');
        person.fresh ??= fresh === true;
        const before = this.lines.get(id);
        line.serializeAttachment({ id });
        this.lines.set(id, line);
        if (before) hangUp(before, 'moved');
        say(line, { t: 'you', id });
        // The first one back after everybody's line dropped.
        if (nobody && party.phase !== 'lobby' && party.phase !== 'over') rules.resume(party, Date.now());
        this.tell();
        if (party.phase === 'over') await this.pay(id, line);
        await this.save();
    }

    async answer(line, id, { n, text }) {
        if (!Number.isSafeInteger(n) || typeof text !== 'string' || text.length > rules.LONG) return hangUp(line, 'odd');
        const { party } = this.room;
        const no = (is, by) => say(line, { t: 'no', n, is, by });
        if (party.phase !== 'turn' || party.turn !== id || party.n !== n) return no('late');
        let got = { is: 'offline' };
        this.judging += 1;
        try { got = await this.judge(party.ask, text); } catch (error) { console.error('[party]', error?.stack || error); } finally { this.judging -= 1; }
        const is = rules.say(party, id, n, got, Date.now());
        if (is === 'yes') return this.tell();
        no(is === 'no' ? got.is : is, is === 'taken' ? party.said.find(([name]) => name === got.name)[3] : undefined);
        if (is !== 'late') this.others(id, { t: 'miss', id });
    }
    // The names that start like this (data/rare/names, this Worker's own files). Two letters no animal starts with have none.
    async names(start) {
        const response = await this.env.NAMES.fetch(`https://names/${start}.json`);
        if (response.status === 404) return { animals: [], names: [] };
        if (!response.ok) throw new Error(`names ${start}: ${response.status}`);
        return response.json();
    }

    /* ------------------------------------------------------------ leaving */

    async webSocketClose(line) {
        try { line.close(1000); } catch { /* closed on both ends already */ }
        const { id } = line.deserializeAttachment() || {};
        // A room that was asleep wakes up without the line that just closed.
        if (!this.room || !id || (this.lines.has(id) && this.lines.get(id) !== line)) return;
        this.lines.delete(id);
        this.heard.delete(id);
        const { party } = this.room;
        rules.leave(party, id, Date.now());
        this.tell();
        if (!this.lines.size) await this.ctx.storage.setAlarm(Date.now() + AWAY);
        if (!this.lines.size || party.phase === 'lobby' || party.phase === 'over') await this.save();
    }
    webSocketError(line) { return this.webSocketClose(line); }

    async alarm() {
        if (!this.room) return;
        const due = this.room.last + (this.lines.size ? QUIET : AWAY);
        // A little early is on time: an alarm and a clock never agree to the millisecond.
        if (due - Date.now() > 1000) { await this.ctx.storage.setAlarm(due); return; }
        for (const line of this.ctx.getWebSockets()) hangUp(line, 'closed');
        clearTimeout(this.timer);
        Object.assign(this, { room: null, lines: new Map(), heard: new Map(), timer: 0 });
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
    }
}
