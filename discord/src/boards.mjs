// The one store: every game, every board, and the edits that keep a board up to date. A Durable Object
// handles one thing at a time, so two players finishing together can't overwrite each other.
import { DurableObject } from 'cloudflare:workers';
import { COMMAND, boardMessage, call, invite, sorry, writeLink } from './discord.mjs';
import { ROUNDS, allowed, answersOf, clock, dayNumber, dayStart, expired, open, replay, results, roundsOf, totalOf } from './game.mjs';

const KEPT_DAYS = 30;
// What the player is told when something isn't possible. The page shows `error` as it is.
const no = (status, error) => ({ status, body: { error } });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Boards extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.editing = new Map(); // board -> the last edit asked for
        // games: one a day for each player, wherever they play it. `opened` is when the fight on screen began.
        // entries: whose result is on which server's board. boards: where that server's message is.
        this.sql.exec(`
            CREATE TABLE IF NOT EXISTS games (day INTEGER, user TEXT, picks TEXT, opened INTEGER, score INTEGER, PRIMARY KEY (day, user));
            CREATE TABLE IF NOT EXISTS entries (day INTEGER, server TEXT, user TEXT, name TEXT, PRIMARY KEY (day, server, user));
            CREATE TABLE IF NOT EXISTS boards (day INTEGER, server TEXT, channel TEXT, message TEXT, PRIMARY KEY (day, server));
        `);
        ctx.blockConcurrencyWhile(async () => { if (await ctx.storage.getAlarm() === null) await this.nextCleaning(); });
    }

    one(query, ...values) { return this.sql.exec(query, ...values).toArray()[0] || null; }

    /* ------------------------------------------------------------ the game */

    // A fight whose time ran out while nobody was looking is lost, as it is on the site.
    load(day, user) {
        const saved = this.one('SELECT * FROM games WHERE day = ? AND user = ?', day, user);
        const game = { picks: JSON.parse(saved?.picks || '[]'), opened: saved?.opened ?? null, score: saved?.score ?? null };
        if (game.opened && expired(game.opened, Date.now())) this.lock(day, user, game, null);
        return game;
    }
    save(day, user, { picks, opened, score }) {
        this.sql.exec('INSERT OR REPLACE INTO games VALUES (?, ?, ?, ?, ?)', day, user, JSON.stringify(picks), opened, score);
    }
    lock(day, user, game, slug) {
        game.picks.push(slug);
        game.opened = null;
        if (game.picks.length === ROUNDS) game.score = replay(day, game.picks)?.score ?? totalOf(results(day, game.picks));
        this.save(day, user, game);
    }

    // What the player may know right now. Answers and other people's picks only once they have finished.
    view({ day, user, server, name }, game = this.load(day, user)) {
        const done = game.score !== null;
        const sent = done && Boolean(this.one('SELECT 1 FROM entries WHERE day = ? AND server = ? AND user = ?', day, server, user));
        return {
            day, name, done, sent,
            open: open(day, Date.now(), game.picks.length || game.opened),
            ends: dayStart(day + 1) - Date.now(),
            rounds: roundsOf(day),
            results: results(day, game.picks),
            clock: game.opened ? clock(game.opened, Date.now()) : null,
            ...(done && {
                score: game.score,
                answers: answersOf(day),
                board: this.players(day, server).map(({ user: who, name: called, score, picks }) => ({ you: who === user, name: called, score, results: results(day, picks) }))
            })
        };
    }

    // Best first. Equal scores share a place, and stand in the order of their names.
    players(day, server) {
        return this.sql.exec('SELECT user, name, score, picks FROM entries JOIN games USING (day, user) WHERE day = ? AND server = ? ORDER BY score DESC, name', day, server)
            .toArray().map((row) => ({ ...row, picks: JSON.parse(row.picks) }));
    }

    // Every step can be repeated safely: a slow phone asks again until it hears back.
    async play(player, step, { round, pick } = {}) {
        const { day, user } = player;
        const game = this.load(day, user);
        const now = Date.now();
        if (step === 'state') return { status: 200, body: this.view(player, game) };
        if (step === 'send') return this.send(player, game);
        if (!Number.isInteger(round) || round < 0 || round >= ROUNDS) return no(400, 'That isn\u2019t one of today\u2019s fights.');
        if (round < game.picks.length) return { status: 200, body: this.view(player, game) };
        if (!open(day, now, game.picks.length || game.opened)) return no(409, 'This day is over. Type /extremediff in the channel for the new fights.');
        if (round > game.picks.length) return no(409, 'Finish the fight before this one first.');
        if (step === 'open') {
            if (!game.opened) { game.opened = now; this.save(day, user, game); }
            return { status: 200, body: this.view(player, game) };
        }
        if (!game.opened) return no(409, 'This fight hasn\u2019t started yet.');
        if (pick !== null && (typeof pick !== 'string' || !allowed(day, game.picks, pick))) return no(400, 'That animal can\u2019t enter this fight.');
        this.lock(day, user, game, pick);
        return { status: 200, body: this.view(player, game) };
    }

    async send(player, game) {
        if (game.score === null) return no(409, 'Finish all seven fights first.');
        const { day, server, user, name, channel } = player;
        this.sql.exec('INSERT OR REPLACE INTO entries VALUES (?, ?, ?, ?)', day, server, user, name);
        const board = await this.refresh(day, server, channel);
        return { status: 200, body: { ...this.view(player), message: board } };
    }

    /* ------------------------------------------------------------ the message in the channel */

    // Edits for one server run one after another, each drawn from what is stored when its turn comes, so
    // the last one always shows everybody. Requests that arrive while one is waiting share it.
    refresh(day, server, channel) {
        const key = `${day}:${server}`;
        const last = this.editing.get(key);
        if (last?.waiting) return last.done;
        const turn = { waiting: Boolean(last) };
        turn.done = (async () => {
            await last?.done;
            turn.waiting = false;
            try { return await this.edit(day, server, channel); }
            finally { if (this.editing.get(key) === turn) this.editing.delete(key); }
        })();
        this.editing.set(key, turn);
        return turn.done;
    }

    // 'updated', 'posted' (there was no message, or it had been deleted) or 'blocked' (Discord said no).
    async edit(day, server, channel) {
        const board = this.one('SELECT channel, message FROM boards WHERE day = ? AND server = ?', day, server);
        const words = boardMessage(this.env, day, this.message(day, server));
        if (board?.message) {
            const { status } = await call(this.env, 'PATCH', `/channels/${board.channel}/messages/${board.message}`, { body: words });
            if (status === 200) return 'updated';
            if (status !== 404) return 'blocked';
        }
        const { status, body } = await call(this.env, 'POST', `/channels/${channel}/messages`, { body: words });
        if (status !== 200) return 'blocked';
        this.sql.exec('INSERT OR REPLACE INTO boards VALUES (?, ?, ?, ?)', day, server, channel, body.id);
        return 'posted';
    }
    message(day, server) {
        return this.players(day, server).map(({ name, score, picks }) => ({ name, score, grades: replay(day, picks)?.grades }));
    }

    // Posts the board as the answer to a command or a button, then asks Discord which message it became.
    post({ day, server, channel, token }) {
        this.sql.exec('INSERT OR REPLACE INTO boards VALUES (?, ?, ?, NULL)', day, server, channel);
        this.ctx.waitUntil((async () => {
            for (const wait of [500, 1500, 4000]) {
                await pause(wait);
                const { status, body } = await call(this.env, 'GET', `/webhooks/${this.env.DISCORD_APP_ID}/${token}/messages/@original`);
                if (status === 200) return this.found(day, server, channel, body.id);
            }
        })());
        return { type: 4, data: boardMessage(this.env, day, this.message(day, server)) };
    }
    found(day, server, channel, message) {
        this.sql.exec('UPDATE boards SET message = ? WHERE day = ? AND server = ? AND channel = ? AND message IS NULL', message, day, server, channel);
    }

    /* ------------------------------------------------------------ what people press */

    async interaction({ action, server, channel, user, name, message, token, origin }) {
        const today = dayNumber(Date.now());
        const [what, from] = action.split(':');
        const day = Number(from);
        // Buttons on an old day's message: its board can still be drawn, anything else means today.
        if (what === 'board') return { type: 7, data: boardMessage(this.env, day, this.message(day, server)) };
        // A press tells us which message is the board, if Discord hadn't yet.
        if (day === today && (what === 'play' || what === 'launch')) this.found(day, server, channel, message);
        if (what === 'launch' && day === today) return { type: 12 };
        const board = this.one('SELECT server, channel, message FROM boards WHERE day = ? AND server = ?', today, server);
        if (what === 'post' && day === today) {
            if (board?.message) this.ctx.waitUntil(call(this.env, 'DELETE', `/channels/${board.channel}/messages/${board.message}`));
            return this.post({ day, server, channel, token });
        }
        if (!board) return this.post({ day: today, server, channel, token });
        const { picks, opened, score } = this.load(today, user);
        const link = `${origin}/#t=${await writeLink(this.env, { day: today, user, server, channel, name })}`;
        const pressed = what === 'play' && day === today;
        return invite({ day: today, link, score, playing: Boolean(picks.length || opened), board: pressed ? null : board });
    }

    /* ------------------------------------------------------------ housekeeping */

    // Discord checks the address with a signed ping when it is saved. That is the moment to add the command.
    // A failure goes back to Discord, so the owner sees it there and then instead of a missing command.
    async setUp() {
        const current = `${this.env.DISCORD_APP_ID} ${JSON.stringify(COMMAND)}`;
        if (await this.ctx.storage.get('command') === current) return true;
        const { status } = await call(this.env, 'POST', `/applications/${this.env.DISCORD_APP_ID}/commands`, { body: COMMAND });
        const added = status === 200 || status === 201;
        await this.ctx.storage.put(added ? { command: current, setup: 'ready' } : { setup: `Discord answered ${status || 'nothing'}` });
        return added;
    }
    async status() { return await this.ctx.storage.get('setup') || 'waiting for Discord\u2019s first ping'; }

    // Just after every midnight UTC, whether or not anyone is playing, days older than 30 days are deleted.
    nextCleaning() { return this.ctx.storage.setAlarm(dayStart(dayNumber(Date.now()) + 1) + 60000); }
    async alarm() {
        for (const table of ['games', 'entries', 'boards']) this.sql.exec(`DELETE FROM ${table} WHERE day < ?`, dayNumber(Date.now()) - KEPT_DAYS);
        await this.nextCleaning();
    }
}
