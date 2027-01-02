'use strict';

// Our own counter is a Worker (edge/tally.mjs), and every request to a Worker comes off the 100,000 our free plan has for a day. So the Japanese
// pages, where a film brings a crowd, send their counts to this server's own address (astro/src/scripts/quiet-guest.js), and once a minute they go
// on in one piece: one request a minute, however many are playing. While the day's share is used up they wait here, each in its own hour.
// A restart loses what hadn't gone on yet, unless somebody with the stream's key has taken a copy and puts it back (scripts/keep-counts.mjs).
// Nobody's address is kept longer than the running minute, and only to stop a flood. docs/tally.md

const { createHash, randomBytes } = require('node:crypto');
const { stream } = require('../data/own-rounds.json');
const { dateAt } = require('../lib/game-day.mjs');

const MINUTE = 60000, HOUR = 60 * MINUTE;
const LONGEST = 1500; // letters in one message: 24 steps, or somebody's seven answers
const MOST = 4000; // different messages in one hour
const ROOM = 6000000; // letters in all of them, when they wait for hours
const ROWS = 500, AT_ONCE = 5; // in one request, and requests in one go when a lot has waited
const A_MINUTE = 120; // messages from one address
const FRESH = 90000; // how long the last answer says whether anybody gets through
const HOUR_NAME = /^20\d\d-\d\d-\d\dT\d\d$/; // 2027-01-02T08, UTC
const nameOf = (hour) => new Date(hour * HOUR).toISOString().slice(0, 13);
const WORD = /^(?:[a-z][a-z0-9_-]{1,59}(?:\*\d{1,3})?|(?:said|gap)_[^\s<>&"'\\]{1,450})$/;

const fits = (text) => typeof text === 'string' && text !== '' && text.length <= LONGEST && text.split(' ').every((word) => WORD.test(word));

// The repository only has the key's sha256, the same one the live round goes by (lib/own-round.js).
function ours(authorization) {
    const [, key] = /^Bearer ([0-9a-f]{48})$/.exec(authorization || '') || [];
    return Boolean(key) && createHash('sha256').update('own:' + key).digest('hex') === stream;
}

function createRelay({ post, now = Date.now, log = console }) {
    const hours = new Map(); // hour -> message -> how often
    const senders = new Map();
    const boot = randomBytes(6).toString('hex'), returned = new Set();
    let minute = 0, letters = 0, going = null, silent = false, asking = null, last = { at: -Infinity, taken: false };

    function keep(hour, text, times) {
        const texts = hours.get(hour) || new Map();
        if (!texts.has(text)) {
            if (texts.size >= MOST || letters + text.length > ROOM) return false;
            letters += text.length;
        }
        hours.set(hour, texts.set(text, (texts.get(text) || 0) + times));
        return true;
    }

    // The status to answer with.
    function take(text, address = '') {
        const time = now(), current = Math.floor(time / MINUTE);
        if (current !== minute) {
            minute = current;
            senders.clear();
        }
        const sent = (senders.get(address) || 0) + 1;
        senders.set(address, sent);
        if (sent > A_MINUTE) return 429;
        if (!fits(text)) return 400;
        return keep(Math.floor(time / HOUR), text, 1) ? 204 : 503;
    }

    async function send(part) {
        let taken = false, why = '';
        try { taken = Boolean(await post(part)); } catch (error) { why = error?.message; }
        if (!taken && !silent) log.warn(`[tally] the counter takes nothing right now${why ? ` (${why})` : ''}, so it waits here`);
        if (taken && silent) log.log('[tally] the counter is back');
        silent = !taken;
        last = { at: now(), taken };
        return taken;
    }

    async function pass() {
        // After a no, an empty request asks first. All the waiting lines for another no would be megabytes an hour, and this server may only send so many.
        if (hours.size && silent && !(await send({ hour: Math.floor(now() / HOUR), rows: [] }))) return false;
        for (let i = 0; i < AT_ONCE && hours.size; i += 1) {
            const hour = Math.min(...hours.keys()), texts = hours.get(hour), rows = [...texts].slice(0, ROWS);
            for (const [text] of rows) {
                texts.delete(text);
                letters -= text.length;
            }
            if (!texts.size) hours.delete(hour);
            if (await send({ hour, rows })) continue;
            for (const [text, times] of rows) keep(hour, text, times);
            return false;
        }
        return true;
    }

    // Does Cloudflare let anybody through to the site right now? Signing in with Google or Roblox comes back that way, so it's only offered
    // then. The minute's own request knows it. When nothing had to go on, an empty one asks.
    async function through(refresh = false) {
        if (refresh || now() - last.at > FRESH) await (asking ||= send({ hour: Math.floor(now() / HOUR), rows: [] }).finally(() => { asking = null; }));
        return last.taken;
    }

    // What waits here right now, hour by hour (UTC). How people answered the day's questions stays out of it until that day is over (?said=).
    function waiting() {
        const told = {};
        for (const [hour, texts] of hours) {
            const sums = told[nameOf(hour)] = {};
            for (const [text, times] of texts) for (const word of text.split(' ')) {
                const [name, many = 1] = word.split('*');
                if (!/^(?:said|gap|vip)_/.test(name)) sums[name] = (sums[name] || 0) + many * times;
            }
        }
        return { waiting: told };
    }

    // What everybody answered to one day's questions, out of the rounds that still wait here, in the counter's own form. Once that day is over in
    // Japan, so nobody can read today's answers off it. null is not yet.
    function answers(day) {
        if (!(day < dateAt(now(), -540))) return null;
        const start = `said_${day}_`, sums = { day, rounds: 0, said: Array.from({ length: 7 }, () => Object.create(null)) };
        for (const texts of hours.values()) for (const [text, times] of texts) for (const word of text.split(' ')) {
            const names = word.startsWith(start) ? word.slice(start.length).replaceAll('~', ' ').split('|') : [];
            if (names.length !== 7) continue;
            sums.rounds += times;
            names.forEach((name, i) => { if (name) sums.said[i][name] = (sums.said[i][name] || 0) + times; });
        }
        return sums;
    }

    // A copy of everything that waits, from one hour on, for whoever has the stream's key. `boot` is another one after every restart.
    function copy(from = '') {
        return { boot, open: last.taken, waiting: Object.fromEntries([...hours].map(([hour, texts]) => [nameOf(hour), [...texts]]).filter(([name]) => name >= from)) };
    }

    // What a restart lost, in pieces. Every piece counts once, also when its answer got lost on the way.
    function putBack({ piece, hour, rows } = {}) {
        if (typeof piece !== 'string' || !piece || piece.length > 60 || !HOUR_NAME.test(hour) || !Array.isArray(rows) || rows.length > ROWS
            || !rows.every((row) => Array.isArray(row) && fits(row[0]) && Number.isInteger(row[1]) && row[1] > 0 && row[1] <= 1e6)) return null;
        const at = Date.parse(hour + ':00:00Z') / HOUR;
        if (!(at <= now() / HOUR && at > now() / HOUR - 48)) return null;
        if (returned.has(piece)) return { rows: 0 };
        returned.add(piece);
        return { rows: rows.filter(([text, times]) => keep(at, text, times)).length };
    }

    const gamePost = () => keep(Math.floor(now() / HOUR), 'ja_talk_post', 1);
    return { take, gamePost, waiting, answers, copy, putBack, through, flush: () => (going ||= pass().finally(() => { going = null; })) };
}

// The counter says how many lines it took. Anything else, an old version of it or Cloudflare's own page for a day that is used up, is no.
const toCounter = (host, secret, ask = (...all) => fetch(...all)) => async (part) => {
    const answer = await ask(`https://${host}/api/tally`, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000), body: JSON.stringify(part),
        headers: { 'Content-Type': 'application/json', 'X-ABS-Edge-Secret': secret }
    });
    return answer.ok && (await answer.json().catch(() => null))?.rows === part.rows.length;
};

module.exports = { createRelay, toCounter, ours, EVERY: MINUTE };
