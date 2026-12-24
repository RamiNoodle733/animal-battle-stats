// Reads one Twitch channel's chat, in the streamer's own browser and the way Twitch documents it:
//   sign-in for pages without a server (PKCE)  dev.twitch.tv/docs/authentication/getting-tokens-oauth
//   chat messages over a WebSocket             dev.twitch.tv/docs/eventsub/handling-websocket-events
//   new access when the old one runs out       dev.twitch.tv/docs/authentication/refresh-tokens
// It may only read (user:read:chat), and only the chat of whoever signed in. Nothing passes through our
// servers: the messages go to the game in memory, and the access Twitch gives lives in this tab.
const ID = 'https://id.twitch.tv/oauth2';
const SOCKET = 'wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30';
const SUBSCRIBE = 'https://api.twitch.tv/helix/eventsub/subscriptions';
const ASKED = 'abs:twitch-asked';
const TOKEN = 'abs:twitch';
const HOUR = 3600000;

const kept = {
    get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
    drop(key) { try { sessionStorage.removeItem(key); } catch { /* storage is blocked, so nothing was kept */ } }
};
const letters = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const secret = () => letters(crypto.getRandomValues(new Uint8Array(32)));
const form = (values) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values) });

// Twitch sends the streamer back to the bare page, with its answer in the address. The answer leaves the address before
// anyone can screenshot it, and what was there when they left, their theme and their language, comes back. So this goes
// before anything that reads the address. Null when this is an ordinary visit.
export function backFromTwitch() {
    const query = new URLSearchParams(location.search);
    const [code, state, error] = ['code', 'state', 'error'].map((key) => query.get(key));
    if (!state || !(code || error)) return null;
    const asked = kept.get(ASKED);
    kept.drop(ASKED);
    const ours = asked?.state === state;
    history.replaceState(null, '', location.pathname + ((ours && asked.from) || ''));
    return { code, error, verifier: ours ? asked.verifier : null };
}

// `onMessage({ person, name, text })` gets what each viewer wrote, without emotes, links to people or GIFs.
// `onState(state, channel)`: 'connecting', 'on', 'lost' (it is trying again) or 'ended' (sign in again).
export function makeTwitch({ clientId, page, onMessage, onState }) {
    const saved = kept.get(TOKEN);
    let access = saved?.access || null;
    let renewal = saved?.renewal || null; // good for one new access, and it comes with the next one
    let renewing = null;
    let channel = null; // { id, login, name }
    let socket = null;
    let silence = 0;
    let again = 0;
    let tries = 0;
    let hourly = 0;
    const tell = (state) => onState(state, channel);
    const keep = ({ access_token: now, refresh_token: next }) => {
        access = now;
        renewal = next || null;
        kept.set(TOKEN, { access, renewal });
    };
    const forget = () => {
        access = null;
        renewal = null;
        kept.drop(TOKEN);
    };

    async function signIn() {
        const asked = { verifier: secret(), state: secret(), from: location.search + location.hash };
        if (!kept.set(ASKED, asked)) throw new Error('storage');
        const challenge = letters(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(asked.verifier))));
        location.assign(`${ID}/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: page, scope: 'user:read:chat', state: asked.state, code_challenge: challenge, code_challenge_method: 'S256' })}`);
    }

    // What backFromTwitch() found: 'yes', 'no' (they said no), 'failed', or null when this is an ordinary visit.
    async function arrive(back) {
        if (!back) return null;
        const { code, error, verifier } = back;
        if (!verifier) return 'failed';
        if (error) return 'no';
        try {
            const response = await fetch(`${ID}/token`, form({ client_id: clientId, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: page }));
            if (!response.ok) return 'failed';
            keep(await response.json());
            return 'yes';
        } catch { return 'failed'; }
    }

    // Access runs out after a few hours, often in the middle of a stream. Then Twitch gives a new one without asking
    // the streamer again. False: this one is gone for good. It throws when Twitch isn't answering properly.
    const renew = () => (renewing ||= (async () => {
        const old = renewal;
        if (!old) return false;
        const response = await fetch(`${ID}/token`, form({ client_id: clientId, grant_type: 'refresh_token', refresh_token: old }));
        if (response.status === 400 || response.status === 401) return false;
        if (!response.ok) throw new Error(`renew ${response.status}`);
        const fresh = await response.json();
        if (renewal !== old) return false; // they disconnected in the meantime
        keep(fresh);
        return true;
    })().finally(() => { renewing = null; }));

    // Twitch asks every app to check its access when it starts and once an hour.
    const validate = () => fetch(`${ID}/validate`, { headers: { Authorization: `OAuth ${access}` } });
    async function check() {
        let response = await validate();
        if (response.status === 401 && await renew()) response = await validate();
        if (response.status === 401) return end();
        if (!response.ok) throw new Error(`validate ${response.status}`);
        const { user_id: id, login } = await response.json();
        channel ||= { id, login, name: login };
        return true;
    }

    function end() {
        stop();
        forget();
        tell('ended');
        return false;
    }
    function stop() {
        clearTimeout(silence);
        clearTimeout(again);
        clearInterval(hourly);
        const old = socket;
        socket = null;
        old?.close();
    }

    // Twitch allows a streamer three lines at a time. The browser keeps a page they left for two minutes, with its line
    // open, in case they press Back, so a few quick steps would leave the next page without one.
    addEventListener('pagehide', stop);
    addEventListener('pageshow', ({ persisted }) => { if (persisted) connect(); });

    async function connect() {
        if (!access) return false;
        tell('connecting');
        try {
            if (!await check()) return false;
        } catch { retry(); return false; }
        clearInterval(hourly);
        hourly = setInterval(() => check().catch(() => { /* no internet for a moment: the socket notices */ }), HOUR);
        open(SOCKET);
        return true;
    }
    function retry() {
        stop();
        tell('lost');
        tries += 1;
        again = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(tries, 5)));
    }

    function open(address, replaces = null) {
        const line = new WebSocket(address);
        if (!replaces) socket = line;
        // Twitch says something at least every 30 seconds. Silence means the line is dead.
        const heard = () => {
            clearTimeout(silence);
            silence = setTimeout(() => { if (line === socket) retry(); }, 40000);
        };
        line.addEventListener('message', async ({ data }) => {
            let message;
            try { message = JSON.parse(data); } catch { return; }
            const type = message.metadata?.message_type;
            if (line === socket) heard();
            if (type === 'session_welcome') {
                if (replaces) { socket = line; heard(); replaces.close(); tell('on'); return; } // it brings its subscription along
                await subscribe(message.payload.session.id, line);
            } else if (type === 'notification' && message.metadata.subscription_type === 'channel.chat.message') pass(message.payload.event);
            else if (type === 'session_reconnect') open(message.payload.session.reconnect_url, line);
            else if (type === 'revocation') renew().then((good) => (good ? retry() : end()), retry);
        });
        line.addEventListener('close', () => { if (line === socket) retry(); });
    }

    async function subscribe(session, line) {
        let status = 0;
        try {
            const response = await fetch(SUBSCRIBE, {
                method: 'POST',
                headers: { Authorization: `Bearer ${access}`, 'Client-Id': clientId, 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'channel.chat.message', version: '1', condition: { broadcaster_user_id: channel.id, user_id: channel.id }, transport: { method: 'websocket', session_id: session } })
            });
            status = response.status;
        } catch { /* no answer: try again below */ }
        if (line !== socket) return;
        if (status === 401 && tries < 4 && await renew().catch(() => true)) retry();
        else if (status === 401 || status === 403) end();
        else if (status < 200 || status > 299) retry();
        else { tries = 0; tell('on'); }
    }

    function pass(event) {
        if (channel && event.broadcaster_user_name && channel.name !== event.broadcaster_user_name) {
            channel.name = event.broadcaster_user_name; // written the way the streamer writes it
            tell('on');
        }
        const text = (event.message?.fragments || []).filter((part) => part.type === 'text').map((part) => part.text).join(' ');
        onMessage({ person: event.chatter_user_id, login: event.chatter_user_login, name: event.chatter_user_name, text, streamer: event.chatter_user_id === channel?.id });
    }

    async function leave() {
        const old = access;
        stop();
        forget();
        channel = null;
        if (old) await fetch(`${ID}/revoke`, form({ client_id: clientId, token: old })).catch(() => { /* it runs out by itself in a few hours */ });
    }

    return { signIn, arrive, connect, leave, get signedIn() { return Boolean(access); } };
}
