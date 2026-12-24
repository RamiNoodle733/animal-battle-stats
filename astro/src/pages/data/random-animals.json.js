// What /random-animal-generator picks from (lib/random-animals.js).
import { pool, entry } from '../../lib/random-animals.js';

export function GET() {
    return new Response(JSON.stringify(pool.map(entry)), { headers: { 'Content-Type': 'application/json' } });
}
