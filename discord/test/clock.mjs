// The Worker as it ships, with a clock the tests can move and a store they can fill or empty. Only the tests
// start this file.
import worker, { Boards as Real } from '../src/worker.mjs';

const now = Date.now;
let shift = 0;
let full = false;
let down = false;
Date.now = () => now() + shift;

export class Boards extends Real {
    constructor(ctx, env) {
        super(ctx, env);
        // A full store refuses to write and can still be read, as Cloudflare's does.
        this.sql = { exec: (query, ...values) => {
            if (full && /^\s*(INSERT|UPDATE)/.test(query)) throw new Error('database or disk is full: SQLITE_FULL');
            return ctx.storage.sql.exec(query, ...values);
        } };
    }
    written() { return this.sql.exec('SELECT total_changes() AS rows').one().rows; }
    empty() { for (const table of ['games', 'entries', 'boards', 'uses']) this.sql.exec(`DELETE FROM ${table}`); }
    usage() { return this.sql.exec('SELECT * FROM uses ORDER BY day, command').toArray(); }
    clean() { return this.alarm(); }
    cleaning() { return this.ctx.storage.getAlarm(); }
}
export default {
    async fetch(request, env, ctx) {
        const { pathname, searchParams } = new URL(request.url);
        const boards = env.BOARDS.get(env.BOARDS.idFromName('all'));
        if (pathname === '/test/clock') { shift = Number(searchParams.get('shift')); return new Response('ok'); }
        if (pathname === '/test/full') { full = searchParams.get('full') === 'yes'; return new Response('ok'); }
        if (pathname === '/test/down') { down = searchParams.get('down') === 'yes'; return new Response('ok'); }
        if (pathname === '/test/usage') return Response.json(await boards.usage());
        if (pathname === '/test/written') return new Response(String(await boards.written()));
        if (pathname === '/test/empty') { await boards.empty(); return new Response('ok'); }
        if (pathname === '/test/clean') { const due = await boards.cleaning(); await boards.clean(); return Response.json({ due }); }
        return worker.fetch(request, down ? { ...env, BOARDS: undefined } : env, ctx);
    }
};
