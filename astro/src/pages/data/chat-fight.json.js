// What the Worker reads to answer !fight in a stream's chat (edge/chat-fight.mjs).
import { GET as compact } from './animals-lite.json.js';
import { fightData } from '../../lib/chat-fight-data.mjs';

export async function GET() {
    return new Response(JSON.stringify(fightData(await compact().json())), { headers: { 'Content-Type': 'application/json' } });
}
