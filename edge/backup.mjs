// Only the site's service binding reaches fetch. The alarm and cron enter
// Copies separately, never through a path forwarded from a visitor.
import keys from '../config/backup-keys.json' with { type: 'json' };

const DAY = 86400000;
const PIECE = 1000000;
const ONE = 400 * PIECE;
const ALL = 3000 * PIECE;
const LIGHT = 5;
const headers = { 'Cache-Control': 'no-store, no-transform' };
const json = value => Response.json(value, { headers });
const missing = () => new Response(null, { status: 404, headers });
const utf8 = new TextEncoder();
const text = new TextDecoder();
const hex = buffer => Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join('');
const binary = base64 => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const stub = env => env.COPIES.get(env.COPIES.idFromName('all'));
const day = time => new Date(time).toISOString().slice(0, 10);

export function keepCopies(copies, now) {
    const keep = new Set();
    const nights = new Set();
    const weeks = new Set();
    for (const copy of copies.filter(c => c.whole).sort((a, b) => b.made - a.made)) {
        if (keep.size && now - copy.made >= 30 * DAY) continue;
        const night = Math.floor(copy.made / DAY);
        if (nights.has(night)) continue;
        nights.add(night);
        const week = Math.floor((night + 3) / 7); // Monday UTC
        if (nights.size <= 7 || !weeks.has(week)) keep.add(copy.id);
        weeks.add(week);
    }
    return keep;
}

export async function owner(request, publicKey, seconds = Math.floor(Date.now() / 1000)) {
    const url = new URL(request.url);
    const match = /^(\d{10})\.([A-Za-z0-9+/]{86}==)$/.exec(request.headers.get('x-abs-owner') || '');
    if (!match || Math.abs(seconds - Number(match[1])) > 120) return false;
    try {
        const key = await crypto.subtle.importKey('spki', binary(publicKey), 'Ed25519', false, ['verify']);
        return await crypto.subtle.verify('Ed25519', key, binary(match[2]),
            utf8.encode('abs-backup:' + request.method + ':' + url.pathname + url.search + ':' + match[1]));
    } catch {
        return false;
    }
}

async function sign(secret) {
    const seconds = Math.floor(Date.now() / 1000);
    if (!secret || secret.trim().length < 32) throw new Error('secret');
    const key = await crypto.subtle.importKey('raw', utf8.encode(secret.trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return seconds + '.' + hex(await crypto.subtle.sign('HMAC', key, utf8.encode('abs-backup:' + seconds)));
}

class Failure extends Error {}

// Workers refuse redirect: 'error'. A redirect isn't a 200, so it counts as a failure below.
async function wake(origin) {
    const deadline = Date.now() + 90000;
    const signal = AbortSignal.timeout(90000);
    while (!signal.aborted && Date.now() < deadline) {
        try {
            const response = await fetch(origin + '/healthz', { signal, redirect: 'manual', cache: 'no-store' });
            if (response.ok && (await response.text()).trim() === 'ok') return;
            await response.body?.cancel();
        } catch { /* Cold start. */ }
        if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, Math.min(3000, deadline - Date.now())));
    }
    throw new Failure('health timeout');
}

// The body has no predetermined length on a chunked HTTP response. Verify
// clean EOF, envelope bounds, any declared length and the stored length.
export async function receive(response, used, keyId, store, digest = new crypto.DigestStream('SHA-256')) {
    const length = response.headers.get('content-length');
    const writer = digest.getWriter();
    let bytes = 0, fill = 0, count = 0;
    const piece = new Uint8Array(PIECE);
    let prefix = new Uint8Array();
    let tail = new Uint8Array();
    try {
        for await (const chunk of response.body) {
            bytes += chunk.length;
            if (bytes > ONE) throw new Failure('copy exceeds 400 MB');
            if (used + bytes > ALL) throw new Failure('copies exceed 3 GB');
            await writer.write(chunk);
            if (prefix.length < 4096) {
                const next = new Uint8Array(Math.min(4096, prefix.length + chunk.length));
                next.set(prefix);
                next.set(chunk.subarray(0, next.length - prefix.length), prefix.length);
                prefix = next;
            }
            tail = chunk.length >= 10 ? chunk.slice(-10) : Uint8Array.of(...tail, ...chunk).slice(-10);
            for (let at = 0; at < chunk.length;) {
                const n = Math.min(PIECE - fill, chunk.length - at);
                piece.set(chunk.subarray(at, at + n), fill);
                at += n;
                fill += n;
                if (fill === PIECE) {
                    store(count++, piece.buffer);
                    fill = 0;
                }
            }
        }
        await writer.close();
        const sha256 = hex(await digest.digest);
        if (text.decode(tail) === '\nABSRETRY1') throw new Failure('snapshot');
        const end = prefix.indexOf(10, 11);
        if (text.decode(prefix.subarray(0, 11)) !== 'ABSBACKUP1\n' || end < 0 ||
            bytes < end + 1 + 20 + 16 + 8 || text.decode(tail.slice(-8)) !== '\nABSEND1' ||
            (length !== null && Number(length) !== bytes)) throw new Failure('incomplete');
        const header = JSON.parse(text.decode(prefix.subarray(11, end)));
        if (header.version !== 1 || header.keyId !== keyId || binary(header.iv).length !== 12 ||
            binary(header.wrapped).length !== 384) throw new Failure('header');
        if (fill) store(count++, piece.buffer.slice(0, fill));
        return { bytes, sha256, count };
    } catch (error) {
        await writer.abort().catch(() => {});
        await digest.digest.catch(() => {});
        throw error;
    }
}

export class Copies {
    constructor(ctx, env) {
        this.storage = ctx.storage;
        this.env = env;
        this.sql = (query, ...values) => ctx.storage.sql.exec(query, ...values).toArray();
        this.sql('CREATE TABLE IF NOT EXISTS copies (id TEXT PRIMARY KEY, made INTEGER, whole INTEGER DEFAULT 0, bytes INTEGER, sha256 TEXT, keyId TEXT)');
        this.sql('CREATE TABLE IF NOT EXISTS pieces (id TEXT, part INTEGER, data BLOB NOT NULL, PRIMARY KEY(id, part))');
    }

    // whole: 1 with everything, 2 without the visit log
    list(whole = 1) {
        return this.sql('SELECT * FROM copies WHERE whole=? ORDER BY made DESC', whole);
    }

    prune() {
        const now = Date.now();
        const keep = keepCopies(this.list(), now);
        // Light copies stay like whole ones, seven nights and one a week. A busy day makes several, so the newest five stay too.
        const light = this.list(2).filter(c => now - c.made < 30 * DAY);
        for (const id of [...light.slice(0, LIGHT).map(c => c.id), ...keepCopies(light, now)]) keep.add(id);
        for (const { id } of this.sql('SELECT id FROM copies')) {
            if (!keep.has(id)) {
                this.sql('DELETE FROM pieces WHERE id=?', id);
                this.sql('DELETE FROM copies WHERE id=?', id);
            }
        }
    }

    async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === '/start') {
            await this.storage.put('want', 'night');
            await this.run(0);
            return json(true);
        }
        if (url.pathname === '/now') {
            // The copy itself runs in the alarm, so it outlives the request that asked for it.
            if (this.busy) return json({ started: false });
            await this.storage.delete('failed');
            await this.storage.put('attempt', 0);
            await this.storage.put('want', url.searchParams.has('light') ? 'light' : 'whole');
            await this.storage.setAlarm(Date.now());
            return json({ started: true });
        }
        const copies = this.list();
        const light = this.list(2);
        const newest = copies[0];
        const overdue = Boolean(newest && Date.now() - newest.made >= 30 * DAY);
        if (url.pathname === '/status') return json({ build: this.env.BUILD || '', last: newest ? day(newest.made) : null,
            light: light.length ? day(light[0].made) : null, whole: Boolean(newest), copies: copies.length, ...(overdue && { overdue }) });
        if (url.pathname === '/list') return json({ copies, light, overdue, failed: await this.storage.get('failed') || null });
        const id = url.searchParams.get('copy');
        const found = [...copies, ...light].find(c => c.id === id);
        if (url.pathname !== '/get' || !found) return missing();
        let part = 0, sent = 0;
        const stream = new ReadableStream({
            pull: controller => {
                const [row] = this.sql('SELECT data FROM pieces WHERE id=? AND part=?', id, part++);
                if (!row) return controller.error(new Error('incomplete'));
                sent += row.data.byteLength;
                controller.enqueue(new Uint8Array(row.data));
                if (sent === found.bytes) controller.close();
            }
        });
        return new Response(stream, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } });
    }

    async take(light, restart) {
        this.prune();
        const used = [...this.list(), ...this.list(2)].reduce((total, c) => total + c.bytes, 0);
        const id = crypto.randomUUID();
        this.sql('INSERT INTO copies(id,made,keyId) VALUES(?,?,?)', id, Date.now(), keys.id);
        const response = await fetch(this.env.ABS_ORIGIN + '/api/backup-stream', {
            headers: { 'x-abs-backup': await sign(this.env.ABS_EDGE_SECRET), ...(light && { 'x-abs-light': '1' }), ...(restart && { 'x-abs-restart': '1' }) },
            redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15 * 60000)
        });
        if (response.status !== 200 || !response.body) {
            await response.body?.cancel();
            throw new Failure('origin ' + response.status);
        }
        const { bytes, sha256, count } = await receive(response, used, keys.id, (part, data) => {
            this.sql('INSERT INTO pieces VALUES(?,?,?)', id, part, data);
        });
        const [stored] = this.sql('SELECT SUM(length(data)) AS bytes, COUNT(*) AS parts FROM pieces WHERE id=?', id);
        if (stored.bytes !== bytes || stored.parts !== count) throw new Failure('storage length');
        this.sql('UPDATE copies SET bytes=?,sha256=?,whole=? WHERE id=?', bytes, sha256, light ? 2 : 1, id);
        this.prune();
    }

    async copy(light) {
        // A database that needed longer than a snapshot lives gets none for three days: that whole first try was sent for nothing.
        const slow = Date.now() - (await this.storage.get('slow') || 0) < 3 * DAY;
        try {
            await this.take(light, slow);
        } catch (error) {
            if (slow || !(error instanceof Failure) || error.message !== 'snapshot') throw error;
            await this.storage.put('slow', Date.now());
            await this.take(light, true);
        }
    }

    async run(attempt) {
        if (this.busy || !keys.ready || attempt > 4) return;
        this.busy = true;
        try {
            // Arm before fetching so an eviction in mid-stream also gets a retry.
            await this.storage.put('attempt', attempt + 1);
            if (attempt < 4) await this.storage.setAlarm(Date.now() + 20 * 60000);
            this.prune();
            await wake(this.env.ABS_ORIGIN);
            // The night makes a light copy first: it gets through even when the database is slow. Later attempts keep it.
            const want = await this.storage.get('want');
            if (want === 'light' || (want === 'night' && !this.list(2).some(c => Date.now() - c.made < 3 * 3600000))) await this.copy(true);
            // The visit log is four fifths of a whole copy and only World Stats reads it. Our server may send only so much a month,
            // so the log comes along once a week, and such a night has two tries for it. The reason why they failed stays on the list.
            if (want === 'whole' || (want === 'night' && !this.list().some(c => Date.now() - c.made < 6.5 * DAY))) {
                if (want === 'night' && attempt > 1) return await this.storage.deleteAlarm();
                await this.copy(false);
            }
            await this.storage.deleteAlarm();
            await this.storage.delete('failed');
        } catch (error) {
            await this.storage.put('failed', error instanceof Failure ? error.message : 'transfer');
            if (attempt < 4) await this.storage.setAlarm(Date.now() + 20 * 60000);
        } finally {
            this.busy = false;
        }
    }

    async alarm() {
        await this.run(await this.storage.get('attempt'));
    }
}

export default {
    async scheduled(_event, env) {
        if (keys.ready) await stub(env).fetch('https://copies/start');
    },
    async fetch(request, env) {
        const url = new URL(request.url);
        const start = request.method === 'POST' && url.pathname === '/api/backup/start' && ['', '?light=1'].includes(url.search);
        if (request.method !== 'GET' && !start) return missing();
        try {
            if (url.pathname === '/api/backup' && !url.search) {
                if (!keys.ready) return json({ build: env.BUILD || '', ready: false, last: null, whole: false, copies: 0 });
                return await stub(env).fetch('https://copies/status');
            }
            if (!keys.ready || !await owner(request, keys.owner)) return missing();
            if (start) return await stub(env).fetch('https://copies/now' + url.search);
            if (url.pathname === '/api/backup/list' && !url.search) return await stub(env).fetch('https://copies/list');
            if (url.pathname === '/api/backup/get' && /^\?copy=[a-f0-9-]{36}$/.test(url.search)) {
                return await stub(env).fetch('https://copies/get' + url.search);
            }
            return missing();
        } catch {
            return new Response(null, { status: 503, headers });
        }
    }
};
