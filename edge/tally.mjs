/* global URL, Response, TextEncoder, console, crypto */
// How often each game is started and finished, hour by hour, and nothing about who: a page says "rare_start" and one number goes up
// (astro/src/lib/counted.mjs has the names). Google's report knows the same, but only hours later and not from everybody. docs/tally.md
//
//   POST /api/tally   what happened, as plain text, or several things with a space between them. "rare_start_ja*10" is one guest who speaks
//                     for ten (astro/src/lib/quiet-guest.mjs)
//                     From our own server, a minute of the Japanese pages at a time: { hour, rows: [["rare_start_ja*20 share", 3]] } -> { rows, refused }
//                     (server/tally-relay.js). From our own Worker, what it took: X-Taken: me=12&together=8 (worker.mjs)
//   GET  /api/tally   { build, days: { "2026-12-26": { rare_start: 12 } }, hours: { "9": { rare_start: 3 } } }, days and hours in Chicago's time
//   GET  /api/tally?tiers=feral, ?missed, ?beat and ?hands   sums over all days
// VIP events (vip_*) are only in the answer to whoever sends the stream's key.
import { COUNTED, countedAs } from '../astro/src/lib/counted.mjs';
import { BEAT_LANGS, beatHand, beatLang } from '../astro/src/lib/beat-editions.mjs';
import { HELD, TAKE } from '../astro/src/lib/held.mjs';
import { saidName, spoken, usual } from '../astro/src/lib/quiet-guest.mjs';
import { gapName } from '../astro/src/lib/ja-gaps.mjs';
import { dateAt } from '../lib/game-day.mjs';
import { bookOf, filesForKey, keyOf } from '../astro/src/lib/rare.mjs';
import own from '../data/own-rounds.json' with { type: 'json' };
import data from '../data/roblox-animal-games.json' with { type: 'json' };

const rosters = new Map(data.games.map(({ code, animals }) => [code, new Set(animals)]));
const letters = 'sabcdf';
function known(name) {
    if (name.startsWith('came_') && COUNTED.has(name)) return true;
    if (/^came_(?:clicks|100men(?:_play)?)$/.test(name) || beatHand.test(name)) return true;
    if (/^(sent|got)_/.test(name)) return countedAs(name) === name;
    if (/^(came|fight|day|codes)_/.test(name)) return rosters.has(name.split('_')[1]) && countedAs(name) === name;
    // Monthly animal events, like the bear steps, are exact names only. No slugs or players.
    if (!name.startsWith('tier_')) return COUNTED.has(name);
    const [, code, animal, tier] = /^tier_([a-z]+)_([a-z0-9-]+)(?:_([a-z]))?$/.exec(name) || [];
    return rosters.has(code) && (tier ? letters.includes(tier) && rosters.get(code).has(animal) : animal === 'people');
}

// The book's own name for a word nobody could pick. The biggest files take longer than the 10 ms a request to the Worker itself may
// have, so this runs in the object below.
async function missedName(env, key) {
    const files = await Promise.all(filesForKey(key).map(async start => {
        const response = await env.NAMES.fetch(`https://names/${start}.json`);
        if (response.status === 404) return { animals: [], names: [] };
        if (!response.ok) throw new Error('Name lookup failed');
        return response.json();
    }));
    const records = bookOf(...files).get(key);
    if (!records) return '';
    const own = records.find(({ animal }) => keyOf(animal[0]) === key);
    return (own || records[0]).animal[0];
}

const HOUR = 3600000;
const DAYS = 15; // how far back it tells
const BUSY = 500; // in one hour
const japan = now => dateAt(now, -540);
// Game days start at zero. Their private counts occupy the negative half of the same primary key.
const gapRow = day => -1 - day;
const dayOf = text => /^(0|[1-9]\d{0,8})$/.test(text) ? Number(text) : NaN;

const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
// [day, hour] in Chicago: ["2026-12-26", "9"]
export function placeOf(time) {
    const part = Object.fromEntries(clock.formatToParts(time).map(({ type, value }) => [type, value]));
    return [`${part.year}-${part.month}-${part.day}`, String(Number(part.hour))];
}

// These are added up over all days. What nobody found and how the animals are rated stays out of the daily report.
const ALWAYS = new RegExp('^(?:tier|miss)_|^(?:' + BEAT_LANGS.join('|') + ')_(?:beat_p|hand_)');
const beatEvent = new RegExp('^(?:' + BEAT_LANGS.join('|') + ')_(?:beat|hand)_');
const daily = (what) => !what.startsWith('miss_') && !beatHand.test(what) && (!what.startsWith('tier_') || what.endsWith('_people'));
const put = (into, key, what, n) => { into[key] ||= {}; into[key][what] = (into[key][what] || 0) + n; };

// There is one of it, with a small table of its own.
//
// Cloudflare counts every row somebody looks at, 5 million a day for everything we have there, and above that no room starts until midnight
// UTC. The table grows by 650 rows a day. So the running hour stays in memory, and the hours before it are added up once and kept in one row.
export class Tally {
    constructor(ctx, env) {
        this.sql = ctx.storage.sql;
        this.env = env;
        this.sql.exec('CREATE TABLE IF NOT EXISTS counts (hour INTEGER, what TEXT, n INTEGER, PRIMARY KEY (hour, what)) WITHOUT ROWID');
        this.sql.exec('CREATE TABLE IF NOT EXISTS finished (one INTEGER PRIMARY KEY, hour INTEGER, sums TEXT)');
        this.sql.exec('CREATE TABLE IF NOT EXISTS said (day INTEGER PRIMARY KEY, sums TEXT)');
        this.answers = new Map();
    }

    async fetch(request) {
        const url = new URL(request.url);
        if (request.method === 'GET' && url.pathname === '/gaps') {
            const day = dayOf(url.searchParams.get('day'));
            const headers = { 'Cache-Control': 'no-store' };
            if (!(day <= japan(Date.now()))) return new Response(null, { status: 404, headers });
            const key = gapRow(day);
            const sums = this.answers.get(key)?.sums || this.readSaid(key);
            const ar = url.searchParams.get('lang') === 'ar';
            return Response.json(Object.fromEntries(Object.entries(sums).filter(([word]) => /^[ا-ي]/.test(word) === ar)), { headers });
        }
        if (request.method === 'GET' && url.pathname === '/said') {
            const day = dayOf(url.searchParams.get('day'));
            if (!(day < japan(Date.now()))) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
            const sums = this.answers.get(day)?.sums || this.readSaid(day);
            return Response.json({ day, ...sums }, { headers: { 'Cache-Control': 'public, max-age=3600' } });
        }
        if (request.method === 'GET' && url.pathname === '/missed') {
            const rows = this.always('miss_').sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)).slice(0, 200);
            return Response.json(Object.fromEntries(rows.map(([what, n]) => [what.slice(5), n])));
        }
        if (request.method === 'GET' && url.pathname === '/tiers') {
            const code = url.searchParams.get('code');
            const prefix = `tier_${code}_`;
            const result = { people: 0, animals: {} };
            for (const [what, n] of this.always(prefix)) {
                const [slug, letter] = what.slice(prefix.length).split('_');
                if (slug === 'people') result.people = n;
                else if (rosters.get(code).has(slug)) {
                    result.animals[slug] ||= [0, 0, 0, 0, 0, 0];
                    result.animals[slug][letters.indexOf(letter)] = n;
                }
            }
            return Response.json(result);
        }
        if (request.method === 'GET' && url.pathname === '/hands') {
            const start = beatLang(url.searchParams.get('lang')) + '_hand_';
            return Response.json(Object.fromEntries(this.always(start).map(([what, n]) => [what.slice(start.length), n])));
        }
        if (request.method === 'GET' && url.pathname === '/beat') return Response.json(Object.fromEntries(this.always(beatLang(url.searchParams.get('lang')) + '_beat_p')));
        if (request.method !== 'POST') return Response.json(this.read());
        if (url.pathname === '/miss') {
            const name = await missedName(this.env, await request.text());
            if (name) this.add('miss_' + name);
            return new Response(null, { status: name ? 204 : 400 });
        }
        let status = 204;
        // Without a time it's now. What had to wait on our own server keeps its hour.
        const at = Number(url.searchParams.get('at')) || undefined;
        for (const [what, n, drawn] of await request.json()) {
            if (what.startsWith('said_')) {
                if (!this.addSaid(what, at)) status = 400;
            } else if (what === 'gaps') {
                if (!this.addGaps(n, at)) status = 400;
            } else this.add(what, n, at, undefined, drawn);
        }
        return new Response(null, { status });
    }

    readSaid(day) {
        const [row] = this.sql.exec('SELECT sums FROM said WHERE day = ?', day).toArray();
        return row ? JSON.parse(row.sums) : day < 0 ? {} : { rounds: 0, said: Array.from({ length: 7 }, () => ({})) };
    }

    saveSaid(day, entry, now) {
        this.sql.exec('INSERT INTO said (day, sums) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET sums = excluded.sums', day, JSON.stringify(entry.sums));
        entry.pending = 0;
        entry.last = now;
    }

    answerRow(key, today, now) {
        for (const [old, entry] of this.answers) if (old < 0 ? old !== gapRow(today) : old < today - 1) {
            if (entry.pending) this.saveSaid(old, entry, now);
            this.answers.delete(old);
        }
        if (!this.answers.has(key)) {
            const sums = this.readSaid(key);
            const sizes = key < 0 ? Object.keys(sums).length : sums.said.map(row => Object.keys(row).length);
            this.answers.set(key, { sums, sizes, pending: 0, last: now });
        }
        return this.answers.get(key);
    }

    changed(key, entry, now) {
        if (++entry.pending >= 10 || now - entry.last >= 15000) this.saveSaid(key, entry, now);
    }

    addGaps(words, now = Date.now()) {
        const today = japan(now), key = gapRow(today);
        const entry = this.answerRow(key, today, now);
        let added = 0;
        for (const word of words) {
            if (!Object.hasOwn(entry.sums, word)) {
                if (entry.sizes >= 2000) continue;
                entry.sizes++;
                entry.sums[word] = 0;
            }
            entry.sums[word]++;
            added++;
        }
        if (added) this.changed(key, entry, now);
        return added === words.length;
    }

    addSaid(word, now = Date.now()) {
        const today = japan(now);
        const [, date, text] = /^said_(\d+)_(.*)$/.exec(word) || [];
        const day = dayOf(date);
        if (day !== today && day !== today - 1) return false;
        const names = text.replace(/~/g, ' ').split('|');
        if (names.length !== 7 || !names.every(saidName)) return false;
        const entry = this.answerRow(day, today, now);
        const { sums, sizes } = entry;
        // No JSON escapes in the alphabet. Even 7 * 1500 entries of (30 * 4 UTF-8 bytes + 8 for quotes, colon, count and comma)
        // plus the wrapper fit in 1.5 MB. Check every slot before touching any count, including after a restart.
        if (sums.rounds >= 6000 || names.some((name, i) => name && sizes[i] >= 1500 && !Object.hasOwn(sums.said[i], name))) return false;
        sums.rounds++;
        names.forEach((name, i) => {
            if (!name) return;
            const row = sums.said[i];
            if (!Object.hasOwn(row, name)) { sizes[i]++; row[name] = 0; }
            row[name]++;
        });
        this.changed(day, entry, now);
        return true;
    }

    // The running hour. It's read from the table once, then it stays here.
    open(hour) {
        if (hour === this.hour) return;
        const rows = this.sql.exec('SELECT what, n FROM counts WHERE hour = ?', hour).toArray();
        const [kept] = this.sql.exec('SELECT hour FROM finished').toArray();
        this.now = Object.fromEntries(rows.map(({ what, n }) => [what, n]));
        // Our own requests, and whoever speaks for twenty, are written as they are (add), so they don't make it a crowded one here either.
        this.sum = rows.reduce((sum, { what, n }) => (what.startsWith('asked_') || usual(what) ? sum : sum + n), 0);
        this.late = Boolean(kept && hour < kept.hour);
        this.hour = hour;
    }

    // Every row that is written counts against the free share of the day, and the rooms need that too. So in a crowded hour one in ten is
    // written, as ten. Whoever speaks for several has been drawn already: each of them is written, and they don't make the hour a crowded one.
    add(what, n = 1, now = Date.now(), chance = Math.random(), drawn = false) {
        const hour = Math.floor(now / HOUR);
        this.open(hour);
        const step = drawn || this.sum < BUSY || what === 'sign_up' || what === 'quick_made' ||
            beatEvent.test(what) || /^ja_(?:key|back|talk_(?:seen|tap|post|line(?:_post)?)|ans_(?:seen|free|lock)|vip_(?:tap|open)|ton_(?:start|finish)|mid_\w+)$/.test(what) || /^(vip_paid|review|career|extra_slot|dare|own|tier|came|fight|day|codes|miss|sent|got)_/.test(what) ? 1 : 10;
        if (chance * step >= 1) return;
        this.sql.exec('INSERT INTO counts (hour, what, n) VALUES (?, ?, ?) ON CONFLICT (hour, what) DO UPDATE SET n = n + excluded.n', hour, what, n * step);
        if (!drawn) this.sum += n * step;
        this.now[what] = (this.now[what] || 0) + n * step;
        if (!this.late) return;
        // A machine whose clock is a little behind: that hour had been added up already, so the next reading does it again.
        this.sql.exec('DELETE FROM finished');
        this.past = null;
        this.late = false;
    }

    // Everything before this hour.
    before(hour) {
        if (!this.past) {
            const [row] = this.sql.exec('SELECT hour, sums FROM finished').toArray();
            this.past = row ? { ...JSON.parse(row.sums), hour: row.hour } : { days: {}, hours: {}, always: {}, hour: 0 };
        }
        const { past } = this;
        if (past.hour >= hour) return past;
        const rows = this.sql.exec('SELECT hour, what, n FROM counts WHERE hour >= ? AND hour < ? ORDER BY hour, what', past.hour, hour).toArray();
        let at, day, clockwise;
        for (const { hour: h, what, n } of rows) {
            if (h !== at) [at, [day, clockwise]] = [h, placeOf(h * HOUR)];
            if (ALWAYS.test(what)) past.always[what] = (past.always[what] || 0) + n;
            if (!daily(what)) continue;
            put(past.days, day, what, n);
            put(past.hours[day] ||= {}, clockwise, what, n);
        }
        const [today] = placeOf(hour * HOUR), [first] = placeOf((hour - DAYS * 24) * HOUR);
        for (const old of Object.keys(past.days)) if (old < first) delete past.days[old];
        for (const old of Object.keys(past.hours)) if (old !== today) delete past.hours[old];
        past.hour = hour;
        const { days, hours, always } = past;
        try {
            this.sql.exec('INSERT INTO finished (one, hour, sums) VALUES (1, ?, ?) ON CONFLICT (one) DO UPDATE SET hour = excluded.hour, sums = excluded.sums', hour, JSON.stringify({ days, hours, always }));
        } catch (error) {
            // A row holds 2 MB. Above that the sums stay in memory, and only a new start adds everything up again.
            console.error('[tally]', error?.message || error);
        }
        return past;
    }

    // What's in the running hour and not in the sums yet.
    running(hour) {
        this.open(hour);
        return hour < this.past.hour ? [] : Object.entries(this.now);
    }

    always(start, now = Date.now()) {
        const hour = Math.floor(now / HOUR);
        const sums = { ...this.before(hour).always };
        for (const [what, n] of this.running(hour)) if (ALWAYS.test(what)) sums[what] = (sums[what] || 0) + n;
        return Object.entries(sums).filter(([what]) => what.startsWith(start));
    }

    read(now = Date.now()) {
        const hour = Math.floor(now / HOUR);
        const [today, at] = placeOf(now), [first] = placeOf(now - DAYS * 24 * HOUR);
        const past = this.before(hour);
        const days = Object.fromEntries(Object.entries(past.days).filter(([day]) => day >= first).map(([day, counts]) => [day, { ...counts }]));
        const hours = Object.fromEntries(Object.entries(past.hours[today] || {}).map(([when, counts]) => [when, { ...counts }]));
        for (const [what, n] of this.running(hour)) {
            if (!daily(what)) continue;
            put(days, today, what, n);
            put(hours, at, what, n);
        }
        return { days, hours };
    }
}

const theOne = (env) => env.TALLY.get(env.TALLY.idFromName('all'));
// For our own Workers: count([["lion_party", 1], ["lion_people", 4]])
export const count = (env, list, at) => theOne(env).fetch('https://tally/' + (at ? '?at=' + at : ''), { method: 'POST', body: JSON.stringify(list) });

// What a page said, as lines for the table. null is too much at once.
function heard(what, visible) {
    const words = what.split(' ');
    const answers = words.filter(word => word.startsWith('said_'));
    const all = words.filter(word => !word.startsWith('said_') && !word.startsWith('gap_'));
    if (all.length > 24) return null;
    const good = all.map(spoken).filter(([name]) => name && name.length <= 60 && visible(name) && known(name))
        .map(([name, n]) => (n > 1 ? [name, n, true] : [name, n]));
    let refused = answers.length > 1 || answers[0]?.length > 450;
    if (answers.length && !refused) good.push([answers[0], 1]);
    // Together can join several finishes. Each gets three distinct words and one tick of the write counter.
    let gaps = [];
    for (const word of words) {
        if (/^rare_finish_(?:ja|ar)(?:\*|$)/.test(word)) gaps = [];
        if (!word.startsWith('gap_')) continue;
        const ar = word.startsWith('gap_ar_');
        const name = ar ? word.slice(7).replace(/~/g, ' ') : word.slice(4);
        if (!gapName(name, ar ? 'ar' : 'ja') || gaps.length >= 3 || gaps.includes(name)) { refused = true; continue; }
        if (!gaps.length) good.push(['gaps', gaps]);
        gaps.push(name);
    }
    return { good, refused };
}

const digest = async (words) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(words)));
async function fromOurServer(request, env) {
    const sent = request.headers.get('X-ABS-Edge-Secret'), secret = String(env.ABS_EDGE_SECRET || '').trim();
    if (!sent || secret.length < 32) return false;
    const [a, b] = await Promise.all([digest(sent), digest(secret)]);
    return a.every((byte, i) => byte === b[i]);
}
// A minute of everybody on the Japanese pages. Each name is one line in the table, however many said it, so it's written as it is.
async function sentOn(request, env, visible, headers) {
    const { hour, rows } = await request.json().catch(() => ({}));
    const now = Date.now(), present = Math.floor(now / HOUR);
    if (!Number.isInteger(hour) || hour > present + 1 || hour < present - DAYS * 24 || !Array.isArray(rows) || rows.length > 1000) return new Response(null, { status: 400, headers });
    const sums = new Map(), others = [];
    let refused = 0;
    for (const [what, times] of rows) {
        const told = typeof what === 'string' && Number.isInteger(times) && times > 0 && times <= 1000000 ? heard(what, visible) : null;
        if (!told?.good.length || told.refused) refused += 1;
        for (const [name, n] of told?.good || []) {
            if (name === 'gaps' || name.startsWith('said_')) for (let i = 0; i < Math.min(times, 50); i += 1) others.push([name, n]);
            else sums.set(name, (sums.get(name) || 0) + n * times);
        }
    }
    const list = [...[...sums].map(([name, n]) => [name, n, true]), ...others];
    if (list.length && !(await count(env, list, hour < present ? (hour + 1) * HOUR - 1 : now)).status) return new Response(null, { status: 503, headers });
    return Response.json({ rows: rows.length, refused }, { headers });
}
// Under Cloudflare's day, which begins at midnight UTC.
function askedBy(told) {
    const kinds = [...new URLSearchParams(told || '')].map(([kind, n]) => [kind, Number(n)])
        .filter(([kind, n]) => /^[a-z][a-z-]{1,15}$/.test(kind) && Number.isInteger(n) && n > 0 && n <= 100000).slice(0, 40);
    const day = 'asked_' + new Date().toISOString().slice(0, 10);
    return kinds.length ? [[day, kinds.reduce((sum, [, n]) => sum + n, 0), true], ...kinds.map(([kind, n]) => [`${day}_${kind}`, n, true])] : [];
}

// The repository only has the key's sha256, the same one the live round goes by (lib/own-round.js).
async function ours(request) {
    const [, key] = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get('Authorization') || '') || [];
    if (!key) return false;
    const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('own:' + key));
    return [...new Uint8Array(sum)].map((byte) => byte.toString(16).padStart(2, '0')).join('') === own.stream;
}

export async function tally(request, env) {
    const url = new URL(request.url);
    const headers = { 'Cache-Control': 'no-store' };
    const no = (status) => new Response(null, { status, headers });
    const from = request.headers.get('Origin');
    if (from && from !== url.origin) return no(403);
    const visible = name => (HELD || !name.startsWith('held_')) && (TAKE || !name.startsWith('take_')) &&
        (env.PUBLIC_ABS_VIP === 'on' || !(/^(vip|trial|review|career|extra_slot|dare)_/.test(name) || name === 'account_limit'));
    if (request.method === 'POST' && request.headers.has('X-Taken')) {
        const asked = askedBy(request.headers.get('X-Taken'));
        return no(asked.length ? (await count(env, asked)).status : 400);
    }
    if (request.method === 'POST' && await fromOurServer(request, env)) return sentOn(request, env, visible, headers);
    if (env.COUNTS && !(await env.COUNTS.limit({ key: request.headers.get('cf-connecting-ip') || 'nobody' })).success) return no(429);
    try {
        if (request.method === 'GET') {
            if (url.searchParams.has('gaps')) {
                if (!await ours(request)) return no(404);
                return await theOne(env).fetch('https://tally/gaps?day=' + dayOf(url.searchParams.get('gaps')) + (url.searchParams.get('lang') === 'ar' ? '&lang=ar' : ''));
            }
            if (url.searchParams.has('said')) return await theOne(env).fetch('https://tally/said?day=' + dayOf(url.searchParams.get('said')));
            if (url.searchParams.has('missed')) return Response.json(await (await theOne(env).fetch('https://tally/missed')).json(), { headers });
            if (url.searchParams.has('tiers')) {
                const code = url.searchParams.get('tiers');
                if (!rosters.has(code)) return no(404);
                return Response.json(await (await theOne(env).fetch('https://tally/tiers?code=' + code)).json(), { headers });
            }
            // Who trusts themselves with which of the first twelve animals (handOf in ja-beat.mjs).
            if (url.searchParams.has('hands')) {
                const hands = await (await theOne(env).fetch('https://tally/hands?lang=' + beatLang(url.searchParams.get('hands')))).json();
                return Response.json({ hands }, { headers: { 'Cache-Control': 'public, max-age=300' } });
            }
            // How sure of themselves everybody was in each language (ja-beat.js): eleven sums, and a phone may keep them for five minutes.
            if (url.searchParams.has('beat')) {
                const query = '?lang=' + beatLang(url.searchParams.get('beat'));
                const all = await (await theOne(env).fetch('https://tally/beat' + query)).json();
                return Response.json({ days: { all } }, { headers: { 'Cache-Control': 'public, max-age=300' } });
            }
            const data = await (await theOne(env).fetch('https://tally/')).json();
            const paid = await ours(request);
            for (const group of [data.days, data.hours]) {
                for (const counts of Object.values(group)) for (const name of Object.keys(counts)) {
                    if (!visible(name) || (name.startsWith('vip_') && !paid)) delete counts[name];
                }
            }
            return Response.json({ build: env.BUILD || '', ...data }, { headers });
        }
        if (request.method !== 'POST') return no(405);
        const what = await request.text();
        if (what.startsWith('miss_')) {
            if (!/^miss_[a-z0-9]{2,50}$/.test(what)) return no(400);
            return no((await theOne(env).fetch('https://tally/miss', { method: 'POST', body: what.slice(5) })).status);
        }
        const told = heard(what, visible);
        if (!told?.good.length) return no(400);
        const response = await count(env, told.good);
        return no(told.refused ? 400 : response.ok ? 204 : response.status);
    } catch (error) {
        // A number that is missing is no reason to disturb anybody.
        console.error('[tally]', error?.stack || error);
        if (['tiers', 'missed', 'beat', 'said', 'gaps'].some(part => url.searchParams.has(part))) return no(503);
        return request.method === 'GET' ? Response.json({ build: env.BUILD || '', days: {}, hours: {}, error: true }, { headers }) : no(503);
    }
}
