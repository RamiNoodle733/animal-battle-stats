// "Remind me every day" on Extreme Diff's score screen, in a Cloudflare Worker of its own (remind.wrangler.jsonc): one
// notification a day for every browser that asked for it, at the time its player just played. It has no address: the site's
// Worker (worker.mjs) passes /api/remind on to it.
//
//   GET  /api/remind   { key }: what a browser needs before it takes anything from us
//   POST /api/remind   { subscription, at, lang, day, streak }: on, or moved on after a finished day. { off: address }: off
//
// All of them are in one Durable Object, whose alarm rings when the next one is due. The site's own server naps when nobody
// visits, so it would miss them. The page's half: astro/src/scripts/extreme-diff-remind.js. More: docs/reminders.md
import { dateAt, startAt, offsetOf, zoneOffset } from '../lib/game-day.mjs';
import { ENOUGH, known, reminderWords } from '../astro/src/lib/reminder.mjs';
import { newKeys, push, pushAddress, pushKeys } from './push.mjs';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const LATE = 3 * HOUR; // after a longer outage that day is left out
const AT_ONCE = 40; // Cloudflare's free plan allows 50 calls to other machines each time it wakes up
const FULL = 200 * 1024 * 1024; // bytes: far more browsers than play here
const LONGEST = 4000; // letters in a message from a page

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export class Reminders {
    constructor(ctx, env, send = push) {
        Object.assign(this, { ctx, send, build: env?.BUILD || '' });
        this.ask = (query, ...values) => ctx.storage.sql.exec(query, ...values).toArray();
        ctx.blockConcurrencyWhile(async () => {
            this.ask(`CREATE TABLE IF NOT EXISTS reminders (address TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
                lang TEXT NOT NULL, next INTEGER NOT NULL, last INTEGER, streak INTEGER NOT NULL, unanswered INTEGER NOT NULL)`);
            const columns = this.ask('PRAGMA table_info(reminders)').map(column => column.name);
            if (!columns.includes('zone')) this.ask('ALTER TABLE reminders ADD COLUMN zone TEXT');
            if (!columns.includes('clock'))
                this.ask('ALTER TABLE reminders ADD COLUMN clock INTEGER NOT NULL DEFAULT 0');
            this.ask('CREATE INDEX IF NOT EXISTS by_next ON reminders (next)');
            // Made once. With others every browser would have to ask its player again.
            this.keys = await ctx.storage.get('keys');
            if (!this.keys) await ctx.storage.put('keys', this.keys = await newKeys());
        });
    }

    async fetch(request) {
        if (request.method === 'GET') return json({ key: this.keys.open, build: this.build });
        const said = await request.json().catch(() => null);
        if (said?.off) this.ask('DELETE FROM reminders WHERE address = ?', String(said.off));
        else if (!await this.keep(said || {}, Date.now(), request.headers.get('X-Clock'), request.headers.get('X-Zone'))) return json({ error: 'That can’t be used for a reminder.' }, 400);
        return json({ ok: true });
    }

    // On, or moved on after a finished day: none comes on a day that is already played.
    async keep({ subscription, at, lang, day, streak }, now, header, zone) {
        const clock = offsetOf(header);
        if (String(clock) !== header || zoneOffset(zone)?.(now) !== clock) zone = null;
        const address = pushAddress(subscription?.endpoint);
        const keys = address && await pushKeys(subscription.keys);
        if (!keys || !Number.isSafeInteger(at) || at < now - 5 * MINUTE || at > now + 2 * DAY) return false;
        const today = dateAt(now, clock);
        const last = day === today || day === today - 1 ? day : null;
        // Runs inherited from the gift ladder can predate the first daily game.
        const run = Number.isSafeInteger(streak) && streak > 0 && streak <= Math.floor(now / 86400000) + 1 ? streak : 0;
        if (this.ctx.storage.sql.databaseSize > FULL && !this.ask('SELECT 1 FROM reminders WHERE address = ?', address).length) return false;
        this.ask(`INSERT INTO reminders (address, p256dh, auth, lang, next, last, streak, unanswered, clock, zone) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT (address) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang,
                clock = excluded.clock, zone = excluded.zone, next = excluded.next, last = excluded.last, streak = excluded.streak, unanswered = 0`, address, keys.p256dh, keys.auth, known(lang), at, last, run, clock, zone);
        await this.wake(now);
        return true;
    }

    async wake(now) {
        const [{ next }] = this.ask('SELECT MIN(next) AS next FROM reminders');
        if (next) await this.ctx.storage.setAlarm(Math.max(next, now + 1000));
    }
    async alarm() {
        const now = Date.now();
        await Promise.all(this.ask('SELECT * FROM reminders WHERE next <= ? ORDER BY next LIMIT ?', now + 1000, AT_ONCE).map((one) => this.remind(one, now)));
        await this.wake(now);
    }
    async remind(one, rang) {
        const now = Math.max(rang, one.next); // an alarm can ring a moment early, and a new day may begin right then
        const offset = zoneOffset(one.zone) || (() => one.clock);
        const today = dateAt(now, offset(now));
        const late = now - one.next;
        const due = (one.last == null || one.last < today) && late <= LATE;
        const count = one.unanswered + (due ? 1 : 0);
        // Tomorrow's is written down first, so none ever comes twice.
        const wallTime = one.next - startAt(dateAt(one.next, offset(one.next)), offset(one.next));
        const timeOn = (day, time) => {
            const guess = startAt(day, offset(now)) + time;
            return startAt(day, offset(guess)) + time;
        };
        const later = timeOn(today, wallTime);
        const next = later > now && dateAt(one.next, offset(one.next)) < today ? later : timeOn(today + 1, wallTime);
        this.ask('UPDATE reminders SET next = ?, unanswered = ? WHERE address = ?', next, count, one.address);
        if (!due) return;
        // Tomorrow has other fights, so today's never arrives after today.
        const lasts = Math.floor(Math.min(6 * HOUR, timeOn(today + 1, 0) - now) / 1000);
        const answer = await this.send(one, reminderWords(one, today), { keys: this.keys, lasts, now }).catch(() => 0);
        if (answer !== 201 && answer !== 410) console.error(`[remind] ${new URL(one.address).hostname} answered ${answer}`);
        // Switched off in the browser, or several in a row without a game: the address is thrown away. A finished day brings it
        // back (then the count starts again, also while this one was on its way).
        if ([400, 404, 410].includes(answer) || count >= ENOUGH) this.ask('DELETE FROM reminders WHERE address = ? AND unanswered = ?', one.address, count);
    }
}

export default {
    async fetch(request, env) {
        try {
            if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Only GET and POST.' }, 405);
            if (request.method === 'POST') {
                // Another site's page could switch it on or off in its visitors' browsers.
                if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'Reminders are set on our own pages.' }, 403);
                if (Number(request.headers.get('Content-Length') || Infinity) > LONGEST) return json({ error: 'That is too long.' }, 413);
            }
            if (env.KNOCKS && !(await env.KNOCKS.limit({ key: request.headers.get('cf-connecting-ip') || 'nobody' })).success) return json({ error: 'Too many at once. Try again in a minute.' }, 429);
            return await env.REMINDERS.get(env.REMINDERS.idFromName('all')).fetch(request);
        } catch (error) {
            console.error('[remind]', error?.stack || error);
            return json({ error: 'Reminders can’t be reached right now.' }, 503);
        }
    }
};
