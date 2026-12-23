// The Worker as it ships, with a clock the tests can move. Only the tests start this file.
import worker, { Boards as Real } from '../src/worker.mjs';

const now = Date.now;
let shift = 0;
Date.now = () => now() + shift;

export class Boards extends Real {
    clean() { return this.alarm(); }
    cleaning() { return this.ctx.storage.getAlarm(); }
}
export default {
    async fetch(request, env, ctx) {
        const { pathname, searchParams } = new URL(request.url);
        const boards = env.BOARDS.get(env.BOARDS.idFromName('all'));
        if (pathname === '/test/clock') { shift = Number(searchParams.get('shift')); return new Response('ok'); }
        if (pathname === '/test/clean') { const due = await boards.cleaning(); await boards.clean(); return Response.json({ due }); }
        return worker.fetch(request, env, ctx);
    }
};
