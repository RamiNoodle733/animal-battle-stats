// The line from a page to a room (edge/rooms.mjs): the streamer's page (/vs-chat) and a viewer's (/join). What goes
// over it is in lib/room.mjs. A line that drops comes back by itself, on the same seat and with the same vote.
import { CODE, ENDS, cleanNow, cleanVotes, isName } from '../lib/room.mjs';

const HOST = 'abs:room'; // sessionStorage: the streamer's { code, key }, so a reload stays in the room
const SEAT = 'abs:seat'; // localStorage: a viewer's { code, me }. Another room gets another `me`
const BEAT = 20000; // how often a quiet line is tried
const CALM = 45000; // a phone's. There can be thousands, and every message may count against the free share of the day
const PATIENCE = 6000; // and how long the answer may take
const WAKES = [[document, 'visibilitychange'], [window, 'online'], [window, 'pageshow']]; // when a phone may be back from a pocket
export const letters = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
export const kept = {
    get(store, key) { try { return JSON.parse(window[store].getItem(key)); } catch { return null; } },
    set(store, key, value) { try { if (value) window[store].setItem(key, JSON.stringify(value)); else window[store].removeItem(key); } catch { /* storage is blocked, so a reload starts over */ } }
};

// The free share of the day is gone. Our rooms say so themselves (edge/rooms.mjs). When it's the whole site's share, nothing
// of ours answers anymore: Cloudflare puts up a page of its own, with its error 1027.
const usedUp = (text) => /"spent":true|\b1027\b/.test(text);

// Calls until somebody answers, and again whenever the line drops. `hello` is the first thing it says, `onMessage`
// gets everything the room says. onLine(false) while there is no line, onLine(true) once there is one again.
// onEnd(why) when it is over for good: 'gone', 'moved', 'closed', 'full', 'spent', 'odd' (lib/room.mjs), or 'down'
// when nobody ever answered. path: whose door it is, a streamer's rooms or a party's (scripts/lion.js).
export function call({ code, hello, every = BEAT, path = '/api/room', onMessage, onLine, onEnd }) {
    let line = null;
    let tries = 0;
    let met = false; // it has worked before
    let on = null;
    let ended = false;
    let [again, beat, slow, due] = [0, 0, 0, 0];

    const tell = (now) => { if (on !== now) { on = now; onLine(now); } };
    function quiet() { for (const timer of [again, beat, slow, due]) clearTimeout(timer); }
    function drop() {
        const old = line;
        line = null;
        quiet();
        if (old) { old.onopen = old.onmessage = old.onclose = null; try { old.close(); } catch { /* it never opened */ } }
    }
    function lost() {
        drop();
        if (ended) return;
        tell(false);
        tries += 1;
        if (!met && tries > 5) { end('down'); return; }
        if (tries === 2 || tries % 10 === 0) ask();
        // Everybody in the room can lose their line in the same second, so nobody calls back at the same moment.
        again = setTimeout(dial, Math.min(8000, 400 * 2 ** Math.min(tries, 5)) * (0.4 + Math.random() * 0.8));
    }
    // Refused, and a browser doesn't say why. Without any connection there is no answer here either, and it goes on trying.
    async function ask() {
        try {
            const response = await fetch(`${path}/${code}`);
            const why = usedUp(await response.text()) ? 'spent' : response.status === 404 ? 'gone' : '';
            if (why && !ended && !on) end(why);
        } catch { /* offline */ }
    }
    function stop() {
        ended = true;
        drop();
        for (const [target, name] of WAKES) target.removeEventListener(name, back);
    }
    function end(why) {
        stop();
        onEnd(why);
    }
    // A phone that was in a pocket has a line that looks open and isn't. So it is tried, and dropped without an answer.
    function listen() {
        clearTimeout(beat);
        clearTimeout(slow);
        beat = setTimeout(knock, every);
    }
    function knock() {
        if (line?.readyState !== 1) return;
        line.send('ping');
        clearTimeout(slow);
        slow = setTimeout(lost, PATIENCE);
    }
    function dial() {
        drop();
        const mine = line = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}/${code}`);
        slow = setTimeout(lost, 10000);
        mine.onopen = () => mine.send(JSON.stringify(hello));
        mine.onmessage = ({ data }) => {
            listen();
            if (data === 'pong') return; // Cloudflare says this by itself, even for a room that can't answer anymore
            clearTimeout(due);
            let said;
            try { said = JSON.parse(data); } catch { return; }
            tries = 0;
            met = true;
            tell(true);
            onMessage(said);
        };
        mine.onclose = ({ code: number }) => { if (ENDS[number]) end(ENDS[number]); else lost(); };
    }
    const back = () => {
        if (ended || document.hidden) return;
        if (line?.readyState === 1) knock();
        else if (line?.readyState !== 0) { tries = 0; dial(); }
    };
    for (const [target, name] of WAKES) target.addEventListener(name, back);
    dial();
    return {
        // answered: the room always says something back to this. If it doesn't, the line is only open for show.
        say(message, answered = false) {
            if (line?.readyState !== 1 || !on) return;
            line.send(JSON.stringify(message));
            if (!answered) return;
            clearTimeout(due);
            due = setTimeout(lost, PATIENCE);
        },
        stop
    };
}

/* ---------------------------------------------------------------- the streamer */

// Opens a room: { code, key }, or { error } with a line for the screen, or with 'spent'.
export async function openRoom() {
    try {
        const response = await fetch('/api/room', { method: 'POST', signal: AbortSignal.timeout?.(12000) });
        const text = await response.text();
        if (usedUp(text)) return { error: 'spent' };
        const body = JSON.parse(text);
        if (!response.ok || !CODE.test(body.code)) return { error: body.error || 'Rooms aren’t open right now.' };
        kept.set('sessionStorage', HOST, body);
        return body;
    } catch { return { error: 'That didn’t work. Check your connection and try again.' }; }
}
// The room this tab opened before it was reloaded, or null.
export const roomFromBefore = () => { const room = kept.get('sessionStorage', HOST); return room && CODE.test(room.code) ? room : null; };

// onPeople(count), onVotes(round, [[person, name, slug]]), onLine(on), onEnd(why).
export function hostRoom({ code, key }, { onPeople = () => {}, onVotes = () => {}, onLine = () => {}, onEnd = () => {} }) {
    let last = null; // { now, each, at }: said again when the line comes back
    let hears = false; // this room says so when it has heard where the match stands
    const tellAgain = () => last && line.say({ t: 'now', now: { ...last.now, left: Math.max(0, (last.now.left || 0) - (Date.now() - last.at)) }, each: last.each }, hears);
    const line = call({
        code, hello: { t: 'host', key }, onLine,
        onEnd(why) { if (why !== 'down') kept.set('sessionStorage', HOST, null); onEnd(why); },
        onMessage(said) {
            if (said.t === 'room') { hears = Boolean(said.hears); onPeople(said.people); tellAgain(); }
            else if (said.t === 'people') onPeople(said.people);
            else if (said.t === 'votes') onVotes(said.round, cleanVotes(said.votes));
        }
    });
    return {
        // Where the match stands (NOW in lib/room.mjs). each: [[person, points, place]], with step 'over'.
        tell(now, each) { last = { now, each, at: Date.now() }; line.say({ t: 'now', now, each }, hears); },
        // Everybody goes home, and the code is free again.
        close() { line.say({ t: 'close' }); kept.set('sessionStorage', HOST, null); line.stop(); }
    };
}

/* ---------------------------------------------------------------- a viewer */

// onYou(name): what they are called here. onNow(now, people, mine): where the match stands, with `now.left`
// milliseconds on the clock from this moment, and at the end mine: [points, place] or null. onTook(round, slug):
// the vote is in. onHost(on): whether the streamer is there. onLine(on), onEnd(why).
export function joinRoom(code, { onYou = () => {}, onNow = () => {}, onTook = () => {}, onHost = () => {}, onLine = () => {}, onEnd = () => {} }) {
    let seat = kept.get('localStorage', SEAT);
    if (seat?.code !== code || !seat.me) kept.set('localStorage', SEAT, seat = { code, me: letters() });
    let step = null;
    let vote = null; // the last one asked for, for as long as this question is open
    let has = false; // whether the room has it. A line that dropped took it along, so on a new one it is said again
    const open = () => step?.step === 'vote' && step.round === vote.round && step.match === vote.match && step.slug === vote.foe;
    const send = () => { if (vote && !has && open()) line.say({ t: 'vote', round: vote.round, slug: vote.slug }, true); };
    const line = call({
        code, hello: { t: 'in', me: seat.me }, every: CALM, onLine, onEnd,
        onMessage(said) {
            if (said.t === 'you' && isName(said.name)) { has = false; onYou(said.name); onHost(Boolean(said.host)); }
            else if (said.t === 'host') onHost(Boolean(said.on));
            else if (said.t === 'now' && (step = cleanNow(said.now))) {
                if (vote && !open()) vote = null;
                onNow(step, Number(said.people) || 0, Array.isArray(said.mine) ? said.mine.map(Number) : null);
                send();
            } else if (said.t === 'took') {
                if (vote?.round === said.round && vote.slug === said.slug) has = true;
                onTook(said.round, said.slug);
            }
        }
    });
    return {
        // The last one counts. Said again by itself on every new line, for as long as the question is open.
        vote(round, slug) { [vote, has] = [{ round, slug, match: step?.match, foe: step?.slug }, false]; send(); },
        leave() { line.stop(); }
    };
}
