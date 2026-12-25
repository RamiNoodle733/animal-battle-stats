// What /animal-size-comparison picks from (lib/sizes.js).
import { pool, figure } from '../../lib/sizes.js';

export function GET() {
    return new Response(JSON.stringify(pool.map(figure)), { headers: { 'Content-Type': 'application/json' } });
}
