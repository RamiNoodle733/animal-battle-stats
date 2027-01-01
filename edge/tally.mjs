/* global URL, Response, console */
// How often each game is started and finished, hour by hour, and nothing about who: a page says "rare_start" and one number goes up
// (astro/src/lib/counted.mjs has the names). Google's report knows the same, but only hours later and not from everybody. docs/tally.md
//
//   POST /api/tally   what happened, as plain text, or several things with a space between them
//   GET  /api/tally   { build, days: { "2026-12-26": { rare_start: 12 } }, hours: { "9": { rare_start: 3 } } }, days and hours in Chicago's time
import { COUNTED, countedAs } from '../astro/src/lib/counted.mjs';
import { HELD, TAKE } from '../astro/src/lib/held.mjs';
import { bookOf, filesForKey, keyOf } from '../astro/src/lib/rare.mjs';
import data from '../data/roblox-animal-games.json' with { type: 'json' };

const rosters = new Map(data.games.map(({ code, animals }) => [code, new Set(animals)]));
const letters = 'sabcdf';
function known(name) {
    if (name.startsWith('came_ja_')) return COUNTED.has(name);
    if (/^came_(?:clicks|100men(?:_play)?)$/.test(name)) return true;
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

const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
// [day, hour] in Chicago: ["2026-12-26", "9"]
export function placeOf(time) {
    const part = Object.fromEntries(clock.formatToParts(time).map(({ type, value }) => [type, value]));
    return [`${part.year}-${part.month}-${part.day}`, String(Number(part.hour))];
}

// There is one of it, with a small table of its own.
export class Tally {
    constructor(ctx, env) {
        this.sql = ctx.storage.sql;
        this.env = env;
        this.hour = 0;
        this.sum = 0;
        this.sql.exec('CREATE TABLE IF NOT EXISTS counts (hour INTEGER, what TEXT, n INTEGER, PRIMARY KEY (hour, what)) WITHOUT ROWID');
    }

    async fetch(request) {
        if (request.method === 'GET' && new URL(request.url).pathname === '/missed') {
            const rows = this.sql.exec("SELECT what, SUM(n) AS n FROM counts WHERE what GLOB 'miss_*' GROUP BY what ORDER BY n DESC, what LIMIT 200").toArray();
            return Response.json(Object.fromEntries(rows.map(({ what, n }) => [what.slice(5), n])));
        }
        if (request.method === 'GET' && new URL(request.url).pathname === '/tiers') {
            const code = new URL(request.url).searchParams.get('code');
            const prefix = `tier_${code}_`;
            const result = { people: 0, animals: {} };
            for (const { what, n } of this.sql.exec('SELECT what, SUM(n) AS n FROM counts WHERE what GLOB ? GROUP BY what', prefix + '*').toArray()) {
                const [slug, letter] = what.slice(prefix.length).split('_');
                if (slug === 'people') result.people = n;
                else if (rosters.get(code).has(slug)) {
                    result.animals[slug] ||= [0, 0, 0, 0, 0, 0];
                    result.animals[slug][letters.indexOf(letter)] = n;
                }
            }
            return Response.json(result);
        }
        if (request.method !== 'POST') return Response.json(this.read());
        if (new URL(request.url).pathname === '/miss') {
            const name = await missedName(this.env, await request.text());
            if (name) this.add('miss_' + name);
            return new Response(null, { status: name ? 204 : 400 });
        }
        for (const [what, n] of await request.json()) this.add(what, n);
        return new Response(null, { status: 204 });
    }

    // Every row that is written counts against the free share of the day, and the rooms need that too. So in a crowded hour one in ten is
    // written, as ten.
    add(what, n = 1, now = Date.now(), chance = Math.random()) {
        const hour = Math.floor(now / HOUR);
        if (hour !== this.hour) [this.hour, this.sum] = [hour, this.sql.exec('SELECT COALESCE(SUM(n), 0) AS n FROM counts WHERE hour = ?', hour).toArray()[0].n];
        const step = this.sum < BUSY || /^(vip_paid|review|career|extra_slot|dare|own|tier|came|fight|day|codes|miss|sent|got|ja_beat)_/.test(what) ? 1 : 10;
        if (chance * step >= 1) return;
        this.sum += n * step;
        this.sql.exec('INSERT INTO counts (hour, what, n) VALUES (?, ?, ?) ON CONFLICT (hour, what) DO UPDATE SET n = n + excluded.n', hour, what, n * step);
    }

    read(now = Date.now()) {
        const [today] = placeOf(now);
        const days = {};
        const hours = {};
        const put = (into, key, what, n) => { into[key] ||= {}; into[key][what] = (into[key][what] || 0) + n; };
        for (const { hour, what, n } of this.sql.exec("SELECT hour, what, n FROM counts WHERE hour > ? AND what NOT GLOB 'miss_*' AND (what NOT GLOB 'tier_*' OR what GLOB 'tier_*_people') ORDER BY hour, what", Math.floor(now / HOUR) - DAYS * 24).toArray()) {
            const [day, at] = placeOf(hour * HOUR);
            put(days, day, what, n);
            if (day === today) put(hours, at, what, n);
        }
        return { days, hours };
    }
}

const theOne = (env) => env.TALLY.get(env.TALLY.idFromName('all'));
// For our own Workers: count([["lion_party", 1], ["lion_people", 4]])
export const count = (env, list) => theOne(env).fetch('https://tally/', { method: 'POST', body: JSON.stringify(list) });

export async function tally(request, env) {
    const url = new URL(request.url);
    const headers = { 'Cache-Control': 'no-store' };
    const no = (status) => new Response(null, { status, headers });
    const from = request.headers.get('Origin');
    if (from && from !== url.origin) return no(403);
    if (env.COUNTS && !(await env.COUNTS.limit({ key: request.headers.get('cf-connecting-ip') || 'nobody' })).success) return no(429);
    try {
        const visible = name => (HELD || !name.startsWith('held_')) && (TAKE || !name.startsWith('take_')) &&
            (env.PUBLIC_ABS_VIP === 'on' || !(/^(vip|trial|review|career|extra_slot|dare)_/.test(name) || name === 'account_limit'));
        if (request.method === 'GET') {
            if (url.searchParams.has('missed')) return Response.json(await (await theOne(env).fetch('https://tally/missed')).json(), { headers });
            if (url.searchParams.has('tiers')) {
                const code = url.searchParams.get('tiers');
                if (!rosters.has(code)) return no(404);
                return Response.json(await (await theOne(env).fetch('https://tally/tiers?code=' + code)).json(), { headers });
            }
            const data = await (await theOne(env).fetch('https://tally/')).json();
            for (const group of [data.days, data.hours]) {
                for (const counts of Object.values(group)) for (const name of Object.keys(counts)) if (!visible(name)) delete counts[name];
            }
            return Response.json({ build: env.BUILD || '', ...data }, { headers });
        }
        if (request.method !== 'POST') return no(405);
        const what = await request.text();
        if (what.startsWith('miss_')) {
            if (!/^miss_[a-z0-9]{2,50}$/.test(what)) return no(400);
            return no((await theOne(env).fetch('https://tally/miss', { method: 'POST', body: what.slice(5) })).status);
        }
        const all = what.split(' ');
        if (all.length > 24) return no(400);
        const good = all.filter((name) => name.length <= 60 && visible(name) && known(name));
        if (!good.length) return no(400);
        await count(env, good.map((name) => [name, 1]));
        return no(204);
    } catch (error) {
        // A number that is missing is no reason to disturb anybody.
        console.error('[tally]', error?.stack || error);
        if (url.searchParams.has('tiers') || url.searchParams.has('missed')) return no(503);
        return request.method === 'GET' ? Response.json({ build: env.BUILD || '', days: {}, hours: {}, error: true }, { headers }) : no(503);
    }
}
