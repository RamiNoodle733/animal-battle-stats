import { dateKey, startAt } from '../../lib/game-day.mjs';
// The one store: every game, every board, and the edits that keep a board up to date. A Durable Object
// handles one thing at a time, so two players finishing together can't overwrite each other.
import { DurableObject } from 'cloudflare:workers';
import { call } from './api.mjs';
import { boardMessage, invite, sorry, writeLink } from './discord.mjs';
import { COMMAND, FIGHTS } from './setup.mjs';
import { ROUNDS, allowed, answersOf, clock, dayNumber, dayStart, expired, open, replay, results, roundsOf, totalOf } from './game.mjs';

const KEPT_DAYS = 30;
const WEEK = 7;
const commands = [COMMAND.name, ...Object.keys(FIGHTS)];
// Anyone in the server can move the board to another channel. Then it stays put for a while, so nobody can fill
// a channel with boards.
const STAYS = 10 * 60000;
// In a big server the page shows this many of the best results, and always your own. The message in the channel
// fits fewer than that.
const SHOWN = 40;
// What the player is told when something isn't possible. The page shows `error` as it is.
const no = (status, error) => ({ status, body: { error } });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Boards extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.editing = new Map(); // board -> the last edit asked for
        // games: one a day for each player, wherever they play it. `opened` is when the fight on screen began.
        // entries: whose result is on which server's board. boards: where that server's message is, and when
        // somebody last moved it. The free plan counts every row written, and WITHOUT ROWID writes one, not two.
        this.sql.exec(`
            CREATE TABLE IF NOT EXISTS games (day INTEGER, user TEXT, picks TEXT, opened INTEGER, score INTEGER, PRIMARY KEY (day, user)) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS entries (day INTEGER, server TEXT, user TEXT, name TEXT, PRIMARY KEY (day, server, user)) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS boards (day INTEGER, server TEXT, channel TEXT, message TEXT, moved INTEGER, PRIMARY KEY (day, server)) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS uses (day INTEGER, command TEXT, total INTEGER, PRIMARY KEY (day, command)) WITHOUT ROWID;
        `);
        ctx.blockConcurrencyWhile(async () => { if (await ctx.storage.getAlarm() === null) await this.nextCleaning(); });
    }

    one(query, ...values) { return this.sql.exec(query, ...values).toArray()[0] || null; }

    // One counter per command and UTC date, including private uses. No interaction data.
    count(day, command) {
        if (!commands.includes(command)) return;
        this.sql.exec(`INSERT INTO uses VALUES (?, ?, 1)
            ON CONFLICT (day, command) DO UPDATE SET total = total + 1`, day, command);
    }
    counts(today) {
        const week = {};
        for (let i = 0; i < WEEK; i++) week[dateKey(today - i)] = Object.fromEntries(commands.map(name => [name, 0]));
        const rows = this.sql.exec('SELECT day, command, total FROM uses WHERE day BETWEEN ? AND ?', today - WEEK + 1, today);
        for (const { day, command, total } of rows) week[dateKey(day)][command] = total;
        return week;
    }

    // All health checks share this object, including requests from different edge locations.
    installs() {
        return this.pendingInstalls ??= this.#readInstalls().finally(() => { this.pendingInstalls = null; });
    }
    async #readInstalls() {
        const cached = await this.ctx.storage.get('installs');
        const now = Date.now();
        if (cached && now < cached.until) return cached.value;

        // Reserve the interval even if the request fails or this object restarts. Don't retry a 429.
        const until = now + 10 * 60 * 1000;
        await this.ctx.storage.put('installs', { until, value: null });
        const { status, body } = await call(this.env, 'GET', '/applications/@me', { patience: 1500 }, false);
        if (status !== 200) return null;
        const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
        const people = count(body?.approximate_user_install_count);
        const servers = count(body?.approximate_guild_count);
        if (people === null && servers === null) return null;
        const value = { people, servers };
        await this.ctx.storage.put('installs', { until, value });
        return value;
    }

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
    view({ day, user, server, name, offset = 0 }, game = this.load(day, user)) {
        const done = game.score !== null;
        const sent = done && Boolean(this.one('SELECT 1 FROM entries WHERE day = ? AND server = ? AND user = ?', day, server, user));
        return {
            day, name, done, sent,
            open: open(day, Date.now(), game.picks.length || game.opened, offset),
            ends: startAt(day + 1, offset) - Date.now(),
            rounds: roundsOf(day),
            results: results(day, game.picks),
            clock: game.opened ? clock(game.opened, Date.now()) : null,
            ...(done && {
                score: game.score,
                answers: answersOf(day),
                ...this.board(day, server, user)
            })
        };
    }

    // Best first. Equal scores share a place, and stand in the order of their names.
    players(day, server) {
        return this.sql.exec('SELECT user, name, score, picks FROM entries JOIN games USING (day, user) WHERE day = ? AND server = ? ORDER BY score DESC, name', day, server)
            .toArray().map((row) => ({ ...row, picks: JSON.parse(row.picks) }));
    }

    board(day, server, user) {
        const everyone = this.players(day, server);
        const board = everyone
            .map(({ user: who, name, score, picks }) => ({ you: who === user, place: everyone.findIndex((other) => other.score === score) + 1, name, score, picks }))
            .filter(({ you }, index) => you || index < SHOWN)
            .map(({ picks, ...row }) => ({ ...row, results: results(day, picks) }));
        return { board, more: everyone.length - board.length };
    }

    // Every step can be repeated safely: a slow phone asks again until it hears back.
    async play(player, step, { round, pick } = {}) {
        const { day, user } = player;
        const game = this.load(day, user);
        const now = Date.now();
        if (step === 'state') return { status: 200, body: this.view(player, game) };
        if (step === 'send') return this.send(player, game);
        if (!Number.isInteger(round) || round < 0 || round >= ROUNDS) return no(400, 'That isn’t one of today’s fights.');
        if (round < game.picks.length) return { status: 200, body: this.view(player, game) };
        if (!open(day, now, game.picks.length || game.opened, player.offset)) return no(409, 'This day is over. Type /extremediff in the channel for the new fights.');
        if (round > game.picks.length) return no(409, 'Finish the fight before this one first.');
        if (step === 'open') {
            if (!game.opened) { game.opened = now; this.save(day, user, game); }
            return { status: 200, body: this.view(player, game) };
        }
        if (!game.opened) return no(409, 'This fight hasn’t started yet.');
        if (pick !== null && (typeof pick !== 'string' || !allowed(day, game.picks, pick))) return no(400, 'That animal can’t enter this fight.');
        this.lock(day, user, game, pick);
        return { status: 200, body: this.view(player, game) };
    }

    async send(player, game) {
        if (game.score === null) return no(409, 'Finish all seven fights first.');
        const { day, server, user, name, channel } = player;
        // Sending again changes nothing, so it writes nothing: the free plan counts every write.
        this.sql.exec(`INSERT INTO entries VALUES (?, ?, ?, ?)
            ON CONFLICT (day, server, user) DO UPDATE SET name = excluded.name WHERE name <> excluded.name`, day, server, user, name);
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
            await last?.done.catch(() => {}); // whoever asked for that one hears about it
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
        this.sql.exec('INSERT OR REPLACE INTO boards VALUES (?, ?, ?, ?, NULL)', day, server, channel, body.id);
        return 'posted';
    }
    message(day, server) {
        return this.players(day, server).map(({ name, score, picks }, index) => ({ name, score, grades: index < SHOWN && replay(day, picks)?.grades }));
    }

    // Posts the board as the answer to a command or a button, then asks Discord which message it became.
    post({ day, server, channel, token, moved = null }) {
        this.sql.exec('INSERT OR REPLACE INTO boards VALUES (?, ?, ?, NULL, ?)', day, server, channel, moved);
        this.ctx.waitUntil((async () => {
            for (const wait of [500, 1500, 4000]) {
                await pause(wait);
                const { status, body } = await call(this.env, 'GET', `/webhooks/${this.env.DISCORD_APP_ID}/${token}/messages/@original`);
                if (status !== 200) continue;
                // Somebody moved the board while we asked: this message isn't it any more.
                const board = this.one('SELECT channel FROM boards WHERE day = ? AND server = ?', day, server);
                if (board && board.channel !== channel) return call(this.env, 'DELETE', `/channels/${channel}/messages/${body.id}`);
                return this.found(day, server, channel, body.id);
            }
        })());
        return { type: 4, data: boardMessage(this.env, day, this.message(day, server)) };
    }
    // Also makes a message the board again if the store was emptied under it: its buttons still work.
    found(day, server, channel, message) {
        this.sql.exec(`INSERT INTO boards VALUES (?, ?, ?, ?, NULL)
            ON CONFLICT (day, server) DO UPDATE SET message = excluded.message WHERE message IS NULL AND channel = excluded.channel`, day, server, channel, message);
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
        const board = this.one('SELECT server, channel, message, moved FROM boards WHERE day = ? AND server = ?', today, server);
        if (what === 'post' && day === today) {
            const now = Date.now();
            if (board?.moved && now - board.moved < STAYS) return sorry(`Someone just moved the board. It can move again <t:${Math.ceil((board.moved + STAYS) / 1000)}:R>.`);
            if (board?.message) this.ctx.waitUntil(call(this.env, 'DELETE', `/channels/${board.channel}/messages/${board.message}`));
            return this.post({ day, server, channel, token, moved: now });
        }
        if (!board) return this.post({ day: today, server, channel, token });
        const { picks, opened, score } = this.load(today, user);
        const link = `${origin}/#t=${await writeLink(this.env, { day: today, user, server, channel, name })}`;
        const pressed = what === 'play' && day === today;
        return invite({ day: today, link, score, playing: Boolean(picks.length || opened), board: pressed ? null : board });
    }

    /* ------------------------------------------------------------ housekeeping */

    // Just after every midnight UTC, whether or not anyone is playing, days older than 30 days are deleted.
    nextCleaning() { return this.ctx.storage.setAlarm(dayStart(dayNumber(Date.now()) + 1) + 60000); }
    async alarm() {
        this.sql.exec('DELETE FROM uses WHERE day < ?', dayNumber(Date.now()) - WEEK + 1);
        for (const table of ['games', 'entries', 'boards']) this.sql.exec(`DELETE FROM ${table} WHERE day < ?`, dayNumber(Date.now()) - KEPT_DAYS);
        await this.nextCleaning();
    }
}
